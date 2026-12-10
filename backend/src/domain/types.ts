// Shared types for the Elevated Smart Aquarium backend.
// Field names follow docs/contracts.md (Contract 1, 3 and 4).

export type Metric = 'temperature' | 'ph';
export const METRICS: readonly Metric[] = ['temperature', 'ph'] as const;

export type Role = 'admin' | 'viewer' | 'analyst';
export const ROLES: readonly Role[] = ['admin', 'viewer', 'analyst'] as const;

export type SensorStatus = 'ok' | 'error' | 'missing';

/** One sensor inside a Contract 1 reading. */
export interface MetricField {
  value: number | null;
  unit: 'degC' | 'pH';
  status: SensorStatus;
  error_code: string | null;
  /** Only on ph. */
  calibration_id?: string | null;
}

/** Contract 1 body, exactly as the device sends it. */
export interface ReadingInput {
  schema_version: 1;
  message_id: string;
  device_id: string;
  tank_id: string;
  uptime_ms: number;
  measured_at: string | null;
  temperature: MetricField;
  ph: MetricField;
}

/** Quality flags the backend adds. The measured values are never changed (WEB-FR-09). */
export interface ReadingQuality {
  /** measured_at was null, so the time shown is the receive time (estimate). */
  time_unverified: boolean;
  /** Sent late after an outage: stored, but never treated as the current value. */
  backfilled: boolean;
  /** pH value usable for alerts and statistics (WEB-FR-29). False when not ok. */
  ph_calibrated: boolean;
}

export interface StoredReading extends ReadingInput {
  received_at: string;
  /** received_at in epoch ms, used for ordering and range queries. */
  received_ms: number;
  /** measured_at in ms when known, else received_ms. */
  effective_ms: number;
  quality: ReadingQuality;
  /** SHA-256 of the canonical Contract 1 body, to tell identical resends from conflicts. */
  content_hash: string;
}

export interface Range { min: number; max: number }
export interface Thresholds { temperature: Range; ph: Range }

export interface TankSettings {
  thresholds: Thresholds;
  /** E-mail recipients for alerts. Empty means the tank admins' e-mails. */
  alert_emails: string[];
  updated_at: string | null;
  updated_by: string | null;
}

export interface Tank {
  tank_id: string;
  name: string;
  created_at: string;
}

export interface Device {
  device_id: string;
  tank_id: string;
  /** SHA-256 hex of the device token (WEB-NFR-03). The token itself is never stored. */
  token_sha256: string;
  created_at: string;
  disabled?: boolean;
}

export interface UserProfile {
  uid: string;
  email: string | null;
  display_name?: string | null;
}

export interface Member { uid: string; role: Role; email: string | null }

/** Latest state of one metric, kept small so a new reading reads a constant amount of data (WEB-NFR-01). */
export interface LatestMetric {
  /** Last received sample (any status) from a non-backfilled reading. */
  value: number | null;
  status: SensorStatus;
  error_code: string | null;
  measured_at: string | null;
  received_at: string;
  effective_ms: number;
  time_unverified: boolean;
  calibrated?: boolean;
  calibration_id?: string | null;
  /** Last valid sample, used to decide stale and to keep showing the old value with a label. */
  last_valid: null | {
    value: number;
    measured_at: string | null;
    received_at: string;
    effective_ms: number;
    time_unverified: boolean;
    calibrated?: boolean;
  };
}

export interface LatestState {
  tank_id: string;
  device_id: string;
  /** Time of the last telemetry of any kind, including backfilled (WEB-FR-10). */
  last_seen_ms: number;
  last_seen_at: string;
  temperature: LatestMetric | null;
  ph: LatestMetric | null;
}

export type AlertType = 'threshold' | 'device_offline';
export type AlertMetric = Metric | 'device';
export type Severity = 'warning' | 'critical';
export type AlertStatus = 'active' | 'resolved';

export interface AlertRecord {
  alert_id: string;
  tank_id: string;
  type: AlertType;
  metric: AlertMetric;
  severity: Severity;
  status: AlertStatus;
  opened_at: string;
  updated_at: string;
  resolved_at: string | null;
  /** Value that opened the alert, the most extreme value seen, and the last value seen. */
  open_value: number | null;
  peak_value: number | null;
  last_value: number | null;
  /** Range in force when the alert opened. */
  range: Range | null;
  reading_count: number;
}

export interface CalibrationRecord {
  calibration_id: string;
  tank_id: string;
  /** Standard buffer used: 4.01, 6.86 or 9.18. */
  buffer_ph: number;
  /** pH the device showed in the buffer. */
  measured_ph: number;
  deviation: number;
  /** within_tolerance when |deviation| <= 0.1 pH. */
  result: 'within_tolerance' | 'out_of_tolerance';
  /** calibration_id the device reported at that moment, for traceability. */
  device_calibration_id: string | null;
  note: string | null;
  recorded_at: string;
  recorded_by: string;
}

/** One metric inside a statistics bucket. */
export interface MetricStats {
  valid_count: number;
  error_count: number;
  missing_count: number;
  /** ok samples left out: uncalibrated pH. */
  excluded_count: number;
  /** Readings with no device time; counted here, never in the valid statistics. */
  unverified_time_count: number;
  backfilled_count: number;
  out_of_range_count: number;
  sum: number;
  min: number | null;
  max: number | null;
}

export type StatsBucket = Partial<Record<Metric, MetricStats>>;
export type Granularity = '1m' | '1h';
