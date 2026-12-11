# Cài Firebase, e-mail và đưa website lên mạng

Các bước này cần **tài khoản của nhóm** (Google/Firebase, Render, Gmail), nên nhóm tự làm. Không bước nào tốn tiền: Firebase gói Spark (miễn phí) và Render gói Free là đủ cho một bể. Không commit bất kỳ khoá, mật khẩu hay token nào vào repo (DEV-NFR-10, WEB-NFR-03); `.gitignore` đã chặn `.env`, `secrets.h` và file khoá service account.

Thời gian: khoảng 45 phút.

## Dự án Firebase của nhóm (đã cài ngày 11/12/2026)

Đã có sẵn, các bước 1, 2, 3 (bật đăng nhập) và 4 (đăng ký web app) bên dưới **không cần làm lại**:

| Mục | Giá trị |
|---|---|
| Project ID | `elevated-smart-aquarium` |
| Gói | Spark (miễn phí, chưa bật thanh toán) |
| Realtime Database | `https://elevated-smart-aquarium-default-rtdb.asia-southeast1.firebasedatabase.app` (Singapore) |
| Quy tắc database | đã đưa lên đúng nội dung `firebase/database.rules.json` |
| Authentication | đã bật **Email/Password** và **Google** |
| Web app | `elevated-aquarium-web` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `elevated-smart-aquarium.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `elevated-smart-aquarium` |
| `VITE_FIREBASE_APP_ID` | `1:591904726455:web:fb257f35989400d1da9c32` |
| `VITE_FIREBASE_API_KEY` | chép từ **Project settings → General → Your apps → elevated-aquarium-web** (không commit) |

`firebase/.firebaserc` đã trỏ sẵn tới `elevated-smart-aquarium`, nên `firebase deploy --only database` chạy được ngay sau khi `firebase login`.

Lưu ý: database đang có **dữ liệu mẫu cũ** (`devices`, `feeding_schedules`, `readings/dev-01_…`, `seed_metadata`, `schema_version`, `tanks`, đều có `is_mock_data: true`) từ phiên bản trước. Backend này không dùng các nhánh đó; nên xoá chúng trong console trước khi chạy `npm run provision` để tránh lẫn với `tanks/tank-01` mới.

Còn lại cho nhóm: bước 3.2 (tạo tài khoản thành viên), bước 5 (khoá service account, provision bể và thiết bị), bước 6 (Render), bước 7 (SMTP).

## 1. Tạo dự án Firebase
1. Vào <https://console.firebase.google.com>, **Add project**, đặt tên (ví dụ `elevated-aquarium`). Có thể tắt Google Analytics.
2. Ghi lại **Project ID** (dạng `elevated-aquarium-xxxxx`).

## 2. Realtime Database và quy tắc bảo mật
1. **Build → Realtime Database → Create database**, chọn vùng **Singapore (asia-southeast1)**, chọn **Start in locked mode**.
2. Chép URL database (dạng `https://<project-id>-default-rtdb.asia-southeast1.firebasedatabase.app`).
3. Đưa quy tắc trong repo lên (chặn mọi ghi từ trình duyệt, chỉ thành viên bể được đọc — WEB-NFR-04):
   ```bash
   cd firebase
   cp .firebaserc.example .firebaserc          # sửa "your-firebase-project-id" thành Project ID
   npx -y firebase-tools@15.39.0 login
   npx -y firebase-tools@15.39.0 deploy --only database --config firebase.json
   ```

## 3. Đăng nhập (Firebase Authentication)
1. **Build → Authentication → Get started**. Bật **Email/Password** và **Google**.
2. **Users → Add user**: tạo tài khoản cho từng thành viên nhóm (website không có trang tự đăng ký; quản trị viên thêm người vào bể ở trang Cài đặt bằng e-mail).
3. **Settings → Authorized domains**: sau bước 6, thêm tên miền website (ví dụ `elevated-aquarium.onrender.com`).

## 4. Cấu hình web app (công khai, dùng cho website)
1. **Project settings → General → Your apps → Web (</>)**, đăng ký app.
2. Chép 4 giá trị `apiKey`, `authDomain`, `projectId`, `appId`. Đây là cấu hình công khai (nằm trong trình duyệt), nhưng vẫn để ngoài repo:
   - chạy trên máy: `frontend/.env.local` (copy từ `frontend/.env.example`, đặt `VITE_AUTH_MODE=firebase`);
   - trên Render: biến môi trường `VITE_FIREBASE_*` (bước 6).

## 5. Khoá service account cho backend (bí mật)
1. **Project settings → Service accounts → Generate new private key**. Lưu file JSON **ngoài thư mục repo**, ví dụ `~/keys/elevated-service-account.json`.
2. Tạo `backend/.env` từ `backend/.env.example`:
   ```bash
   cd backend && cp .env.example .env
   ```
   Điền `FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_URL` và một trong hai:
   - `GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/ngoài/repo/key.json` (chạy trên máy), hoặc
   - `FIREBASE_SERVICE_ACCOUNT_BASE64=` kết quả của `base64 -w0 key.json` (macOS: `base64 -i key.json`) — dùng cho Render.
3. Tạo bể, thiết bị và gán quản trị viên (e-mail phải là tài khoản đã tạo ở bước 3):
   ```bash
   npm ci
   npm run provision -- --tank tank-01 --name "Bể cá phòng khách" --device dev-01 --admin-email <email-quan-tri>
   ```
   Lệnh in **DEVICE TOKEN một lần duy nhất**. Chép nó thẳng vào `firmware/include/secrets.h` (xem `docs/bring-up.md`), không dán vào chat, tài liệu hay commit. Mất token thì chạy lại với `--rotate-token`.

## 6. Đưa backend + website lên Render
1. Đẩy repo lên GitHub (đã có). Vào <https://render.com>, đăng nhập bằng GitHub.
2. **New → Blueprint**, chọn repo này. Render đọc `render.yaml` và tạo dịch vụ `elevated-aquarium` (Docker, vùng Singapore).
3. Điền các biến đánh dấu “sync: false”:
   | Biến | Giá trị |
   |---|---|
   | `FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_URL` | từ bước 1–2 |
   | `FIREBASE_SERVICE_ACCOUNT_BASE64` | từ bước 5 |
   | `CORS_ORIGINS`, `PUBLIC_WEB_URL` | `https://<tên-dịch-vụ>.onrender.com` |
   | `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | từ bước 4 |
   | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | bước 7 (để trống thì e-mail chỉ được ghi log) |
4. Website và API chạy chung một địa chỉ. Kiểm tra `https://<tên-dịch-vụ>.onrender.com/api/v1/health` trả `"status":"ok"`.
5. Thêm tên miền này vào **Authorized domains** (bước 3.3) và vào `API_BASE_URL` của firmware.

Lưu ý: Render chuyển các biến môi trường thành build argument của Docker, nên `VITE_FIREBASE_*` được đưa vào lúc build website. Nếu trang đăng nhập báo thiếu cấu hình Firebase, chọn **Manual Deploy → Clear build cache & deploy** sau khi điền biến. Gói Free có giới hạn giờ chạy mỗi tháng và có thể “ngủ” khi không có truy cập; thiết bị gửi mỗi 15 giây nên dịch vụ luôn có truy cập. Kiểm tra giới hạn hiện tại của gói Free trên trang Render trước buổi chạy 48 giờ (SYS-NFR-05).

## 7. E-mail cảnh báo (SMTP Gmail)
1. Dùng một tài khoản Gmail riêng cho nhóm, bật **xác minh 2 bước**, tạo **App Password** (Google Account → Security → App passwords).
2. Điền `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER=<gmail>`, `SMTP_PASS=<app password>`, `MAIL_FROM=Elevated Aquarium <gmail>`.
3. Ở trang **Cài đặt** của website, điền e-mail nhận cảnh báo (để trống thì gửi cho quản trị viên). Thử HW-07 bằng `tools/simulator` với kịch bản `heater_fail`.

## Chạy thử trên máy không cần Firebase
```bash
cd backend && npm ci && npm run demo        # API + dữ liệu mẫu 7 ngày, cổng 8080, thiết bị giả sẵn gửi mỗi 15 giây
cd frontend && npm ci && npm run dev        # http://localhost:5173, bấm “Vào với vai trò Quản trị”
```
Để thử kịch bản lỗi bằng bộ giả lập, chạy `npm run demo:sim` thay cho `npm run demo` (tắt thiết bị giả sẵn có), rồi:
```bash
DEVICE_TOKEN=demo-device-token node tools/simulator/simulate.mjs --scenario heater_fail
```
Chế độ demo dùng bộ nhớ tạm (mất dữ liệu khi tắt) và đăng nhập giả; backend từ chối cả hai khi `NODE_ENV=production`.
