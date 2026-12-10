// Create a tank, register its device and make a person its admin.
//
//   npm run provision -- --tank tank-01 --name "Bể cá phòng khách" --device dev-01 --admin-email ban@example.com
//
// The admin must have signed in to the website once (so a Firebase Auth account exists).
// A new random device token is printed ONCE; only its SHA-256 is stored (WEB-NFR-03).
// Put the token into firmware/include/secrets.h on your own computer and never commit it.
// Add --rotate-token to replace the token of an existing device.
import 'dotenv/config';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { loadConfig } from '../src/config.js';
import { initFirebase } from '../src/firebase.js';
import { RtdbStore } from '../src/store/rtdb.js';
import { hashToken, newDeviceToken } from '../src/auth/tokens.js';
import { ID_PATTERN } from '../src/domain/contract.js';
import { iso } from '../src/domain/time.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const tankId = arg('tank');
  const deviceId = arg('device');
  const name = arg('name') ?? tankId;
  const adminEmail = arg('admin-email');
  const rotate = process.argv.includes('--rotate-token');
  if (!tankId || !deviceId || !ID_PATTERN.test(tankId) || !ID_PATTERN.test(deviceId)) {
    console.error('Cần --tank <id> và --device <id> (chữ, số, - hoặc _).');
    process.exit(2);
  }
  const cfg = loadConfig(process.env, []);
  const app = initFirebase(cfg);
  const store = new RtdbStore(getDatabase(app));
  const now = iso(Date.now());

  if (!(await store.getTank(tankId))) {
    await store.putTank({ tank_id: tankId, name: name!, created_at: now });
    console.log(`Đã tạo bể ${tankId} (${name}).`);
  } else {
    console.log(`Bể ${tankId} đã có.`);
  }

  const existing = await store.getDevice(deviceId);
  if (existing && existing.tank_id !== tankId) {
    console.error(`Thiết bị ${deviceId} đang thuộc bể ${existing.tank_id}. Dừng lại.`);
    process.exit(1);
  }
  if (!existing || rotate) {
    const token = newDeviceToken();
    await store.putDevice({ device_id: deviceId, tank_id: tankId, token_sha256: hashToken(token), created_at: existing?.created_at ?? now });
    console.log('');
    console.log('DEVICE TOKEN (chỉ hiện một lần, chép vào firmware/include/secrets.h, KHÔNG commit):');
    console.log(token);
    console.log('');
  } else {
    console.log(`Thiết bị ${deviceId} đã có token. Thêm --rotate-token để tạo token mới.`);
  }

  if (adminEmail) {
    try {
      const user = await getAuth(app).getUserByEmail(adminEmail);
      await store.putUser({ uid: user.uid, email: user.email ?? adminEmail });
      await store.setRole(tankId, user.uid, 'admin');
      console.log(`${adminEmail} là quản trị viên của ${tankId}.`);
    } catch {
      console.error(`Không tìm thấy tài khoản ${adminEmail}. Người này cần đăng nhập website một lần, rồi chạy lại lệnh.`);
      process.exit(1);
    }
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
