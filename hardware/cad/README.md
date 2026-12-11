# Bản vẽ 3D (OpenSCAD) — Elevated Smart Aquarium

Tất cả chi tiết in đều có tham số. Kích thước dùng chung nằm trong [`common.scad`](common.scad),
bố trí linh kiện trong hộp nằm trong [`box_layout.scad`](box_layout.scad).
Mỗi dòng ghi `ASSUMED` là **giả định**, phải đo lại bằng thước kẹp trước khi in (T-75).
File STL đã xuất sẵn trong [`../stl/`](../stl), ảnh xem trước trong [`preview/`](preview).

Không có chi tiết nào treo lên mép bể: tất cả **dán keo** vào kính.

Mỗi chi tiết có **số thứ tự P1–P5** theo đúng thứ tự dùng trong [hướng dẫn lắp](../../docs/assembly.md).
Số được in liền trên chi tiết (xem mục “Số thứ tự trên chi tiết” bên dưới) và nằm ở đầu tên file STL.

| Số | Chi tiết | File nguồn | STL | Ảnh | Yêu cầu | Số lượng |
|---|---|---|---|---|---|---|
| **P1** | Đế hộp, dán vào mặt ngoài kính, chứa ESP32, mạch pH, bộ chuyển mức, điện trở | `box_base.scad` | `P1_box_base.stl` | [ảnh](preview/P1_box_base.png) | DEV-NFR-08 | 1 |
| **P2** | Nắp hộp: cửa sổ LCD 16x2 ở mặt ngoài, 4 trụ bắt LCD, lưỡi đóng khe dây | `box_lid.scad` | `P2_box_lid.stl` | [ngoài](preview/P2_box_lid.png), [trong](preview/P2_box_lid_inside.png) | DEV-NFR-08 | 1 |
| **P3** | Giá đầu dò DS18B20, dán kính phía trong bể, 2 kẹp chữ C | `ds18b20_holder.scad` | `P3_ds18b20_holder.stl` | [ảnh](preview/P3_ds18b20_holder.png) | DEV-NFR-08, 09 | 1 |
| **P4** | Giá đầu dò pH, 2 kẹp chữ C + lồng bảo vệ bầu thuỷ tinh | `ph_probe_holder.scad` | `P4_ph_probe_holder.stl` | [ảnh](preview/P4_ph_probe_holder.png) | DEV-NFR-08, 09 | 1 |
| **P5** | Kẹp đi dây cáp (2 rãnh), dán kính | `cable_clip.scad` | `P5_cable_clip.stl` | [ảnh](preview/P5_cable_clip.png) | DEV-NFR-08 | 2–3 |

## Số thứ tự trên chi tiết

Chữ cao 6–10 mm, kiểu đậm, cao (hoặc sâu) 0,6 mm = 3 lớp in 0,2 mm, đọc rõ với đầu phun 0,4 mm.
Số luôn nằm ở mặt bị che hoặc khuất sau khi lắp, **không** ở mặt dán keo và **không** ở mặt ngoài nắp.

| Số | Vị trí chữ | Kiểu |
|---|---|---|
| **P1** | Mặt sàn bên trong đế, chỗ nằm dưới LCD, kèm mũi tên chỉ về thành có khe USB và BNC | nổi |
| **P2** | Mặt trong nắp, dưới cửa sổ LCD, kèm mũi tên giống P1 | chìm (vì đầu Dupont của bo nối nằm ngay bên dưới) |
| **P3** | Mặt trước thanh dán, giữa 2 kẹp chữ C, bị đầu dò che khi lắp | nổi |
| **P4** | Mặt trước thanh dán, giữa 2 kẹp chữ C, bị đầu dò che khi lắp | nổi |
| **P5** | Mặt trước đoạn đuôi dài 10 mm dưới 2 rãnh cáp (đuôi này mới thêm để có chỗ ghi số, cũng tăng diện tích dán) | nổi |

**Ghép đế với nắp:** mũi tên trên P1 và trên P2 cùng chỉ về thành có cổng USB và đầu BNC. Khi úp nắp, hai mũi tên phải cùng hướng.
Muốn đổi cỡ chữ: sửa `label_size`, `label_depth` trong `common.scad`.

## Hộp cỡ iPhone 17

iPhone 17 dài 149,6 × rộng 71,5 × dày 7,95 mm. Hộp giữ đúng mặt 149,6 × 71,5 mm, góc bo như điện thoại,
và **dày 27,6 mm**. Độ dày do linh kiện quyết định, không thể mỏng như điện thoại:

| Chồng linh kiện | Cao (từ đáy trong) |
|---|---|
| LCD 16x2 + backpack I2C phía sau (treo dưới nắp) | 21 mm |
| ESP32 DevKit đặt trên 2 gờ 16 mm để dây Dupont cắm vào chân bên dưới | 21,6 mm |
| Mạch pH PH-4502C trên trụ 3 mm + chỗ cho đầu Dupont cắm trên chân | 22,6 mm |

Muốn mỏng hơn: hàn dây thẳng vào chân thay vì dùng Dupont, rồi giảm `wire_clear` (18 → khoảng 8) và
`esp_ledge_h` (16 → khoảng 6). Hộp khi đó còn khoảng 24 mm vì LCD 16x2 + backpack đã dày 21 mm.
Kích thước hộp được in ra khi xuất STL (`ECHO: "Box outside: ..."`).

Nhìn từ phía phòng (qua nắp):

```
+---------------------------------------------------+
| [ LCD 16x2           ]  o  [ ESP32 DevKit   USB]==|==> nguồn 5 V (cáp USB)
| [                    ]     [                ]     |
|                            [ mạch pH        BNC]==|==> đầu dò pH
| o   bộ chuyển mức, điện trở    o  [          ]    |
+---------------------------------x-----------------+
                                  '--> dây DS18B20
```

- `o` là 3 trụ vít M3 giữ nắp; chúng nằm ở chỗ trống để không đụng bo mạch.
- Cổng USB của ESP32 và đầu BNC của mạch pH ló ra khe ở thành phải; khe hở phía trên được lưỡi của nắp đóng lại.
- Dây DS18B20 vào qua lỗ ở thành dưới, buộc dây rút vào cầu nhỏ bên trong để giảm lực kéo.

## Đo trước khi in

| Tham số | Giá trị đang dùng | Đo ở đâu |
|---|---|---|
| `ds18_d`, `ds18_cable_d` | 6,0 mm, 4,5 mm | Ống inox và dây của đầu dò DS18B20. |
| `ph_body_d`, `ph_body_len` | 12 mm, 105 mm | Thân nhựa đầu dò pH và chiều dài từ mặt dưới nắp đến đầu bầu thuỷ tinh. |
| `esp32_pcb` | 55 × 28,5 mm | Bo ESP32 (bo 30 chân khoảng 51 × 28). |
| `ph_board_holes`, `bnc_axis_h` | 37 × 26, 6 mm | Khoảng cách lỗ vít mạch pH, độ cao trục BNC so với mặt bo. Nếu BNC không nằm giữa cạnh ngắn, sửa `bnc_y` trong `box_layout.scad`. |
| `lcd_bezel_h`, `lcd_stack_h` | 7 mm, 21 mm | Từ mặt bo LCD đến mặt khung kim loại; tổng dày LCD + backpack. |
| `usb_plug` | 11,5 × 8 mm | Đầu cáp USB bạn sẽ dùng để cấp nguồn. |

Đổi giá trị trong `common.scad` rồi xuất lại STL (OpenSCAD 2021 trở lên):

```bash
cd hardware/cad
n=1
for f in box_base box_lid ds18b20_holder ph_probe_holder cable_clip; do
  openscad -o ../stl/P${n}_$f.stl $f.scad   # P1_box_base.stl ... P5_cable_clip.stl
  n=$((n+1))
done
```

Xem chi tiết ở tư thế lắp đặt: đặt `print_orientation = false` trong `common.scad`. Số P1–P5 cần font Liberation Sans (có sẵn khi cài OpenSCAD trên Linux; trên Windows/macOS OpenSCAD tự thay font khác nếu thiếu).

## Cài đặt in

| | Đế và nắp hộp | Giá đỡ đầu dò, kẹp cáp |
|---|---|---|
| Chi tiết | P1, P2 | P3, P4, P5 |
| Vật liệu | PETG (chịu ẩm, ít cong hơn) hoặc PLA | PLA (theo spec) hoặc PETG (bền nước hơn) |
| Lớp | 0,2 mm | 0,2 mm |
| Vỏ (perimeter) | 4 | 4 |
| Infill | 25 % | 40 % gyroid |
| Support | không | chỉ cho vòng lồng bảo vệ của giá pH |
| Tư thế | đã xoay sẵn: đế úp đáy (mặt dán) xuống bàn; nắp úp mặt ngoài xuống bàn | đã xoay sẵn: mép trên miếng dán úp xuống bàn, **bật brim** |

Kẹp chữ C được in theo vòng tròn nằm ngang nên uốn được mà không nứt. Nếu đầu dò lỏng, giảm `probe_fit` 0,1 mm; nếu quá chặt, tăng 0,1 mm hoặc giảm `clip_wall`.

## Lắp đặt

Keo dùng cho mọi chi tiết: **silicon trung tính dùng cho bể cá** (100 % silicone, loại không chống nấm mốc) hoặc băng keo 2 mặt VHB cho hộp.
Silicon cần dán lên **kính khô, sạch cồn** và để khô 24–48 giờ trước khi chạm nước.

1. **Lắp hộp (P1 + P2) trước khi dán**: ESP32 đặt lên 2 gờ, đẩy sát thành phải cho cổng USB ló ra khe, giữ bằng băng keo xốp 2 mặt trên gờ. Mạch pH bắt 4 vít M3 tự ren, đầu BNC ló ra khe dưới bên phải. Bộ chuyển mức và điện trở (hàn trên miếng perfboard nhỏ) dán băng keo xốp ở góc dưới bên trái. LCD bắt 4 vít M3 lên 4 trụ của nắp P2.
2. **Đóng nắp**: cắm cáp USB và luồn dây DS18B20 qua lỗ trước, rồi đậy nắp (mũi tên trên P1 và P2 cùng hướng), bắt 3 vít M3 × 10 đầu bằng. Muốn kín hơn, chạy một đường silicon mỏng trên mép thành trước khi đậy và quanh dây ở các khe.
3. **Dán hộp**: dán mặt đáy vào **mặt ngoài** kính bể, cao hơn mặt nước, chỗ không bị nước tràn. Mặt LCD hướng ra phòng, cạnh có cổng USB và BNC nên quay về phía dễ đi dây.
4. **Giá DS18B20 (P3) và giá pH (P4)**: dán miếng dán phía trên của giá vào **mặt trong** kính, **phía trên mặt nước** (dán lúc kính ở đó khô). Thân giá thả xuống nước. Ấn đầu dò vào 2 kẹp từ phía trước. Đầu dò nhiệt cách kính 10 mm. Bầu thuỷ tinh pH nằm trong lồng, thấp hơn mép trên miếng dán khoảng 126 mm, nên mặt nước cần cao hơn đầu bầu ít nhất 2–3 cm. Lấy đầu dò ra bằng tay để rửa và hiệu chuẩn (DEV-NFR-09).
5. **Kẹp cáp (P5)**: dán 1–2 cái trên kính để giữ dây từ đầu dò đi qua mép bể sang hộp. Tạo một **vòng võng** (drip loop) ở mỗi dây trước khi vào hộp để nước chảy xuống không theo dây vào trong.

## Lưu ý về IP65

Spec (DEV-NFR-08) yêu cầu hộp đạt IP65. Hộp in 3D không có chứng nhận IP65: lớp in có thể thấm nước và các khe dây chỉ được đóng bằng lưỡi nắp. Hộp đặt ngoài bể, trên mặt nước, nên chỉ cần chống nước bắn. Nhóm nên phun nước thử (cổng USB đã rút điện) trước khi chạy 48 giờ, hoặc ghi rõ thay đổi này trong spec.

Kiểm tra 48 giờ trong bể (MAT-005): không nứt giá đỡ, keo không bong, không có nước trong hộp, không gỉ đầu nối. Ghi kết quả vào `docs/test_results.md`.
