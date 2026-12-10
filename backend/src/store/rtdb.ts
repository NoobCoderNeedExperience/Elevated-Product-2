// Firebase Realtime Database store. Only the backend (Admin SDK) writes; database rules block
// every client write (WEB-NFR-04). RTDB drops null fields, so records are normalized on read.
import type { Database, Reference } from 'firebase-admin/database';
import type {
  AlertMetric,
  AlertRecord,
  CalibrationRecord,
  Device,
  Granularity,
  LatestMetric,
  LatestState,
  Member,
  MetricField,
  Role,
  StatsBucket,
  StoredReading,
  Tank,
  TankSettings,
  UserProfile,
} from '../domain/types.js';
import { ROLES } from '../domain/types.js';
import { normalizeStats } from '../domain/rules.js';
import type { CreateResult, ReadingPage, ReadingPageQuery, Store } from './store.js';

type Raw = Record<string, any>;

function field(raw: Raw | undefined, unit: 'degC' | 'pH', withCal: boolean): MetricField {
  const f: MetricField = {
    value: typeof raw?.value === 'number' ? raw.value : null,
    unit,
    status: raw?.status ?? 'missing',
    error_code: raw?.error_code ?? null,
  };
  if (withCal) f.calibration_id = raw?.calibration_id ?? null;
  return f;
}

export function normalizeReading(raw: Raw): StoredReading {
  return {
    schema_version: 1,
    message_id: raw.message_id,
    device_id: raw.device_id,
    tank_id: raw.tank_id,
    uptime_ms: raw.uptime_ms,
    measured_at: raw.measured_at ?? null,
    temperature: field(raw.temperature, 'degC', false),
    ph: field(raw.ph, 'pH', true),
    received_at: raw.received_at,
    received_ms: raw.received_ms,
    effective_ms: raw.effective_ms,
    quality: {
      time_unverified: !!raw.quality?.time_unverified,
      backfilled: !!raw.quality?.backfilled,
      ph_calibrated: !!raw.quality?.ph_calibrated,
    },
    content_hash: raw.content_hash,
  };
}

function normalizeLatestMetric(raw: Raw | undefined): LatestMetric | null {
  if (!raw) return null;
  return {
    value: typeof raw.value === 'number' ? raw.value : null,
    status: raw.status ?? 'missing',
    error_code: raw.error_code ?? null,
    measured_at: raw.measured_at ?? null,
    received_at: raw.received_at,
    effective_ms: raw.effective_ms,
    time_unverified: !!raw.time_unverified,
    ...(raw.calibrated !== undefined ? { calibrated: !!raw.calibrated } : {}),
    ...(raw.calibration_id !== undefined ? { calibration_id: raw.calibration_id ?? null } : {}),
    last_valid: raw.last_valid
      ? {
          value: raw.last_valid.value,
          measured_at: raw.last_valid.measured_at ?? null,
          received_at: raw.last_valid.received_at,
          effective_ms: raw.last_valid.effective_ms,
          time_unverified: !!raw.last_valid.time_unverified,
          ...(raw.last_valid.calibrated !== undefined ? { calibrated: !!raw.last_valid.calibrated } : {}),
        }
      : null,
  };
}

export function normalizeLatest(raw: Raw | null): LatestState | null {
  if (!raw) return null;
  return {
    tank_id: raw.tank_id,
    device_id: raw.device_id,
    last_seen_ms: raw.last_seen_ms,
    last_seen_at: raw.last_seen_at,
    temperature: normalizeLatestMetric(raw.temperature),
    ph: normalizeLatestMetric(raw.ph),
  };
}

function normalizeAlert(raw: Raw): AlertRecord {
  return {
    alert_id: raw.alert_id,
    tank_id: raw.tank_id,
    type: raw.type,
    metric: raw.metric,
    severity: raw.severity,
    status: raw.status,
    opened_at: raw.opened_at,
    updated_at: raw.updated_at,
    resolved_at: raw.resolved_at ?? null,
    open_value: raw.open_value ?? null,
    peak_value: raw.peak_value ?? null,
    last_value: raw.last_value ?? null,
    range: raw.range ?? null,
    reading_count: raw.reading_count ?? 0,
  };
}

function normalizeCalibration(raw: Raw): CalibrationRecord {
  return {
    calibration_id: raw.calibration_id,
    tank_id: raw.tank_id,
    buffer_ph: raw.buffer_ph,
    measured_ph: raw.measured_ph,
    deviation: raw.deviation,
    result: raw.result,
    device_calibration_id: raw.device_calibration_id ?? null,
    note: raw.note ?? null,
    recorded_at: raw.recorded_at,
    recorded_by: raw.recorded_by,
  };
}

function normalizeBucket(raw: Raw | null): StatsBucket | null {
  if (!raw) return null;
  const b: StatsBucket = {};
  if (raw.temperature) b.temperature = normalizeStats(raw.temperature);
  if (raw.ph) b.ph = normalizeStats(raw.ph);
  return b;
}

/** JSON round trip removes undefined values, which RTDB refuses. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export class RtdbStore implements Store {
  readonly kind = 'rtdb' as const;
  constructor(private db: Database) {}

  private ref(path: string): Reference {
    return this.db.ref(path);
  }

  private async val<T = Raw>(path: string): Promise<T | null> {
    const snap = await this.ref(path).get();
    return snap.exists() ? (snap.val() as T) : null;
  }

  async getTank(tankId: string) { return this.val<Tank>(`tanks/${tankId}`); }
  async putTank(tank: Tank) { await this.ref(`tanks/${tank.tank_id}`).set(plain(tank)); }
  async listTankIds() {
    const v = await this.val<Raw>('tanks');
    return v ? Object.keys(v).sort() : [];
  }
  async getDevice(id: string) { return this.val<Device>(`devices/${id}`); }
  async putDevice(d: Device) { await this.ref(`devices/${d.device_id}`).set(plain(d)); }
  async getUser(uid: string) {
    const v = await this.val<Raw>(`users/${uid}`);
    return v ? { uid, email: v.email ?? null, display_name: v.display_name ?? null } : null;
  }
  async putUser(u: UserProfile) {
    await this.ref(`users/${u.uid}`).set(plain({ ...u, email: u.email?.toLowerCase() ?? null }));
  }
  async findUserByEmail(email: string) {
    const snap = await this.ref('users').orderByChild('email').equalTo(email.toLowerCase()).limitToFirst(1).get();
    if (!snap.exists()) return null;
    const [uid, v] = Object.entries(snap.val() as Raw)[0]!;
    return { uid, email: v.email ?? null, display_name: v.display_name ?? null };
  }
  async getRole(tankId: string, uid: string) {
    const v = await this.val<string>(`tank_members/${tankId}/${uid}`);
    return v && (ROLES as readonly string[]).includes(v) ? (v as Role) : null;
  }
  async setRole(tankId: string, uid: string, role: Role | null) {
    await this.db.ref().update({
      [`tank_members/${tankId}/${uid}`]: role,
      [`user_tanks/${uid}/${tankId}`]: role,
    });
  }
  async listMembers(tankId: string): Promise<Member[]> {
    const v = (await this.val<Record<string, Role>>(`tank_members/${tankId}`)) ?? {};
    const out: Member[] = [];
    for (const [uid, role] of Object.entries(v)) {
      const u = await this.getUser(uid);
      out.push({ uid, role, email: u?.email ?? null });
    }
    return out.sort((a, b) => a.uid.localeCompare(b.uid));
  }
  async listTanksForUser(uid: string) {
    const v = (await this.val<Record<string, Role>>(`user_tanks/${uid}`)) ?? {};
    return Object.entries(v)
      .map(([tank_id, role]) => ({ tank_id, role }))
      .sort((a, b) => a.tank_id.localeCompare(b.tank_id));
  }

  async createReading(tankId: string, key: string, reading: StoredReading): Promise<CreateResult> {
    const value = plain(reading);
    const res = await this.ref(`readings/${tankId}/${key}`).transaction(
      (cur) => (cur === null ? value : undefined),
      undefined,
      false,
    );
    if (res.committed) return { created: true };
    return { created: false, existing: normalizeReading(res.snapshot.val()) };
  }

  async listReadings(tankId: string, q: ReadingPageQuery): Promise<ReadingPage> {
    let query = this.ref(`readings/${tankId}`).orderByChild('received_ms');
    query = q.after ? query.startAfter(q.after.receivedMs, q.after.key) : query.startAt(q.fromMs);
    query = query.endAt(q.toMs).limitToFirst(q.limit + 1);
    const snap = await query.get();
    const items: ReadingPage['items'] = [];
    snap.forEach((child) => {
      items.push({ key: child.key!, reading: normalizeReading(child.val()) });
      return false;
    });
    // When paging, startAfter ignores fromMs; the first page already enforced it.
    const filtered = items.filter((i) => i.reading.received_ms >= q.fromMs);
    const more = filtered.length > q.limit;
    return { items: filtered.slice(0, q.limit), more };
  }

  async deleteReadingsBefore(tankId: string, cutoffMs: number, limit: number) {
    const snap = await this.ref(`readings/${tankId}`)
      .orderByChild('received_ms')
      .endAt(cutoffMs - 1)
      .limitToFirst(limit)
      .get();
    if (!snap.exists()) return 0;
    const updates: Raw = {};
    snap.forEach((c) => {
      updates[`readings/${tankId}/${c.key}`] = null;
      return false;
    });
    await this.db.ref().update(updates);
    return Object.keys(updates).length;
  }

  async getLatest(tankId: string) { return normalizeLatest(await this.val(`latest/${tankId}`)); }
  async updateLatest(tankId: string, fn: (cur: LatestState | null) => LatestState | null) {
    const res = await this.ref(`latest/${tankId}`).transaction(
      (cur) => {
        const next = fn(normalizeLatest(cur));
        return next ? plain(next) : undefined;
      },
      undefined,
      false,
    );
    return normalizeLatest(res.snapshot.val());
  }

  private statsPath(tankId: string, g: Granularity) {
    return `stats_${g}/${tankId}`;
  }
  async updateStats(tankId: string, g: Granularity, key: string, fn: (cur: StatsBucket | null) => StatsBucket) {
    await this.ref(`${this.statsPath(tankId, g)}/${key}`).transaction(
      (cur) => plain(fn(normalizeBucket(cur))),
      undefined,
      false,
    );
  }
  async listStats(tankId: string, g: Granularity, fromKey: string, toKey: string) {
    const snap = await this.ref(this.statsPath(tankId, g)).orderByKey().startAt(fromKey).endAt(toKey).get();
    const out: Array<{ key: string; bucket: StatsBucket }> = [];
    snap.forEach((c) => {
      out.push({ key: c.key!, bucket: normalizeBucket(c.val()) ?? {} });
      return false;
    });
    return out;
  }

  async getSettings(tankId: string) {
    const v = await this.val<Raw>(`settings/${tankId}`);
    if (!v) return null;
    return {
      thresholds: v.thresholds,
      alert_emails: Array.isArray(v.alert_emails) ? v.alert_emails : [],
      updated_at: v.updated_at ?? null,
      updated_by: v.updated_by ?? null,
    } as TankSettings;
  }
  async putSettings(tankId: string, s: TankSettings) { await this.ref(`settings/${tankId}`).set(plain(s)); }

  async getActiveAlertId(tankId: string, metric: AlertMetric) { return this.val<string>(`active_alerts/${tankId}/${metric}`); }
  async claimActiveAlert(tankId: string, metric: AlertMetric, alertId: string) {
    const res = await this.ref(`active_alerts/${tankId}/${metric}`).transaction(
      (cur) => (cur === null ? alertId : undefined),
      undefined,
      false,
    );
    return res.committed;
  }
  async releaseActiveAlert(tankId: string, metric: AlertMetric, alertId: string) {
    await this.ref(`active_alerts/${tankId}/${metric}`).transaction(
      (cur) => (cur === alertId ? null : undefined),
      undefined,
      false,
    );
  }
  async getAlert(tankId: string, alertId: string) {
    const v = await this.val(`alerts/${tankId}/${alertId}`);
    return v ? normalizeAlert(v) : null;
  }
  async putAlert(a: AlertRecord) { await this.ref(`alerts/${a.tank_id}/${a.alert_id}`).set(plain(a)); }
  async listAlerts(tankId: string, limit: number) {
    const snap = await this.ref(`alerts/${tankId}`).orderByChild('opened_at').limitToLast(limit).get();
    const out: AlertRecord[] = [];
    snap.forEach((c) => {
      out.push(normalizeAlert(c.val()));
      return false;
    });
    return out.reverse();
  }

  async putCalibration(c: CalibrationRecord) {
    await this.ref(`calibrations/${c.tank_id}/${c.calibration_id}`).set(plain(c));
  }
  async listCalibrations(tankId: string, limit: number) {
    const snap = await this.ref(`calibrations/${tankId}`).orderByChild('recorded_at').limitToLast(limit).get();
    const out: CalibrationRecord[] = [];
    snap.forEach((c) => {
      out.push(normalizeCalibration(c.val()));
      return false;
    });
    return out.reverse();
  }
  async getLatestCalibration(tankId: string) {
    const list = await this.listCalibrations(tankId, 1);
    return list[0] ?? null;
  }

  async tryClaimEmail(tankId: string, alertId: string, severity: string, nowMs: number, windowMs: number) {
    const res = await this.ref(`email_log/${tankId}/${alertId}/${severity}`).transaction(
      (cur) => (typeof cur === 'number' && nowMs - cur < windowMs ? undefined : nowMs),
      undefined,
      false,
    );
    return res.committed;
  }

  async ping() {
    const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000).unref());
    const probe = this.ref('tanks').limitToFirst(1).get().then(() => true, () => false);
    return Promise.race([probe, timeout]);
  }
}
