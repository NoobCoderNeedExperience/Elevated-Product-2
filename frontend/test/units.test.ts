import { describe, expect, it } from 'vitest';
import { levelOf } from '../src/components/MetricCard';
import { formatAge, formatDuration, formatValue, movingAverage } from '../src/lib/format';
import { periodFor } from '../src/pages/Analytics';
import { rangeError } from '../src/pages/Settings';
import { withTank } from '../src/components/Layout';

describe('format', () => {
  it('formats values with Vietnamese decimals and units', () => {
    expect(formatValue('temperature', 26.14)).toMatch(/26,1\s?°C/);
    expect(formatValue('ph', 7.026)).toBe('7,03');
    expect(formatValue('ph', null)).toBe('—');
  });
  it('formats ages and durations', () => {
    expect(formatAge(5)).toMatch(/giây/);
    expect(formatAge(125)).toMatch(/phút/);
    expect(formatDuration(3 * 3600 + 120)).toMatch(/3 giờ/);
  });
  it('moving average skips gaps', () => {
    expect(movingAverage([1, 2, 3, null, 5], 3)).toEqual([1, 1.5, 2, 2, 3.333]);
    expect(movingAverage([null, null], 3)).toEqual([null, null]);
  });
});

describe('analytics period (WEB-FR-27, 32)', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  it('day ends now when no end date is given', () => {
    const p = periodFor('day', null, now);
    expect(p.toMs).toBe(now);
    expect(p.toMs - p.fromMs).toBe(86_400_000);
  });
  it('week ending on a past local day ends at 23:59:59.999 Vietnam time', () => {
    const p = periodFor('week', '2026-12-05', now);
    expect(p.to).toBe('2026-12-05T16:59:59.999Z');
    expect(p.toMs - p.fromMs).toBe(7 * 86_400_000);
  });
  it('ignores malformed end dates', () => {
    expect(periodFor('day', 'x', now).toMs).toBe(now);
  });
});

describe('threshold validation (WEB-FR-16)', () => {
  it('accepts sane ranges and rejects bad ones', () => {
    expect(rangeError('temperature', 24, 28)).toBeNull();
    expect(rangeError('temperature', 28, 24)).toMatch(/nhỏ hơn/);
    expect(rangeError('temperature', -1, 28)).toMatch(/0–50/);
    expect(rangeError('ph', 6.5, 15)).toMatch(/0–14/);
    expect(rangeError('ph', NaN, 7)).toBe('Nhập số');
  });
});

describe('links keep the tank', () => {
  it('adds tank and extra params', () => {
    expect(withTank('/alerts', 'tank-01', { status: 'active' })).toBe('/alerts?status=active&tank=tank-01');
    expect(withTank('/', null)).toBe('/');
  });
});

describe('levelOf (status pill on a reading card)', () => {
  const range = { min: 24, max: 28 };
  it('marks values inside the middle of the range as normal', () => {
    expect(levelOf(26, range)).toBe('ok');
  });
  it('marks values within 10% of the range width from a limit as close', () => {
    expect(levelOf(24.3, range)).toBe('near');
    expect(levelOf(27.7, range)).toBe('near');
  });
  it('marks values past a limit as outside', () => {
    expect(levelOf(23.9, range)).toBe('outside');
    expect(levelOf(28.1, range)).toBe('outside');
  });
});
