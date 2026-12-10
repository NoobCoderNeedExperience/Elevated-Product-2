// Storage interface. MemoryStore backs tests and demo mode; RtdbStore backs production on
// Firebase Realtime Database. Every method used while handling one reading touches a fixed
// number of small records, so the data read per reading does not grow with history (WEB-NFR-01).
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

export interface ReadingPageQuery {
  fromMs: number;
  toMs: number;
  limit: number;
  /** Continue after this (received_ms, key). */
  after?: { receivedMs: number; key: string };
}

export interface ReadingPage {
  items: Array<{ key: string; reading: StoredReading }>;
  /** True when more items exist after the last one. */
  more: boolean;
}

export type CreateResult = { created: true } | { created: false; existing: StoredReading };

export interface Store {
  readonly kind: 'memory' | 'rtdb';

  // Tanks, devices, users, membership
  getTank(tankId: string): Promise<Tank | null>;
  putTank(tank: Tank): Promise<void>;
  listTankIds(): Promise<string[]>;
  getDevice(deviceId: string): Promise<Device | null>;
  putDevice(device: Device): Promise<void>;
  getUser(uid: string): Promise<UserProfile | null>;
  putUser(user: UserProfile): Promise<void>;
  findUserByEmail(email: string): Promise<UserProfile | null>;
  getRole(tankId: string, uid: string): Promise<Role | null>;
  setRole(tankId: string, uid: string, role: Role | null): Promise<void>;
  listMembers(tankId: string): Promise<Member[]>;
  listTanksForUser(uid: string): Promise<Array<{ tank_id: string; role: Role }>>;

  // Readings
  /** Store the reading under key unless the key exists; atomic. */
  createReading(tankId: string, key: string, reading: StoredReading): Promise<CreateResult>;
  listReadings(tankId: string, q: ReadingPageQuery): Promise<ReadingPage>;
  /** Delete up to `limit` readings received before cutoff. Returns how many were deleted. */
  deleteReadingsBefore(tankId: string, cutoffMs: number, limit: number): Promise<number>;

  // Latest state
  getLatest(tankId: string): Promise<LatestState | null>;
  updateLatest(tankId: string, fn: (cur: LatestState | null) => LatestState | null): Promise<LatestState | null>;

  // Statistics
  updateStats(tankId: string, g: Granularity, key: string, fn: (cur: StatsBucket | null) => StatsBucket): Promise<void>;
  listStats(tankId: string, g: Granularity, fromKey: string, toKey: string): Promise<Array<{ key: string; bucket: StatsBucket }>>;

  // Settings
  getSettings(tankId: string): Promise<TankSettings | null>;
  putSettings(tankId: string, s: TankSettings): Promise<void>;

  // Alerts
  getActiveAlertId(tankId: string, metric: AlertMetric): Promise<string | null>;
  /** Set the active alert id for (tank, metric) only if none is set; returns false if one exists. */
  claimActiveAlert(tankId: string, metric: AlertMetric, alertId: string): Promise<boolean>;
  releaseActiveAlert(tankId: string, metric: AlertMetric, alertId: string): Promise<void>;
  getAlert(tankId: string, alertId: string): Promise<AlertRecord | null>;
  putAlert(alert: AlertRecord): Promise<void>;
  listAlerts(tankId: string, limit: number): Promise<AlertRecord[]>;

  // Calibrations
  putCalibration(c: CalibrationRecord): Promise<void>;
  listCalibrations(tankId: string, limit: number): Promise<CalibrationRecord[]>;
  getLatestCalibration(tankId: string): Promise<CalibrationRecord | null>;

  // E-mail throttle (WEB-FR-26): returns true and records the time if no e-mail was sent
  // for this alert and severity within windowMs.
  tryClaimEmail(tankId: string, alertId: string, severity: string, nowMs: number, windowMs: number): Promise<boolean>;

  /** Cheap connectivity check for /health. */
  ping(): Promise<boolean>;
}

export function readingKey(deviceId: string, messageId: string): string {
  return `${deviceId}~${messageId}`;
}
