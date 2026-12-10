# Kiểm tra Contract 1 giữa firmware và backend

`backend/test/firmware-contract.test.ts` build bộ giả lập desktop của firmware (`make -C firmware sim`),
chạy 6 kịch bản (bình thường, hỏng sưởi, rút đầu dò pH, rút đầu dò nhiệt, mất Wi-Fi 3 phút, chưa đồng bộ giờ)
và gửi **mọi** bản tin mà firmware sẽ gửi tới backend. Mọi bản tin phải được nhận (201) và gửi lại phải trả 200.

```bash
cd backend && npx vitest run test/firmware-contract.test.ts
```

Test tự bỏ qua nếu máy không có `make` và `g++`. Trên CI (ubuntu) nó luôn chạy.
