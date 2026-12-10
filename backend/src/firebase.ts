// Firebase Admin initialisation. Credentials come from the environment, never from the repo.
// With FIREBASE_DATABASE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST set, the Admin SDK talks
// to the local emulators instead.
import { cert, getApps, initializeApp, applicationDefault, type App } from 'firebase-admin/app';
import type { Config } from './config.js';

export function initFirebase(cfg: Config): App {
  if (getApps().length) return getApps()[0]!;
  const emulator = !!process.env.FIREBASE_DATABASE_EMULATOR_HOST;
  const projectId = cfg.firebase.projectId ?? (emulator ? 'demo-elevated' : undefined);
  let databaseURL = cfg.firebase.databaseUrl;
  if (!databaseURL && emulator) {
    databaseURL = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}?ns=${projectId}-default-rtdb`;
  }
  if (!databaseURL) throw new Error('FIREBASE_DATABASE_URL is required when STORE=rtdb (see docs/setup-firebase.md).');
  if (cfg.firebase.serviceAccountBase64) {
    const json = JSON.parse(Buffer.from(cfg.firebase.serviceAccountBase64, 'base64').toString('utf8'));
    return initializeApp({ credential: cert(json), databaseURL, projectId: projectId ?? json.project_id });
  }
  if (emulator) return initializeApp({ databaseURL, projectId });
  // GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json outside the repo.
  return initializeApp({ credential: applicationDefault(), databaseURL, projectId });
}
