// Read models for the website (Contract 3) and the analyst export (Contract 4).
import { MAX_PAGE_SIZE, ONLINE_WINDOW_MS, READING_INTERVAL_MS, STALE_AFTER_MS, emptyStats, mergeStats, normalizeStats, statsSummary } from '../domain/rules.js';
import { bucketKey, bucketKeyToMs, bucketSizeMs, iso } from '../domain/time.js';
import type { Granularity, LatestMetric, LatestState, Metric, StoredReading } from '../domain/types.js';
import { METRICS } from '../domain/types.js';
import { errors } from '../http.js';
import type { Store } from '../store/store.js';

export type MetricState = 'ok' | 'stale' | 'invalid' | 'no_data';

export function metricView(m: LatestMetric | null, metric: Metric, nowMs: number) {
  const unit = metric === 'temperature' ? 'degC' : 'pH';
  if (!m) {
    return {
      value: null, unit, status: 'missing' as const, error_code: null, is_stale: true, state: 'no_data' as MetricState,
      measured_at: null, received_at: null, time_unverified: false, age_s: null, last_valid: null,
      ...(metric === 'ph' ? { calibrated: false, calibration_id: null } : {}),
    };
  }
  const isStale = !m.last_valid || nowMs - m.last_valid.effective_ms > STALE_AFTER_MS; // WEB-FR-11
  const state: MetricState = m.status !== 'ok' ? 'invalid' : isStale ? 'stale' : 'ok';
  return {
    value: m.value,
    unit,
    status: m.status,
    error_code: m.error_code,
    is_stale: isStale,
    state,
    measured_at: m.measured_at,
    received_at: m.received_at,
    time_unverified: m.time_unverified,
    age_s: Math.max(0, Math.round((nowMs - m.effective_ms) / 1000)),
    last_valid: m.last_valid
      ? {
          value: m.last_valid.value,
          measured_at: m.last_valid.measured_at,
          received_at: m.last_valid.received_at,
          time_unverified: m.last_valid.time_unverified,
          age_s: Math.max(0, Math.round((nowMs - m.last_valid.effective_ms) / 1000)),
          ...(metric === 'ph' ? { calibrated: m.last_valid.calibrated ?? false } : {}),
        }
      : null,
    ...(metric === 'ph' ? { calibrated: m.calibrated ?? false, calibration_id: m.calibration_id ?? null } : {}),
  };
}

export function latestView(tankId: string, latest: LatestState | null, nowMs: number) {
  const lastSeen = latest?.last_seen_ms ?? null;
  return {
    tank_id: tankId,
    device_id: latest?.device_id ?? null,
    device_online: lastSeen !== null && nowMs - lastSeen <= ONLINE_WINDOW_MS, // WEB-FR-10
    last_seen_at: latest?.last_seen_at ?? null,
    server_time: iso(nowMs),
    temperature: metricView(latest?.temperature ?? null, 'temperature', nowMs),
    ph: metricView(latest?.ph ?? null, 'ph', nowMs),
  };
}

export function readingView(r: StoredReading) {
  return {
    tank_id: r.tank_id,
    device_id: r.device_id,
    message_id: r.message_id,
    uptime_ms: r.uptime_ms,
    measured_at: r.measured_at,
    received_at: r.received_at,
    temperature: { value: r.temperature.value, unit: 'degC', status: r.temperature.status, error_code: r.temperature.error_code },
    ph: {
      value: r.ph.value,
      unit: 'pH',
      status: r.ph.status,
      error_code: r.ph.error_code,
      calibration_id: r.ph.calibration_id ?? null,
    },
    quality: r.quality,
  };
}

export function encodeCursor(receivedMs: number, key: string): string {
  return Buffer.from(JSON.stringify({ r: receivedMs, k: key })).toString('base64url');
}

export function decodeCursor(c: string): { receivedMs: number; key: string } {
  try {
    const v = JSON.parse(Buffer.from(c, 'base64url').toString('utf8'));
    if (typeof v.r === 'number' && typeof v.k === 'string' && v.k.length <= 200) return { receivedMs: v.r, key: v.k };
  } catch {
    /* fall through */
  }
  throw errors.badRequest('INVALID_CURSOR', 'cursor không hợp lệ');
}

/** WEB-FR-15: sorted by received_at then message_id, pages of up to 500. */
export async function readingsPage(
  store: Store,
  tankId: string,
  fromMs: number,
  toMs: number,
  limit: number,
  cursor: string | undefined,
) {
  const lim = Math.min(Math.max(1, Math.floor(limit)), MAX_PAGE_SIZE);
  const after = cursor ? decodeCursor(cursor) : undefined;
  const page = await store.listReadings(tankId, { fromMs, toMs, limit: lim, after });
  const last = page.items[page.items.length - 1];
  return {
    items: page.items.map((i) => readingView(i.reading)),
    next_cursor: page.more && last ? encodeCursor(last.reading.received_ms, last.key) : null,
  };
}

export const MAX_RANGE_MS: Record<Granularity, number> = {
  '1m': 2 * 24 * 3600 * 1000 + 60_000,
  '1h': 62 * 24 * 3600 * 1000,
};

export function pickGranularity(fromMs: number, toMs: number, requested?: string): Granularity {
  if (requested === '1m' || requested === '1h') return requested;
  return toMs - fromMs <= MAX_RANGE_MS['1m'] ? '1m' : '1h';
}

/** Statistics buckets for charts (WEB-FR-30, 31). Missing buckets are left out. */
export async function statsSeries(store: Store, tankId: string, fromMs: number, toMs: number, g: Granularity) {
  if (toMs - fromMs > MAX_RANGE_MS[g]) {
    throw errors.badRequest('RANGE_TOO_LONG', g === '1m' ? 'Bucket 1 phút chỉ dùng cho tối đa 2 ngày' : 'Tối đa 62 ngày');
  }
  const rows = await store.listStats(tankId, g, bucketKey(fromMs, g), bucketKey(toMs, g));
  return {
    tank_id: tankId,
    bucket: g,
    bucket_seconds: bucketSizeMs(g) / 1000,
    from: iso(fromMs),
    to: iso(toMs),
    items: rows.map(({ key, bucket }) => {
      const start = bucketKeyToMs(key);
      return {
        bucket_start: iso(start),
        temperature: statsSummary(normalizeStats(bucket.temperature)),
        ph: statsSummary(normalizeStats(bucket.ph)),
      };
    }),
  };
}

/** WEB-FR-33: min, mean, max and time out of range for a period. */
export async function summary(store: Store, tankId: string, fromMs: number, toMs: number) {
  const g = pickGranularity(fromMs, toMs);
  const series = await store.listStats(tankId, g, bucketKey(fromMs, g), bucketKey(toMs, g));
  const out: Record<string, unknown> = { tank_id: tankId, from: iso(fromMs), to: iso(toMs), bucket: g };
  for (const m of METRICS) {
    let total = emptyStats();
    for (const { bucket } of series) total = mergeStats(total, normalizeStats(bucket[m]));
    const s = statsSummary(total);
    out[m] = {
      ...s,
      // Each valid reading stands for one 15 s interval.
      time_out_of_range_s: total.out_of_range_count * (READING_INTERVAL_MS / 1000),
      out_of_range_ratio: total.valid_count > 0 ? Math.round((total.out_of_range_count / total.valid_count) * 1000) / 1000 : null,
    };
  }
  return out;
}

// ---- Export (WEB-FR-34, Contract 4) ----

export const READING_CSV_COLUMNS = [
  'tank_id', 'device_id', 'message_id', 'measured_at', 'received_at', 'uptime_ms',
  'temperature_value', 'temperature_status', 'temperature_error_code',
  'ph_value', 'ph_status', 'ph_error_code', 'calibration_id',
  'time_unverified', 'backfilled', 'ph_calibrated',
] as const;

export const STATS_CSV_COLUMNS = [
  'bucket_start', 'metric', 'valid_count', 'error_count', 'missing_count', 'excluded_count',
  'unverified_time_count', 'backfilled_count', 'out_of_range_count', 'avg', 'min', 'max',
] as const;

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  // Neutralise spreadsheet formulas in text cells; numbers stay numbers.
  const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function readingCsvRow(r: StoredReading): string {
  const cells = [
    r.tank_id, r.device_id, r.message_id, r.measured_at, r.received_at, r.uptime_ms,
    r.temperature.value, r.temperature.status, r.temperature.error_code,
    r.ph.value, r.ph.status, r.ph.error_code, r.ph.calibration_id ?? null,
    r.quality.time_unverified, r.quality.backfilled, r.quality.ph_calibrated,
  ];
  return cells.map(csvCell).join(',');
}

export const MAX_EXPORT_RANGE_MS = 31 * 24 * 3600 * 1000;

/** Iterate every reading in a range, page by page. */
export async function* allReadings(store: Store, tankId: string, fromMs: number, toMs: number) {
  let after: { receivedMs: number; key: string } | undefined;
  for (;;) {
    const page = await store.listReadings(tankId, { fromMs, toMs, limit: MAX_PAGE_SIZE, after });
    for (const i of page.items) yield i.reading;
    const last = page.items[page.items.length - 1];
    if (!page.more || !last) return;
    after = { receivedMs: last.reading.received_ms, key: last.key };
  }
}
