# Kết quả kiểm thử

Cập nhật: 10/12/2026. Phần tự động chạy được trên máy tính đã chạy và đạt. Phần cần thiết bị thật, tài khoản Firebase/Render/SMTP thật hoặc in 3D **chưa chạy** và được đánh dấu rõ.

## 1. Tự động (chạy lại bằng một lệnh, và trên GitHub Actions mỗi lần push)

| Bộ test | Lệnh | Kết quả |
|---|---|---|
| Firmware: lõi thiết bị (lọc mẫu, hiệu chuẩn pH, hàng đợi gửi bù, LCD, lệnh serial) | `cd firmware && make test` (hoặc `pio test -e native`) | ✅ 23/23 |
| Firmware: build cho ESP32 | `pio run -e esp32dev` (chạy trên CI) | ✅ CI đạt |
| Backend: domain + API (E2E-01…16 trừ 03, 10) | `cd backend && npm test` | ✅ 51/51 |
| Firmware ↔ backend: 6 kịch bản của bộ giả lập firmware gửi vào backend | `cd backend && npm test` (`test/firmware-contract.test.ts`) | ✅ 6/6 |
| Backend trên Firebase emulator (RTDB thật + quy tắc bảo mật, E2E-10, E2E-13) | `cd backend && npm run test:emulator` | ✅ 8/8 |
| Toàn hệ thống ở chế độ production trên emulator: đăng nhập Firebase Auth, RTDB, `provision`, bộ giả lập thiết bị, website đã build | `tools/smoke/prod-on-emulator.sh` (xem đầu file) | ✅ SMOKE OK |
| Website: 5 trang + hàm định dạng (E2E-02, 03, 06, 09, 11 phía giao diện) | `cd frontend && npm test` | ✅ 18/18 |
| Typecheck backend + website, build website | `npm run typecheck`, `npm run build` | ✅ |

### Ánh xạ E2E-01…E2E-16

| Test | Nội dung | Ở đâu |
|---|---|---|
| E2E-01 | Lưu số đo, trả 201, hiện ở latest | `backend/test/api.test.ts` |
| E2E-02 | Cảm biến lỗi → “Không có dữ liệu hợp lệ”; im lặng → “Dữ liệu cũ” | `api.test.ts`, `frontend/test/pages.test.tsx` |
| E2E-03 | Banner cảnh báo trên Dashboard | `frontend/test/pages.test.tsx` |
| E2E-04 | 28,0 °C không cảnh báo, 28,1 °C cảnh báo; đóng ở 27,8 | `api.test.ts` |
| E2E-05 | E-mail khi mở và khi leo thang, tối đa 1 lần/15 phút; máy chủ mail chậm không làm chậm nhận số đo | `api.test.ts` (transport giả) |
| E2E-06 | Thống kê 1 phút UTC loại lỗi, thiếu, pH chưa hiệu chuẩn; bộ lọc phân tích trên URL | `api.test.ts`, `pages.test.tsx` |
| E2E-07 | Viewer không sửa được cài đặt | `api.test.ts`, `pages.test.tsx` |
| E2E-08 | Không xem được bể của người khác | `api.test.ts` |
| E2E-09 | Không token → 401; website chuyển tới trang đăng nhập | `api.test.ts`, `pages.test.tsx` |
| E2E-10 | Quy tắc RTDB chặn ghi từ client, chỉ thành viên đọc | `backend/test/rtdb/rtdb.test.ts` (emulator) |
| E2E-11 | Dashboard tự làm mới 15 giây, giá trị trở lại | `api.test.ts`, `pages.test.tsx` |
| E2E-12 | Online trong 45 giây, sau đó Offline | `api.test.ts` |
| E2E-13 | Khởi động lại backend: dữ liệu và cảnh báo còn, gửi lại → 200 | `api.test.ts`, `rtdb.test.ts` |
| E2E-14 | Mỗi chỉ số cũ riêng sau 30 giây | `api.test.ts` |
| E2E-15 | Gửi lại giống hệt → 200, khác nội dung → 409 | `api.test.ts` |
| E2E-16 | Sai định dạng, schema 2, measured_at tương lai → 400 | `api.test.ts` |

### Khiếm khuyết đã biết trong spec

| Mã | Trước | Bây giờ |
|---|---|---|
| R1 | Mỗi số đo đọc lại toàn bộ lịch sử (vượt hạn mức Firebase free) | ✅ Đã sửa: số lượt đọc mỗi số đo không tăng theo lịch sử (`api.test.ts`, “WEB-NFR-01… defect R1”) |
| R2 | Không bao giờ mở cảnh báo `device_offline` | ✅ Đã sửa: job 5 giây mở/đóng cảnh báo (`api.test.ts`, emulator) |
| R3 | Chưa thử gửi e-mail thật | 🔧 Code SMTP xong và thử với transport giả; cần tài khoản Gmail của nhóm để chạy HW-07 |

## 2. Cần phần cứng / tài khoản thật (chưa chạy)

| Test | Cần gì | Trạng thái |
|---|---|---|
| HW-01…HW-09 | ESP32, cảm biến, bể (xem `docs/bring-up.md`, bước 7) | ⏳ Lên lịch 18–19/12 |
| MAT-005 | Chi tiết in 3D trong bể 48 giờ | ⏳ |
| DEV-NFR-07 | Đo `Po` của mạch pH ở dung dịch 4.01 và 9.18 | ⏳ |
| Triển khai | Firebase project, Render, SMTP của nhóm (`docs/setup-firebase.md`) | ⏳ |
| Giao diện 375 px / 1280 px, bàn phím | Kiểm tra bằng mắt trên điện thoại và laptop | ⏳ (CSS đã có; chưa chụp màn hình được trong môi trường build) |

Ghi kết quả HW vào bảng dưới khi chạy:

| Test | Ngày | Người làm | Kết quả | Ghi chú |
|---|---|---|---|---|
| HW-01 | | | | |
| HW-02 | | | | |
| HW-03 | | | | |
| HW-04 | | | | |
| HW-05 | | | | |
| HW-06 | | | | |
| HW-07 | | | | |
| HW-08 | | | | |
| HW-09 | | | | |
| MAT-005 | | | | |
