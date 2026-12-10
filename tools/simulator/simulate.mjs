#!/usr/bin/env node
// Device simulator: sends Contract 1 readings to a running backend every 15 s,
// so the website, alerts and e-mail can be tested before the ESP32 arrives.
//
//   DEVICE_TOKEN=... node tools/simulator/simulate.mjs --url http://localhost:8080 \
//       --device dev-01 --tank tank-01 --scenario heater_fail
//
// The token is read from the DEVICE_TOKEN environment variable only, so it does
// not end up in shell history or process lists. Scenarios:
//   normal       26 °C, pH 7.1 with small noise
//   heater_fail  temperature climbs to 31 °C after 1 minute (warning, then critical)
//   ph_unplug    pH reports SENSOR_DISCONNECTED after 1 minute
//   offline      sends for 1 minute, stops for 2 minutes (device_offline alert), resumes
// Options: --interval 15 (seconds), --count N (stop after N readings), --once
import { randomBytes } from 'node:crypto';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
};
const flag = (name) => args.includes(`--${name}`);

const url = opt('url', 'http://localhost:8080').replace(/\/$/, '');
const deviceId = opt('device', 'dev-01');
const tankId = opt('tank', 'tank-01');
const scenario = opt('scenario', 'normal');
const intervalS = Number(opt('interval', '15'));
const count = flag('once') ? 1 : Number(opt('count', '0'));
const token = process.env.DEVICE_TOKEN;
if (!token) {
  console.error('Đặt biến môi trường DEVICE_TOKEN (token in ra bởi npm run provision, hoặc demo-device-token khi chạy npm run demo).');
  process.exit(2);
}

const boot = Date.now();
const runId = randomBytes(3).toString('hex');
let seq = 0;
const noise = (a) => (Math.random() - 0.5) * 2 * a;
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

function reading() {
  seq += 1;
  const elapsedS = (Date.now() - boot) / 1000;
  let temp = 26 + noise(0.1);
  if (scenario === 'heater_fail' && elapsedS > 60) temp = Math.min(31, 26 + (elapsedS - 60) / 20);
  const phErr = scenario === 'ph_unplug' && elapsedS > 60;
  return {
    schema_version: 1,
    message_id: `${deviceId}-${runId}-${seq}`,
    device_id: deviceId,
    tank_id: tankId,
    uptime_ms: Date.now() - boot,
    measured_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    temperature: { value: round(temp, 2), unit: 'degC', status: 'ok', error_code: null },
    ph: phErr
      ? { value: null, unit: 'pH', status: 'error', error_code: 'SENSOR_DISCONNECTED', calibration_id: 'ph-cal-sim' }
      : { value: round(7.1 + noise(0.02), 3), unit: 'pH', status: 'ok', error_code: null, calibration_id: 'ph-cal-sim' },
  };
}

async function send(body) {
  const res = await fetch(`${url}/api/v1/devices/${encodeURIComponent(deviceId)}/readings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  console.log(`${new Date().toISOString()} #${seq} T=${body.temperature.value ?? '—'} pH=${body.ph.value ?? body.ph.error_code} → ${res.status} ${res.status >= 400 ? text : ''}`);
}

async function tick() {
  const elapsedS = (Date.now() - boot) / 1000;
  if (scenario === 'offline' && elapsedS > 60 && elapsedS < 180) {
    console.log(`${new Date().toISOString()} (giả lập mất kết nối, không gửi)`);
    return;
  }
  try {
    await send(reading());
  } catch (e) {
    console.log(`${new Date().toISOString()} lỗi gửi: ${e.message}`);
  }
}

await tick();
let sent = 1;
if (count === 1) process.exit(0);
const timer = setInterval(async () => {
  await tick();
  sent += 1;
  if (count > 0 && sent >= count) {
    clearInterval(timer);
  }
}, intervalS * 1000);
