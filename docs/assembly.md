# Hướng dẫn lắp linh kiện từng bước

Tài liệu này hướng dẫn lắp mọi linh kiện vào hộp in 3D cỡ iPhone 17 (149,6 × 71,5 × 27,6 mm), nối dây, kiểm tra trước khi cấp điện và dán lên bể.
Làm theo đúng thứ tự; mỗi bước có ô để đánh dấu.

Tài liệu liên quan: bảng chân [`hardware/wiring.md`](../hardware/wiring.md) · in 3D [`hardware/cad/README.md`](../hardware/cad/README.md) · nạp firmware, hiệu chuẩn, test phần cứng [`bring-up.md`](bring-up.md) · danh sách linh kiện [`hardware/bom.csv`](../hardware/bom.csv).

Thời gian: khoảng 2–3 giờ lắp và kiểm tra, cộng **24–48 giờ** chờ silicon khô trước khi cho đầu dò vào nước.

---

## Bước 0. Chuẩn bị

**Dụng cụ**
- Mỏ hàn, thiếc, kìm cắt, kìm tuốt dây
- Đồng hồ vạn năng (VOM)
- Tua vít đầu nhỏ, thước kẹp
- Cồn (isopropyl) và khăn giấy để lau kính

**Vật tư** (mã theo `bom.csv`)
- [ ] ESP32 DevKit (B01), đầu dò DS18B20 (B02), điện trở 4,7 kΩ × 2 (B03), 6,8 kΩ × 1 (B04)
- [ ] Đầu dò pH (B05), mạch pH PH-4502C (B06), dung dịch chuẩn pH (B07)
- [ ] LCD 16x2 có backpack I2C (B08), bộ chuyển mức BSS138 (B09)
- [ ] Củ sạc USB 5 V 2 A (B10) và cáp USB đúng cổng ESP32 (B11)
- [ ] Vít M3 × 10 đầu bằng × 3, M3 × 6 tự ren × 8 (B15), dây rút × 2 (B16)
- [ ] Dây Dupont cái–cái, cái–đực (B17), perfboard (B18), header đực 2,54 mm
- [ ] Silicon cho bể cá, 100 % silicone, không chống nấm mốc (B20); băng keo xốp 2 mặt, VHB (B21)

**Chi tiết in 3D** (`hardware/stl/`). Mỗi chi tiết có số in liền trên nó; các bước bên dưới gọi chi tiết theo số này.

| Số | Chi tiết | File STL | Số lượng | Số in ở đâu | Ảnh |
|---|---|---|---|---|---|
| **P1** | Đế hộp (dán ngoài kính, chứa ESP32 và mạch pH) | `P1_box_base.stl` | 1 | Sàn bên trong, kèm mũi tên chỉ về thành có khe USB/BNC | [ảnh](../hardware/cad/preview/P1_box_base.png) |
| **P2** | Nắp hộp (cửa sổ LCD, 4 trụ bắt LCD) | `P2_box_lid.stl` | 1 | Mặt trong, dưới cửa sổ LCD, kèm mũi tên giống P1 | [ngoài](../hardware/cad/preview/P2_box_lid.png), [trong](../hardware/cad/preview/P2_box_lid_inside.png) |
| **P3** | Giá đầu dò nhiệt DS18B20 (dán trong bể) | `P3_ds18b20_holder.stl` | 1 | Mặt trước thanh dán, giữa 2 kẹp | [ảnh](../hardware/cad/preview/P3_ds18b20_holder.png) |
| **P4** | Giá đầu dò pH có lồng bảo vệ (dán trong bể) | `P4_ph_probe_holder.stl` | 1 | Mặt trước thanh dán, giữa 2 kẹp | [ảnh](../hardware/cad/preview/P4_ph_probe_holder.png) |
| **P5** | Kẹp đi dây cáp | `P5_cable_clip.stl` | 2 | Mặt trước đoạn đuôi dưới 2 rãnh cáp | [ảnh](../hardware/cad/preview/P5_cable_clip.png) |

- [ ] Đã in đủ P1, P2, P3, P4 và P5 × 2; đọc được số trên từng chi tiết.

## Bước 1. Thử khít bản in (chưa nối dây)

Đặt thử từng linh kiện vào đế hộp **P1**. Nếu chỗ nào không vừa, sửa tham số trong `hardware/cad/common.scad` theo bảng “Đo trước khi in” và in lại trước khi đi tiếp.

- [ ] ESP32 nằm trên 2 gờ, đẩy sát thành phải: cổng USB ló vào giữa khe trên thành phải.
- [ ] Mạch pH đặt lên 4 trụ thấp ở góc dưới phải: đầu BNC nằm trong khe tròn ở thành phải, 4 lỗ vít trùng 4 trụ.
- [ ] Cắm cáp USB vào ESP32 từ bên ngoài: đầu cáp lọt khe.
- [ ] LCD đặt lên 4 trụ của nắp **P2**, mặt kính hướng ra cửa sổ: cửa sổ nằm đúng vùng chữ.
- [ ] Úp nắp P2 lên đế P1, mũi tên trên hai chi tiết cùng hướng: 3 lỗ vít trùng 3 trụ, lưỡi nhỏ của nắp lọt vào khe phía trên đầu BNC.

## Bước 2. Đo ngõ ra mạch pH trước khi nối ESP32

Làm theo [`bring-up.md` bước 2](bring-up.md#2-đo-ngõ-ra-mạch-ph-trước-khi-nối-esp32-dev-nfr-07). Mục đích: chắc chắn điện áp `Po` không làm hỏng chân ADC của ESP32.

- [ ] `Po` ≈ 2,5 V ở pH 6.86 (đã vặn biến trở offset), đã ghi số đo ở pH 4.01 và 9.18.

## Bước 3. Chạy thử trên breadboard và nạp firmware

Nối mọi thứ trên breadboard theo `hardware/wiring.md`, nạp firmware và xem chạy đúng **trước khi** hàn và đóng hộp. Làm theo [`bring-up.md` bước 3 và 4](bring-up.md#3-nối-dây-trên-breadboard).

- [ ] Nhật ký serial có `[wifi] <IP>`, `[s] ... T=... PH=...` và `[tx] 201`.
- [ ] LCD hiện nhiệt độ và pH.
- [ ] Dashboard trên website hiện thiết bị Online.

Sau đó tháo khỏi breadboard.

## Bước 4. Hàn bo nối nhỏ (perfboard)

Bo nối gom các điện trở, bộ chuyển mức và 3 đường nguồn vào một chỗ để dây Dupont cắm vào. Nó nằm ở góc dưới trái của đế P1 (vùng trống khoảng 75 × 22 mm, tránh trụ vít ở góc).

1. Cắt perfboard khoảng **45 × 20 mm**.
2. Hàn 3 thanh header đực làm đường nguồn, mỗi thanh 4 chân, nối chung với nhau bằng thiếc ở mặt dưới:
   - `5V` (4 chân)
   - `3V3` (4 chân)
   - `GND` (5 chân)
3. Hàn **điện trở kéo lên DS18B20**: 4,7 kΩ giữa nút `DQ` và đường `3V3`. Nút `DQ` có 2 chân header (một cho ESP32, một cho dây vàng DS18B20).
4. Hàn **cầu chia pH**: `PO_IN` → 4,7 kΩ → nút `ADC` → 6,8 kΩ → `GND`. Nút `PO_IN` và nút `ADC` mỗi nút 1 chân header.
5. Hàn **bộ chuyển mức** lên perfboard bằng header của nó, rồi nối: `LV` → `3V3`, `HV` → `5V`, `GND` → `GND`. Để chân `LV1`, `LV2`, `HV1`, `HV2` có header để cắm Dupont.
6. Ghi nhãn từng chân bằng bút dạ.
7. Dùng đồng hồ đo: giữa `5V`, `3V3`, `GND` không có đoạn nào chập (điện trở lớn, không phải 0 Ω). Giữa `ADC` và `GND` đo được khoảng 6,8 kΩ; giữa `DQ` và `3V3` khoảng 4,7 kΩ.

- [ ] Bo nối đã hàn, đã ghi nhãn, đã đo không chập.

## Bước 5. Danh sách dây Dupont

Cắt dây theo độ dài gợi ý. Dây từ LCD (ở nắp) xuống đế phải dài hơn để mở nắp ra một bên mà không giật dây.

| # | Từ | Đến | Màu gợi ý | Dài |
|---|---|---|---|---|
| D1 | ESP32 `VIN` (5V) | Bo nối `5V` | đỏ | 10 cm |
| D2 | ESP32 `3V3` | Bo nối `3V3` | cam | 10 cm |
| D3 | ESP32 `GND` | Bo nối `GND` | đen | 10 cm |
| D4 | ESP32 `GPIO4` | Bo nối `DQ` | vàng | 10 cm |
| D5 | ESP32 `GPIO34` | Bo nối `ADC` | xanh lá | 10 cm |
| D6 | ESP32 `GPIO21` | Bộ chuyển mức `LV1` | xanh dương | 10 cm |
| D7 | ESP32 `GPIO22` | Bộ chuyển mức `LV2` | tím | 10 cm |
| D8 | Mạch pH `V+` | Bo nối `5V` | đỏ | 10 cm |
| D9 | Mạch pH `G` (chân thứ nhất) | Bo nối `GND` | đen | 10 cm |
| D10 | Mạch pH `G` (chân thứ hai) | Bo nối `GND` | đen | 10 cm |
| D11 | Mạch pH `Po` | Bo nối `PO_IN` | trắng | 10 cm |
| D12 | LCD `VCC` | Bo nối `5V` | đỏ | 15 cm |
| D13 | LCD `GND` | Bo nối `GND` | đen | 15 cm |
| D14 | LCD `SDA` | Bộ chuyển mức `HV1` | xanh dương | 15 cm |
| D15 | LCD `SCL` | Bộ chuyển mức `HV2` | tím | 15 cm |
| D16 | DS18B20 dây đỏ | Bo nối `3V3` | (dây của đầu dò) | — |
| D17 | DS18B20 dây đen | Bo nối `GND` | (dây của đầu dò) | — |
| D18 | DS18B20 dây vàng | Bo nối `DQ` | (dây của đầu dò) | — |

Ghi chú:
- Mạch pH có hàng chân in nhãn `To Do Po G G V+` trên nhiều bản; **đọc nhãn in trên bo của bạn**, không dựa vào thứ tự. `To` và `Do` để trống.
- Màu dây DS18B20 có thể khác (trắng/xanh): xem tờ thông số đi kèm.
- Đầu dây DS18B20 bấm **đầu Dupont cái loại 1 chân** cho từng sợi (không dùng vỏ 3 chân): từng đầu 1 chân lọt qua lỗ ở thành dưới, nên rút được đầu dò ra để rửa.

## Bước 6. Lắp linh kiện vào đế hộp P1

Làm theo thứ tự này để tay còn chỗ cắm dây:

1. **Dây DS18B20**: luồn 3 sợi từ ngoài vào qua lỗ ở thành dưới (từng đầu Dupont 1 chân). Để dư khoảng 8 cm trong hộp, buộc dây rút qua cầu nhỏ cạnh lỗ để giảm lực kéo.
2. **Bo nối**: dán băng keo xốp ở mặt dưới, đặt vào góc dưới trái, tránh trụ vít ở góc.
3. **Mạch pH**: cắm sẵn D8–D11 vào hàng chân của mạch, hạ mạch xuống sao cho đầu BNC lọt vào khe tròn ở thành phải, bắt 4 vít M3 × 6 vào 4 trụ thấp.
4. **ESP32**: cắm sẵn D1–D7 vào chân bên dưới bo (chân quay xuống). Dán băng keo xốp lên 2 gờ, đặt ESP32 lên, đẩy sát thành phải cho cổng USB ló vào khe. Dây đi ra phía dưới giữa 2 gờ.
5. **Cắm đầu còn lại** của D1–D11 và D16–D18 vào bo nối theo bảng ở bước 5.
6. Kiểm tra lại từng dây với bảng; sửa dây sai trước khi đi tiếp.

- [ ] Đế P1 đã có bo nối, mạch pH, ESP32 và dây DS18B20, mọi dây đã cắm.

## Bước 7. Lắp LCD vào nắp P2

1. Đặt LCD lên 4 trụ ở mặt trong nắp P2 (mặt có chữ P2), mặt kính quay vào cửa sổ, chữ đọc đúng chiều khi nhìn từ mặt ngoài (hàng chân của LCD ở cạnh trên).
2. Bắt 4 vít M3 × 6. Siết vừa tay: siết mạnh làm nứt trụ hoặc kính LCD.
3. Cắm D12–D15 vào hàng 4 chân của backpack I2C (`GND VCC SDA SCL`, đọc nhãn trên backpack).
4. Cắm đầu còn lại vào bo nối và bộ chuyển mức theo bảng.

- [ ] LCD đã bắt vào nắp P2 và nối dây.

## Bước 8. Kiểm tra bằng đồng hồ trước khi cấp điện

Rút mọi nguồn. Đo điện trở (thang Ω hoặc thang kêu):

| Đo giữa | Phải thấy |
|---|---|
| `5V` và `GND` | Không chập (không kêu) |
| `3V3` và `GND` | Không chập |
| `5V` và `3V3` | Không chập |
| ESP32 `GPIO34` và `GND` | Khoảng 6,8 kΩ (qua cầu chia) |
| ESP32 `GPIO4` và `3V3` | Khoảng 4,7 kΩ |
| ESP32 `GPIO21` và LCD `SDA` | **Không** nối thẳng (phải đi qua bộ chuyển mức) |

- [ ] Không có chỗ chập, mọi giá trị đúng bảng.

## Bước 9. Cấp điện lần đầu (nắp còn mở)

1. Cắm cáp USB từ **máy tính** vào ESP32, mở `pio device monitor` (115200 baud).
2. Đo bằng đồng hồ (thang V, que đen ở `GND`):

| Điểm đo | Phải thấy |
|---|---|
| Bo nối `5V` | 4,5–5,1 V (cấp từ cổng USB qua chân VIN, hơi thấp hơn 5 V là bình thường) |
| Bo nối `3V3` | 3,2–3,4 V |
| ESP32 `GPIO34` | Dưới 3,0 V, khi đầu dò pH đã cắm và nhúng nước |
| Bộ chuyển mức `LV1` | Khoảng 3,3 V lúc đứng yên |

3. Xem nhật ký serial và LCD:
   - [ ] Dòng `Elevated Smart Aquarium device dev-01 ...` khi khởi động.
   - [ ] **Không** có dòng `[lcd] not found at 0x27 or 0x3F`. Nếu có: kiểm tra D12–D15, D6–D7 và nguồn của bộ chuyển mức.
   - [ ] `[wifi] <IP>` rồi `[tx] 201` mỗi 15 giây.
   - [ ] LCD hiện nhiệt độ và pH. Nếu màn sáng mà không thấy chữ, vặn biến trở độ tương phản (màu xanh) trên backpack.
   - [ ] Gõ `status` trong monitor: cả nhiệt độ và pH báo `ok` (pH báo chưa hiệu chuẩn là bình thường ở bước này).
4. Nếu có lỗi, xem bảng “Lỗi thường gặp” trong [`bring-up.md` bước 4](bring-up.md#4-nạp-firmware).

Mạch pH cần 5,0 ± 0,2 V. Khi cấp từ cổng USB, chân VIN của ESP32 thường thấp hơn 5 V một chút; hiệu chuẩn ở `bring-up.md` bước 5 bù sai số này. Nếu đo được dưới 4,6 V, đổi sang củ sạc 5 V 2 A tốt hơn hoặc cáp USB ngắn hơn.

## Bước 10. Đóng nắp

1. Xếp gọn dây để không có dây nào bị kẹp giữa nắp và mép thành.
2. (Không bắt buộc) chạy một đường silicon mỏng trên mép thành để kín hơn; nắp vẫn tháo được sau này.
3. Úp nắp P2 lên đế P1 sao cho mũi tên trên hai chi tiết cùng chỉ về thành có cổng USB, bắt 3 vít M3 × 10 đầu bằng.
4. Cắm lại USB: LCD vẫn hiện số đo.

- [ ] Hộp đã đóng và vẫn chạy.

## Bước 11. Dán hộp và giá đỡ vào bể

**Chọn chỗ**
- Hộp (P1 + P2): **mặt ngoài** kính, cao hơn mặt nước, gần ổ điện, chỗ không bị nước tràn hay bắn, LCD dễ nhìn. Thành phải của hộp (có cổng USB và BNC) quay về phía dễ đi dây.
- Giá DS18B20 (P3) và giá pH (P4): **mặt trong** kính, miếng dán ở phía **trên mặt nước**, cách nhau vài cm, xa máy sưởi và đầu bơm.

**Dán**
1. Lau sạch chỗ dán bằng cồn, để khô hẳn. Với giá đỡ phía trong: hạ mực nước một chút nếu cần để chỗ dán khô.
2. Hộp: dán VHB lên mặt đáy của P1 hoặc bôi silicon thành các chấm dày khoảng 3 mm (không bôi kín cả mặt), ấn vào kính 1 phút, dán băng dính giấy giữ tạm.
3. Giá P3 và P4: bôi silicon lên mặt có rãnh (mặt sau, không có chữ) của miếng dán, ấn vào kính 1 phút, dán băng dính giấy giữ tạm. Phần thân giá thả xuống phía nước.
4. Kẹp cáp P5: bôi silicon lên mặt có rãnh (mặt không có chữ), dán 1–2 cái trên đường dây đi từ đầu dò qua mép bể sang hộp.
5. **Chờ silicon khô 24–48 giờ.** Trong thời gian này không để nước chạm vào chỗ dán và không cho đầu dò vào giá.

- [ ] Đã dán, đã chờ đủ thời gian khô.

## Bước 12. Gắn đầu dò và đi dây

1. Ấn đầu dò DS18B20 vào 2 kẹp chữ C của giá P3, luồn dây qua rãnh ở đỉnh giá.
2. Ấn thân đầu dò pH vào 2 kẹp của giá P4, nắp đầu dò tựa lên kẹp trên; bầu thuỷ tinh nằm trong lồng và ngập nước ít nhất 2–3 cm.
3. Cắm đầu BNC của đầu dò pH vào đầu BNC ló ra ở thành phải hộp, xoay khoá.
4. Ấn 2 dây vào kẹp cáp P5. Mỗi dây chừa một **vòng võng** thấp hơn lỗ vào hộp để nước chảy theo dây nhỏ xuống đất, không vào hộp.
5. Cắm củ sạc 5 V vào ổ điện.

- [ ] Dashboard hiện Online và có số đo mới trong vòng 1 phút.

## Bước 13. Hiệu chuẩn và chạy thử

Tiếp tục với [`bring-up.md`](bring-up.md):
- [ ] Bước 5: hiệu chuẩn pH với 3 dung dịch chuẩn.
- [ ] Bước 7: các test phần cứng HW-01 … HW-09 và kiểm tra 48 giờ MAT-005; ghi kết quả vào `docs/test_results.md`.

Khi tháo đầu dò ra rửa: rút BNC ở hộp, rút 3 đầu Dupont 1 chân của DS18B20 bên trong hộp (mở nắp), kéo dây ra ngoài qua lỗ.
