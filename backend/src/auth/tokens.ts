// Device tokens are random secrets that only the device holds; the database keeps SHA-256 (WEB-NFR-03).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function newDeviceToken(): string {
  return randomBytes(32).toString('base64url');
}

export function tokenMatches(token: string, sha256Hex: string): boolean {
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(sha256Hex, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function bearer(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return m ? m[1]! : null;
}
