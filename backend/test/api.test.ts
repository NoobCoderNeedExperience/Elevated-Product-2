// Backend end-to-end tests against the in-memory store. Test IDs follow the specification.
import { describe, expect, it } from 'vitest';
import { iso } from '../src/domain/time.js';
import type { MemoryStore } from '../src/store/memory.js';
import { runOfflineCheck, runRetention } from '../src/services/jobs.js';
import { T0, makeHarness, users, DEVICE_TOKEN } from './helpers.js';

describe('device ingest (Contract 1)', () => {
  it('E2E-01: stores a reading, returns 201 and shows it as latest', async () => {
    const h = await makeHarness();
    const res = await h.post(h.reading({ temp: 26.2, ph: 7.1 }));
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('created');
    const latest = await h.get('/tanks/tank-01/latest');
    expect(latest.status).toBe(200);
    expect(latest.body.device_online).toBe(true);
    expect(latest.body.temperature).toMatchObject({ value: 26.2, status: 'ok', is_stale: false, state: 'ok', unit: 'degC' });
    expect(latest.body.ph).toMatchObject({ value: 7.1, status: 'ok', state: 'ok', calibrated: true });
  });

  it('WEB-FR-09: adds received_at without changing measured values', async () => {
    const h = await makeHarness();
    const body = h.reading({ temp: 26.21, ph: 7.103 });
    await h.post(body);
    const page = await h.get('/tanks/tank-01/readings');
    const item = page.body.items[0];
    expect(item.received_at).toBe(iso(T0));
    expect(item.measured_at).toBe(body.measured_at);
    expect(item.temperature.value).toBe(26.21);
    expect(item.ph.value).toBe(7.103);
    expect(item.uptime_ms).toBe(body.uptime_ms);
  });

  it('E2E-13 / E2E-15: identical resend gets 200 and is stored once; changed content gets 409', async () => {
    const h = await makeHarness();
    const body = h.reading({ temp: 25 });
    expect((await h.post(body)).status).toBe(201);
    h.clock.now += 5000;
    const again = await h.post(body);
    expect(again.status).toBe(200);
    expect(again.body.status).toBe('duplicate');
    const changed = { ...body, temperature: { ...body.temperature, value: 25.5 } };
    const conflict = await h.post(changed);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('MESSAGE_ID_CONFLICT');
    const page = await h.get('/tanks/tank-01/readings');
    expect(page.body.items).toHaveLength(1);
  });

  it('WEB-FR-04 / WEB-NFR-02: token, URL device and body device must all match', async () => {
    const h = await makeHarness();
    expect((await h.api.post('/api/v1/devices/dev-01/readings').send(h.reading())).status).toBe(401);
    expect((await h.post(h.reading(), 'wrong-token')).status).toBe(401);
    // dev-02's token used for dev-01's URL
    expect((await h.post(h.reading(), 'other-token-abcdef')).status).toBe(401);
    // valid dev-02 token, but body says dev-01
    const r = await h.post(h.reading(), 'other-token-abcdef', 'dev-02');
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('DEVICE_MISMATCH');
    const wrongTank = { ...h.reading(), tank_id: 'tank-02' };
    expect((await h.post(wrongTank)).body.error.code).toBe('TANK_MISMATCH');
  });

  it('E2E-16: rejects bad format, schema_version 2 and measured_at > 60 s ahead', async () => {
    const h = await makeHarness();
    const bad = await h.post({ ...h.reading(), schema_version: 2 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.schema_version).toBeDefined();
    expect((await h.post({ ...h.reading(), temperature: { value: 0, unit: 'degC', status: 'error', error_code: 'READ_TIMEOUT' } })).status).toBe(400);
    expect((await h.post(h.reading({ measuredMs: T0 + 61_000 }))).status).toBe(400);
    expect((await h.post(h.reading({ measuredMs: T0 + 59_000 }))).status).toBe(201);
    const notJson = await h.api.post('/api/v1/devices/dev-01/readings').set('Authorization', `Bearer ${DEVICE_TOKEN}`).set('Content-Type', 'application/json').send('{bad');
    expect(notJson.status).toBe(400);
    expect(notJson.body.error.code).toBe('INVALID_JSON');
  });

  it('UC-5 / DEV-FR-12: readings sent late are stored once, flagged backfilled and not shown as current', async () => {
    const h = await makeHarness();
    await h.tick({ temp: 26 });
    const late = h.reading({ temp: 27.5, measuredMs: h.clock.now - 120_000 });
    await h.tick({ temp: 26.4 });
    const res = await h.post(late);
    expect(res.status).toBe(201);
    expect(res.body.backfilled).toBe(true);
    const latest = await h.get('/tanks/tank-01/latest');
    expect(latest.body.temperature.value).toBe(26.4);
    const page = await h.get('/tanks/tank-01/readings');
    const stored = page.body.items.find((i: { message_id: string }) => i.message_id === late.message_id);
    expect(stored.quality.backfilled).toBe(true);
  });

  it('WEB-NFR-01: data read per reading does not grow with history (defect R1)', async () => {
    const h = await makeHarness();
    const store = h.store as MemoryStore;
    const cost = async () => {
      const before = store.readCount;
      await h.tick({ temp: 26 + Math.random() });
      return store.readCount - before;
    };
    await cost();
    const early = await cost();
    for (let i = 0; i < 1500; i++) await h.tick({ temp: 26 });
    const late = await cost();
    expect(late).toBe(early);
  });
});

describe('dashboard state (WEB-FR-10 to 14)', () => {
  it('E2E-12: online within 45 s, offline after', async () => {
    const h = await makeHarness();
    await h.post(h.reading());
    h.clock.now += 45_000;
    expect((await h.get('/tanks/tank-01/latest')).body.device_online).toBe(true);
    h.clock.now += 1_000;
    expect((await h.get('/tanks/tank-01/latest')).body.device_online).toBe(false);
  });

  it('E2E-14: each metric goes stale on its own after 30 s without a valid sample', async () => {
    const h = await makeHarness();
    await h.tick({ temp: 26, ph: 7 });
    await h.tick({ temp: 26.1, ph: null });
    await h.tick({ temp: 26.2, ph: null });
    h.clock.now -= 15_000;
    const v = (await h.get('/tanks/tank-01/latest')).body;
    expect(v.temperature.is_stale).toBe(false);
    expect(v.ph.is_stale).toBe(true);
    expect(v.ph.state).toBe('invalid');
    expect(v.ph.value).toBeNull();
    expect(v.ph.last_valid.value).toBe(7);
  });

  it('E2E-02 / E2E-11: failed sensor reads invalid; silence reads stale; values return', async () => {
    const h = await makeHarness();
    await h.post(h.reading({ temp: null }));
    let v = (await h.get('/tanks/tank-01/latest')).body;
    expect(v.temperature.state).toBe('invalid');
    expect(v.ph.state).toBe('ok');
    h.clock.now += 31_000;
    v = (await h.get('/tanks/tank-01/latest')).body;
    expect(v.ph.state).toBe('stale');
    await h.post(h.reading({ temp: 26.5 }));
    v = (await h.get('/tanks/tank-01/latest')).body;
    expect(v.temperature).toMatchObject({ state: 'ok', value: 26.5 });
  });

  it('shows a tank with no data yet as no_data and offline', async () => {
    const h = await makeHarness();
    const v = (await h.get('/tanks/tank-01/latest')).body;
    expect(v.device_online).toBe(false);
    expect(v.temperature.state).toBe('no_data');
  });

  it('marks time_unverified when measured_at is null', async () => {
    const h = await makeHarness();
    await h.post(h.reading({ measuredMs: null }));
    const v = (await h.get('/tanks/tank-01/latest')).body;
    expect(v.temperature.time_unverified).toBe(true);
    expect(v.temperature.received_at).toBe(iso(T0));
  });
});

describe('access control (WEB-FR-01 to 03)', () => {
  it('E2E-09: no or bad user token gets 401', async () => {
    const h = await makeHarness();
    expect((await h.api.get('/api/v1/tanks/tank-01/latest')).status).toBe(401);
    expect((await h.api.get('/api/v1/tanks/tank-01/latest').set('Authorization', 'Bearer nonsense')).status).toBe(401);
  });

  it("E2E-08: a request for another user's tank gets 403", async () => {
    const h = await makeHarness();
    for (const p of ['/tanks/tank-02/latest', '/tanks/tank-02/readings', '/tanks/tank-02/alerts', '/tanks/tank-02/export', '/tanks/tank-99/latest']) {
      expect((await h.get(p)).status, p).toBe(403);
    }
    expect((await h.get('/tanks/tank-01/latest', users.outsider)).status).toBe(403);
  });

  it('E2E-07: a viewer cannot change settings; an admin can', async () => {
    const h = await makeHarness();
    const body = { thresholds: { temperature: { min: 22, max: 26 } } };
    const viewer = await h.put('/tanks/tank-01/settings', body, users.viewer);
    expect(viewer.status).toBe(403);
    expect((await h.put('/tanks/tank-01/settings', body, users.analyst)).status).toBe(403);
    const admin = await h.put('/tanks/tank-01/settings', body);
    expect(admin.status).toBe(200);
    expect(admin.body.thresholds.temperature).toEqual({ min: 22, max: 26 });
    expect(admin.body.thresholds.ph).toEqual({ min: 6.5, max: 7.5 });
    expect((await h.get('/tanks/tank-01/settings', users.viewer)).body.thresholds.temperature.max).toBe(26);
  });

  it('GET /me lists the tanks of the signed-in user', async () => {
    const h = await makeHarness();
    const me = await h.get('/me', users.viewer);
    expect(me.body.tanks).toEqual([{ tank_id: 'tank-01', role: 'viewer', name: 'Bể thử' }]);
    const tank = await h.get('/tanks/tank-01', users.viewer);
    expect(tank.body).toMatchObject({ tank_id: 'tank-01', role: 'viewer' });
  });

  it('members: admin adds and removes; last admin is protected', async () => {
    const h = await makeHarness();
    await h.store.putUser({ uid: 'u-new', email: 'new@example.com' });
    const add = await h.put('/tanks/tank-01/members', { email: 'NEW@example.com', role: 'viewer' });
    expect(add.status).toBe(200);
    expect(add.body.items.map((m: { uid: string }) => m.uid)).toContain('u-new');
    expect((await h.put('/tanks/tank-01/members', { email: 'nobody@example.com', role: 'viewer' })).status).toBe(404);
    expect((await h.put('/tanks/tank-01/members', { email: 'admin@example.com', role: 'viewer' })).body.error.code).toBe('LAST_ADMIN');
    expect((await h.del(`/tanks/tank-01/members/${users.admin.uid}`)).status).toBe(400);
    expect((await h.del('/tanks/tank-01/members/u-new')).status).toBe(200);
    expect((await h.get('/tanks/tank-01/members', users.viewer)).status).toBe(403);
  });
});

describe('settings (WEB-FR-16, 17)', () => {
  it('returns defaults until an admin saves', async () => {
    const h = await makeHarness();
    const s = (await h.get('/tanks/tank-01/settings')).body;
    expect(s.is_default).toBe(true);
    expect(s.thresholds).toEqual({ temperature: { min: 24, max: 28 }, ph: { min: 6.5, max: 7.5 } });
  });
  it('rejects a reversed or out-of-limits range and bad e-mails', async () => {
    const h = await makeHarness();
    const rev = await h.put('/tanks/tank-01/settings', { thresholds: { temperature: { min: 28, max: 24 } } });
    expect(rev.status).toBe(400);
    expect(rev.body.error.details['thresholds.temperature']).toBeDefined();
    expect((await h.put('/tanks/tank-01/settings', { thresholds: { ph: { min: 6, max: 15 } } })).status).toBe(400);
    expect((await h.put('/tanks/tank-01/settings', { alert_emails: ['not-an-email'] })).status).toBe(400);
    const ok = await h.put('/tanks/tank-01/settings', { alert_emails: ['Keeper@Example.com'] });
    expect(ok.body.alert_emails).toEqual(['keeper@example.com']);
  });
});

describe('threshold alerts (WEB-FR-18 to 26)', () => {
  it('E2E-04: 28.0 °C raises nothing, 28.1 °C a warning; closes at 27.8 not 27.9', async () => {
    const h = await makeHarness();
    await h.tick({ temp: 28.0 });
    expect((await h.get('/tanks/tank-01/alerts')).body.items).toHaveLength(0);
    await h.tick({ temp: 28.1 });
    let a = (await h.get('/tanks/tank-01/alerts')).body;
    expect(a.active_count).toBe(1);
    expect(a.items[0]).toMatchObject({ metric: 'temperature', severity: 'warning', status: 'active', type: 'threshold' });
    await h.tick({ temp: 27.9 });
    expect((await h.get('/tanks/tank-01/alerts?status=active')).body.items).toHaveLength(1);
    await h.tick({ temp: 27.8 });
    a = (await h.get('/tanks/tank-01/alerts')).body;
    expect(a.active_count).toBe(0);
    expect(a.items[0].status).toBe('resolved');
    expect(a.items[0].resolved_at).not.toBeNull();
  });

  it('WEB-FR-19: 30.0 °C and pH 8.0 are critical; warning escalates to critical', async () => {
    const h = await makeHarness();
    await h.tick({ temp: 30.0, ph: 8.0 });
    const items = (await h.get('/tanks/tank-01/alerts')).body.items;
    expect(items.map((x: { metric: string; severity: string }) => `${x.metric}:${x.severity}`).sort()).toEqual(['ph:critical', 'temperature:critical']);
    const h2 = await makeHarness();
    await h2.tick({ temp: 29 });
    await h2.tick({ temp: 30.5 });
    const one = (await h2.get('/tanks/tank-01/alerts')).body.items;
    expect(one).toHaveLength(1);
    expect(one[0].severity).toBe('critical');
    expect(one[0].peak_value).toBe(30.5);
  });

  it('WEB-FR-20: 100 out-of-range readings in a row create one alert', async () => {
    const h = await makeHarness();
    for (let i = 0; i < 100; i++) await h.tick({ temp: 28.5 });
    const a = (await h.get('/tanks/tank-01/alerts')).body;
    expect(a.items).toHaveLength(1);
    expect(a.items[0].reading_count).toBe(100);
  });

  it('WEB-FR-21: sensor errors and uncalibrated pH neither raise nor close alerts', async () => {
    const h = await makeHarness();
    await h.tick({ temp: null, ph: 8.5, phCal: 'ph-cal-default' }); // uncalibrated pH 8.5
    expect((await h.get('/tanks/tank-01/alerts')).body.items).toHaveLength(0);
    await h.tick({ temp: 29 });
    await h.tick({ temp: null });
    await h.tick({ temp: null });
    expect((await h.get('/tanks/tank-01/alerts')).body.active_count).toBe(1);
  });

  it('E2E-05: e-mails on open and on escalation, at most once per alert and severity per 15 min', async () => {
    const h = await makeHarness();
    await h.put('/tanks/tank-01/settings', { alert_emails: ['keeper@example.com'] });
    await h.tick({ temp: 28.5 });
    await h.tick({ temp: 28.6 });
    await h.mailer.idle();
    expect(h.transport.sent).toHaveLength(1);
    expect(h.transport.sent[0]!.to).toEqual(['keeper@example.com']);
    expect(h.transport.sent[0]!.subject).toContain('Nhiệt độ');
    await h.tick({ temp: 30.2 });
    await h.mailer.idle();
    expect(h.transport.sent).toHaveLength(2);
    expect(h.transport.sent[1]!.subject).toContain('nghiêm trọng');
    // close and reopen within 15 min: new alert id, so a new e-mail is allowed
    await h.tick({ temp: 26 });
    await h.tick({ temp: 28.5 });
    await h.mailer.idle();
    expect(h.transport.sent).toHaveLength(3);
  });

  it('sends to tank admins when no recipients are configured', async () => {
    const h = await makeHarness();
    await h.tick({ temp: 23 });
    await h.mailer.idle();
    expect(h.transport.sent[0]!.to).toEqual(['admin@example.com']);
  });

  it('E2E-05 / WEB-NFR-05: a slow, failing mail server never delays or fails telemetry; one retry', async () => {
    const h = await makeHarness({ mailTimeoutMs: 200 });
    h.transport.delayMs = 1000;
    const t = Date.now();
    const res = await h.post(h.reading({ temp: 31 }));
    expect(res.status).toBe(201);
    expect(Date.now() - t).toBeLessThan(500);
    await h.mailer.idle();
    expect(h.transport.attempts).toBe(2);
    expect(h.mailer.failures).toBe(1);

    const h2 = await makeHarness();
    h2.transport.failTimes = 1;
    await h2.post(h2.reading({ temp: 31 }));
    await h2.mailer.idle();
    expect(h2.transport.attempts).toBe(2);
    expect(h2.transport.sent).toHaveLength(1);
  });

  it('applies a range saved by the admin to the next reading', async () => {
    const h = await makeHarness();
    await h.put('/tanks/tank-01/settings', { thresholds: { temperature: { min: 20, max: 25 } } });
    await h.tick({ temp: 26 });
    expect((await h.get('/tanks/tank-01/alerts')).body.active_count).toBe(1);
  });
});

describe('device_offline alert (WEB-FR-27, defect R2)', () => {
  it('opens after 45 s without telemetry and closes when telemetry resumes', async () => {
    const h = await makeHarness();
    await h.post(h.reading());
    h.clock.now += 40_000;
    expect((await runOfflineCheck(h.store, h.alerts, h.clock.now))['tank-01']).toBe('none');
    h.clock.now += 6_000;
    expect((await runOfflineCheck(h.store, h.alerts, h.clock.now))['tank-01']).toBe('opened');
    expect((await runOfflineCheck(h.store, h.alerts, h.clock.now + 5000))['tank-01']).toBe('none');
    let a = (await h.get('/tanks/tank-01/alerts')).body;
    expect(a.items[0]).toMatchObject({ type: 'device_offline', metric: 'device', status: 'active' });
    await h.post(h.reading());
    a = (await h.get('/tanks/tank-01/alerts')).body;
    expect(a.active_count).toBe(0);
    expect(a.items[0].status).toBe('resolved');
    // a device that never reported raises nothing
    expect((await runOfflineCheck(h.store, h.alerts, h.clock.now))['tank-02']).toBe('none');
  });
});

describe('pH calibration (WEB-FR-28, 29)', () => {
  it('records a calibration and returns the saved record', async () => {
    const h = await makeHarness();
    await h.post(h.reading());
    const res = await h.postUser('/tanks/tank-01/calibrations', { buffer_ph: 6.86, measured_ph: 6.93, note: 'Buổi sáng' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ buffer_ph: 6.86, measured_ph: 6.93, deviation: 0.07, result: 'within_tolerance', device_calibration_id: 'ph-cal-20261210-1' });
    const list = await h.get('/tanks/tank-01/calibrations', users.viewer);
    expect(list.body.items[0].calibration_id).toBe(res.body.calibration_id);
    expect((await h.postUser('/tanks/tank-01/calibrations', { buffer_ph: 6.86, measured_ph: 6.9 }, users.viewer)).status).toBe(403);
    expect((await h.postUser('/tanks/tank-01/calibrations', { buffer_ph: 7.0, measured_ph: 7.0 })).status).toBe(400);
  });

  it('flags later pH readings uncalibrated when off by more than 0.1, until calibrated again', async () => {
    const h = await makeHarness();
    await h.postUser('/tanks/tank-01/calibrations', { buffer_ph: 6.86, measured_ph: 6.96 }); // 0.10: ok
    await h.tick({ ph: 7.0 });
    expect((await h.get('/tanks/tank-01/latest')).body.ph.calibrated).toBe(true);
    await h.postUser('/tanks/tank-01/calibrations', { buffer_ph: 6.86, measured_ph: 6.97 }); // 0.11: out
    await h.tick({ ph: 8.2 });
    const v = (await h.get('/tanks/tank-01/latest')).body;
    expect(v.ph.calibrated).toBe(false);
    expect((await h.get('/tanks/tank-01/alerts')).body.items).toHaveLength(0);
    await h.postUser('/tanks/tank-01/calibrations', { buffer_ph: 4.01, measured_ph: 4.0 });
    await h.tick({ ph: 7.0 });
    expect((await h.get('/tanks/tank-01/latest')).body.ph.calibrated).toBe(true);
  });

  it('treats the firmware default calibration as uncalibrated', async () => {
    const h = await makeHarness();
    await h.post(h.reading({ ph: 7.0, phCal: 'ph-cal-default' }));
    expect((await h.get('/tanks/tank-01/latest')).body.ph.calibrated).toBe(false);
  });
});

describe('history, statistics and export (WEB-FR-15, 30 to 35)', () => {
  it('WEB-FR-15: pages of up to 500 sorted by received_at', async () => {
    const h = await makeHarness();
    const from = iso(h.clock.now);
    for (let i = 0; i < 2000; i++) await h.tick({ temp: 26 });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const q: string = `/tanks/tank-01/readings?from=${from}&to=${iso(h.clock.now)}&limit=500${cursor ? `&cursor=${cursor}` : ''}`;
      const res = await h.get(q);
      expect(res.status).toBe(200);
      expect(res.body.items.length).toBeLessThanOrEqual(500);
      for (const it of res.body.items) seen.push(it.received_at);
      cursor = res.body.next_cursor;
      pages++;
    } while (cursor && pages < 10);
    expect(pages).toBe(4);
    expect(seen).toHaveLength(2000);
    expect([...seen].sort()).toEqual(seen);
    expect((await h.get('/tanks/tank-01/readings?limit=501')).body.items.length).toBeLessThanOrEqual(500);
    expect((await h.get('/tanks/tank-01/readings?cursor=@@')).status).toBe(400);
    expect((await h.get('/tanks/tank-01/readings?from=2026-12-12T00:00:00Z&to=2026-12-11T00:00:00Z')).status).toBe(400);
  });

  it('E2E-06: 1-minute UTC statistics leave out errors, missing and uncalibrated samples', async () => {
    const h = await makeHarness();
    // four readings measured in minute 00:00 (00:00:00, :15, :30, :45)
    h.clock.now = T0 + 1000;
    await h.tick({ temp: 26, ph: 7.0 });
    await h.tick({ temp: 27, ph: null });
    await h.tick({ temp: null, ph: 7.2, phCal: 'ph-cal-default' });
    await h.tick({ temp: 28.5, ph: 7.4 });
    const s = await h.get(`/tanks/tank-01/stats?from=${iso(T0)}&to=${iso(T0 + 60_000)}&bucket=1m`);
    expect(s.status).toBe(200);
    const b = s.body.items[0];
    expect(b.bucket_start).toBe(iso(T0));
    expect(b.temperature).toMatchObject({ valid_count: 3, error_count: 1, avg: 27.167, min: 26, max: 28.5, out_of_range_count: 1 });
    expect(b.ph).toMatchObject({ valid_count: 2, error_count: 1, excluded_count: 1, avg: 7.2, min: 7, max: 7.4 });
    const sum = await h.get(`/tanks/tank-01/summary?from=${iso(T0)}&to=${iso(T0 + 3_600_000)}`);
    expect(sum.body.temperature).toMatchObject({ min: 26, max: 28.5, time_out_of_range_s: 15 });
    const hourly = await h.get(`/tanks/tank-01/stats?from=${iso(T0)}&to=${iso(T0 + 7 * 86_400_000)}`);
    expect(hourly.body.bucket).toBe('1h');
    expect(hourly.body.items[0].temperature.valid_count).toBe(3);
    expect((await h.get(`/tanks/tank-01/stats?from=${iso(T0)}&to=${iso(T0 + 7 * 86_400_000)}&bucket=1m`)).status).toBe(400);
  });

  it('keeps readings without device time out of measured minutes', async () => {
    const h = await makeHarness();
    await h.tick({ temp: 26, measuredMs: null });
    const s = await h.get(`/tanks/tank-01/stats?from=${iso(T0)}&to=${iso(T0 + 60_000)}&bucket=1m`);
    expect(s.body.items[0].temperature).toMatchObject({ valid_count: 0, unverified_time_count: 1, avg: null });
  });

  it('WEB-FR-34: exports readings and statistics as CSV and JSON', async () => {
    const h = await makeHarness();
    for (let i = 0; i < 8; i++) await h.tick({ temp: 26 + i * 0.1 });
    const range = `from=${iso(T0)}&to=${iso(h.clock.now)}`;
    const csv = await h.get(`/tanks/tank-01/export?format=csv&${range}`, users.analyst);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('.csv');
    const lines = csv.text.replace(/^﻿/, '').trim().split('\n');
    expect(lines[0]).toContain('message_id,measured_at,received_at');
    expect(lines).toHaveLength(9);
    const stats = await h.get(`/tanks/tank-01/export?format=csv&dataset=stats&${range}`, users.viewer);
    expect(stats.text).toContain('bucket_start,metric,valid_count');
    const json = await h.get(`/tanks/tank-01/export?format=json&${range}`, users.analyst);
    expect(json.body.readings).toHaveLength(8);
    expect(json.body.stats.items.length).toBeGreaterThan(0);
    expect(json.body.readings[0].quality).toBeDefined();
    expect((await h.get(`/tanks/tank-01/export?format=xml&${range}`)).status).toBe(400);
  });

  it('WEB-FR-35: deletes detailed readings older than 12 months and keeps statistics', async () => {
    const h = await makeHarness();
    h.clock.now = T0 - 400 * 86_400_000;
    for (let i = 0; i < 3; i++) await h.tick({ temp: 26 });
    h.clock.now = T0;
    for (let i = 0; i < 2; i++) await h.tick({ temp: 26 });
    expect(await runRetention(h.store, h.clock.now, 2)).toBe(3);
    const all = await h.get(`/tanks/tank-01/readings?from=${iso(T0 - 500 * 86_400_000)}&to=${iso(h.clock.now)}&limit=500`);
    expect(all.body.items).toHaveLength(2);
  });
});

describe('misc endpoints', () => {
  it('GET /health needs no token', async () => {
    const h = await makeHarness();
    const r = await h.api.get('/api/v1/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'ok', store: 'memory' });
  });
  it('unknown API path is 404 with the error shape; CORS only for configured origins', async () => {
    const h = await makeHarness();
    const r = await h.get('/nothing');
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
    const ok = await h.api.options('/api/v1/me').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const no = await h.api.options('/api/v1/me').set('Origin', 'https://evil.example');
    expect(no.headers['access-control-allow-origin']).toBeUndefined();
  });
});
