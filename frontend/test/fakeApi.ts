import { vi } from 'vitest';
import type { Alert, Api, Latest, MetricView, Settings } from '../src/lib/api';

export const NOW = '2026-12-12T03:00:00.000Z';

export function metric(over: Partial<MetricView> = {}): MetricView {
  return {
    value: 26.1, unit: 'C', status: 'ok', error_code: null, is_stale: false, state: 'ok',
    measured_at: NOW, received_at: NOW, time_unverified: false, age_s: 5, last_valid: null, ...over,
  };
}

export function latest(over: Partial<Latest> = {}): Latest {
  return {
    tank_id: 'tank-01', device_id: 'dev-01', device_online: true, last_seen_at: NOW, server_time: NOW,
    temperature: metric(),
    ph: metric({ value: 7.02, unit: 'pH', calibrated: true }),
    ...over,
  };
}

export const SETTINGS: Settings = {
  tank_id: 'tank-01',
  thresholds: { temperature: { min: 24, max: 28 }, ph: { min: 6.5, max: 7.5 } },
  alert_emails: [], is_default: true, updated_at: null, updated_by: null,
};

export function alert(over: Partial<Alert> = {}): Alert {
  return {
    alert_id: 'a1', type: 'threshold', metric: 'temperature', severity: 'critical', status: 'active',
    opened_at: NOW, updated_at: NOW, resolved_at: null, open_value: 30.4, peak_value: 30.6, last_value: 30.5,
    range: { min: 24, max: 28 }, reading_count: 3, ...over,
  };
}

const emptySummary = { valid_count: 0, error_count: 0, missing_count: 0, excluded_count: 0, unverified_time_count: 0, backfilled_count: 0, out_of_range_count: 0, avg: null, min: null, max: null };

/** An Api whose every method is a vi.fn with sensible defaults; override per test. */
export function fakeApi(role: 'admin' | 'viewer' | 'analyst' = 'admin', over: Partial<Record<keyof Api, unknown>> = {}) {
  const api = {
    me: vi.fn(async () => ({ uid: 'u1', email: 'u1@example.com', tanks: [{ tank_id: 'tank-01', name: 'Bể thử', role }] })),
    latest: vi.fn(async () => latest()),
    stats: vi.fn(async () => ({ bucket: '1m', bucket_seconds: 60, from: NOW, to: NOW, items: [] })),
    summary: vi.fn(async () => ({
      temperature: { ...emptySummary, time_out_of_range_s: 0, out_of_range_ratio: null },
      ph: { ...emptySummary, time_out_of_range_s: 0, out_of_range_ratio: null },
    })),
    alerts: vi.fn(async () => ({ items: [] as Alert[], active_count: 0 })),
    settings: vi.fn(async () => SETTINGS),
    saveSettings: vi.fn(async (_t: string, b: { thresholds: Settings['thresholds'] }) => ({ ...SETTINGS, ...b, is_default: false })),
    calibrations: vi.fn(async () => ({ items: [], tolerance: 0.1 })),
    addCalibration: vi.fn(),
    members: vi.fn(async () => ({ items: [{ uid: 'u1', role: 'admin', email: 'u1@example.com' }] })),
    putMember: vi.fn(),
    removeMember: vi.fn(),
    download: vi.fn(async () => 'export.csv'),
    ...over,
  };
  return api as unknown as Api & Record<keyof Api, ReturnType<typeof vi.fn>>;
}
