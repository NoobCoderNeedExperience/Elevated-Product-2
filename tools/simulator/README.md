# Bộ giả lập thiết bị

Gửi số đo theo Contract 1 tới backend mỗi 15 giây để thử website, cảnh báo và e-mail khi chưa có ESP32.
Cần Node.js 20 trở lên, không cần cài thêm gói.

```bash
# Với máy chủ demo, chạy `npm run demo:sim` trong backend/ (demo không có thiết bị giả sẵn,
# để số đo chỉ đến từ bộ giả lập). Token demo là công khai:
DEVICE_TOKEN=demo-device-token node tools/simulator/simulate.mjs --url http://localhost:8080 --scenario heater_fail

# Với backend thật: dùng token in ra bởi `npm run provision` (không ghi vào file nào trong repo)
DEVICE_TOKEN=<token> node tools/simulator/simulate.mjs --url https://<backend> --device dev-01 --tank tank-01
```

Kịch bản: `normal`, `heater_fail` (nhiệt độ tăng dần tới 31 °C), `ph_unplug` (pH báo lỗi đầu dò), `offline` (ngừng gửi 2 phút để thử cảnh báo mất kết nối).
Tuỳ chọn: `--interval 15`, `--count N`, `--once`.

Giả lập sát firmware hơn: `firmware/sim/device_sim.cpp` chạy đúng lõi firmware (xem `tools/contract-test/`).
