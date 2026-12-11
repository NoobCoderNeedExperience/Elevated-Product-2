# Sơ đồ nối dây và bảng chân — Elevated Smart Aquarium

Lắp vào hộp từng bước, có danh sách dây Dupont: [`docs/assembly.md`](../docs/assembly.md).

Sơ đồ hình: [`wiring.svg`](wiring.svg). Bảng chân khớp với `firmware/include/config.h`; nếu đổi chân thì sửa cả hai.

> **An toàn điện (DEV-NFR-07):** chân ADC của ESP32 không bao giờ được vượt 3,3 V. Mạch pH PH-4502C chạy 5 V và chân `Po` có thể lên gần 5 V, vì vậy **luôn** đi qua cầu chia 4,7 kΩ / 6,8 kΩ. Đo điện áp `Po` bằng đồng hồ trước khi nối vào ESP32 (xem `docs/bring-up.md`, bước 2).

## Bảng chân ESP32

| Chân ESP32 | Nối tới | Kết nối spec | Ghi chú |
|---|---|---|---|
| GPIO4 | DS18B20 dây vàng (DATA) | C1 (1-Wire) | Điện trở kéo lên 4,7 kΩ từ GPIO4 lên 3V3 |
| GPIO34 (ADC1_CH6) | Điểm giữa cầu chia của `Po` mạch pH | C5 (analog) | Chỉ dùng chân ADC1: ADC2 không đọc được khi Wi-Fi bật |
| GPIO21 (SDA) | Bộ chuyển mức LV1 → HV1 → SDA của LCD | C3 (I2C) | |
| GPIO22 (SCL) | Bộ chuyển mức LV2 → HV2 → SCL của LCD | C3 (I2C) | |
| 3V3 | DS18B20 dây đỏ, chuyển mức LV | C4 | Ổn áp 3,3 V trên bo ESP32 (~600 mA) |
| VIN / 5V | Nguồn 5 V: mạch pH V+, LCD VCC, chuyển mức HV | C4 | Từ cổng USB (củ sạc 5 V 2 A) |
| GND | Mọi GND (một điểm mass chung) | C4 | DS18B20 đen, mạch pH G (cả 2 chân), LCD GND, chuyển mức GND |

## Từng khối

### Nguồn (C4)
- Củ sạc USB 5 V 2 A → cáp USB → cổng USB của ESP32 (ló ra khe ở thành phải hộp). Cùng cổng này dùng để nạp firmware.
- Đường 5 V chung lấy từ chân **VIN (5V)** của ESP32; chân này nhận 5 V từ cổng USB qua một diode nên thường chỉ khoảng 4,6–4,9 V.
- Đường 3,3 V lấy từ chân **3V3** của bo ESP32.
- Tải ước tính lúc cao điểm: ESP32 khi phát Wi-Fi ~250 mA, LCD có đèn nền ~40–80 mA, mạch pH ~10 mA, DS18B20 < 2 mA → **< 0,6 A**, củ sạc 2 A dư tải.
- Không cấp thêm nguồn 5 V nào khác vào chân VIN khi đang cắm USB.

### Nhiệt độ DS18B20 (C1)
| Dây DS18B20 | Nối tới |
|---|---|
| Đỏ (VDD) | 3V3 |
| Đen (GND) | GND |
| Vàng (DATA) | GPIO4, và điện trở 4,7 kΩ từ GPIO4 lên 3V3 |

Một số đầu dò có màu khác (ví dụ trắng/xanh): kiểm tra theo tờ thông số đi kèm.

### pH (C5)
```
PH-4502C  V+ ──── 5V
PH-4502C  G  ──── GND   (cả hai chân G)
PH-4502C  Po ──── 4,7 kΩ ──┬──── GPIO34
                           └──── 6,8 kΩ ──── GND
PH-4502C  Do, To: không dùng
```
- Tỉ lệ cầu chia 6,8 / (4,7 + 6,8) = 0,591: `Po` = 5,0 V → 2,96 V ở GPIO34 (dưới 3,3 V).
- Firmware coi điện áp chân < 50 mV là **đầu dò bị rút** và > 3050 mV là **bão hoà**, gửi `status: "error"` thay vì một số sai.
- Hiệu chuẩn bằng lệnh serial (`cal point 6.86`, `cal point 4.01`, `cal point 9.18`, `cal save`); hệ số độ dốc và cầu chia được khớp tự động.

### LCD 16×2 I2C (C3)
| Chân LCD (backpack PCF8574) | Nối tới |
|---|---|
| VCC | 5V |
| GND | GND |
| SDA | Chuyển mức HV1 |
| SCL | Chuyển mức HV2 |

| Chân bộ chuyển mức BSS138 | Nối tới |
|---|---|
| LV | 3V3 |
| HV | 5V |
| GND | GND |
| LV1 / LV2 | GPIO21 / GPIO22 |
| HV1 / HV2 | SDA / SCL của LCD |

Backpack có điện trở kéo lên 5 V trên SDA/SCL nên cần bộ chuyển mức để chân ESP32 không bị kéo lên 5 V. Firmware thử địa chỉ 0x27 rồi 0x3F; nếu chữ mờ, vặn biến trở độ tương phản trên backpack.

## Trong hộp in 3D (cỡ iPhone 17)
- Bố trí theo `hardware/cad/README.md`: LCD trên nắp (góc trên trái), ESP32 góc trên phải (cổng USB ló ra khe thành phải để cấp nguồn và nạp code), mạch pH góc dưới phải (đầu BNC ló ra khe thành phải).
- Điện trở và bộ chuyển mức: thử trên breadboard trước, sau đó hàn lên một miếng perfboard nhỏ.
- Cáp USB và đầu dò pH cắm từ bên ngoài vào thành phải; dây DS18B20 vào qua lỗ ở thành dưới. Tạo vòng võng cho mỗi dây.
- Dùng đầu nối (JST/Dupont) cho dây DS18B20 để tháo đầu dò ra rửa được.
