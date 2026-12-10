// In-memory Store for tests and demo mode. Data is lost on restart; production uses RtdbStore.
import type {
  AlertMetric,
  AlertRecord,
  CalibrationRecord,
  Device,
  Granularity,
  LatestState,
  Member,
  Role,
  StatsBucket,
  StoredReading,
  Tank,
  TankSettings,
  UserProfile,
} from '../domain/types.js';
import type { CreateResult, ReadingPage, ReadingPageQuery, Store } from './store.js';

const clone = <T>(v: T): T => structuredClone(v);

interface Entry { key: string; receivedMs: number; reading: StoredReading }

function cmp(aMs: number, aKey: string, bMs: number, bKey: string): number {
  if (aMs !== bMs) return aMs - bMs;
  return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
}

export class MemoryStore implements Store {
  readonly kind = 'memory' as const;
  private tanks = new Map<string, Tank>();
  private devices = new Map<string, Device>();
  private users = new Map<string, UserProfile>();
  private roles = new Map<string, Map<string, Role>>(); // tank -> uid -> role
  private readingIndex = new Map<string, Map<string, Entry>>(); // tank -> key -> entry
  private readingOrder = new Map<string, Entry[]>(); // tank -> sorted entries
  private latest = new Map<string, LatestState>();
  private stats = new Map<string, Map<string, StatsBucket>>(); // `${tank}/${g}` -> key -> bucket
  private settings = new Map<string, TankSettings>();
  private activeAlerts = new Map<string, string>(); // `${tank}/${metric}` -> alertId
  private alerts = new Map<string, Map<string, AlertRecord>>();
  private calibrations = new Map<string, CalibrationRecord[]>();
  private emailLog = new Map<string, number>();
  /** Counts record reads, so tests can check that ingest reads a constant amount (WEB-NFR-01). */
  readCount = 0;

  async getTank(tankId: string) { this.readCount++; return clone(this.tanks.get(tankId) ?? null); }
  async putTank(tank: Tank) { this.tanks.set(tank.tank_id, clone(tank)); }
  async listTankIds() { return [...this.tanks.keys()].sort(); }
  async getDevice(id: string) { this.readCount++; return clone(this.devices.get(id) ?? null); }
  async putDevice(d: Device) { this.devices.set(d.device_id, clone(d)); }
  async getUser(uid: string) { this.readCount++; return clone(this.users.get(uid) ?? null); }
  async putUser(u: UserProfile) { this.users.set(u.uid, clone(u)); }
  async findUserByEmail(email: string) {
    const e = email.toLowerCase();
    for (const u of this.users.values()) if (u.email?.toLowerCase() === e) return clone(u);
    return null;
  }
  async getRole(tankId: string, uid: string) { this.readCount++; return this.roles.get(tankId)?.get(uid) ?? null; }
  async setRole(tankId: string, uid: string, role: Role | null) {
    let m = this.roles.get(tankId);
    if (!m) this.roles.set(tankId, (m = new Map()));
    if (role) m.set(uid, role);
    else m.delete(uid);
  }
  async listMembers(tankId: string): Promise<Member[]> {
    const m = this.roles.get(tankId) ?? new Map<string, Role>();
    return [...m.entries()]
      .map(([uid, role]) => ({ uid, role, email: this.users.get(uid)?.email ?? null }))
      .sort((a, b) => a.uid.localeCompare(b.uid));
  }
  async listTanksForUser(uid: string) {
    const out: Array<{ tank_id: string; role: Role }> = [];
    for (const [tank_id, m] of this.roles) {
      const role = m.get(uid);
      if (role) out.push({ tank_id, role });
    }
    return out.sort((a, b) => a.tank_id.localeCompare(b.tank_id));
  }

  async createReading(tankId: string, key: string, reading: StoredReading): Promise<CreateResult> {
    this.readCount++;
    let idx = this.readingIndex.get(tankId);
    let order = this.readingOrder.get(tankId);
    if (!idx || !order) {
      idx = new Map();
      order = [];
      this.readingIndex.set(tankId, idx);
      this.readingOrder.set(tankId, order);
    }
    const existing = idx.get(key);
    if (existing) return { created: false, existing: clone(existing.reading) };
    const entry: Entry = { key, receivedMs: reading.received_ms, reading: clone(reading) };
    idx.set(key, entry);
    // Binary insert keeps (received_ms, key) order.
    let lo = 0;
    let hi = order.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const e = order[mid]!;
      if (cmp(e.receivedMs, e.key, entry.receivedMs, entry.key) < 0) lo = mid + 1;
      else hi = mid;
    }
    order.splice(lo, 0, entry);
    return { created: true };
  }

  async listReadings(tankId: string, q: ReadingPageQuery): Promise<ReadingPage> {
    const order = this.readingOrder.get(tankId) ?? [];
    const items: ReadingPage['items'] = [];
    let more = false;
    for (const e of order) {
      if (e.receivedMs < q.fromMs) continue;
      if (e.receivedMs > q.toMs) break;
      if (q.after && cmp(e.receivedMs, e.key, q.after.receivedMs, q.after.key) <= 0) continue;
      if (items.length === q.limit) { more = true; break; }
      items.push({ key: e.key, reading: clone(e.reading) });
    }
    return { items, more };
  }

  async deleteReadingsBefore(tankId: string, cutoffMs: number, limit: number) {
    const order = this.readingOrder.get(tankId) ?? [];
    const idx = this.readingIndex.get(tankId);
    let n = 0;
    while (n < limit && order.length > 0 && order[0]!.receivedMs < cutoffMs) {
      const e = order.shift()!;
      idx?.delete(e.key);
      n++;
    }
    return n;
  }

  async getLatest(tankId: string) { this.readCount++; return clone(this.latest.get(tankId) ?? null); }
  async updateLatest(tankId: string, fn: (cur: LatestState | null) => LatestState | null) {
    this.readCount++;
    const next = fn(clone(this.latest.get(tankId) ?? null));
    if (next) this.latest.set(tankId, clone(next));
    return clone(next);
  }

  async updateStats(tankId: string, g: Granularity, key: string, fn: (cur: StatsBucket | null) => StatsBucket) {
    this.readCount++;
    const k = `${tankId}/${g}`;
    let m = this.stats.get(k);
    if (!m) this.stats.set(k, (m = new Map()));
    m.set(key, clone(fn(clone(m.get(key) ?? null))));
  }
  async listStats(tankId: string, g: Granularity, fromKey: string, toKey: string) {
    const m = this.stats.get(`${tankId}/${g}`) ?? new Map<string, StatsBucket>();
    return [...m.entries()]
      .filter(([k]) => k >= fromKey && k <= toKey)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, bucket]) => ({ key, bucket: clone(bucket) }));
  }

  async getSettings(tankId: string) { this.readCount++; return clone(this.settings.get(tankId) ?? null); }
  async putSettings(tankId: string, s: TankSettings) { this.settings.set(tankId, clone(s)); }

  async getActiveAlertId(tankId: string, metric: AlertMetric) {
    this.readCount++;
    return this.activeAlerts.get(`${tankId}/${metric}`) ?? null;
  }
  async claimActiveAlert(tankId: string, metric: AlertMetric, alertId: string) {
    const k = `${tankId}/${metric}`;
    if (this.activeAlerts.has(k)) return false;
    this.activeAlerts.set(k, alertId);
    return true;
  }
  async releaseActiveAlert(tankId: string, metric: AlertMetric, alertId: string) {
    const k = `${tankId}/${metric}`;
    if (this.activeAlerts.get(k) === alertId) this.activeAlerts.delete(k);
  }
  async getAlert(tankId: string, alertId: string) {
    this.readCount++;
    return clone(this.alerts.get(tankId)?.get(alertId) ?? null);
  }
  async putAlert(a: AlertRecord) {
    let m = this.alerts.get(a.tank_id);
    if (!m) this.alerts.set(a.tank_id, (m = new Map()));
    m.set(a.alert_id, clone(a));
  }
  async listAlerts(tankId: string, limit: number) {
    const all = [...(this.alerts.get(tankId)?.values() ?? [])];
    all.sort((a, b) => (a.opened_at < b.opened_at ? 1 : a.opened_at > b.opened_at ? -1 : 0));
    return clone(all.slice(0, limit));
  }

  async putCalibration(c: CalibrationRecord) {
    const list = this.calibrations.get(c.tank_id) ?? [];
    list.push(clone(c));
    list.sort((a, b) => (a.recorded_at < b.recorded_at ? -1 : a.recorded_at > b.recorded_at ? 1 : 0));
    this.calibrations.set(c.tank_id, list);
  }
  async listCalibrations(tankId: string, limit: number) {
    return clone((this.calibrations.get(tankId) ?? []).slice().reverse().slice(0, limit));
  }
  async getLatestCalibration(tankId: string) {
    this.readCount++;
    const list = this.calibrations.get(tankId) ?? [];
    return clone(list[list.length - 1] ?? null);
  }

  async tryClaimEmail(tankId: string, alertId: string, severity: string, nowMs: number, windowMs: number) {
    const k = `${tankId}/${alertId}/${severity}`;
    const last = this.emailLog.get(k);
    if (last !== undefined && nowMs - last < windowMs) return false;
    this.emailLog.set(k, nowMs);
    return true;
  }

  async ping() { return true; }
}
