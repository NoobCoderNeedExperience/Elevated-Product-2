// Contract 1 validation (WEB-FR-05, SYS-NFR-09). Returns a typed reading or a list of problems.
import { createHash } from 'node:crypto';
import type { MetricField, ReadingInput } from './types.js';
import { parseIsoUtc } from './time.js';
import { SENSOR_LIMITS } from './rules.js';

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const MESSAGE_ID_PATTERN = /^[A-Za-z0-9_-]{1,96}$/;
const ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,40}$/;
const CAL_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

const TOP_KEYS = new Set([
  'schema_version', 'message_id', 'device_id', 'tank_id', 'uptime_ms', 'measured_at', 'temperature', 'ph',
]);

export type ValidationResult =
  | { ok: true; reading: ReadingInput }
  | { ok: false; details: Record<string, string> };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkField(
  name: 'temperature' | 'ph',
  raw: unknown,
  details: Record<string, string>,
): MetricField | null {
  if (!isObject(raw)) {
    details[name] = 'Phải là một object';
    return null;
  }
  const unit = name === 'temperature' ? 'degC' : 'pH';
  const allowed = new Set(['value', 'unit', 'status', 'error_code', ...(name === 'ph' ? ['calibration_id'] : [])]);
  for (const k of Object.keys(raw)) if (!allowed.has(k)) details[`${name}.${k}`] = 'Trường không có trong Contract 1';

  if (raw.unit !== unit) details[`${name}.unit`] = `Phải là "${unit}"`;
  const status = raw.status;
  if (status !== 'ok' && status !== 'error' && status !== 'missing') {
    details[`${name}.status`] = 'Phải là ok, error hoặc missing';
  }
  const value = raw.value;
  const errorCode = raw.error_code;
  if (status === 'ok') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      details[`${name}.value`] = 'Khi status là ok, value phải là số hữu hạn';
    } else {
      const lim = SENSOR_LIMITS[name];
      if (value < lim.min || value > lim.max) {
        details[`${name}.value`] = `Ngoài dải đo ${lim.min}–${lim.max}; thiết bị phải gửi status error với OUT_OF_RANGE`;
      }
    }
    if (errorCode !== null) details[`${name}.error_code`] = 'Khi status là ok, error_code phải là null';
  } else if (status === 'error' || status === 'missing') {
    // Never 0 in place of missing data (Contract 1).
    if (value !== null) details[`${name}.value`] = 'Khi không hợp lệ, value phải là null';
    if (status === 'error' && (typeof errorCode !== 'string' || !ERROR_CODE_PATTERN.test(errorCode))) {
      details[`${name}.error_code`] = 'Khi status là error, cần mã lỗi chữ in hoa';
    }
    if (status === 'missing' && errorCode !== null && (typeof errorCode !== 'string' || !ERROR_CODE_PATTERN.test(errorCode))) {
      details[`${name}.error_code`] = 'Mã lỗi không hợp lệ';
    }
  }
  let calibrationId: string | null | undefined;
  if (name === 'ph') {
    const c = raw.calibration_id;
    if (c === undefined || c === null) calibrationId = null;
    else if (typeof c === 'string' && CAL_ID_PATTERN.test(c)) calibrationId = c;
    else details['ph.calibration_id'] = 'calibration_id không hợp lệ';
  }
  const field: MetricField = {
    value: status === 'ok' && typeof value === 'number' ? value : null,
    unit,
    status: status as MetricField['status'],
    error_code: typeof errorCode === 'string' ? errorCode : null,
  };
  if (name === 'ph') field.calibration_id = calibrationId ?? null;
  return field;
}

export function validateReading(body: unknown): ValidationResult {
  const details: Record<string, string> = {};
  if (!isObject(body)) return { ok: false, details: { body: 'Body phải là JSON object' } };

  if (body.schema_version !== 1) details.schema_version = 'Chỉ hỗ trợ schema_version 1';
  for (const k of Object.keys(body)) if (!TOP_KEYS.has(k)) details[k] = 'Trường không có trong Contract 1';
  if (typeof body.message_id !== 'string' || !MESSAGE_ID_PATTERN.test(body.message_id)) {
    details.message_id = 'Cần chuỗi 1–96 ký tự gồm chữ, số, - hoặc _';
  }
  if (typeof body.device_id !== 'string' || !ID_PATTERN.test(body.device_id)) details.device_id = 'device_id không hợp lệ';
  if (typeof body.tank_id !== 'string' || !ID_PATTERN.test(body.tank_id)) details.tank_id = 'tank_id không hợp lệ';
  if (typeof body.uptime_ms !== 'number' || !Number.isSafeInteger(body.uptime_ms) || body.uptime_ms < 0) {
    details.uptime_ms = 'Cần số nguyên không âm';
  }
  if (body.measured_at !== null && parseIsoUtc(body.measured_at) === null) {
    details.measured_at = 'Cần thời gian UTC dạng 2026-12-03T07:00:00Z hoặc null';
  }
  const temperature = checkField('temperature', body.temperature, details);
  const ph = checkField('ph', body.ph, details);

  if (Object.keys(details).length > 0 || !temperature || !ph) return { ok: false, details };
  return {
    ok: true,
    reading: {
      schema_version: 1,
      message_id: body.message_id as string,
      device_id: body.device_id as string,
      tank_id: body.tank_id as string,
      uptime_ms: body.uptime_ms as number,
      measured_at: (body.measured_at as string | null) ?? null,
      temperature,
      ph,
    },
  };
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObject(v)) {
    return `{${Object.keys(v)
      .sort()
      .filter((k) => v[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/** Hash of the measured content, so a resend with the same message_id can be told apart from a conflict. */
export function contentHash(r: ReadingInput): string {
  return createHash('sha256').update(canonical(r)).digest('hex');
}
