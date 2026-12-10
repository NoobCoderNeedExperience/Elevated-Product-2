// Demo data for `npm run demo`: one tank, three users, 7 days of readings through the real
// ingest path (so statistics and alerts are real), and a simulated device sending live data.
// Demo mode uses an in-memory store and dev sign-in only; it never touches Firebase.
import { randomBytes } from 'node:crypto';
import { hashToken } from '../auth/tokens.js';
import { iso } from '../domain/time.js';
import type { Store } from '../store/store.js';
import type { AlertService } from '../services/alerts.js';
import { IngestService } from '../services/ingest.js';

export const DEMO = {
  tankId: 'tank-01',
  tankName: 'Bể cá phòng khách',
  deviceId: 'dev-01',
  /** Public demo value: it only works against the in-memory demo server. */
  deviceToken: 'demo-device-token',
  users: [
    { uid: 'demo-admin', email: 'admin@demo.local', role: 'admin' as const },
    { uid: 'demo-viewer', email: 'viewer@demo.local', role: 'viewer' as const },
    { uid: 'demo-analyst', email: 'analyst@demo.local', role: 'analyst' as const },
  ],
  calibrationId: 'ph-cal-20261208-1',
};

export interface DemoInfo { tankId: string; deviceId: string; token: string }

/** Smooth daily cycle plus small noise. */
function tempAt(ms: number): number {
  const hour = ((ms / 3_600_000) + 7) % 24; // local time
  return 26 + 0.8 * Math.sin(((hour - 9) / 24) * 2 * Math.PI) + (Math.random() - 0.5) * 0.1;
}
function phAt(ms: number): number {
  const hour = ((ms / 3_600_000) + 7) % 24;
  return 7.05 + 0.12 * Math.sin(((hour - 14) / 24) * 2 * Math.PI) + (Math.random() - 0.5) * 0.02;
}

function body(seq: string, uptime: number, measuredMs: number | null, temp: number | null, ph: number | null) {
  return {
    schema_version: 1,
    message_id: `${DEMO.deviceId}-${seq}`,
    device_id: DEMO.deviceId,
    tank_id: DEMO.tankId,
    uptime_ms: uptime,
    measured_at: measuredMs === null ? null : iso(Math.floor(measuredMs / 1000) * 1000),
    temperature:
      temp === null
        ? { value: null, unit: 'degC', status: 'error', error_code: 'SENSOR_DISCONNECTED' }
        : { value: Math.round(temp * 100) / 100, unit: 'degC', status: 'ok', error_code: null },
    ph:
      ph === null
        ? { value: null, unit: 'pH', status: 'error', error_code: 'UNSTABLE_SIGNAL', calibration_id: DEMO.calibrationId }
        : { value: Math.round(ph * 1000) / 1000, unit: 'pH', status: 'ok', error_code: null, calibration_id: DEMO.calibrationId },
  };
}

export async function seedDemo(store: Store, _ingest: IngestService, alerts: AlertService, nowMs = Date.now()): Promise<DemoInfo> {
  await store.putTank({ tank_id: DEMO.tankId, name: DEMO.tankName, created_at: iso(nowMs - 8 * 86_400_000) });
  await store.putDevice({
    device_id: DEMO.deviceId,
    tank_id: DEMO.tankId,
    token_sha256: hashToken(DEMO.deviceToken),
    created_at: iso(nowMs - 8 * 86_400_000),
  });
  for (const u of DEMO.users) {
    await store.putUser({ uid: u.uid, email: u.email });
    await store.setRole(DEMO.tankId, u.uid, u.role);
  }
  await store.putCalibration({
    calibration_id: 'cal-demo-1',
    tank_id: DEMO.tankId,
    buffer_ph: 6.86,
    measured_ph: 6.9,
    deviation: 0.04,
    result: 'within_tolerance',
    device_calibration_id: DEMO.calibrationId,
    note: 'Hiệu chuẩn 3 điểm trước khi thả cá',
    recorded_at: iso(nowMs - 2 * 86_400_000),
    recorded_by: 'demo-admin',
  });

  let clockMs = 0;
  const seeder = new IngestService(store, alerts, () => clockMs);
  const auth = `Bearer ${DEMO.deviceToken}`;
  const step = 15_000;
  const start = Math.floor((nowMs - 7 * 86_400_000) / step) * step;
  const end = Math.floor(nowMs / step) * step - step;
  // Events: a heater fault two days ago, a pH probe problem yesterday, a Wi-Fi outage this morning.
  const heaterFrom = end - 2 * 86_400_000 - 3 * 3_600_000;
  const heaterTo = heaterFrom + 50 * 60_000;
  const phErrFrom = end - 86_400_000 - 5 * 3_600_000;
  const phErrTo = phErrFrom + 10 * 60_000;
  const outageFrom = end - 4 * 3_600_000;
  const outageTo = outageFrom + 3 * 60_000;
  const held: Array<ReturnType<typeof body>> = [];
  let seq = 0;

  for (let t = start; t <= end; t += step) {
    seq++;
    let temp: number | null = tempAt(t);
    let ph: number | null = phAt(t);
    if (t >= heaterFrom && t < heaterTo) {
      const k = (t - heaterFrom) / (heaterTo - heaterFrom);
      temp = 26.3 + 4.4 * Math.sin(k * Math.PI); // peaks near 30.7 °C
    }
    if (t >= phErrFrom && t < phErrTo) ph = null;
    const b = body(`seed-${seq}`, seq * step, t, temp, ph);
    if (t >= outageFrom && t < outageTo) {
      held.push(b); // the device keeps these and sends them when Wi-Fi returns
      clockMs = t;
      await alerts.checkOffline(DEMO.tankId, (await store.getLatest(DEMO.tankId))?.last_seen_ms ?? null, t + 50_000);
      continue;
    }
    clockMs = t + 900;
    if (held.length) {
      for (const h of held) await seeder.ingest(DEMO.deviceId, auth, h);
      held.length = 0;
    }
    await seeder.ingest(DEMO.deviceId, auth, b);
  }
  return { tankId: DEMO.tankId, deviceId: DEMO.deviceId, token: DEMO.deviceToken };
}

export function startDemoDevice(ingest: IngestService, info: DemoInfo) {
  const boot = randomBytes(3).toString('hex');
  let seq = 0;
  const tick = () => {
    seq++;
    const now = Date.now();
    void ingest
      .ingest(info.deviceId, `Bearer ${info.token}`, body(`${boot}-${seq}`, seq * 15_000, now, tempAt(now), phAt(now)))
      .catch((e) => console.error(`[demo] simulated reading failed: ${(e as Error).message}`));
  };
  tick();
  const h = setInterval(tick, 15_000);
  h.unref();
  return () => clearInterval(h);
}
