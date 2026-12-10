# Elevated Smart Aquarium – Backend API (v1)

Gốc: `/api/v1`. JSON, UTF-8, thời gian UTC ISO 8601. Lỗi: `{"error":{"code","message","details"}}` (xem [`contracts.md`](contracts.md)).
Xác thực người dùng: `Authorization: Bearer <Firebase ID token>`. Thiết bị: `Authorization: Bearer <device token>`.
Vai trò trong bể: `admin` (xem + thay đổi), `viewer` (xem, xuất), `analyst` (xem, xuất). Không phải thành viên → 403.
Code: `backend/src/app.ts`; test: `backend/test/api.test.ts`.

| Phương thức | Đường dẫn | Ai | Mô tả |
|---|---|---|---|
| GET | `/health` | công khai | `{"status":"ok","store":"rtdb","auth":"firebase","time","version"}`; 503 nếu không đọc được database |
| POST | `/devices/{device_id}/readings` | thiết bị | Nhận một số đo (Contract 1) |
| GET | `/me` | người dùng | `{uid, email, tanks:[{tank_id, name, role}]}` |
| GET | `/tanks/{tank}` | thành viên | Thông tin bể + vai trò của mình |
| GET | `/tanks/{tank}/latest` | thành viên | Giá trị hiện tại, trạng thái `ok/stale/invalid/no_data`, `device_online`, `last_seen_at` |
| GET | `/tanks/{tank}/readings?from&to&limit&cursor` | thành viên | Số đo theo trang (mặc định 24 giờ gần nhất, `limit` 1–500, `next_cursor`) |
| GET | `/tanks/{tank}/stats?from&to&bucket=1m\|1h\|auto` | thành viên | Thống kê theo bucket UTC: `valid/error/missing/excluded/unverified_time/backfilled/out_of_range_count`, `avg/min/max`. `1m` tối đa 2 ngày, `1h` tối đa 62 ngày |
| GET | `/tanks/{tank}/summary?from&to` | thành viên | Tổng hợp một khoảng (≤ 62 ngày) + `time_out_of_range_s`, `out_of_range_ratio` |
| GET | `/tanks/{tank}/alerts?status=all\|active\|resolved&limit` | thành viên | `{items, active_count}`; mỗi cảnh báo: `type` (`threshold`/`device_offline`), `metric`, `severity`, `status`, `opened_at`, `resolved_at`, `open_value`, `peak_value`, `last_value`, `range` |
| GET | `/tanks/{tank}/settings` | thành viên | Ngưỡng hiện hành (mặc định 24–28 °C, pH 6,5–7,5), `alert_emails`, `is_default` |
| PUT | `/tanks/{tank}/settings` | admin | Body `{thresholds?:{temperature?:{min,max}, ph?:{min,max}}, alert_emails?:[…]}`. 400 `INVALID_SETTINGS` nếu min ≥ max, ngoài 0–50 °C / 0–14 pH, khoảng hẹp hơn 2 × hysteresis (0,4 °C / 0,1 pH) hoặc e-mail sai |
| GET | `/tanks/{tank}/calibrations` | thành viên | `{items, tolerance: 0.1}` |
| POST | `/tanks/{tank}/calibrations` | admin | Body `{buffer_ph: 4.01\|6.86\|9.18, measured_ph, note?}` → 201, `result` = `within_tolerance` hoặc `out_of_tolerance` |
| GET | `/tanks/{tank}/members` | admin | `{items:[{uid, email, role}]}` |
| PUT | `/tanks/{tank}/members` | admin | Body `{email, role}`; người đó phải có tài khoản Firebase. 400 `LAST_ADMIN` nếu bể sẽ không còn admin |
| DELETE | `/tanks/{tank}/members/{uid}` | admin | Xoá thành viên (không xoá được admin cuối cùng) |
| GET | `/tanks/{tank}/export?from&to&format=csv\|json&dataset=readings\|stats\|all` | thành viên | Tải file (Contract 4), tối đa 31 ngày |

`from`/`to`: ISO 8601 UTC (`2026-12-12T00:00:00Z`) hoặc mili giây epoch; mặc định 24 giờ gần nhất.

## Công việc nền
- Mỗi 5 giây: kiểm tra thiết bị im lặng > 45 giây → mở cảnh báo `device_offline` (đóng khi có bản tin mới).
- Mỗi 6 giờ: xoá số đo cũ hơn 12 tháng (thống kê được giữ lại).

## Cấu hình
Biến môi trường: [`backend/.env.example`](../backend/.env.example). `NODE_ENV=production` từ chối `AUTH_MODE=dev` và `STORE=memory`.

## Ví dụ
```bash
curl -s https://<backend>/api/v1/health
curl -s -H "Authorization: Bearer $ID_TOKEN" https://<backend>/api/v1/tanks/tank-01/latest
curl -s -H "Authorization: Bearer $ID_TOKEN" -o tank-01.csv \
  "https://<backend>/api/v1/tanks/tank-01/export?format=csv&from=2026-12-18T00:00:00Z&to=2026-12-20T00:00:00Z"
```
