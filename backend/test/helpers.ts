import request from 'supertest';
import { createApp } from '../src/app.js';
import { hashToken } from '../src/auth/tokens.js';
import { DevUserAuth } from '../src/auth/users.js';
import { iso } from '../src/domain/time.js';
import { MemoryStore } from '../src/store/memory.js';
import type { Store } from '../src/store/store.js';
import { AlertService } from '../src/services/alerts.js';
import { IngestService } from '../src/services/ingest.js';
import { Mailer, MemoryTransport } from '../src/services/mailer.js';

export const T0 = Date.parse('2026-12-12T00:00:00Z');
export const DEVICE_TOKEN = 'test-device-token-0123456789';

export const users = {
  admin: { uid: 'u-admin', email: 'admin@example.com' },
  viewer: { uid: 'u-viewer', email: 'viewer@example.com' },
  analyst: { uid: 'u-analyst', email: 'analyst@example.com' },
  outsider: { uid: 'u-out', email: 'out@example.com' },
};

export function tokenFor(u: { uid: string; email: string }) {
  return `Bearer dev:${u.uid}:${u.email}`;
}

export async function makeHarness(opts: { mailTimeoutMs?: number; store?: Store } = {}) {
  const store = opts.store ?? new MemoryStore();
  const clock = { now: T0 };
  const transport = new MemoryTransport();
  const mailer = new Mailer(transport, opts.mailTimeoutMs ?? 10_000);
  const alerts = new AlertService({ store, mailer, publicWebUrl: 'https://aquarium.example' });
  const ingest = new IngestService(store, alerts, () => clock.now);
  const app = createApp({ store, userAuth: new DevUserAuth(store), ingest, alerts, clock: () => clock.now, corsOrigins: ['http://localhost:5173'] });

  await store.putTank({ tank_id: 'tank-01', name: 'Bể thử', created_at: iso(T0 - 86_400_000) });
  await store.putTank({ tank_id: 'tank-02', name: 'Bể khác', created_at: iso(T0 - 86_400_000) });
  await store.putDevice({ device_id: 'dev-01', tank_id: 'tank-01', token_sha256: hashToken(DEVICE_TOKEN), created_at: iso(T0) });
  await store.putDevice({ device_id: 'dev-02', tank_id: 'tank-02', token_sha256: hashToken('other-token-abcdef'), created_at: iso(T0) });
  for (const [role, u] of Object.entries(users)) {
    await store.putUser(u);
    if (role !== 'outsider') await store.setRole('tank-01', u.uid, role as 'admin' | 'viewer' | 'analyst');
  }
  await store.setRole('tank-02', users.outsider.uid, 'admin');

  let seq = 0;
  /** Build a Contract 1 reading measured at the current clock. */
  function reading(over: Partial<{ temp: number | null; ph: number | null; measuredMs: number | null; seq: number; tempStatus: string; phStatus: string; phCal: string | null }> = {}) {
    const s = over.seq ?? ++seq;
    const measured = over.measuredMs === undefined ? clock.now - 500 : over.measuredMs;
    const temp = over.temp === undefined ? 26 : over.temp;
    const ph = over.ph === undefined ? 7 : over.ph;
    return {
      schema_version: 1,
      message_id: `dev-01-abc123-${s}`,
      device_id: 'dev-01',
      tank_id: 'tank-01',
      uptime_ms: s * 15000,
      measured_at: measured === null ? null : iso(Math.floor(measured / 1000) * 1000),
      temperature:
        temp === null
          ? { value: null, unit: 'degC', status: over.tempStatus ?? 'error', error_code: (over.tempStatus ?? 'error') === 'error' ? 'SENSOR_DISCONNECTED' : null }
          : { value: temp, unit: 'degC', status: 'ok', error_code: null },
      ph:
        ph === null
          ? { value: null, unit: 'pH', status: over.phStatus ?? 'error', error_code: (over.phStatus ?? 'error') === 'error' ? 'UNSTABLE_SIGNAL' : null, calibration_id: over.phCal ?? 'ph-cal-20261210-1' }
          : { value: ph, unit: 'pH', status: 'ok', error_code: null, calibration_id: over.phCal === undefined ? 'ph-cal-20261210-1' : over.phCal },
    };
  }

  const api = request(app);
  const post = (body: unknown, token = DEVICE_TOKEN, deviceId = 'dev-01') =>
    api.post(`/api/v1/devices/${deviceId}/readings`).set('Authorization', `Bearer ${token}`).send(body as object);
  const get = (path: string, u = users.admin) => api.get(`/api/v1${path}`).set('Authorization', tokenFor(u));
  const put = (path: string, body: unknown, u = users.admin) => api.put(`/api/v1${path}`).set('Authorization', tokenFor(u)).send(body as object);
  const postUser = (path: string, body: unknown, u = users.admin) => api.post(`/api/v1${path}`).set('Authorization', tokenFor(u)).send(body as object);
  const del = (path: string, u = users.admin) => api.delete(`/api/v1${path}`).set('Authorization', tokenFor(u));
  /** Send one reading and move the clock 15 s. */
  async function tick(over: Parameters<typeof reading>[0] = {}) {
    const res = await post(reading(over));
    clock.now += 15_000;
    return res;
  }
  return { store, clock, transport, mailer, alerts, ingest, app, api, reading, post, get, put, postUser, del, tick };
}
