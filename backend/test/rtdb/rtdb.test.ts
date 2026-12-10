// Runs only on the Firebase emulators: `npm run test:emulator`.
// Checks RtdbStore against the same API flows, restart recovery (E2E-13, WEB-NFR-06)
// and the database rules (E2E-10, WEB-NFR-04).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { ref, get, set } from 'firebase/database';
import { RtdbStore } from '../../src/store/rtdb.js';
import { runOfflineCheck } from '../../src/services/jobs.js';
import { iso } from '../../src/domain/time.js';
import { makeHarness, users, T0 } from '../helpers.js';

const PROJECT = 'demo-elevated';
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST!;
let app: App;
let env: RulesTestEnvironment;

function newStore() {
  return new RtdbStore(getDatabase(app));
}

beforeAll(async () => {
  app = initializeApp({ projectId: PROJECT, databaseURL: `http://${host}?ns=${PROJECT}-default-rtdb` }, 'rtdb-tests');
  const [h, p] = host.split(':');
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    database: { host: h, port: Number(p), rules: readFileSync(new URL('../../../firebase/database.rules.json', import.meta.url), 'utf8') },
  });
});

beforeEach(async () => {
  await getDatabase(app).ref('/').remove();
});

afterAll(async () => {
  await env?.cleanup();
  await deleteApp(app);
});

describe('RtdbStore through the API', () => {
  it('stores once, answers 200 for a resend and 409 for a conflict', async () => {
    const h = await makeHarness({ store: newStore() });
    const body = h.reading({ temp: 26.2, ph: null });
    expect((await h.post(body)).status).toBe(201);
    expect((await h.post(body)).status).toBe(200);
    expect((await h.post({ ...body, uptime_ms: 1 })).status).toBe(409);
    const latest = (await h.get('/tanks/tank-01/latest')).body;
    expect(latest.temperature.value).toBe(26.2);
    expect(latest.ph).toMatchObject({ value: null, status: 'error', state: 'invalid' });
  });

  it('pages readings, keeps one alert per metric and computes statistics', async () => {
    const h = await makeHarness({ store: newStore() });
    h.clock.now = T0 + 1000;
    for (let i = 0; i < 12; i++) await h.tick({ temp: i < 6 ? 26 : 28.6 });
    const p1 = await h.get(`/tanks/tank-01/readings?from=${iso(T0)}&to=${iso(h.clock.now)}&limit=5`);
    expect(p1.body.items).toHaveLength(5);
    const p2 = await h.get(`/tanks/tank-01/readings?from=${iso(T0)}&to=${iso(h.clock.now)}&limit=5&cursor=${p1.body.next_cursor}`);
    const p3 = await h.get(`/tanks/tank-01/readings?from=${iso(T0)}&to=${iso(h.clock.now)}&limit=5&cursor=${p2.body.next_cursor}`);
    expect(p3.body.items).toHaveLength(2);
    expect(p3.body.next_cursor).toBeNull();
    const ids = [...p1.body.items, ...p2.body.items, ...p3.body.items].map((i: { message_id: string }) => i.message_id);
    expect(new Set(ids).size).toBe(12);
    const alerts = (await h.get('/tanks/tank-01/alerts')).body;
    expect(alerts.items).toHaveLength(1);
    expect(alerts.items[0].reading_count).toBe(6);
    const stats = (await h.get(`/tanks/tank-01/stats?from=${iso(T0)}&to=${iso(T0 + 180_000)}&bucket=1m`)).body;
    expect(stats.items[0].temperature.valid_count).toBe(4);
    const settings = await h.put('/tanks/tank-01/settings', { alert_emails: [] });
    expect(settings.body.alert_emails).toEqual([]);
    expect((await h.get('/tanks/tank-01/settings')).body.alert_emails).toEqual([]);
  });

  it('E2E-13 / WEB-NFR-06: after a restart, readings and active alerts remain and a resend gets 200', async () => {
    const first = await makeHarness({ store: newStore() });
    const body = first.reading({ temp: 29 });
    expect((await first.post(body)).status).toBe(201);
    // "Restart": a new store and new services on the same database.
    const second = await makeHarness({ store: newStore() });
    second.clock.now = first.clock.now + 60_000;
    expect((await second.post(body)).status).toBe(200);
    const alerts = (await second.get('/tanks/tank-01/alerts?status=active')).body;
    expect(alerts.items).toHaveLength(1);
    expect(alerts.items[0].metric).toBe('temperature');
  });

  it('raises and closes device_offline on the real database', async () => {
    const h = await makeHarness({ store: newStore() });
    await h.post(h.reading());
    expect((await runOfflineCheck(h.store, h.alerts, h.clock.now + 46_000))['tank-01']).toBe('opened');
    await h.post(h.reading());
    expect((await h.get('/tanks/tank-01/alerts?status=active')).body.items).toHaveLength(0);
  });

  it('members and e-mail lookup work through the indexes', async () => {
    const h = await makeHarness({ store: newStore() });
    await h.store.putUser({ uid: 'u-new', email: 'New@Example.com' });
    const r = await h.put('/tanks/tank-01/members', { email: 'new@example.com', role: 'analyst' });
    expect(r.status).toBe(200);
    expect((await h.get('/me', { uid: 'u-new', email: 'new@example.com' })).body.tanks[0]).toMatchObject({ tank_id: 'tank-01', role: 'analyst' });
  });
});

describe('database rules (E2E-10, WEB-NFR-04)', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.database();
      await set(ref(db, 'tank_members/tank-01/member-uid'), 'viewer');
      await set(ref(db, 'tanks/tank-01'), { tank_id: 'tank-01', name: 'Bể' });
      await set(ref(db, 'latest/tank-01'), { tank_id: 'tank-01', last_seen_ms: 1 });
      await set(ref(db, 'readings/tank-01/dev-01~m1'), { received_ms: 1 });
      await set(ref(db, 'devices/dev-01'), { tank_id: 'tank-01', token_sha256: 'abc' });
    });
  });

  it('lets a member read their tank', async () => {
    const db = env.authenticatedContext('member-uid').database();
    await assertSucceeds(get(ref(db, 'tanks/tank-01')));
    await assertSucceeds(get(ref(db, 'latest/tank-01')));
    await assertSucceeds(get(ref(db, 'readings/tank-01')));
    await assertSucceeds(get(ref(db, 'tank_members/tank-01/member-uid')));
  });

  it('refuses every client write, even from a member', async () => {
    const db = env.authenticatedContext('member-uid').database();
    await assertFails(set(ref(db, 'readings/tank-01/fake'), { received_ms: 2 }));
    await assertFails(set(ref(db, 'tank_members/tank-01/member-uid'), 'admin'));
    await assertFails(set(ref(db, 'settings/tank-01'), { thresholds: {} }));
  });

  it('refuses reads by non-members, signed-out users, and of device records', async () => {
    const other = env.authenticatedContext('other-uid').database();
    await assertFails(get(ref(other, 'latest/tank-01')));
    await assertFails(get(ref(other, 'tank_members/tank-01/member-uid')));
    const anon = env.unauthenticatedContext().database();
    await assertFails(get(ref(anon, 'tanks/tank-01')));
    const member = env.authenticatedContext('member-uid').database();
    await assertFails(get(ref(member, 'devices/dev-01')));
    await assertFails(get(ref(member, 'tank_members/tank-01')));
  });
});

// keep `users` import used for type inference in some editors
void users;
