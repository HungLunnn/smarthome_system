# Hướng dẫn Vận hành, Logging & Khôi phục Sự cố (B7)

## 1. Kiến trúc khả năng chịu lỗi (Resilience)

1. **Tự động kết nối lại MQTT (Auto-Reconnect):**
   - `MqttConfig` bật `options.setAutomaticReconnect(true)` với `keepAliveInterval=60s`, `connectionTimeout=5s`.
   - `MqttConnectionState` lắng nghe `MqttSubscribedEvent` và `MqttConnectionFailedEvent` để ghi nhận `connectCount`, `reconnectCount`, `disconnectCount`, `lastError`.
   - Khi Mosquitto mất kết nối tạm thời, `mqtt.fallback-to-local-state=true` giúp lệnh điều khiển từ app không bị lỗi 500 mà vẫn lưu trạng thái vào MySQL và đánh dấu `mqttDelivered: false`.
2. **Chống xử lý trùng lặp (Idempotency):**
   - **Cấp 1 — Header `Idempotency-Key` / `requestId`:** Nếu client gửi lại cùng một `Idempotency-Key` trong 5 phút (do retry khi mạng chập chờn), backend bỏ qua thực thi trùng và trả `status: "duplicate_ignored"`, `deduplicated: true`.
   - **Cấp 2 — Cửa sổ chống double-tap 10 giây:** Cùng một lệnh giống hệt nhau liên tiếp trên cùng `(deviceId, roomId)` trong vòng 10 giây sẽ bị chặn. Đổi sang lệnh khác (`ON -> OFF -> ON` hoặc đổi mức quạt `1 -> 2 -> 3`) được phép thực hiện ngay.
   - Cơ chế `pruneExpired()` tự dọn dẹp map khi vượt ngưỡng để tránh rò rỉ bộ nhớ.
3. **Structured Logging:**
   - Cấu hình trong `src/main/resources/logback-spring.xml`.
   - Log ghi đồng thời ra Console và file xoay vòng `logs/smart-home-backend.log` (tối đa `10MB`/file, lưu `7 ngày`, tổng tối đa `100MB`).

---

## 2. Kiểm tra nhanh tình trạng hệ thống

```powershell
# Kiểm tra health nhanh
Invoke-RestMethod http://localhost:8090/api/health

# Xem chi tiết metrics reconnect, payload lỗi, duplicate, Firebase, AI
Invoke-RestMethod http://localhost:8090/api/system/diagnostics | ConvertTo-Json -Depth 5
```

---

## 3. Quy trình khôi phục theo từng sự cố

| Sự cố | Dấu hiệu nhận biết | Nguyên nhân thường gặp | Cách xử lý & khôi phục |
|---|---|---|---|
| **Mất kết nối Mosquitto Broker** | `GET /api/health` báo `mqttConnected: false`; log `MQTT connection failed` | Service Mosquitto chưa chạy hoặc sai port `1883` / firewall chặn | 1. Kiểm tra port: `netstat -ano \| findstr 1883`<br>2. Chạy lại broker: `mosquitto -v` hoặc `net start mosquitto`<br>3. Backend sẽ **tự động reconnect** mà không cần restart; kiểm tra `reconnectCount` tại `/api/system/diagnostics`. |
| **Lỗi kết nối MySQL (`Access denied` / `Connection refused`)** | Backend không khởi động được, báo `HikariPool` / `SQLException` | Dịch vụ `MySQL80` dừng hoặc sai `DB_PASSWORD` | 1. Kiểm tra service: `Get-Service *mysql*`<br>2. Truyền đúng biến môi trường: `$env:DB_PASSWORD="..."` trước khi chạy `.\mvnw.cmd spring-boot:run`<br>3. Để demo khẩn cấp không cần MySQL: chạy profile H2 `.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=h2"`. |
| **Firebase RTDB lỗi HTTP 401/403 hoặc timeout** | `metrics.firebaseSyncFailures > 0`; log `Could not sync ... to Firebase RTDB` | Token hết hạn hoặc sai `FIREBASE_DATABASE_URL` | Hệ thống vẫn hoạt động bình thường với MySQL. Cập nhật lại `FIREBASE_AUTH_TOKEN` và khởi động lại backend để đồng bộ tiếp. |
| **AI Provider timeout / HTTP 429 / sai API key** | `/api/ai/chat` trả `source: "local"` và `fallbackReason` khác null | Chưa đặt `AI_API_KEY`, hết quota hoặc mạng chậm vượt `ai.timeout-seconds` | Hệ thống tự động chuyển sang bộ phân tích ngữ cảnh cục bộ (không làm crash app). Kiểm tra `AI_API_KEY`, `AI_BASE_URL`, hoặc tăng `AI_TIMEOUT_SECONDS=30`. |
| **Payload MQTT sai định dạng bị từ chối** | `metrics.mqttPayloadsRejected` tăng; log `Rejected invalid MQTT payload` | Firmware gửi nhiệt độ ngoài `[-40, 85]`, độ ẩm ngoài `[0, 100]` hoặc JSON lỗi | Xem log `logs/smart-home-backend.log` để kiểm tra payload thô và đối chiếu lại `docs/mqtt-topic-contract.md`. |
| **Frontend không gọi được Backend trên điện thoại thật** | App báo `Mất kết nối` | Điện thoại không truy cập được `localhost` của máy tính hoặc Windows Firewall chặn port `8090` | 1. Lấy IP LAN máy tính (`ipconfig`)<br>2. Mở inbound port `8090` trên Windows Firewall<br>3. Vào màn **Cài đặt** trên app nhập `http://<IP-LAN>:8090` và bấm **Lưu & kết nối**. |
