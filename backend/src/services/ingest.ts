// Reading ingest: POST /api/v1/devices/{device_id}/readings (Contract 1, WEB-FR-04 to 09).
// Handling one reading reads a fixed set of small records (device, the reading key, latest,
// settings, latest calibration, active alerts), never the history (WEB-NFR-01, defect R1).
import { contentHash, validateReading } from '../domain/contract.js';
import {
  BACKFILL_AFTER_MS,
  DEVICE_DEFAULT_CALIBRATION_ID,
  FUTURE_TOLERANCE_MS,
  emptyStats,
  isOutside,
  mergeStats,
  normalizeStats,
} from '../domain/rules.js';
import { bucketKey, iso, parseIsoUtc } from '../domain/time.js';
import type {
  CalibrationRecord,
  LatestMetric,
  LatestState,
  Metric,
  MetricStats,
  StatsBucket,
  StoredReading,
  Thresholds,
} from '../domain/types.js';
import { METRICS } from '../domain/types.js';
import { bearer, tokenMatches } from '../auth/tokens.js';
import { HttpError, errors } from '../http.js';
import { readingKey, type Store } from '../store/store.js';
import type { AlertService } from './alerts.js';
import { effectiveSettings } from './settings.js';

export interface IngestResult {
  status: 200 | 201;
  body: { status: 'created' | 'duplicate'; message_id: string; received_at: string; backfilled: boolean };
}

/** pH is usable when ok, the device is not on its textbook default, and the latest buffer check passed. */
export function isPhCalibrated(
  ph: StoredReading['ph'],
  latestCalibration: CalibrationRecord | null,
): boolean {
  if (ph.status !== 'ok') return false;
  if (ph.calibration_id === DEVICE_DEFAULT_CALIBRATION_ID) return false;
  if (latestCalibration && latestCalibration.result === 'out_of_tolerance') return false;
  return true;
}

/** Serialize work per tank so alert decisions never race inside one backend process. */
class KeyedMutex {
  private tails = new Map<string, Promise<unknown>>();
  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    return next;
  }
}

export class IngestService {
  private mutex = new KeyedMutex();
  constructor(
    private store: Store,
    private alerts: AlertService,
    private clock: () => number = Date.now,
  ) {}

  async ingest(deviceIdParam: string, authHeader: string | undefined, body: unknown): Promise<IngestResult> {
    const nowMs = this.clock();

    // 1. Device identity (WEB-FR-04, WEB-NFR-02).
    const token = bearer(authHeader);
    if (!token) throw errors.unauthorized('Thiếu device token');
    const device = await this.store.getDevice(deviceIdParam);
    if (!device || !tokenMatches(token, device.token_sha256)) {
      throw new HttpError(401, 'INVALID_DEVICE_TOKEN', 'Device token không hợp lệ');
    }
    if (device.disabled) throw errors.forbidden('Thiết bị đã bị vô hiệu hóa');

    // 2. Contract 1 format (WEB-FR-05, SYS-NFR-09).
    const v = validateReading(body);
    if (!v.ok) throw errors.badRequest('INVALID_READING', 'Bản tin không đúng Contract 1', v.details);
    const input = v.reading;
    if (input.device_id !== deviceIdParam) {
      throw new HttpError(403, 'DEVICE_MISMATCH', 'device_id trong body khác device_id trên URL');
    }
    if (input.tank_id !== device.tank_id) {
      throw new HttpError(403, 'TANK_MISMATCH', 'Thiết bị không thuộc bể này');
    }

    // 3. Time rules (WEB-FR-08).
    const measuredMs = input.measured_at === null ? null : parseIsoUtc(input.measured_at)!;
    if (measuredMs !== null && measuredMs - nowMs > FUTURE_TOLERANCE_MS) {
      throw errors.badRequest('MEASURED_AT_IN_FUTURE', 'measured_at ở tương lai quá 60 giây', {
        measured_at: 'Kiểm tra đồng bộ giờ NTP trên thiết bị',
      });
    }

    const tankId = device.tank_id;
    const latestCalibration = await this.store.getLatestCalibration(tankId);
    const backfilled = measuredMs !== null && nowMs - measuredMs > BACKFILL_AFTER_MS;
    const stored: StoredReading = {
      ...input,
      received_at: iso(nowMs),
      received_ms: nowMs,
      effective_ms: measuredMs ?? nowMs,
      quality: {
        time_unverified: measuredMs === null,
        backfilled,
        ph_calibrated: isPhCalibrated(input.ph, latestCalibration),
      },
      content_hash: contentHash(input),
    };

    // 4. Store once (WEB-FR-06, 07).
    const key = readingKey(input.device_id, input.message_id);
    const res = await this.store.createReading(tankId, key, stored);
    if (!res.created) {
      if (res.existing.content_hash === stored.content_hash) {
        return {
          status: 200,
          body: {
            status: 'duplicate',
            message_id: input.message_id,
            received_at: res.existing.received_at,
            backfilled: res.existing.quality.backfilled,
          },
        };
      }
      throw errors.conflict('MESSAGE_ID_CONFLICT', 'message_id đã được dùng cho một bản tin có nội dung khác');
    }

    // 5. Derived data. The reading is already stored, so a failure here is logged, not returned.
    try {
      await this.mutex.run(tankId, () => this.afterStore(stored, nowMs));
    } catch (e) {
      console.error(`[ingest] post-processing failed for ${key}: ${(e as Error).message}`);
    }
    return {
      status: 201,
      body: { status: 'created', message_id: input.message_id, received_at: stored.received_at, backfilled },
    };
  }

  private async afterStore(r: StoredReading, nowMs: number): Promise<void> {
    const settings = await effectiveSettings(this.store, r.tank_id);
    await this.store.updateLatest(r.tank_id, (cur) => applyToLatest(cur, r, nowMs));
    await recordStats(this.store, r, settings.thresholds);
    await this.alerts.deviceSeen(r.tank_id, nowMs);
    if (!r.quality.backfilled) await this.alerts.evaluateReading(r, settings.thresholds, nowMs);
  }
}

function metricFromReading(r: StoredReading, m: Metric, prev: LatestMetric | null): LatestMetric {
  const f = r[m];
  const valid = f.status === 'ok' && f.value !== null;
  const out: LatestMetric = {
    value: f.value,
    status: f.status,
    error_code: f.error_code,
    measured_at: r.measured_at,
    received_at: r.received_at,
    effective_ms: r.effective_ms,
    time_unverified: r.quality.time_unverified,
    last_valid: valid
      ? {
          value: f.value!,
          measured_at: r.measured_at,
          received_at: r.received_at,
          effective_ms: r.effective_ms,
          time_unverified: r.quality.time_unverified,
          ...(m === 'ph' ? { calibrated: r.quality.ph_calibrated } : {}),
        }
      : (prev?.last_valid ?? null),
  };
  if (m === 'ph') {
    out.calibrated = r.quality.ph_calibrated;
    out.calibration_id = r.ph.calibration_id ?? null;
  }
  return out;
}

/** Backfilled readings only refresh last_seen; they never become the current value. */
export function applyToLatest(cur: LatestState | null, r: StoredReading, nowMs: number): LatestState {
  const base: LatestState = cur ?? {
    tank_id: r.tank_id,
    device_id: r.device_id,
    last_seen_ms: 0,
    last_seen_at: iso(0),
    temperature: null,
    ph: null,
  };
  const next: LatestState = { ...base, device_id: r.device_id };
  if (nowMs >= base.last_seen_ms) {
    next.last_seen_ms = nowMs;
    next.last_seen_at = iso(nowMs);
  }
  if (r.quality.backfilled) return next;
  for (const m of METRICS) {
    const prev = base[m];
    if (prev && prev.effective_ms > r.effective_ms) continue; // older than what we show
    next[m] = metricFromReading(r, m, prev);
  }
  return next;
}

/** One reading's contribution to its 1-minute and 1-hour buckets (WEB-FR-30). */
export function statsDelta(r: StoredReading, thresholds: Thresholds): StatsBucket {
  const out: StatsBucket = {};
  for (const m of METRICS) {
    const s: MetricStats = emptyStats();
    const f = r[m];
    if (r.quality.time_unverified) {
      // No device time: kept apart, never put into a measured minute (Contract 4).
      s.unverified_time_count = 1;
    } else {
      if (r.quality.backfilled) s.backfilled_count = 1;
      if (f.status === 'error') s.error_count = 1;
      else if (f.status === 'missing') s.missing_count = 1;
      else if (m === 'ph' && !r.quality.ph_calibrated) s.excluded_count = 1;
      else if (f.value !== null) {
        s.valid_count = 1;
        s.sum = f.value;
        s.min = f.value;
        s.max = f.value;
        if (isOutside(f.value, thresholds[m])) s.out_of_range_count = 1;
      }
    }
    out[m] = s;
  }
  return out;
}

export async function recordStats(store: Store, r: StoredReading, thresholds: Thresholds): Promise<void> {
  const delta = statsDelta(r, thresholds);
  const at = r.quality.time_unverified ? r.received_ms : r.effective_ms;
  for (const g of ['1m', '1h'] as const) {
    await store.updateStats(r.tank_id, g, bucketKey(at, g), (cur) => {
      const next: StatsBucket = { ...(cur ?? {}) };
      for (const m of METRICS) next[m] = mergeStats(normalizeStats(cur?.[m]), delta[m]!);
      return next;
    });
  }
}
