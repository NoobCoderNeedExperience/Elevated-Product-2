// Express application: every /api/v1 route except /health checks a device or user token (WEB-NFR-02).
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { ID_PATTERN } from './domain/contract.js';
import { checkRange, isStandardBuffer, CALIBRATION_TOLERANCE, round } from './domain/rules.js';
import { iso, parseTimeParam } from './domain/time.js';
import type { CalibrationRecord, Metric, Role, TankSettings, Thresholds } from './domain/types.js';
import { METRICS, ROLES } from './domain/types.js';
import { bearer } from './auth/tokens.js';
import type { UserAuthProvider, UserIdentity } from './auth/users.js';
import { HttpError, errorBody, errors } from './http.js';
import type { Store } from './store/store.js';
import type { AlertService } from './services/alerts.js';
import type { IngestService } from './services/ingest.js';
import { effectiveSettings } from './services/settings.js';
import {
  MAX_EXPORT_RANGE_MS,
  READING_CSV_COLUMNS,
  STATS_CSV_COLUMNS,
  allReadings,
  csvCell,
  latestView,
  pickGranularity,
  readingCsvRow,
  readingView,
  readingsPage,
  statsSeries,
  summary,
} from './services/views.js';

export interface AppDeps {
  store: Store;
  userAuth: UserAuthProvider;
  ingest: IngestService;
  alerts: AlertService;
  clock?: () => number;
  corsOrigins?: string[];
  serveWebDir?: string;
  trustProxy?: boolean;
  version?: string;
}

interface Authed { user: UserIdentity; role?: Role }
type AReq = Request & Partial<Authed>;

const EMAIL = /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]{1,190}\.[A-Za-z]{2,}$/;
const DAY_MS = 24 * 3600 * 1000;

export function createApp(deps: AppDeps) {
  const { store, userAuth, ingest } = deps;
  const clock = deps.clock ?? Date.now;
  const app = express();
  app.disable('x-powered-by');
  if (deps.trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    const origin = req.headers.origin;
    if (origin && deps.corsOrigins?.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '32kb' }));
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // ---- Public ----
  api.get('/health', async (_req, res) => {
    const dbOk = await store.ping();
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? 'ok' : 'degraded',
      store: store.kind,
      auth: userAuth.mode,
      time: iso(clock()),
      version: deps.version ?? 'dev',
    });
  });

  // ---- Device ----
  api.post('/devices/:deviceId/readings', async (req, res) => {
    const deviceId = String(req.params.deviceId);
    if (!ID_PATTERN.test(deviceId)) throw errors.notFound('Không có thiết bị này');
    const out = await ingest.ingest(deviceId, req.headers.authorization, req.body);
    res.status(out.status).json(out.body);
  });

  // ---- Users ----
  const requireUser = async (req: AReq, _res: Response, next: NextFunction) => {
    const token = bearer(req.headers.authorization);
    if (!token) throw errors.unauthorized();
    const user = await userAuth.verify(token);
    if (!user) throw errors.unauthorized('Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    req.user = user;
    next();
  };

  const tankAccess = (adminOnly: boolean) => async (req: AReq, _res: Response, next: NextFunction) => {
    const tankId = String(req.params.tankId);
    if (!ID_PATTERN.test(tankId)) throw errors.forbidden();
    const role = await store.getRole(tankId, req.user!.uid);
    // Not a member: 403 whether or not the tank exists (WEB-FR-02).
    if (!role) throw errors.forbidden('Bạn không phải thành viên của bể này');
    if (adminOnly && role !== 'admin') throw errors.forbidden('Chỉ quản trị viên của bể mới được thay đổi'); // WEB-FR-03
    req.role = role;
    next();
  };

  const member = [requireUser, tankAccess(false)];
  const admin = [requireUser, tankAccess(true)];

  function range(req: Request, defaultSpanMs = DAY_MS, maxSpanMs?: number) {
    const now = clock();
    const to = req.query.to === undefined ? now : parseTimeParam(req.query.to);
    const from = req.query.from === undefined ? (to ?? now) - defaultSpanMs : parseTimeParam(req.query.from);
    if (from === null || to === null) {
      throw errors.badRequest('INVALID_RANGE', 'from/to phải là thời gian ISO 8601', { from: 'ví dụ 2026-12-03T00:00:00Z' });
    }
    if (from >= to) throw errors.badRequest('INVALID_RANGE', 'from phải trước to');
    if (maxSpanMs && to - from > maxSpanMs) throw errors.badRequest('RANGE_TOO_LONG', 'Khoảng thời gian quá dài');
    return { from, to };
  }

  api.get('/me', requireUser, async (req: AReq, res) => {
    const u = req.user!;
    const existing = await store.getUser(u.uid);
    if (!existing || (existing.email ?? null) !== u.email) await store.putUser({ uid: u.uid, email: u.email });
    const tanks = await store.listTanksForUser(u.uid);
    const withNames = await Promise.all(
      tanks.map(async (t) => ({ ...t, name: (await store.getTank(t.tank_id))?.name ?? t.tank_id })),
    );
    res.json({ uid: u.uid, email: u.email, tanks: withNames });
  });

  api.get('/tanks/:tankId', ...member, async (req: AReq, res) => {
    const tank = await store.getTank(String(req.params.tankId));
    if (!tank) throw errors.notFound('Không tìm thấy bể');
    res.json({ ...tank, role: req.role });
  });

  api.get('/tanks/:tankId/latest', ...member, async (req, res) => {
    const tankId = String(req.params.tankId);
    res.json(latestView(tankId, await store.getLatest(tankId), clock()));
  });

  api.get('/tanks/:tankId/readings', ...member, async (req, res) => {
    const { from, to } = range(req);
    const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
    if (!Number.isFinite(limit) || limit < 1) throw errors.badRequest('INVALID_LIMIT', 'limit phải từ 1 đến 500');
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    res.json(await readingsPage(store, String(req.params.tankId), from, to, limit, cursor));
  });

  api.get('/tanks/:tankId/stats', ...member, async (req, res) => {
    const { from, to } = range(req);
    const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : undefined;
    if (bucket && !['1m', '1h', 'auto'].includes(bucket)) throw errors.badRequest('INVALID_BUCKET', 'bucket phải là 1m, 1h hoặc auto');
    res.json(await statsSeries(store, String(req.params.tankId), from, to, pickGranularity(from, to, bucket)));
  });

  api.get('/tanks/:tankId/summary', ...member, async (req, res) => {
    const { from, to } = range(req, DAY_MS, 62 * DAY_MS);
    res.json(await summary(store, String(req.params.tankId), from, to));
  });

  api.get('/tanks/:tankId/alerts', ...member, async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    if (!['all', 'active', 'resolved'].includes(status)) throw errors.badRequest('INVALID_STATUS', 'status phải là all, active hoặc resolved');
    const limit = Math.min(Math.max(Number(req.query.limit ?? 100) || 100, 1), 500);
    const list = await store.listAlerts(String(req.params.tankId), status === 'all' ? limit : 500);
    const items = (status === 'all' ? list : list.filter((a) => a.status === status)).slice(0, limit);
    res.json({ items, active_count: list.filter((a) => a.status === 'active').length });
  });

  // ---- Settings (WEB-FR-16, 17) ----
  api.get('/tanks/:tankId/settings', ...member, async (req, res) => {
    const tankId = String(req.params.tankId);
    res.json({ tank_id: tankId, ...(await effectiveSettings(store, tankId)) });
  });

  api.put('/tanks/:tankId/settings', ...admin, async (req: AReq, res) => {
    const tankId = String(req.params.tankId);
    const body = req.body as { thresholds?: Partial<Record<Metric, { min?: unknown; max?: unknown }>>; alert_emails?: unknown };
    const current = await effectiveSettings(store, tankId);
    const details: Record<string, string> = {};
    const thresholds: Thresholds = structuredClone(current.thresholds);
    if (body?.thresholds !== undefined) {
      if (typeof body.thresholds !== 'object' || body.thresholds === null) details.thresholds = 'Phải là object';
      for (const m of METRICS) {
        const r = body.thresholds?.[m];
        if (r === undefined) continue;
        const min = Number(r?.min);
        const max = Number(r?.max);
        if (typeof r?.min !== 'number' || typeof r?.max !== 'number') {
          details[`thresholds.${m}`] = 'min và max phải là số';
          continue;
        }
        const chk = checkRange(m, { min, max });
        if (!chk.ok) details[`thresholds.${m}`] = chk.message!;
        else thresholds[m] = { min: round(min, 2), max: round(max, 2) };
      }
    }
    let emails = current.alert_emails;
    if (body?.alert_emails !== undefined) {
      if (!Array.isArray(body.alert_emails) || body.alert_emails.length > 10) {
        details.alert_emails = 'Tối đa 10 địa chỉ e-mail';
      } else {
        const list = body.alert_emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean);
        const bad = list.filter((e) => !EMAIL.test(e));
        if (bad.length) details.alert_emails = `Địa chỉ không hợp lệ: ${bad.join(', ')}`;
        else emails = [...new Set(list)];
      }
    }
    if (Object.keys(details).length) throw errors.badRequest('INVALID_SETTINGS', 'Cài đặt không hợp lệ', details);
    const next: TankSettings = {
      thresholds,
      alert_emails: emails,
      updated_at: iso(clock()),
      updated_by: req.user!.uid,
    };
    await store.putSettings(tankId, next);
    res.json({ tank_id: tankId, ...next, is_default: false });
  });

  // ---- Calibrations (WEB-FR-28, 29) ----
  api.get('/tanks/:tankId/calibrations', ...member, async (req, res) => {
    const tankId = String(req.params.tankId);
    res.json({ items: await store.listCalibrations(tankId, 50), tolerance: CALIBRATION_TOLERANCE });
  });

  api.post('/tanks/:tankId/calibrations', ...admin, async (req: AReq, res) => {
    const tankId = String(req.params.tankId);
    const b = req.body as { buffer_ph?: unknown; measured_ph?: unknown; note?: unknown };
    const details: Record<string, string> = {};
    if (typeof b?.buffer_ph !== 'number' || !isStandardBuffer(b.buffer_ph)) details.buffer_ph = 'Chọn dung dịch chuẩn 4.01, 6.86 hoặc 9.18';
    if (typeof b?.measured_ph !== 'number' || !Number.isFinite(b.measured_ph) || b.measured_ph < 0 || b.measured_ph > 14) {
      details.measured_ph = 'pH đo được phải trong 0–14';
    }
    if (b?.note !== undefined && b.note !== null && (typeof b.note !== 'string' || b.note.length > 200)) details.note = 'Ghi chú tối đa 200 ký tự';
    if (Object.keys(details).length) throw errors.badRequest('INVALID_CALIBRATION', 'Dữ liệu hiệu chuẩn không hợp lệ', details);
    const now = clock();
    const latest = await store.getLatest(tankId);
    const deviation = round((b.measured_ph as number) - (b.buffer_ph as number), 3);
    const rec: CalibrationRecord = {
      calibration_id: `cal-${now.toString(36)}`,
      tank_id: tankId,
      buffer_ph: b.buffer_ph as number,
      measured_ph: round(b.measured_ph as number, 3),
      deviation,
      result: Math.abs(deviation) <= CALIBRATION_TOLERANCE + 1e-9 ? 'within_tolerance' : 'out_of_tolerance',
      device_calibration_id: latest?.ph?.calibration_id ?? null,
      note: typeof b.note === 'string' && b.note.trim() ? b.note.trim() : null,
      recorded_at: iso(now),
      recorded_by: req.user!.uid,
    };
    await store.putCalibration(rec);
    res.status(201).json(rec);
  });

  // ---- Members (admin) ----
  api.get('/tanks/:tankId/members', ...admin, async (req, res) => {
    res.json({ items: await store.listMembers(String(req.params.tankId)) });
  });

  api.put('/tanks/:tankId/members', ...admin, async (req, res) => {
    const tankId = String(req.params.tankId);
    const b = req.body as { email?: unknown; role?: unknown };
    const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!EMAIL.test(email)) throw errors.badRequest('INVALID_EMAIL', 'E-mail không hợp lệ');
    if (typeof b.role !== 'string' || !(ROLES as readonly string[]).includes(b.role)) {
      throw errors.badRequest('INVALID_ROLE', 'Vai trò phải là admin, viewer hoặc analyst');
    }
    const uid = await userAuth.uidForEmail(email);
    if (!uid) throw errors.notFound('Người này chưa có tài khoản; họ cần đăng nhập website một lần trước');
    const members = await store.listMembers(tankId);
    const admins = members.filter((m) => m.role === 'admin');
    if (b.role !== 'admin' && admins.length === 1 && admins[0]!.uid === uid) {
      throw errors.badRequest('LAST_ADMIN', 'Bể cần ít nhất một quản trị viên');
    }
    if (!(await store.getUser(uid))) await store.putUser({ uid, email });
    await store.setRole(tankId, uid, b.role as Role);
    res.json({ items: await store.listMembers(tankId) });
  });

  api.delete('/tanks/:tankId/members/:uid', ...admin, async (req, res) => {
    const tankId = String(req.params.tankId);
    const uid = String(req.params.uid);
    const members = await store.listMembers(tankId);
    const target = members.find((m) => m.uid === uid);
    if (!target) throw errors.notFound('Không có thành viên này');
    if (target.role === 'admin' && members.filter((m) => m.role === 'admin').length === 1) {
      throw errors.badRequest('LAST_ADMIN', 'Bể cần ít nhất một quản trị viên');
    }
    await store.setRole(tankId, uid, null);
    res.json({ items: await store.listMembers(tankId) });
  });

  // ---- Export (WEB-FR-34) ----
  api.get('/tanks/:tankId/export', ...member, async (req, res) => {
    const tankId = String(req.params.tankId);
    const { from, to } = range(req, DAY_MS, MAX_EXPORT_RANGE_MS);
    const format = req.query.format === 'csv' ? 'csv' : req.query.format === undefined || req.query.format === 'json' ? 'json' : null;
    if (!format) throw errors.badRequest('INVALID_FORMAT', 'format phải là json hoặc csv');
    const dataset = typeof req.query.dataset === 'string' ? req.query.dataset : format === 'csv' ? 'readings' : 'all';
    if (!['readings', 'stats', 'all'].includes(dataset) || (format === 'csv' && dataset === 'all')) {
      throw errors.badRequest('INVALID_DATASET', 'dataset phải là readings hoặc stats (CSV), hoặc all (JSON)');
    }
    const stamp = iso(from).slice(0, 10);
    const base = `${tankId}_${dataset}_${stamp}`;
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${base}.csv"`);
      res.write('﻿'); // BOM so Excel opens UTF-8 correctly
      if (dataset === 'readings') {
        res.write(READING_CSV_COLUMNS.join(',') + '\n');
        for await (const r of allReadings(store, tankId, from, to)) res.write(readingCsvRow(r) + '\n');
      } else {
        res.write(STATS_CSV_COLUMNS.join(',') + '\n');
        const s = await statsSeries(store, tankId, from, to, '1m').catch(() => statsSeries(store, tankId, from, to, '1h'));
        for (const item of s.items) {
          for (const m of METRICS) {
            const x = item[m];
            res.write([item.bucket_start, m, x.valid_count, x.error_count, x.missing_count, x.excluded_count,
              x.unverified_time_count, x.backfilled_count, x.out_of_range_count, x.avg, x.min, x.max].map(csvCell).join(',') + '\n');
          }
        }
      }
      res.end();
      return;
    }
    const out: Record<string, unknown> = { schema_version: 1, tank_id: tankId, from: iso(from), to: iso(to), generated_at: iso(clock()) };
    if (dataset !== 'stats') {
      const items = [];
      for await (const r of allReadings(store, tankId, from, to)) items.push(readingView(r));
      out.readings = items;
    }
    if (dataset !== 'readings') {
      const s = await statsSeries(store, tankId, from, to, to - from <= 2 * DAY_MS + 60_000 ? '1m' : '1h');
      out.stats = { bucket: s.bucket, items: s.items };
    }
    res.setHeader('Content-Disposition', `attachment; filename="${base}.json"`);
    res.json(out);
  });

  api.use((_req, _res) => {
    throw errors.notFound('Không có API này');
  });

  app.use('/api/v1', api);

  // Optional: serve the built website from the same origin.
  if (deps.serveWebDir && fs.existsSync(path.join(deps.serveWebDir, 'index.html'))) {
    const dir = path.resolve(deps.serveWebDir);
    app.use(express.static(dir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json(errorBody(err));
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') {
      res.status(400).json(errorBody(errors.badRequest('INVALID_JSON', 'Body không phải JSON hợp lệ')));
      return;
    }
    if (e?.type === 'entity.too.large') {
      res.status(413).json(errorBody(new HttpError(413, 'BODY_TOO_LARGE', 'Body quá lớn')));
      return;
    }
    console.error('[api] unexpected error', err);
    res.status(500).json(errorBody(new HttpError(500, 'INTERNAL', 'Lỗi máy chủ')));
  });

  return app;
}
