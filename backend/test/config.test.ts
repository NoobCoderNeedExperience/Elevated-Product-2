import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('demo device switch', () => {
  it('runs the built-in demo device by default in demo mode', () => {
    expect(loadConfig({}, ['node', 'index', '--demo']).demoDevice).toBe(true);
  });
  it('turns it off with --no-device or DEMO_DEVICE=false', () => {
    expect(loadConfig({}, ['node', 'index', '--demo', '--no-device']).demoDevice).toBe(false);
    expect(loadConfig({ DEMO_DEVICE: 'false' }, ['node', 'index', '--demo']).demoDevice).toBe(false);
  });
  it('never runs outside demo mode', () => {
    expect(loadConfig({ DEMO_DEVICE: 'true' }, ['node', 'index']).demoDevice).toBe(false);
  });
});
