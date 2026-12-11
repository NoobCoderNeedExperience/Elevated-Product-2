# Elevated Smart Aquarium — Danh sách công việc (task breakdown)

Tài liệu này chia toàn bộ sản phẩm thành các công việc cụ thể và nối mỗi việc với mã yêu cầu trong
*Requirement Specification Document – Team 2* (DEV/WEB/SYS, FR/NFR). Cột **Trạng thái** cho biết
việc đã xong trong repo, hay còn chờ phần cứng, chờ dự án Firebase thật hoặc chờ nhóm.

Ký hiệu trạng thái:

- ✅ **Xong** — đã có trong repo và đã chạy test được trên máy (không cần phần cứng).
- 🔧 **Chờ phần cứng** — code đã sẵn sàng, cần ESP32/cảm biến/bản in 3D để chạy và kiểm tra.
- 🔑 **Chờ tài khoản** — cần nhóm tạo dự án Firebase, SMTP hoặc nơi deploy (không ai khác làm thay được).
- 👥 **Việc của nhóm** — đo đạc, lắp ráp, quyết định hoặc kiểm thử thực tế.

Cập nhật lần cuối: 10/12/2026.

## 0. Tổ chức repo và quy trình

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-00 | Cấu trúc monorepo: `firmware/`, `backend/`, `frontend/`, `firebase/`, `hardware/`, `tools/`, `docs/` | — | ✅ | README.md |
| T-01 | `.gitignore` chặn secret, `.env.example`, `secrets.h.example` | DEV-NFR-10, WEB-NFR-03 | ✅ | `.gitignore` |
| T-02 | CI GitHub Actions: test backend, frontend, firmware core, build ESP32 bằng PlatformIO, quét secret | WEB-NFR-09, DEV-NFR-10 | ✅ | `.github/workflows/ci.yml` |
| T-03 | Interface contracts v1 (bỏ phần cho ăn theo scope mới) | SYS-NFR-09 | ✅ | `docs/contracts.md` |
| T-04 | Tài liệu API backend | WEB-NFR-09 | ✅ | `docs/api.md` |

## 1. Thiết bị cảm biến (DEV) — firmware ESP32

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-10 | Lõi firmware thuần C++ (không phụ thuộc Arduino) để unit test trên máy | DEV-FR-01…16 | ✅ | `firmware/lib/aquarium_core` |
| T-11 | Đọc DS18B20 không chặn (1 mẫu/giây), phát hiện rút dây (-127), giá trị 85 °C lúc bật nguồn | DEV-FR-01, 04, 05 | ✅ code / 🔧 đo thật | `firmware/src/hal_esp32.cpp` |
| T-12 | Đọc pH qua ADC1 (GPIO34), lọc trung vị, chuyển điện áp → pH theo hiệu chuẩn | DEV-FR-02, DEV-NFR-02 | ✅ code / 🔧 đo thật | `ph_calibration.*` |
| T-13 | Hiệu chuẩn pH 2–3 điểm (4.01 / 6.86 / 9.18) qua Serial, lưu NVS, sinh `calibration_id` | DEV-FR-02, 03, UC-7 | ✅ code / 🔧 với dung dịch chuẩn | `cli.*`, `ph_calibration.*`, NVS trong `hal_esp32.cpp` |
| T-14 | Trạng thái riêng từng cảm biến (`ok`/`error`/`missing`), `value: null` khi lỗi, `OUT_OF_RANGE` | DEV-FR-04…07 | ✅ (unit test) | `sample_validation.*` |
| T-15 | Gói bản tin Contract 1 mỗi 15 s, `message_id` duy nhất (có boot id) | DEV-FR-08, DEV-NFR-03, 06 | ✅ (unit test) | `reading_builder.*` |
| T-16 | NTP, `measured_at` UTC; trước khi đồng bộ gửi `measured_at: null` + `uptime_ms` | DEV-FR-09, 10 | ✅ code / 🔧 HW-03 | `main.cpp` |
| T-17 | Bearer token thiết bị, HTTPS (CA gốc công khai), HTTP chỉ cho mạng LAN khi thử | DEV-FR-11, WEB-NFR-02 | ✅ code / 🔑 URL thật | `uplink.*`, `firmware/src/hal_esp32.cpp` |
| T-18 | Hàng đợi offline (480 bản tin ≈ 2 giờ), gửi lại cùng `message_id`, backoff | DEV-FR-12 | ✅ (unit test) | `reading_queue.*` |
| T-19 | Tự kết nối lại Wi-Fi/backend không cần reset, watchdog | DEV-FR-13, DEV-NFR-05 | ✅ code / 🔧 HW-02, HW-08 | `main.cpp` |
| T-20 | LCD 16×2: nhiệt độ 0.1 °C, pH 0.01, `TEMP INVALID` / `TEMP STALE` / `PH INVALID`, trạng thái Wi-Fi | DEV-FR-14…16, DEV-NFR-04 | ✅ (unit test bố cục) / 🔧 LCD thật | `lcd_format.*` |
| T-21 | Hai task FreeRTOS: cảm biến + LCD (core 1), mạng (core 0) để không chặn nhau | DEV-FR-01, DEV-NFR-04 | ✅ code / 🔧 | `main.cpp` |
| T-22 | Chương trình mô phỏng chạy trên máy (cảm biến giả) in bản tin + LCD | — | ✅ | `firmware/sim/` |
| T-23 | Contract test: bản tin firmware sinh ra được backend chấp nhận (201) | SYS-NFR-09 | ✅ | `backend/test/firmware-contract.test.ts` (`tools/contract-test`) |
| T-24 | Build ESP32 (`pio run -e esp32dev`) | — | ✅ trên CI / 🔧 nạp vào board | CI |

## 2. Nền tảng web (WEB) — backend

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-30 | Express + TypeScript, lớp `Store` (bộ nhớ cho test/dev, Firebase RTDB cho thật) | WEB-NFR-06 | ✅ | `backend/src` |
| T-31 | Xác thực thiết bị bằng token, lưu SHA-256, khớp `device_id` URL/body/token | DEV-FR-11, WEB-FR-04, WEB-NFR-03 | ✅ | `auth/tokens.ts`, `services/ingest.ts` |
| T-32 | Kiểm tra schema Contract 1 (400), `schema_version` ≠ 1 → 400, tương lai > 60 s → 400 | WEB-FR-05, 08, SYS-NFR-09 | ✅ | `domain/contract.ts` |
| T-33 | Lưu một lần (201), gửi lại giống hệt (200), cùng ID khác nội dung (409), `received_at` | WEB-FR-06, 07, 09 | ✅ | `services/ingest.ts` |
| T-34 | Sửa lỗi R1: xử lý một bản tin chỉ đọc số node cố định, không đọc toàn bộ lịch sử | WEB-NFR-01 | ✅ | `services/ingest.ts` |
| T-35 | Online (45 s), stale riêng từng chỉ số (30 s), gửi bù không thành số đo hiện tại | WEB-FR-10, 11, SYS-NFR-07 | ✅ | `services/views.ts` |
| T-36 | Lịch sử phân trang theo `received_at` (≤ 500/trang, cursor) | WEB-FR-15 | ✅ | `app.ts`, `services/views.ts` |
| T-37 | Ngưỡng theo bể (mặc định 24–28 °C, pH 6.5–7.5), kiểm tra min < max | WEB-FR-16, 17 | ✅ | `services/settings.ts` |
| T-38 | Cảnh báo ngưỡng: warning/critical, một bản ghi mỗi bể+chỉ số, trễ đóng 0.2 °C / 0.05 pH, bỏ qua lỗi/uncalibrated | WEB-FR-18…22 | ✅ | `services/alerts.ts` |
| T-39 | E-mail SMTP: khi mở và khi lên critical, tối đa 1 thư/15 phút/mức, timeout 10 s + 1 lần thử lại, không chặn telemetry | WEB-FR-25, 26, WEB-NFR-05 | ✅ (transport test) / 🔑 SMTP thật (R3) | `services/mailer.ts` |
| T-40 | Sửa lỗi R2: mở cảnh báo `device_offline` sau 45 s, đóng khi có telemetry | WEB-FR-27 | ✅ | `services/jobs.ts` |
| T-41 | Ghi hiệu chuẩn pH, cờ `uncalibrated` khi lệch > 0.1 pH | WEB-FR-28, 29 | ✅ | `app.ts`, `services/ingest.ts` |
| T-42 | Thống kê 1 phút UTC (valid/error/missing, avg/min/max), loại mẫu lỗi/uncalibrated/chưa đồng bộ giờ | WEB-FR-30 | ✅ | `services/ingest.ts`, `services/views.ts` |
| T-43 | Tóm tắt min/mean/max/thời gian ngoài ngưỡng | WEB-FR-33 | ✅ | `services/views.ts` |
| T-44 | Xuất JSON/CSV: readings, thống kê 1 phút, cờ chất lượng | WEB-FR-34 | ✅ | `services/views.ts`, `app.ts` |
| T-45 | Xoá readings chi tiết cũ hơn 12 tháng | WEB-FR-35 | ✅ | `services/jobs.ts` |
| T-46 | Phân quyền: admin / viewer / analyst; 403 cho người ngoài bể | WEB-FR-02, 03 | ✅ | `auth/users.ts`, `app.ts` |
| T-47 | Script cấp phát: tạo bể, thiết bị, token, gán admin | UC-1 | ✅ / 🔑 chạy với Firebase thật | `backend/scripts/provision.ts` |
| T-48 | `GET /api/v1/health` cho uptime monitor | SYS-NFR-05 | ✅ | `app.ts` |
| T-49 | Dockerfile + hướng dẫn deploy (Render), backend phục vụ luôn website | WEB-NFR-02 | ✅ / 🔑 deploy thật | `Dockerfile`, `render.yaml` |

## 3. Cơ sở dữ liệu Firebase

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-50 | Rules RTDB: cấm mọi ghi từ client, chỉ thành viên bể được đọc | WEB-NFR-04 | ✅ | `firebase/database.rules.json` |
| T-51 | Index cho `received_ms`, `opened_at`, `recorded_at`, `email`; cấu hình emulator | WEB-NFR-01 | ✅ | `firebase/firebase.json` |
| T-52 | Test rules và RtdbStore trên Firebase Emulator | WEB-NFR-04 | ✅ 8/8 trên emulator | `backend/test/rtdb/` |
| T-53 | Tạo dự án Firebase thật, bật Auth Email/Password, RTDB, tải service account | — | 🔑 | `docs/setup-firebase.md` |

## 4. Website (React)

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-60 | Đăng nhập Firebase, chuyển hướng khi chưa đăng nhập; chế độ demo không cần Firebase | WEB-FR-01 | ✅ | `frontend/src/lib/auth.tsx` |
| T-61 | Dashboard: giá trị, tuổi dữ liệu, badge Online/Offline, “Dữ liệu cũ”, “Không có dữ liệu hợp lệ”, banner cảnh báo, tự làm mới 15 s | WEB-FR-12…14, 23 | ✅ | `pages/Dashboard.tsx` |
| T-62 | Analytics: biểu đồ + đường trung bình trượt, bộ lọc ngày/tuần lưu trên URL, min/mean/max/thời gian ngoài ngưỡng, nút xuất | WEB-FR-31…34 | ✅ | `pages/Analytics.tsx` |
| T-63 | Alerts: danh sách đang mở/đã đóng, chỉ số, mức độ, thời gian | WEB-FR-24 | ✅ | `pages/Alerts.tsx` |
| T-64 | Settings: ngưỡng, e-mail nhận cảnh báo, hiệu chuẩn pH, thành viên; viewer chỉ xem | WEB-FR-03, 16, 28 | ✅ | `pages/Settings.tsx` |
| T-65 | Tiếng Việt, 375 px và 1280 px, dùng bàn phím, tôn trọng reduced-motion, giờ Asia/Ho_Chi_Minh | WEB-NFR-07, SYS-NFR-08 | ✅ code / 👥 kiểm tra tay | `styles.css` |
| T-66 | Test tự động cho mỗi trang | WEB-NFR-09 | ✅ | `frontend/test/` |

## 5. Cơ khí và in 3D

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-70 | P3 · Giá đỡ đầu dò DS18B20 dán keo vào kính, tháo đầu dò bằng tay | DEV-NFR-08, 09 | ✅ CAD / 🔧 in + thử | `hardware/cad/ds18b20_holder.scad` |
| T-71 | P4 · Giá đỡ đầu dò pH dán keo vào kính, có lồng bảo vệ bầu thuỷ tinh | DEV-NFR-08, 09 | ✅ CAD / 🔧 | `hardware/cad/ph_probe_holder.scad` |
| T-72 | P2 · Nắp hộp: cửa sổ LCD, trụ bắt LCD, lưỡi đóng khe dây | DEV-NFR-08 | ✅ CAD / 🔧 | `hardware/cad/box_lid.scad` |
| T-73 | P1 · Đế hộp in 3D cỡ iPhone 17 (149,6 × 71,5 × 27,6 mm), dán ngoài kính, chứa ESP32 và mạch pH | DEV-NFR-08 (không có chứng nhận IP65, xem README) | ✅ CAD / 🔧 | `hardware/cad/box_base.scad` |
| T-74 | P5 · Kẹp đi dây cáp dán vào kính | DEV-NFR-08 | ✅ CAD / 🔧 | `hardware/cad/cable_clip.scad` |
| T-75 | Đo kích thước thật bằng thước kẹp, sửa tham số, in thử | — | 👥 | `hardware/cad/README.md` |
| T-76 | Thử 48 h vật liệu (MAT-005) | DEV-NFR-08 | 👥 18–19/12 | `docs/test_results.md` |

## 6. Điện và lắp ráp

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-80 | Sơ đồ đấu dây + bảng chân ESP32 | C1, C3, C4, C5 | ✅ | `hardware/wiring.md`, `hardware/wiring.svg` |
| T-81 | Chia áp cho ngõ ra pH (≤ 3.0 V vào ADC), chuyển mức I2C 5 V ↔ 3.3 V | DEV-NFR-07 | ✅ thiết kế / 🔧 đo bằng đồng hồ | `hardware/wiring.md` |
| T-82 | Bảng tính công suất nguồn 5 V | DEV-NFR-07 | ✅ | `hardware/wiring.md` |
| T-83 | BOM đầy đủ | — | ✅ | `hardware/bom.csv` |
| T-84 | Lắp ráp, đo điện áp trước khi cắm ESP32 | DEV-NFR-07 | 🔧👥 | `docs/bring-up.md` |

## 7. Kiểm thử và nghiệm thu

| ID | Công việc | Yêu cầu | Trạng thái | Kết quả |
| --- | --- | --- | --- | --- |
| T-90 | Test backend (unit + API, mã E2E-xx) | WEB-FR-*, WEB-NFR-* | ✅ | `backend/test` |
| T-91 | Test firmware core trên máy | DEV-FR-* | ✅ | `firmware/test` |
| T-92 | Simulator thiết bị (kịch bản: bình thường, hỏng sưởi, rút pH, mất Wi-Fi) | UC-3…5 | ✅ | `tools/simulator` |
| T-93 | HW-01…HW-09 với ESP32 và bể thật | DEV-NFR-*, SYS-NFR-* | 🔧👥 18–19/12 | `docs/test_results.md` |
| T-94 | Chạy 48 h (HW-08), theo dõi Firebase usage | WEB-NFR-01, SYS-NFR-05, 06 | 🔧👥 | `docs/bring-up.md` |
| T-95 | Chạy thử toàn hệ thống ở chế độ production trên Firebase emulator (Auth thật, RTDB, provision, giả lập thiết bị, website) | WEB-NFR-02, 04 | ✅ | `tools/smoke/prod-on-emulator.sh` |
| T-96 | Test website (đăng nhập, Dashboard, Analytics, Alerts, Settings) | WEB-NFR-09 | ✅ 18/18 | `frontend/test/` |

## Ngoài phạm vi (theo spec 1.2)

Cho cá ăn/servo (Contract 2 cũ), điều khiển sưởi/bơm, đo oxy hoà tan/amoniac, ứng dụng điện thoại riêng.
