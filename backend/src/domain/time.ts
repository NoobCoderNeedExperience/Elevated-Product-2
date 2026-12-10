// UTC time helpers. Everything is stored in UTC; the website shows Asia/Ho_Chi_Minh.
import type { Granularity } from './types.js';

export const DISPLAY_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const ISO_UTC = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?Z$/;

/** Parse a strict ISO 8601 UTC time like 2026-12-03T07:00:00Z. Returns ms or null. */
export function parseIsoUtc(s: unknown): number | null {
  if (typeof s !== 'string') return null;
  const m = ISO_UTC.exec(s);
  if (!m) return null;
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) return null;
  // Reject impossible dates that Date.parse rolls over (e.g. Feb 30).
  const d = new Date(ms);
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() + 1 !== Number(m[2]) || d.getUTCDate() !== Number(m[3])) {
    return null;
  }
  return ms;
}

/** Accept ISO times with an offset too (query strings). */
export function parseTimeParam(s: unknown): number | null {
  if (typeof s !== 'string' || s.length === 0 || s.length > 40) return null;
  if (/^\d{13}$/.test(s)) return Number(s);
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}

export function iso(ms: number): string {
  return new Date(ms).toISOString().replace('.000Z', 'Z');
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function bucketStart(ms: number, g: Granularity): number {
  const size = g === '1m' ? 60_000 : 3_600_000;
  return Math.floor(ms / size) * size;
}

export function bucketSizeMs(g: Granularity): number {
  return g === '1m' ? 60_000 : 3_600_000;
}

/** 1m: YYYYMMDDHHmm, 1h: YYYYMMDDHH (sortable as strings). */
export function bucketKey(ms: number, g: Granularity): string {
  const d = new Date(bucketStart(ms, g));
  const base = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}`;
  return g === '1m' ? base + pad(d.getUTCMinutes()) : base;
}

export function bucketKeyToMs(key: string): number {
  const y = Number(key.slice(0, 4));
  const mo = Number(key.slice(4, 6));
  const da = Number(key.slice(6, 8));
  const h = Number(key.slice(8, 10));
  const mi = key.length >= 12 ? Number(key.slice(10, 12)) : 0;
  return Date.UTC(y, mo - 1, da, h, mi);
}

export function formatLocal(ms: number): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: DISPLAY_TIME_ZONE,
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(ms));
}
