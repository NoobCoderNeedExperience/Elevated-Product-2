import { describe, expect, it } from 'vitest';
import { contentHash, validateReading } from '../src/domain/contract.js';
import { checkRange, isOutside, isSafelyInside, severityFor, DEFAULT_THRESHOLDS } from '../src/domain/rules.js';
import { bucketKey, bucketKeyToMs, parseIsoUtc } from '../src/domain/time.js';
import { csvCell } from '../src/services/views.js';

const good = {
  schema_version: 1,
  message_id: 'dev-01-51a0c3-1',
  device_id: 'dev-01',
  tank_id: 'tank-01',
  uptime_ms: 15000,
  measured_at: '2026-12-12T00:00:15Z',
  temperature: { value: 26.21, unit: 'degC', status: 'ok', error_code: null },
  ph: { value: 7.103, unit: 'pH', status: 'ok', error_code: null, calibration_id: 'ph-cal-default' },
};

describe('Contract 1 validation (WEB-FR-05, SYS-NFR-09)', () => {
  it('accepts the firmware output unchanged', () => {
    expect(validateReading(good).ok).toBe(true);
  });
  it('rejects schema_version 2', () => {
    const r = validateReading({ ...good, schema_version: 2 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.details.schema_version).toBeDefined();
  });
  it('rejects 0 used in place of missing data', () => {
    const r = validateReading({ ...good, ph: { value: 0, unit: 'pH', status: 'error', error_code: 'READ_TIMEOUT', calibration_id: null } });
    expect(r.ok).toBe(false);
  });
  it('rejects an ok value outside the sensor range', () => {
    expect(validateReading({ ...good, temperature: { value: 55, unit: 'degC', status: 'ok', error_code: null } }).ok).toBe(false);
  });
  it('rejects unknown fields, wrong units and bad times', () => {
    expect(validateReading({ ...good, extra: 1 }).ok).toBe(false);
    expect(validateReading({ ...good, temperature: { ...good.temperature, unit: 'C' } }).ok).toBe(false);
    expect(validateReading({ ...good, measured_at: '2026-12-12 00:00:15' }).ok).toBe(false);
    expect(validateReading({ ...good, measured_at: '2026-02-30T00:00:00Z' }).ok).toBe(false);
    expect(validateReading({ ...good, message_id: 'has space' }).ok).toBe(false);
  });
  it('accepts null measured_at and missing sensors', () => {
    const r = validateReading({ ...good, measured_at: null, ph: { value: null, unit: 'pH', status: 'missing', error_code: 'SENSOR_NOT_CONFIGURED', calibration_id: null } });
    expect(r.ok).toBe(true);
  });
  it('hash ignores key order but not values', () => {
    const v = validateReading(good);
    const w = validateReading(JSON.parse(JSON.stringify({ ...good, ph: { calibration_id: 'ph-cal-default', error_code: null, status: 'ok', unit: 'pH', value: 7.103 } })));
    const x = validateReading({ ...good, temperature: { ...good.temperature, value: 26.22 } });
    if (!v.ok || !w.ok || !x.ok) throw new Error('invalid');
    expect(contentHash(v.reading)).toBe(contentHash(w.reading));
    expect(contentHash(v.reading)).not.toBe(contentHash(x.reading));
  });
});

describe('Threshold rules (WEB-FR-18, 19, 22)', () => {
  const t = DEFAULT_THRESHOLDS.temperature;
  const p = DEFAULT_THRESHOLDS.ph;
  it('counts the limits as inside', () => {
    expect(isOutside(28.0, t)).toBe(false);
    expect(isOutside(24.0, t)).toBe(false);
    expect(severityFor('temperature', 28.1, t)).toBe('warning');
  });
  it('is critical at 2 °C or 0.5 pH outside', () => {
    expect(severityFor('temperature', 30.0, t)).toBe('critical');
    expect(severityFor('temperature', 29.9, t)).toBe('warning');
    expect(severityFor('ph', 8.0, p)).toBe('critical');
    expect(severityFor('ph', 6.0, p)).toBe('critical');
    expect(severityFor('ph', 7.9, p)).toBe('warning');
  });
  it('needs 0.2 °C / 0.05 pH margin to close', () => {
    expect(isSafelyInside('temperature', 27.9, t)).toBe(false);
    expect(isSafelyInside('temperature', 27.8, t)).toBe(true);
    expect(isSafelyInside('ph', 7.46, p)).toBe(false);
    expect(isSafelyInside('ph', 7.45, p)).toBe(true);
  });
  it('validates admin ranges (WEB-FR-16)', () => {
    expect(checkRange('temperature', { min: 28, max: 24 }).ok).toBe(false);
    expect(checkRange('temperature', { min: -1, max: 24 }).ok).toBe(false);
    expect(checkRange('ph', { min: 6, max: 14.5 }).ok).toBe(false);
    expect(checkRange('temperature', { min: 22, max: 26 }).ok).toBe(true);
    expect(checkRange('temperature', { min: 25, max: 25.2 }).ok).toBe(false);
  });
});

describe('time and CSV helpers', () => {
  it('builds sortable UTC bucket keys', () => {
    const ms = Date.parse('2026-12-12T07:05:42Z');
    expect(bucketKey(ms, '1m')).toBe('202612120705');
    expect(bucketKey(ms, '1h')).toBe('2026121207');
    expect(bucketKeyToMs('202612120705')).toBe(Date.parse('2026-12-12T07:05:00Z'));
    expect(parseIsoUtc('2026-12-12T07:05:42Z')).toBe(ms);
    expect(parseIsoUtc('2026-12-12T07:05:42+07:00')).toBeNull();
  });
  it('escapes CSV cells and neutralises formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('=cmd()')).toBe("'=cmd()");
    expect(csvCell(-1.5)).toBe('-1.5');
    expect(csvCell(null)).toBe('');
  });
});
