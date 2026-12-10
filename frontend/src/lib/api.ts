// Backend client (Contract 3). Every request carries the signed-in user's token.
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: Record<string, string>) {
    super(message);
  }
}

export type Role = 'admin' | 'viewer' | 'analyst';
export type MetricState = 'ok' | 'stale' | 'invalid' | 'no_data';

export interface MetricView {
  value: number | null;
  unit: string;
  status: 'ok' | 'error' | 'missing';
  error_code: string | null;
  is_stale: boolean;
  state: MetricState;
  measured_at: string | null;
  received_at: string | null;
  time_unverified: boolean;
  age_s: number | null;
  last_valid: null | { value: number; measured_at: string | null; received_at: string; age_s: number; time_unverified: boolean; calibrated?: boolean };
  calibrated?: boolean;
  calibration_id?: string | null;
}

export interface Latest {
  tank_id: string;
  device_id: string | null;
  device_online: boolean;
  last_seen_at: string | null;
  server_time: string;
  temperature: MetricView;
  ph: MetricView;
}

export interface Range { min: number; max: number }
export interface Settings {
  tank_id: string;
  thresholds: { temperature: Range; ph: Range };
  alert_emails: string[];
  is_default: boolean;
  updated_at: string | null;
  updated_by: string | null;
}

export interface Alert {
  alert_id: string;
  type: 'threshold' | 'device_offline';
  metric: 'temperature' | 'ph' | 'device';
  severity: 'warning' | 'critical';
  status: 'active' | 'resolved';
  opened_at: string;
  updated_at: string;
  resolved_at: string | null;
  open_value: number | null;
  peak_value: number | null;
  last_value: number | null;
  range: Range | null;
  reading_count: number;
}

export interface StatsSummary {
  valid_count: number;
  error_count: number;
  missing_count: number;
  excluded_count: number;
  unverified_time_count: number;
  backfilled_count: number;
  out_of_range_count: number;
  avg: number | null;
  min: number | null;
  max: number | null;
}
export interface StatsSeries {
  bucket: '1m' | '1h';
  bucket_seconds: number;
  from: string;
  to: string;
  items: Array<{ bucket_start: string; temperature: StatsSummary; ph: StatsSummary }>;
}
export interface PeriodSummary {
  temperature: StatsSummary & { time_out_of_range_s: number; out_of_range_ratio: number | null };
  ph: StatsSummary & { time_out_of_range_s: number; out_of_range_ratio: number | null };
}
export interface Calibration {
  calibration_id: string;
  buffer_ph: number;
  measured_ph: number;
  deviation: number;
  result: 'within_tolerance' | 'out_of_tolerance';
  device_calibration_id: string | null;
  note: string | null;
  recorded_at: string;
  recorded_by: string;
}
export interface Member { uid: string; role: Role; email: string | null }
export interface Me { uid: string; email: string | null; tanks: Array<{ tank_id: string; name: string; role: Role }> }

export type TokenSource = () => Promise<string | null>;

const enc = encodeURIComponent;

export function createApi(getToken: TokenSource, baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '') {
  const root = `${baseUrl.replace(/\/$/, '')}/api/v1`;

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = await getToken();
    const res = await fetch(`${root}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const e = data?.error ?? {};
      throw new ApiError(res.status, e.code ?? 'HTTP_' + res.status, e.message ?? 'Lỗi kết nối máy chủ', e.details);
    }
    return data as T;
  }

  const t = (tankId: string) => `/tanks/${enc(tankId)}`;
  const qs = (o: Record<string, string | number | undefined>) =>
    Object.entries(o)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${enc(String(v))}`)
      .join('&');

  return {
    me: () => request<Me>('GET', '/me'),
    latest: (tankId: string) => request<Latest>('GET', `${t(tankId)}/latest`),
    stats: (tankId: string, from: string, to: string, bucket?: string) =>
      request<StatsSeries>('GET', `${t(tankId)}/stats?${qs({ from, to, bucket })}`),
    summary: (tankId: string, from: string, to: string) =>
      request<PeriodSummary>('GET', `${t(tankId)}/summary?${qs({ from, to })}`),
    alerts: (tankId: string, status: 'all' | 'active' | 'resolved' = 'all', limit = 100) =>
      request<{ items: Alert[]; active_count: number }>('GET', `${t(tankId)}/alerts?${qs({ status, limit })}`),
    settings: (tankId: string) => request<Settings>('GET', `${t(tankId)}/settings`),
    saveSettings: (tankId: string, body: { thresholds?: Settings['thresholds']; alert_emails?: string[] }) =>
      request<Settings>('PUT', `${t(tankId)}/settings`, body),
    calibrations: (tankId: string) => request<{ items: Calibration[]; tolerance: number }>('GET', `${t(tankId)}/calibrations`),
    addCalibration: (tankId: string, body: { buffer_ph: number; measured_ph: number; note?: string }) =>
      request<Calibration>('POST', `${t(tankId)}/calibrations`, body),
    members: (tankId: string) => request<{ items: Member[] }>('GET', `${t(tankId)}/members`),
    putMember: (tankId: string, email: string, role: Role) => request<{ items: Member[] }>('PUT', `${t(tankId)}/members`, { email, role }),
    removeMember: (tankId: string, uid: string) => request<{ items: Member[] }>('DELETE', `${t(tankId)}/members/${enc(uid)}`),
    /** Download an export with the auth header, then hand it to the browser as a file. */
    async download(tankId: string, params: { from: string; to: string; format: 'csv' | 'json'; dataset?: string }) {
      const token = await getToken();
      const res = await fetch(`${root}${t(tankId)}/export?${qs(params)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new ApiError(res.status, data?.error?.code ?? 'EXPORT_FAILED', data?.error?.message ?? 'Không xuất được dữ liệu');
      }
      const cd = res.headers.get('Content-Disposition') ?? '';
      const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? `export.${params.format}`;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return name;
    },
  };
}

export type Api = ReturnType<typeof createApi>;
