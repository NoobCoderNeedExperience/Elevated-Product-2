// Threshold and device_offline alerts (WEB-FR-18 to 27).
import {
  isSafelyInside,
  severityFor,
  EMAIL_THROTTLE_MS,
  ONLINE_WINDOW_MS,
} from '../domain/rules.js';
import { formatLocal, iso } from '../domain/time.js';
import type { AlertMetric, AlertRecord, Metric, Range, Severity, StoredReading, Thresholds } from '../domain/types.js';
import { METRICS } from '../domain/types.js';
import type { Store } from '../store/store.js';
import type { Mailer, MailMessage } from './mailer.js';

const METRIC_LABEL: Record<AlertMetric, string> = { temperature: 'Nhiệt độ', ph: 'pH', device: 'Thiết bị' };
const UNIT: Record<Metric, string> = { temperature: ' °C', ph: '' };
const SEVERITY_LABEL: Record<Severity, string> = { warning: 'Cảnh báo', critical: 'Nghiêm trọng' };

export interface AlertDeps {
  store: Store;
  mailer: Mailer;
  publicWebUrl: string;
}

function newAlertId(tankId: string, metric: AlertMetric, nowMs: number): string {
  return `al-${tankId}-${metric}-${nowMs.toString(36)}`;
}

function fmt(metric: Metric, v: number | null): string {
  if (v === null) return '—';
  return `${metric === 'temperature' ? v.toFixed(1) : v.toFixed(2)}${UNIT[metric]}`;
}

export class AlertService {
  constructor(private d: AlertDeps) {}

  /** Evaluate a new, non-backfilled reading against the tank's ranges. */
  async evaluateReading(reading: StoredReading, thresholds: Thresholds, nowMs: number): Promise<void> {
    for (const metric of METRICS) {
      const f = reading[metric];
      // Sensor errors and uncalibrated pH neither raise nor close an alert (WEB-FR-21).
      if (f.status !== 'ok' || f.value === null) continue;
      if (metric === 'ph' && !reading.quality.ph_calibrated) continue;
      await this.evaluateValue(reading.tank_id, metric, f.value, thresholds[metric], nowMs);
    }
  }

  async evaluateValue(tankId: string, metric: Metric, value: number, range: Range, nowMs: number): Promise<void> {
    const { store } = this.d;
    const sev = severityFor(metric, value, range);
    const activeId = await store.getActiveAlertId(tankId, metric);
    const active = activeId ? await store.getAlert(tankId, activeId) : null;
    const now = iso(nowMs);

    if (active && active.status === 'active') {
      const a: AlertRecord = { ...active, last_value: value, updated_at: now, reading_count: active.reading_count + 1 };
      if (sev) {
        const prevPeak = a.peak_value ?? value;
        a.peak_value = Math.abs(value - mid(range)) > Math.abs(prevPeak - mid(range)) ? value : prevPeak;
        if (sev === 'critical' && a.severity === 'warning') {
          a.severity = 'critical';
          await store.putAlert(a);
          this.notify(a, 'escalated', nowMs);
          return;
        }
        await store.putAlert(a);
        return;
      }
      if (isSafelyInside(metric, value, range)) {
        a.status = 'resolved';
        a.resolved_at = now;
        await store.putAlert(a);
        await store.releaseActiveAlert(tankId, metric, a.alert_id);
        return;
      }
      await store.putAlert(a); // inside the range but not yet by the margin: stays active
      return;
    }

    if (activeId && !active) await store.releaseActiveAlert(tankId, metric, activeId); // dangling index
    if (!sev) return;
    const alert: AlertRecord = {
      alert_id: newAlertId(tankId, metric, nowMs),
      tank_id: tankId,
      type: 'threshold',
      metric,
      severity: sev,
      status: 'active',
      opened_at: now,
      updated_at: now,
      resolved_at: null,
      open_value: value,
      peak_value: value,
      last_value: value,
      range: { ...range },
      reading_count: 1,
    };
    if (!(await store.claimActiveAlert(tankId, metric, alert.alert_id))) return; // another writer won
    await store.putAlert(alert);
    this.notify(alert, 'opened', nowMs);
  }

  /** Telemetry arrived: close an open device_offline alert (WEB-FR-27). */
  async deviceSeen(tankId: string, nowMs: number): Promise<void> {
    const { store } = this.d;
    const id = await store.getActiveAlertId(tankId, 'device');
    if (!id) return;
    const a = await store.getAlert(tankId, id);
    if (a && a.status === 'active') {
      await store.putAlert({ ...a, status: 'resolved', resolved_at: iso(nowMs), updated_at: iso(nowMs) });
    }
    await store.releaseActiveAlert(tankId, 'device', id);
  }

  /** Raise device_offline when no telemetry for 45 s (WEB-FR-27, fixes defect R2). */
  async checkOffline(tankId: string, lastSeenMs: number | null, nowMs: number): Promise<'opened' | 'closed' | 'none'> {
    const { store } = this.d;
    if (lastSeenMs === null) return 'none'; // device never reported: nothing to be offline from
    const offline = nowMs - lastSeenMs > ONLINE_WINDOW_MS;
    const activeId = await store.getActiveAlertId(tankId, 'device');
    if (offline && !activeId) {
      const now = iso(nowMs);
      const alert: AlertRecord = {
        alert_id: newAlertId(tankId, 'device', nowMs),
        tank_id: tankId,
        type: 'device_offline',
        metric: 'device',
        severity: 'warning',
        status: 'active',
        opened_at: now,
        updated_at: now,
        resolved_at: null,
        open_value: null,
        peak_value: null,
        last_value: null,
        range: null,
        reading_count: 0,
      };
      if (await store.claimActiveAlert(tankId, 'device', alert.alert_id)) {
        await store.putAlert(alert);
        return 'opened';
      }
      return 'none';
    }
    if (!offline && activeId) {
      await this.deviceSeen(tankId, nowMs);
      return 'closed';
    }
    return 'none';
  }

  /** Queue an e-mail; at most one per alert and severity every 15 min (WEB-FR-25, 26). */
  private notify(alert: AlertRecord, kind: 'opened' | 'escalated', nowMs: number): void {
    if (alert.type !== 'threshold') return;
    const { store, mailer, publicWebUrl } = this.d;
    mailer.enqueue(async (): Promise<MailMessage | null> => {
      const settings = await store.getSettings(alert.tank_id);
      let to = settings?.alert_emails ?? [];
      if (to.length === 0) {
        const members = await store.listMembers(alert.tank_id);
        to = members.filter((m) => m.role === 'admin' && m.email).map((m) => m.email!);
      }
      if (to.length === 0) return null;
      if (!(await store.tryClaimEmail(alert.tank_id, alert.alert_id, alert.severity, nowMs, EMAIL_THROTTLE_MS))) {
        return null;
      }
      const tank = await store.getTank(alert.tank_id);
      return buildAlertEmail(alert, kind, tank?.name ?? alert.tank_id, to, publicWebUrl);
    });
  }
}

function mid(r: Range): number {
  return (r.min + r.max) / 2;
}

export function buildAlertEmail(
  alert: AlertRecord,
  kind: 'opened' | 'escalated',
  tankName: string,
  to: string[],
  publicWebUrl: string,
): MailMessage {
  const metric = alert.metric as Metric;
  const label = METRIC_LABEL[metric];
  const sev = SEVERITY_LABEL[alert.severity];
  const value = fmt(metric, alert.last_value);
  const subject =
    kind === 'escalated'
      ? `[${tankName}] ${label} chuyển sang mức nghiêm trọng: ${value}`
      : `[${tankName}] ${sev}: ${label} ${value} ngoài ngưỡng`;
  const range = alert.range ? `${fmt(metric, alert.range.min)} – ${fmt(metric, alert.range.max)}` : '—';
  const text = [
    `Bể: ${tankName}`,
    `Chỉ số: ${label}`,
    `Giá trị: ${value}`,
    `Mức độ: ${sev}`,
    `Ngưỡng an toàn: ${range}`,
    `Thời điểm: ${formatLocal(Date.parse(alert.updated_at))} (giờ Việt Nam)`,
    '',
    `Xem chi tiết: ${publicWebUrl.replace(/\/$/, '')}/alerts?tank=${encodeURIComponent(alert.tank_id)}`,
    '',
    'Cảnh báo sẽ tự đóng khi giá trị quay lại trong ngưỡng.',
  ].join('\n');
  return { to, subject, text };
}
