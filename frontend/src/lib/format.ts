// Display helpers. Times are stored in UTC and shown in Vietnam time (Asia/Ho_Chi_Minh).
export const TIME_ZONE = 'Asia/Ho_Chi_Minh';

export type Metric = 'temperature' | 'ph';
export const METRIC_LABEL: Record<Metric | 'device', string> = { temperature: 'Nhiệt độ', ph: 'pH', device: 'Thiết bị' };
export const SEVERITY_LABEL: Record<string, string> = { warning: 'Cảnh báo', critical: 'Nghiêm trọng' };
export const ROLE_LABEL: Record<string, string> = { admin: 'Quản trị', viewer: 'Người xem', analyst: 'Phân tích' };

const dtf = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const shortTf = new Intl.DateTimeFormat('vi-VN', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
const dayTf = new Intl.DateTimeFormat('vi-VN', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', hour: '2-digit', hour12: false });

export function formatDateTime(isoOrMs: string | number | null | undefined): string {
  if (isoOrMs === null || isoOrMs === undefined) return '—';
  const d = new Date(isoOrMs);
  return Number.isNaN(d.getTime()) ? '—' : dtf.format(d);
}

export function formatAxisTime(ms: number, range: 'day' | 'week'): string {
  return range === 'day' ? shortTf.format(new Date(ms)) : `${dayTf.format(new Date(ms))}h`;
}

export function formatAge(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 5) return 'vừa xong';
  if (seconds < 60) return `${seconds} giây trước`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0 phút';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h === 0) return `${m} phút`;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

export function formatValue(metric: Metric, v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const s = metric === 'temperature' ? v.toFixed(1) : v.toFixed(2);
  return (metric === 'temperature' ? `${s} °C` : s).replace('.', ','); // Vietnamese decimal comma
}

export function unitOf(metric: Metric): string {
  return metric === 'temperature' ? '°C' : '';
}

export const ERROR_TEXT: Record<string, string> = {
  READ_TIMEOUT: 'Cảm biến không phản hồi',
  OUT_OF_RANGE: 'Giá trị ngoài dải đo',
  SENSOR_DISCONNECTED: 'Đầu dò bị rút hoặc đứt dây',
  SENSOR_NOT_CONFIGURED: 'Chưa lắp cảm biến',
  POWER_ON_VALUE: 'Giá trị khởi động của cảm biến',
  ADC_SATURATED: 'Tín hiệu pH vượt dải ADC',
  UNSTABLE_SIGNAL: 'Tín hiệu pH dao động mạnh',
  INJECTED_ERROR: 'Lỗi giả lập khi kiểm thử',
};

/** Trailing moving average over `window` points; null where there is no value. */
export function movingAverage(values: Array<number | null>, window: number): Array<number | null> {
  const out: Array<number | null> = [];
  const buf: number[] = [];
  let sum = 0;
  for (const v of values) {
    if (v === null) {
      out.push(buf.length ? sum / buf.length : null);
      continue;
    }
    buf.push(v);
    sum += v;
    if (buf.length > window) sum -= buf.shift()!;
    out.push(Math.round((sum / buf.length) * 1000) / 1000);
  }
  return out;
}
