# Lắp ráp và chạy thiết bị lần đầu (khi hàng về)

Phần mềm, website, cơ sở dữ liệu và bản vẽ 3D đã xong. Tài liệu này là các bước còn lại cần tay người: in 3D, nối dây, nạp firmware, hiệu chuẩn và chạy thử phần cứng (HW-01…HW-09).
Lắp linh kiện từng bước: [`assembly.md`](assembly.md) · Bảng chân: [`hardware/wiring.md`](../hardware/wiring.md) · Linh kiện: [`hardware/bom.csv`](../hardware/bom.csv) · In 3D: [`hardware/cad/README.md`](../hardware/cad/README.md) · Firebase/Render: [`setup-firebase.md`](setup-firebase.md).

## 0. Trước khi hàng về
- [ ] Làm xong `setup-firebase.md` (bước 1–6): website chạy được, đã có DEVICE TOKEN cho `dev-01`.
- [ ] Cài [PlatformIO](https://platformio.org/install) (VS Code extension hoặc `pip install platformio`).
- [ ] Thử website với `tools/simulator` (kịch bản `heater_fail`, `ph_unplug`, `offline`) trên backend thật.

## 1. Đo và in 3D
1. Đo bằng thước kẹp: độ dày kính bể, đường kính ống DS18B20, thân đầu dò pH, bo ESP32, mạch pH, LCD và đầu cáp USB (xem bảng “Đo trước khi in”).
2. Sửa `hardware/cad/common.scad`, xuất lại STL, in thử **giá DS18B20 trước** (nhỏ nhất) để chỉnh `probe_fit`.
3. In phần còn lại.

## 2. Đo ngõ ra mạch pH TRƯỚC khi nối ESP32 (DEV-NFR-07)
1. Cấp 5 V cho mạch PH-4502C, cắm đầu dò pH, **chưa** nối `Po` vào ESP32.
2. Nhúng đầu dò vào dung dịch pH 6.86, vặn biến trở offset (gần đầu BNC) để `Po` ≈ 2,5 V.
3. Đo `Po` ở pH 4.01 và 9.18. Ghi vào `docs/test_results.md`. Sau cầu chia 4,7 k/6,8 k, điện áp ở GPIO34 = `Po` × 0,591 phải < 3,3 V (với `Po` ≤ 5 V luôn đúng).

## 3. Nối dây trên breadboard
Theo `hardware/wiring.md`. Thứ tự an toàn: GND chung → 3,3 V và 5 V → DS18B20 + điện trở 4,7 k → cầu chia pH → bộ chuyển mức → LCD. Kiểm tra lại bằng đồng hồ: không chập 5 V với 3,3 V, không có 5 V nào chạm chân GPIO.

## 4. Nạp firmware
```bash
cd firmware
cp include/secrets.h.example include/secrets.h   # file này không bao giờ được commit
# sửa secrets.h: WIFI_SSID, WIFI_PASSWORD (Wi-Fi 2,4 GHz), DEVICE_ID, TANK_ID, DEVICE_TOKEN, API_BASE_URL
pio run -e esp32dev -t upload        # cắm cáp USB từ máy tính vào ESP32
pio device monitor                   # 115200 baud
```
Nhật ký mong đợi: dòng khởi động, `[wifi] <IP>`, mẫu `[s] ... T=26.2 PH=7.10 pin=...mV` mỗi giây, `[tx] 201 ...` mỗi 15 giây. LCD hiện `TEMP 26.2C` / `PH 7.10`, ký hiệu Wi-Fi và `NTP?` cho tới khi đồng bộ giờ.

Lỗi thường gặp:
| Dấu hiệu | Nguyên nhân / cách xử lý |
|---|---|
| `[lcd] not found at 0x27 or 0x3F` | Sai SDA/SCL, thiếu 5 V cho LCD hoặc bộ chuyển mức chưa có LV/HV |
| `T=` báo lỗi `SENSOR_DISCONNECTED` | Thiếu điện trở kéo lên 4,7 k hoặc sai dây DATA |
| `PH` báo `ADC_SATURATED` | `Po` quá cao: kiểm tra cầu chia, chỉnh lại offset |
| `[tx] 401` | DEVICE_TOKEN hoặc DEVICE_ID sai (chạy lại `npm run provision -- ... --rotate-token`) |
| `[tx]` với mã âm (ví dụ -1) liên tục | Sai `API_BASE_URL` hoặc Wi-Fi 5 GHz; thiết bị vẫn lưu số đo và gửi lại sau |

## 5. Hiệu chuẩn pH (UC-7, DEV-FR-02, DEV-NFR-02)
Trong `pio device monitor`, rửa đầu dò bằng nước cất giữa mỗi dung dịch, đợi số ổn định (~1 phút):
```
cal point 6.86
cal point 4.01
cal point 9.18
cal save
cal show
```
Sau đó nhúng lại vào pH 6.86 và vào trang **Cài đặt → Hiệu chuẩn pH** của website: chọn dung dịch 6.86, nhập số LCD đang hiện, bấm ghi. Nếu lệch quá 0,1 pH, website đánh dấu pH “Chưa hiệu chuẩn” cho tới lần hiệu chuẩn đạt tiếp theo. Firmware chưa hiệu chuẩn gửi `ph-cal-default` và website cũng đánh dấu như vậy.

## 6. Lắp vào hộp và vào bể
Làm theo [`assembly.md`](assembly.md) từng bước (tóm tắt trong `hardware/cad/README.md`, mục “Lắp đặt”): lắp linh kiện vào hộp, đóng nắp, dán hộp ngoài kính và giá đỡ đầu dò trong kính bằng silicon cho bể cá (đợi khô 24–48 giờ), vòng võng cho dây.

## 7. Chạy thử phần cứng (18–19/12)
Ghi kết quả vào `docs/test_results.md`. Các lệnh serial `inject ...` giúp tạo lỗi mà không phải rút dây thật.

| Test | Cách làm | Đạt khi |
|---|---|---|
| HW-01 | Chạy 30 phút, so giờ `[tx]` với website | Gửi cách nhau 15 ± 2 s; số mới lên dashboard ≤ 30 s (SYS-NFR-01) |
| HW-02 | Tắt router 3 phút rồi bật | Dashboard Offline ≤ 60 s, có cảnh báo mất kết nối; sau đó số đo bị thiếu được gửi bù, không reset (DEV-FR-12, 13) |
| HW-03 | Rút nguồn 1 phút rồi cắm lại | Online ≤ 1 phút, không trùng số đo; các số đo đầu có `measured_at: null` và “giờ ước lượng” (DEV-FR-09, 10) |
| HW-04 | Rút đầu dò nhiệt (hoặc `inject temp error`) | Nhiệt độ “Không có dữ liệu hợp lệ”, LCD `TEMP INVALID`, pH vẫn bình thường (DEV-FR-05, 06) |
| HW-05 | Đo 3 dung dịch chuẩn sau hiệu chuẩn | 6.86 ± 0,1; 4.01 và 9.18 ± 0,2 (DEV-NFR-02) |
| HW-06 | `inject temp 30.5` | Cảnh báo trên website ≤ 1 phút (SYS-NFR-02) |
| HW-07 | Như HW-06, với SMTP thật | E-mail đến ≤ 1 phút (WEB-FR-25, khiếm khuyết R3) |
| HW-08 | Chạy 48 giờ trong bể | ≥ 99 % số đo được lưu, không reset ngoài kế hoạch; xem số lượt đọc ở Firebase console (WEB-NFR-01, SYS-NFR-06) |
| HW-09 | Tắt dịch vụ backend 2 phút (Render: Suspend) rồi bật | Thiết bị tự gửi bù, không reset, website tự hồi phục (SYS-NFR-04) |
| MAT-005 | Sau 48 giờ | Giá đỡ không nứt, keo không bong, hộp khô, đầu nối không gỉ (DEV-NFR-08) |

Các test HW lấy theo tham chiếu trong spec (mục 3 và 6.2); mô tả chi tiết từng test nằm trong báo cáo QA của nhóm.
