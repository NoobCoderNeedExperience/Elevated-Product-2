# Elevated Smart Aquarium

Thiết bị ESP32 đo nhiệt độ và pH cho bể cá, gửi số đo mỗi 15 giây lên backend; website hiển thị số đo hiện tại, biểu đồ, cảnh báo và cài đặt ngưỡng.

```
DS18B20 + đầu dò pH ─► ESP32 (firmware) ─HTTPS─► Backend Express/TS ─► Firebase RTDB
                         └─ LCD 16x2                │                 + Firebase Auth
                                                    └─► Website React (Dashboard, Analytics, Alerts, Settings)
```

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `firmware/` | Firmware ESP32 (PlatformIO), bộ test và trình giả lập chạy trên máy tính |
| `backend/` | API Express + TypeScript, cảnh báo, thống kê, xuất CSV/JSON, xác thực Firebase |
| `frontend/` | Website React (Vite) |
| `firebase/` | Luật bảo mật RTDB, index, cấu hình emulator |
| `hardware/` | Bản vẽ 3D OpenSCAD và STL, sơ đồ nối dây, BOM |
| `tools/` | Giả lập thiết bị, contract test, chạy thử toàn hệ thống |
| `docs/` | Danh sách việc, hướng dẫn, API, contract, kết quả test |

## Chạy thử trên máy (không cần phần cứng, không cần Firebase)

```bash
cd backend && npm ci && npm run demo        # API + dữ liệu mẫu 7 ngày, cổng 8080, thiết bị giả sẵn gửi số đo mỗi 15 giây
cd frontend && npm ci && npm run dev        # http://localhost:5173
```

Muốn thử một kịch bản lỗi bằng bộ giả lập thì tắt thiết bị giả sẵn có, nếu không hai nguồn cùng gửi và cảnh báo sẽ bật tắt liên tục:

```bash
cd backend && npm run demo:sim              # như npm run demo nhưng không có thiết bị giả sẵn
DEVICE_TOKEN=demo-device-token node tools/simulator/simulate.mjs --scenario heater_fail
```

Chế độ demo dùng bộ nhớ tạm và đăng nhập giả; backend từ chối cả hai khi `NODE_ENV=production`.

## Chạy test

```bash
cd firmware && make test              # logic firmware trên máy tính
cd backend && npm test                # API, nghiệp vụ, contract với firmware
cd backend && npm run test:emulator   # luật RTDB trên Firebase emulator (cần Java)
cd frontend && npm test               # website
```

## Hướng dẫn

1. [Tạo Firebase và triển khai](docs/setup-firebase.md): tạo project, khóa bí mật, cấp token thiết bị, deploy lên Render.
2. [In 3D](hardware/cad/README.md): đo lại kích thước thật trước khi in.
3. [Nối dây](hardware/wiring.md) và [BOM](hardware/bom.csv).
4. [Lắp linh kiện vào hộp từng bước](docs/assembly.md).
5. [Nạp firmware, hiệu chuẩn pH và test phần cứng](docs/bring-up.md).

Tham khảo: [danh sách việc](docs/tasks.md), [API](docs/api.md), [contract dữ liệu](docs/contracts.md), [kết quả test](docs/test_results.md).

## Bí mật

Không commit `.env`, `firmware/include/secrets.h` hay file service account. Dùng `backend/.env.example` và `firmware/include/secrets.h.example` làm mẫu. CI có bước kiểm tra việc này.
