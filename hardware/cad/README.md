# Bản vẽ 3D (OpenSCAD) — Elevated Smart Aquarium

Tất cả chi tiết in đều có tham số. Kích thước dùng chung nằm trong [`common.scad`](common.scad);
mỗi dòng ghi `ASSUMED` là **giả định**, phải đo lại bằng thước kẹp trước khi in (T-75).
File STL đã xuất sẵn trong [`../stl/`](../stl), ảnh xem trước trong [`preview/`](preview).

| Chi tiết | File nguồn | STL | Yêu cầu | Số lượng |
|---|---|---|---|---|
| Giá đỡ đầu dò DS18B20, kẹp thành kính, 2 kẹp chữ C | `ds18b20_holder.scad` | `ds18b20_holder.stl` | DEV-NFR-08, 09 | 1 |
| Giá đỡ đầu dò pH, 2 kẹp chữ C + lồng bảo vệ bầu thuỷ tinh | `ph_probe_holder.scad` | `ph_probe_holder.stl` | DEV-NFR-08, 09 | 1 |
| Kẹp đi dây cáp trên thành bể (2 rãnh) | `cable_clip.scad` | `cable_clip.stl` | DEV-NFR-08 | 2–3 |
| Kệ treo hộp IP65 lên thành bể | `enclosure_bracket.scad` | `enclosure_bracket.stl` | DEV-NFR-08 | 1 |
| Tấm gá linh kiện trong hộp (ESP32, mạch pH, LCD sát nắp trong) | `mounting_plate.scad` | `mounting_plate.stl` | DEV-NFR-08 | 1 |

Hộp điện là hộp nhựa IP65 mua sẵn (không in): PLA không kín nước và không đạt IP65.

## Đo trước khi in

| Tham số | Giá trị đang dùng | Đo ở đâu |
|---|---|---|
| `glass_t` | 6 mm | Độ dày kính thành bể. Nếu bể có viền nhựa trên mép kính, đo cả viền và tăng `hook_top_clear`. |
| `ds18_d` | 6,0 mm | Đường kính ống inox của đầu dò DS18B20. |
| `ph_body_d`, `ph_body_len` | 12 mm, 105 mm | Thân nhựa đầu dò pH và chiều dài từ mặt dưới nắp đến đầu bầu thuỷ tinh. |
| `box_out`, `box_in`, `box_in_depth` | 158×90×60, 150×82, sâu 52 | Hộp IP65 thực tế mua về. |
| `box_screw_pitch` | 80×50 | Khoảng cách 4 lỗ M4 sẽ khoan ở đáy hộp. |
| `esp32_pcb`, `ph_board_holes`, `buck_holes` | xem file | Bo ESP32, mạch pH (PH-4502C), mạch hạ áp (nếu dùng). |

Đổi giá trị trong `common.scad` rồi xuất lại STL:

```bash
cd hardware
for f in ds18b20_holder ph_probe_holder cable_clip enclosure_bracket mounting_plate; do
  openscad -o stl/$f.stl cad/$f.scad
done
```

Xem chi tiết ở tư thế lắp đặt (thay vì tư thế in): mở file trong OpenSCAD và đặt `print_orientation = false` trong `common.scad`.

## Cài đặt in (PLA hoặc PETG)

| | Giá đỡ đầu dò, kẹp cáp | Kệ treo hộp | Tấm gá |
|---|---|---|---|
| Vật liệu | PLA (theo spec) hoặc PETG (bền nước hơn) | PLA/PETG | PLA |
| Lớp | 0,2 mm | 0,2 mm | 0,2 mm |
| Vỏ (perimeter) | 4 | 4 | 3 |
| Infill | 40 % gyroid | 50 % | 20 % |
| Support | chỉ cho vòng lồng bảo vệ của giá pH | không | không |
| Tư thế | đã xoay sẵn: mặt trên móc kẹp úp xuống bàn in | đã xoay sẵn: mặt kệ úp xuống bàn | phẳng |

Kẹp chữ C được in theo vòng tròn nằm ngang nên uốn được mà không nứt. Nếu đầu dò lỏng, giảm `probe_fit` 0,1 mm; nếu quá chặt, tăng 0,1 mm hoặc giảm `clip_wall`.

## Lắp đặt

1. **Giá DS18B20**: móc lên mép kính bên trong bể, ấn đầu dò vào 2 kẹp từ phía trước, luồn dây qua rãnh ở đỉnh. Đầu dò cách kính 10 mm để không đo nhầm nhiệt độ của kính.
2. **Giá pH**: móc lên mép kính, ấn thân đầu dò vào 2 kẹp sao cho nắp đầu dò tựa lên kẹp trên. Bầu thuỷ tinh nằm trong lồng, không chạm kính, sỏi hay đồ trang trí. Lấy ra bằng tay để rửa và hiệu chuẩn (DEV-NFR-09).
3. **Kệ hộp**: móc lên mép kính sao cho kệ nằm **phía ngoài** bể. Khoan 4 lỗ M4 ở đáy hộp theo `box_screw_pitch`, bắt vít với long đen cao su và một chút silicon để hộp vẫn kín.
4. **Tấm gá**: đặt vào đáy hộp, bắt 4 vít M3 vào trụ của hộp hoặc dán băng keo 2 mặt VHB. ESP32 buộc bằng dây rút vào 2 thanh ray; mạch pH bắt vít M3 tự ren; LCD bắt 4 vít M3 lên 4 trụ cao 25,5 mm để mặt LCD nằm sát nắp trong suốt.
5. **Đi dây vào hộp**: dùng ốc siết cáp PG7 (khoan lỗ 12,5 mm) ở thành bên hộp, quay **xuống dưới** để nước không đọng: 1 cho dây DS18B20, 1 cho dây BNC của đầu dò pH, 1 cho dây nguồn 5 V. Không khoan lỗ ở nắp hoặc mặt trên hộp.
6. Tạo một **vòng võng** (drip loop) ở mỗi dây trước khi vào hộp để nước chảy xuống không theo dây vào ốc siết.

Kiểm tra 48 giờ trong bể (MAT-005): không nứt giá đỡ, không có nước trong hộp, không gỉ đầu nối. Ghi kết quả vào `docs/test_results.md`.
