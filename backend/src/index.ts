// Entry point. `npm run demo` starts with an in-memory store, sample data and a simulated device.
import 'dotenv/config';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { DevUserAuth, FirebaseUserAuth, type UserAuthProvider } from './auth/users.js';
import { MemoryStore } from './store/memory.js';
import { RtdbStore } from './store/rtdb.js';
import type { Store } from './store/store.js';
import { AlertService } from './services/alerts.js';
import { IngestService } from './services/ingest.js';
import { Mailer, createTransport } from './services/mailer.js';
import { startJobs } from './services/jobs.js';
import { seedDemo, startDemoDevice } from './demo/seed.js';
import { initFirebase } from './firebase.js';

async function main() {
  const cfg = loadConfig();
  let store: Store;
  let userAuth: UserAuthProvider;
  const needsFirebase = cfg.store === 'rtdb' || cfg.authMode === 'firebase';
  const fbApp = needsFirebase ? initFirebase(cfg) : null;
  store = cfg.store === 'rtdb' ? new RtdbStore(getDatabase(fbApp!)) : new MemoryStore();
  userAuth = cfg.authMode === 'firebase' ? new FirebaseUserAuth(getAuth(fbApp!)) : new DevUserAuth(store);
  if (cfg.authMode === 'dev') console.warn('[auth] DEV MODE: tokens "dev:<uid>:<email>" are accepted. Never use this in production.');

  const mailer = new Mailer(createTransport(cfg.mail));
  const alerts = new AlertService({ store, mailer, publicWebUrl: cfg.publicWebUrl });
  const ingest = new IngestService(store, alerts);
  const app = createApp({
    store,
    userAuth,
    ingest,
    alerts,
    corsOrigins: cfg.corsOrigins,
    serveWebDir: cfg.serveWebDir,
    trustProxy: cfg.trustProxy,
    version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? process.env.npm_package_version,
  });

  if (cfg.demo) {
    const info = await seedDemo(store, ingest, alerts);
    if (cfg.demoDevice) {
      startDemoDevice(ingest, info);
      console.log('[demo] tank-01 seeded with 7 days of readings; a simulated device sends every 15 s.');
    } else {
      console.log('[demo] tank-01 seeded with 7 days of readings; built-in device off, send readings with tools/simulator.');
    }
    console.log('[demo] sign in on the website with the demo buttons (admin / viewer / analyst).');
  }
  if (cfg.jobsEnabled) startJobs(store, alerts);

  const server = app.listen(cfg.port, () => {
    console.log(`[api] listening on :${cfg.port} (store=${store.kind}, auth=${userAuth.mode}, mail=${cfg.mail.transport})`);
  });
  const shutdown = () => {
    server.close(() => void mailer.idle().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
