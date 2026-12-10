// Contract 1 cross-check (tools/contract-test): run the real firmware core in
// the desktop simulator and post every body it would send to the backend.
// Skipped when no C++ compiler is available.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeHarness } from './helpers.js';

const fw = resolve(dirname(fileURLToPath(import.meta.url)), '../../firmware');
const sim = resolve(fw, '.build/device_sim');

function buildSim(): boolean {
  try {
    execFileSync('make', ['-C', fw, 'sim'], { stdio: 'ignore' });
    return existsSync(sim);
  } catch {
    return false;
  }
}

const available = existsSync(resolve(fw, 'Makefile')) && buildSim();

function bodies(scenario: string, minutes: number): Array<Record<string, unknown>> {
  const out = execFileSync(sim, ['--scenario', scenario, '--minutes', String(minutes)], { encoding: 'utf8' });
  return out
    .split('\n')
    .filter((l) => l.startsWith('READING '))
    .map((l) => JSON.parse(l.slice('READING '.length)) as Record<string, unknown>);
}

describe.skipIf(!available)('firmware simulator ↔ backend (Contract 1)', () => {
  for (const scenario of ['normal', 'heater_fail', 'ph_unplug', 'temp_unplug', 'wifi_outage', 'unsynced']) {
    it(`accepts every reading of scenario ${scenario}, and resends get 200`, async () => {
      const list = bodies(scenario, 6);
      expect(list.length).toBeGreaterThan(10);
      const h = await makeHarness();
      const lastMeasured = Math.max(...list.map((b) => (typeof b.measured_at === 'string' ? Date.parse(b.measured_at) : 0)));
      h.clock.now = Math.max(lastMeasured, Date.parse('2026-12-12T00:00:00Z')) + 1000;
      for (const b of list) {
        const res = await h.post(b);
        expect(res.status, JSON.stringify(res.body)).toBe(201);
      }
      const again = await h.post(list[0]);
      expect(again.status).toBe(200);
      const latest = await h.get('/tanks/tank-01/latest');
      expect(latest.status).toBe(200);
    });
  }
});
