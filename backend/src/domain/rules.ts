// Business rules from the requirement specification, kept pure so they are easy to test.
import type { Metric, Range, Severity, Thresholds, MetricStats } from './types.js';

export const READING_INTERVAL_MS = 15_000;
export const ONLINE_WINDOW_MS = 45_000; // WEB-FR-10
export const STALE_AFTER_MS = 30_000; // WEB-FR-11
export const FUTURE_TOLERANCE_MS = 60_000; // WEB-FR-08
/** A reading received this long after it was measured is backfilled (more than two send cycles). */
export const BACKFILL_AFTER_MS = 30_000;
export const RETENTION_MS = 365 * 24 * 3600 * 1000; // WEB-FR-35, 12 months
export const EMAIL_THROTTLE_MS = 15 * 60 * 1000; // WEB-FR-26
export const EMAIL_TIMEOUT_MS = 10_000; // WEB-NFR-05
export const MAX_PAGE_SIZE = 500; // WEB-FR-15

export const SENSOR_LIMITS: Record<Metric, Range> = {
  temperature: { min: 0, max: 50 },
  ph: { min: 0, max: 14 },
};

export const DEFAULT_THRESHOLDS: Thresholds = {
  temperature: { min: 24, max: 28 },
  ph: { min: 6.5, max: 7.5 },
}; // WEB-FR-17

export const CRITICAL_DELTA: Record<Metric, number> = { temperature: 2, ph: 0.5 }; // WEB-FR-19
export const CLOSE_HYSTERESIS: Record<Metric, number> = { temperature: 0.2, ph: 0.05 }; // WEB-FR-22

export const STANDARD_BUFFERS = [4.01, 6.86, 9.18] as const;
export const CALIBRATION_TOLERANCE = 0.1; // WEB-FR-29
/** calibration_id the firmware reports when it still uses the textbook default slope. */
export const DEVICE_DEFAULT_CALIBRATION_ID = 'ph-cal-default';

const EPS = 1e-9;

export function round(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

/** Limits count as inside (WEB-FR-18). */
export function isOutside(value: number, range: Range): boolean {
  return value < range.min - EPS || value > range.max + EPS;
}

export function distanceOutside(value: number, range: Range): number {
  if (value < range.min) return range.min - value;
  if (value > range.max) return value - range.max;
  return 0;
}

export function severityFor(metric: Metric, value: number, range: Range): Severity | null {
  if (!isOutside(value, range)) return null;
  return distanceOutside(value, range) >= CRITICAL_DELTA[metric] - EPS ? 'critical' : 'warning';
}

/** True when the value is back inside the range by at least the hysteresis (WEB-FR-22). */
export function isSafelyInside(metric: Metric, value: number, range: Range): boolean {
  const h = CLOSE_HYSTERESIS[metric];
  return value >= range.min + h - EPS && value <= range.max - h + EPS;
}

export interface RangeCheck { ok: boolean; message?: string }

/** WEB-FR-16. A range must also be wide enough that an alert can close. */
export function checkRange(metric: Metric, r: Range): RangeCheck {
  const lim = SENSOR_LIMITS[metric];
  if (!Number.isFinite(r.min) || !Number.isFinite(r.max)) return { ok: false, message: 'Giá trị phải là số' };
  if (r.min < lim.min || r.max > lim.max) {
    return { ok: false, message: `Khoảng phải nằm trong ${lim.min}–${lim.max}` };
  }
  if (!(r.min < r.max)) return { ok: false, message: 'Giá trị nhỏ nhất phải nhỏ hơn giá trị lớn nhất' };
  const minWidth = 2 * CLOSE_HYSTERESIS[metric];
  if (r.max - r.min < minWidth - EPS) {
    return { ok: false, message: `Khoảng phải rộng ít nhất ${minWidth} để cảnh báo có thể tự đóng` };
  }
  return { ok: true };
}

export function isStandardBuffer(v: number): boolean {
  return STANDARD_BUFFERS.some((b) => Math.abs(b - v) < 0.005);
}

export function emptyStats(): MetricStats {
  return {
    valid_count: 0,
    error_count: 0,
    missing_count: 0,
    excluded_count: 0,
    unverified_time_count: 0,
    backfilled_count: 0,
    out_of_range_count: 0,
    sum: 0,
    min: null,
    max: null,
  };
}

export function mergeStats(a: MetricStats, b: MetricStats): MetricStats {
  return {
    valid_count: a.valid_count + b.valid_count,
    error_count: a.error_count + b.error_count,
    missing_count: a.missing_count + b.missing_count,
    excluded_count: a.excluded_count + b.excluded_count,
    unverified_time_count: a.unverified_time_count + b.unverified_time_count,
    backfilled_count: a.backfilled_count + b.backfilled_count,
    out_of_range_count: a.out_of_range_count + b.out_of_range_count,
    sum: a.sum + b.sum,
    min: a.min === null ? b.min : b.min === null ? a.min : Math.min(a.min, b.min),
    max: a.max === null ? b.max : b.max === null ? a.max : Math.max(a.max, b.max),
  };
}

/** Fill missing fields of a stored bucket (older records, or RTDB dropping zero-free nodes). */
export function normalizeStats(s: Partial<MetricStats> | null | undefined): MetricStats {
  return { ...emptyStats(), ...(s ?? {}) };
}

export function statsSummary(s: MetricStats) {
  return {
    valid_count: s.valid_count,
    error_count: s.error_count,
    missing_count: s.missing_count,
    excluded_count: s.excluded_count,
    unverified_time_count: s.unverified_time_count,
    backfilled_count: s.backfilled_count,
    out_of_range_count: s.out_of_range_count,
    avg: s.valid_count > 0 ? round(s.sum / s.valid_count, 3) : null,
    min: s.valid_count > 0 ? s.min : null,
    max: s.valid_count > 0 ? s.max : null,
  };
}
