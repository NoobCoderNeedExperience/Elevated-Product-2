// Background jobs: device_offline alerts (WEB-FR-27) and 12-month retention (WEB-FR-35).
import { RETENTION_MS } from '../domain/rules.js';
import type { Store } from '../store/store.js';
import type { AlertService } from './alerts.js';

export async function runOfflineCheck(store: Store, alerts: AlertService, nowMs: number) {
  const results: Record<string, string> = {};
  for (const tankId of await store.listTankIds()) {
    const latest = await store.getLatest(tankId);
    results[tankId] = await alerts.checkOffline(tankId, latest?.last_seen_ms ?? null, nowMs);
  }
  return results;
}

/** Delete detailed readings older than 12 months, in batches. Statistics are kept. */
export async function runRetention(store: Store, nowMs: number, batch = 500): Promise<number> {
  const cutoff = nowMs - RETENTION_MS;
  let total = 0;
  for (const tankId of await store.listTankIds()) {
    for (;;) {
      const n = await store.deleteReadingsBefore(tankId, cutoff, batch);
      total += n;
      if (n < batch) break;
    }
  }
  return total;
}

export function startJobs(store: Store, alerts: AlertService, clock: () => number = Date.now) {
  let offlineBusy = false;
  const offline = setInterval(() => {
    if (offlineBusy) return;
    offlineBusy = true;
    runOfflineCheck(store, alerts, clock())
      .catch((e) => console.error(`[jobs] offline check failed: ${(e as Error).message}`))
      .finally(() => (offlineBusy = false));
  }, 5_000);
  const retentionTick = () =>
    runRetention(store, clock())
      .then((n) => n > 0 && console.log(`[jobs] retention deleted ${n} readings`))
      .catch((e) => console.error(`[jobs] retention failed: ${(e as Error).message}`));
  const retention = setInterval(retentionTick, 6 * 3600 * 1000);
  const first = setTimeout(retentionTick, 30_000);
  offline.unref();
  retention.unref();
  first.unref();
  return () => {
    clearInterval(offline);
    clearInterval(retention);
    clearTimeout(first);
  };
}
