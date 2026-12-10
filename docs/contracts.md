# Smart Aquarium – Interface Contracts (v1, bản không có bộ cho ăn)

Tài liệu này khớp với code hiện tại: firmware `firmware/lib/aquarium_core`, kiểm tra ở backend `backend/src/domain/contract.ts`.
Bộ cho ăn (servo) đã bị bỏ khỏi phạm vi nên không có contract nào cho nó. Contract 2 cũ (lệnh cho ăn) không còn dùng.
Mọi thời gian lưu và gửi đều là UTC dạng ISO 8601 có `Z`; website hiển thị theo giờ Asia/Ho_Chi_Minh (SYS-NFR-08).

## Contract 1 — Thiết bị → Backend (C6)

`POST /api/v1/devices/{device_id}/readings` mỗi 15 giây, `Content-Type: application/json`, header `Authorization: Bearer <device token>`.

```json
{
  "schema_version": 1,
  "message_id": "dev-01-51a0c3-1",
  "device_id": "dev-01",
  "tank_id": "tank-01",
  "uptime_ms": 15000,
  "measured_at": "2026-12-12T00:00:15Z",
  "temperature": { "value": 26.21, "unit": "degC", "status": "ok", "error_code": null },
  "ph": { "value": 7.103, "unit": "pH", "status": "ok", "error_code": null, "calibration_id": "ph-cal-20261218-1" }
}
```

| Trường | Quy tắc |
|---|---|
| `schema_version` | Luôn là `1` |
| `message_id` | Duy nhất cho mỗi số đo, `[A-Za-z0-9_-]{1,96}`. Gửi lại sau khi mất mạng **giữ nguyên** `message_id` (DEV-FR-12). Firmware dùng `<device>-<mã khởi động>-<số thứ tự>` |
| `device_id`, `tank_id` | Phải khớp thiết bị trên URL và bể đã đăng ký, `[A-Za-z0-9_-]{1,64}` |
| `uptime_ms` | Số nguyên ≥ 0, mili giây kể từ khi khởi động |
| `measured_at` | Thời gian đo UTC, hoặc `null` khi chưa đồng bộ NTP (DEV-FR-10). Không được ở tương lai quá 60 giây |
| `temperature`, `ph` | `value`, `unit` (`degC` / `pH`), `status` (`ok`, `error`, `missing`), `error_code` |
| `status: "ok"` | `value` là số trong dải đo (0–50 °C, 0–14 pH), `error_code: null` |
| `status: "error"` | `value: null` (không bao giờ là 0, DEV-FR-05), `error_code` chữ in hoa, ví dụ `SENSOR_DISCONNECTED`, `READ_TIMEOUT`, `OUT_OF_RANGE`, `POWER_ON_VALUE`, `ADC_SATURATED`, `UNSTABLE_SIGNAL` |
| `status: "missing"` | Cảm biến không được lắp (`SENSOR_NOT_CONFIGURED`), `value: null` |
| `ph.calibration_id` | Mã hiệu chuẩn đang dùng trên thiết bị. `ph-cal-default` = chưa hiệu chuẩn |

Không chấp nhận trường lạ. Phản hồi:

| Mã | Khi nào | Body |
|---|---|---|
| 201 | Lưu mới | `{"status":"created","message_id":"…","received_at":"…","backfilled":false}` |
| 200 | Gửi lại đúng bản tin đã lưu (cùng `message_id`, cùng nội dung) | `{"status":"duplicate",…}` |
| 400 | Sai Contract 1 (`INVALID_READING`, kèm `details` theo trường) hoặc `MEASURED_AT_IN_FUTURE` | lỗi chuẩn |
| 401 | Thiếu hoặc sai device token (`INVALID_DEVICE_TOKEN`) | lỗi chuẩn |
| 403 | `DEVICE_MISMATCH`, `TANK_MISMATCH`, thiết bị bị vô hiệu | lỗi chuẩn |
| 409 | `MESSAGE_ID_CONFLICT`: `message_id` đã dùng cho nội dung khác | lỗi chuẩn |

Một số đo là **gửi bù** (`backfilled`) khi biết `measured_at` và nó đến trễ hơn 30 giây. Số đo gửi bù được lưu và tính thống kê, nhưng không thay giá trị hiện tại và không mở/đóng cảnh báo (WEB-FR-18). Số đo có `measured_at: null` được gắn `time_unverified` và để riêng khỏi thống kê theo giờ.

Token thiết bị: backend chỉ lưu SHA-256 của token (`devices/{id}/token_sha256`). Token gốc được in một lần bởi `npm run provision`.

## Contract 3 — Website ↔ Backend (C7)

REST/JSON dưới `/api/v1`, header `Authorization: Bearer <Firebase ID token>`. Chi tiết từng endpoint: [`api.md`](api.md).
Lỗi luôn có dạng:
```json
{ "error": { "code": "FORBIDDEN", "message": "Bạn không phải thành viên của bể này", "details": { } } }
```
Không phải thành viên → 403 cho mọi endpoint của bể, dù bể có tồn tại hay không (WEB-FR-02). Chỉ `admin` được ghi cài đặt, hiệu chuẩn, thành viên (WEB-FR-03).

Trạng thái mỗi chỉ số ở `/latest`:
| `state` | Nghĩa | Website hiển thị |
|---|---|---|
| `ok` | Có giá trị hợp lệ trong 30 giây gần nhất | Giá trị + tuổi dữ liệu |
| `stale` | Không có giá trị hợp lệ mới trong 30 giây (WEB-FR-11) | “Dữ liệu cũ” + giá trị hợp lệ gần nhất |
| `invalid` | Số đo mới nhất là `error`/`missing` | “Không có dữ liệu hợp lệ” |
| `no_data` | Chưa từng có số đo | “Không có dữ liệu hợp lệ” |

`device_online` = có bản tin trong 45 giây gần nhất (WEB-FR-10). pH có `calibrated: false` khi lần hiệu chuẩn gần nhất lệch quá 0,1 pH hoặc thiết bị dùng `ph-cal-default`.

## Contract 4 — Xuất dữ liệu (C9)

`GET /api/v1/tanks/{tank}/export?from=&to=&format=csv|json&dataset=readings|stats|all`, tối đa 31 ngày mỗi lần.

CSV số đo (UTF-8 có BOM để Excel đọc đúng tiếng Việt), cột:
`tank_id, device_id, message_id, measured_at, received_at, uptime_ms, temperature_value, temperature_status, temperature_error_code, ph_value, ph_status, ph_error_code, calibration_id, time_unverified, backfilled, ph_calibrated`

CSV thống kê (bucket 1 phút, hoặc 1 giờ nếu khoảng dài), cột:
`bucket_start, metric, valid_count, error_count, missing_count, excluded_count, unverified_time_count, backfilled_count, out_of_range_count, avg, min, max`

Quy tắc thống kê (SYS-NFR-07): `avg/min/max` chỉ tính số đo hợp lệ, có giờ xác thực và (với pH) đã hiệu chuẩn. Lỗi, thiếu, dữ liệu cũ và pH chưa hiệu chuẩn được đếm riêng, không bao giờ thay bằng 0. Ô trống nghĩa là không có giá trị. Ô văn bản bắt đầu bằng `= + - @` được thêm dấu `'` để không chạy như công thức.

JSON: `{ schema_version: 1, tank_id, from, to, generated_at, readings: [...], stats: { bucket, items: [...] } }` (`dataset=readings` hoặc `stats` chỉ có phần tương ứng). Mỗi số đo trong `readings` có các cờ chất lượng `time_unverified`, `backfilled`, `ph_calibrated`.

## E-mail cảnh báo (C8)

Gửi khi cảnh báo ngưỡng mở và khi cảnh báo chuyển từ `warning` sang `critical` (WEB-FR-25). Mỗi cảnh báo + mức độ tối đa 1 e-mail mỗi 15 phút. Gửi bất đồng bộ, hết hạn sau 10 giây, thử lại 1 lần. Nội dung tiếng Việt: tên bể, chỉ số, giá trị, ngưỡng, mức độ, thời gian (giờ Việt Nam) và đường dẫn tới trang Cảnh báo.
