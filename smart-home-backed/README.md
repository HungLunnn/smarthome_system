# Smart Home Backend (`smart-home-backed`)

Backend **Spring Boot 4.1.2 (Java 21)** cho hệ thống Nhà thông minh IoT: giao tiếp MQTT hai chiều với thiết bị IoT/ESP32 (qua Mosquitto), theo dõi xác nhận lệnh phần cứng (`PENDING → ACKED / TIMEOUT`), tự động làm mát (Auto-Cooling), quản lý cảnh báo, lưu trữ tối ưu trên MySQL/H2, đồng bộ tùy chọn lên Firebase Realtime Database, đẩy sự kiện real-time qua SSE, tích hợp Trợ lý AI và cung cấp đầy đủ REST API cho `Smarthome-app`.

---

## 1. Các tính năng chính (B1 – B8 & Cải tiến trước khi build phần cứng)

- **Giao tiếp MQTT kết nối bền vững & Auto-Reconnect (`MqttConfig`, `MqttPublisherService`, `MqttConnectionState`):**
  - Subscribe wildcard `home/#` (QoS 1) nhận `status`, `telemetry`, `alert` và `availability` (LWT).
  - Giữ một **MQTT Publisher client cố định tái sử dụng** (thread-safe, giảm độ trễ so với mở/đóng kết nối mới mỗi lệnh) kèm fallback local khi broker tạm chưa chạy (`mqtt.fallback-to-local-state=true`).
  - Hỗ trợ `mqtt.inbound.enabled=false` trong môi trường test giúp bộ test chạy nhanh (~40s) không chờ timeout broker.
- **Theo dõi xác nhận lệnh phần cứng (`DeviceCommandEntity`, `DeviceCommandTrackerService`):**
  - Khi gửi lệnh qua MQTT thật, lưu `deliveryState = PENDING`; chỉ chuyển `ACKED` khi ESP32 phản hồi lên `home/{roomId}/{deviceId}/status`, hoặc tự động chuyển `TIMEOUT` sau `5 giây` nếu phần cứng không phản hồi.
  - Khi broker offline fallback, đánh dấu rõ `LOCAL_APPLIED`.
  - Truy vấn trạng thái lệnh qua `GET /api/commands/{requestId}` và `GET /api/commands/recent`.
- **Validate Payload & Lưu bền vững Availability (`MqttPayloadValidator`, `DeviceAvailabilityService`):**
  - Kiểm tra hợp lệ: nhiệt độ `[-40..85°C]`, độ ẩm `[0..100%]`, tốc độ quạt `[0..3]`, trạng thái hợp lệ.
  - Lưu trạng thái `ONLINE`/`OFFLINE` vào bảng `device_availability` (không mất khi restart) và tự đánh dấu `OFFLINE` nếu thiết bị mất tín hiệu quá `180 giây`.
- **Tối ưu truy vấn DB & Chuẩn hóa thời gian UTC (`DeviceStatusEntity`, `DeviceStatusRepository`):**
  - Đánh index theo `(deviceId, id)`, `(type, id)` và `createdAt` (kiểu `Instant` chuẩn UTC).
  - Lấy trạng thái mới nhất bằng truy vấn nhóm `MAX(id) GROUP BY device_id` (tránh full-table scan).
  - Lọc lịch sử theo `?types=light,fan&from=...&to=...&limit=100` ngay trong SQL để dữ liệu cảm biến không đẩy mất lịch sử bật/tắt.
- **Tự động làm mát (Auto-Cooling) & Quản lý Cảnh báo (`AutomationService`, `AlertService`):**
  - Khi `autoCoolingEnabled = true`: tự bật quạt khi nhiệt độ ≥ `autoFanTempThreshold` và tự tắt khi nhiệt độ giảm xuống ≤ `ngưỡng - 1°C` (hysteresis chống bật/tắt liên tục).
  - Lưu riêng bảng `device_alert` cho topic MQTT `.../alert` (khói/gas/cửa) và cảnh báo vượt ngưỡng nhiệt độ/độ ẩm (cooldown 60 giây chống spam).
- **Chống trùng lặp lệnh (Idempotency — `MqttCommandTracker`):**
  - Hỗ trợ header `Idempotency-Key` / `requestId` (TTL 5 phút) và chống double-tap 10 giây, nhưng vẫn cho phép đổi trạng thái `ON → OFF → ON` hoặc đổi mức quạt `1 → 2 → 3` ngay lập tức.
- **Đẩy sự kiện Real-time SSE (`RealtimeEventService`, `RealtimeStreamController`):**
  - Endpoint `GET /api/stream` phát tức thời các sự kiện `device_status`, `command_ack`, `availability`, `alert`, `config`.
- **Lưu trữ MySQL/H2 & Đồng bộ Firebase RTDB (`FirebaseRtdbService`, `SystemConfigService`):**
  - MySQL/H2 lưu bảng `device_status`, `device_command`, `device_availability`, `device_alert`, `system_config`.
  - Đồng bộ tùy chọn sang Firebase RTDB theo 4 nhánh `smart-home/{devices, availability, config, device_history}`.
- **Trợ lý AI (`AiChatService`, `AiProviderAdapter`, `AiPromptTemplate`):**
  - Adapter tương thích OpenAI / Gemini / Groq / Ollama với timeout rõ ràng và tự động fallback bộ phân tích ngữ cảnh tiếng Việt cục bộ khi không có `AI_API_KEY` hoặc khi lỗi/timeout.
- **Bảo mật, Giám sát & Logging:**
  - Không lưu cứng mật khẩu DB trong `application.properties`; hỗ trợ bảo vệ tùy chọn bằng `X-API-Key` (`ApiKeyAuthFilter` khi đặt `APP_API_KEY`).
  - Endpoint `/api/health`, `/api/system/diagnostics` và structured logging xoay vòng tại `logs/smart-home-backend.log`.

---

## 2. Yêu cầu & Setup môi trường

### Phần mềm cần cài đặt
- **JDK 21** (OpenJDK / Microsoft Build of OpenJDK 21)
- **Maven Wrapper**: đã đi kèm sẵn (`mvnw` / `mvnw.cmd`)
- **MySQL 8.x** (tùy chọn — có sẵn profile `h2` để chạy không cần MySQL)
- **Eclipse Mosquitto Broker** (tùy chọn — dùng khi test MQTT/ESP32 thật)
- **Python 3.10+** + `paho-mqtt` (tùy chọn — dùng cho `scripts/firmware_simulator.py`)

### Thiết lập `JAVA_HOME` (PowerShell trên Windows)
```powershell
$env:JAVA_HOME="C:\Users\Administrator\.jdks\ms-21.0.10"
$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
java -version
```

### Cấu hình Mosquitto cho LAN / ESP32 (nếu dùng phần cứng thật)
Tạo `mosquitto.conf`:
```conf
listener 1883 0.0.0.0
allow_anonymous true
```
Chạy broker và mở cổng `1883` + `8090` trên Windows Firewall:
```powershell
mosquitto -v -c mosquitto.conf
```

### Biến môi trường cấu hình (`application.properties`)
| Biến môi trường | Mặc định | Mô tả |
|---|---|---|
| `DB_URL` | `jdbc:mysql://localhost:3306/smart_home_db?...` | URL kết nối MySQL |
| `DB_USERNAME` | `root` | Tài khoản MySQL |
| `DB_PASSWORD` | *(rỗng — bắt buộc truyền khi dùng MySQL)* | Mật khẩu MySQL trên máy của bạn |
| `MQTT_BROKER_URL` | `tcp://localhost:1883` | Địa chỉ Mosquitto Broker (Docker dùng `tcp://host.docker.internal:1883`) |
| `MQTT_INBOUND_ENABLED` | `true` | Bật/tắt MQTT inbound subscriber (`false` trong test) |
| `MQTT_USERNAME` / `MQTT_PASSWORD` | *(rỗng)* | Thông tin đăng nhập MQTT nếu broker bật auth |
| `MQTT_FALLBACK_TO_LOCAL_STATE` | `true` | Lưu trạng thái local (`LOCAL_APPLIED`) khi broker tạm offline |
| `MQTT_COMMAND_ACK_TIMEOUT_SECONDS` | `5` | Thời gian chờ phần cứng ESP32 xác nhận lệnh (giây) |
| `MQTT_AVAILABILITY_STALE_SECONDS` | `180` | Tự đánh dấu `OFFLINE` nếu thiết bị mất tín hiệu quá N giây |
| `APP_API_KEY` | *(rỗng)* | Nếu đặt, mọi request `/api/**` (trừ `/api/health`) phải gửi header `X-API-Key` |
| `FIREBASE_ENABLED` | `false` | Đặt `true` để bật đồng bộ Firebase RTDB |
| `FIREBASE_DATABASE_URL` | *(rỗng)* | URL Firebase Realtime Database |
| `FIREBASE_AUTH_TOKEN` | *(rỗng)* | Token xác thực server-side (không commit vào git) |
| `AI_API_KEY` | *(rỗng)* | API key cho provider OpenAI-compatible (để trống sẽ dùng AI cục bộ) |
| `AI_BASE_URL` / `AI_MODEL` | `https://api.openai.com/v1` / `gpt-4o-mini` | Endpoint và model AI |
| `APP_CORS_ALLOWED_ORIGIN_PATTERNS` | `http://localhost:*,http://127.0.0.1:*,http://192.168.*:*...` | Danh sách origin cho phép CORS |

---

## 3. Hướng dẫn Build, Test & Chạy Backend

Backend mặc định chạy tại **`http://localhost:8090`**.

### Chạy toàn bộ 28 bài kiểm thử tự động (dùng H2 in-memory)
```powershell
cd smart-home-backed
.\mvnw.cmd test
```

### Build file JAR thực thi
```powershell
cd smart-home-backed
.\mvnw.cmd clean package -DskipTests
# Kết quả: target\smart-home-backed-0.0.1-SNAPSHOT.jar
```

### Khởi chạy Backend và Frontend
- **Cách 1 — Chạy với MySQL:**
  ```powershell
  cd smart-home-backed
  $env:DB_PASSWORD="<mat-khau-mysql-cua-ban>"
  .\mvnw.cmd spring-boot:run
  ```
- **Cách 2 — Chạy nhanh với H2 (không cần cài/cấu hình MySQL, có H2 Console tại `/h2-console`):**
  ```powershell
  cd smart-home-backed
  .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=h2"
  ```
- **Cách 3 — Chạy trực tiếp từ file JAR đã build:**
  ```powershell
  java -jar target\smart-home-backed-0.0.1-SNAPSHOT.jar --spring.profiles.active=h2
  ```

**Frontend**
```powershell
cd "d:\do an tot nghiep\smarthome_system\Smarthome-app"

# Chạy cả Web (http://localhost:8081) lẫn QR quét bằng Expo Go trên điện thoại:
npx expo start --web --port 8081
```

**Tổng hợp (1 lệnh — tự lọc đúng IP LAN thật)**
```powershell
cd "d:\do an tot nghiep\smarthome_system"
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1 -WithSimulator
```
---

## 4. Chạy bộ giả lập Firmware ESP32

```powershell
cd smart-home-backed

# Chế độ MQTT (cần Mosquitto chạy trên port 1883, cài paho-mqtt: pip install paho-mqtt)
python scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883

# Chế độ HTTP (không cần Mosquitto, đẩy thẳng nhiệt độ/độ ẩm vào backend)
python scripts\firmware_simulator.py --mode http --api http://localhost:8090
```

---

## 5. Danh sách API chính

| Method | Endpoint | Chức năng |
|---|---|---|
| `GET` | `/api/health` | Kiểm tra trạng thái backend, MQTT broker và số thiết bị |
| `GET` | `/api/system/diagnostics` | Xem metrics reconnect, payload lỗi, duplicate, Firebase & AI |
| `GET` | `/api/stream` | Luồng Server-Sent Events (SSE) đẩy cập nhật real-time |
| `GET` | `/api/devices/status` | Lấy trạng thái mới nhất của tất cả thiết bị/cảm biến |
| `GET` | `/api/devices/status/{deviceId}` | Lấy trạng thái mới nhất theo `deviceId` |
| `GET` | `/api/devices/availability` | Xem trạng thái `ONLINE`/`OFFLINE` & `lastSeenAt` của thiết bị |
| `GET` | `/api/devices/sensors/summary?limit=50&from=&to=` | Thống kê `min/max/avg` và chuỗi mẫu nhiệt độ, độ ẩm |
| `POST` | `/api/devices/telemetry` | Gửi dữ liệu cảm biến qua HTTP (kích hoạt tự động hóa & cảnh báo) |
| `POST` | `/api/devices/{deviceId}/command` | Gửi lệnh điều khiển đèn/quạt (trả `requestId`, `deliveryState`, hỗ trợ `Idempotency-Key`) |
| `GET` | `/api/commands/{requestId}` | Kiểm tra xác nhận lệnh (`PENDING`, `ACKED`, `TIMEOUT`, `LOCAL_APPLIED`) |
| `GET` | `/api/commands/recent?limit=30` | Xem danh sách lệnh điều khiển gần đây |
| `GET` | `/api/devices/history?types=light,fan&limit=100` | Lấy lịch sử hoạt động (hỗ trợ lọc `types`, `from`, `to`) |
| `GET` | `/api/devices/{deviceId}/history?limit=100` | Lấy lịch sử theo thiết bị |
| `DELETE` | `/api/devices/history` | Xóa toàn bộ lịch sử (MySQL + Firebase nếu bật) |
| `GET` | `/api/alerts?unreadOnly=false&limit=50` | Lấy danh sách cảnh báo (nhiệt độ, độ ẩm, khói/gas/cửa) |
| `POST` | `/api/alerts/{id}/ack` | Đánh dấu đã đọc/xác nhận cảnh báo |
| `DELETE` | `/api/alerts` | Xóa toàn bộ cảnh báo |
| `GET` / `PUT` | `/api/config` | Đọc và cập nhật cấu hình (`targetHumidity`, `autoCoolingEnabled`, ngưỡng bật quạt/cảnh báo) |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/schedules` | Quản lý lịch hẹn giờ tự động (`DAILY` theo `HH:mm` / `ONCE` đếm ngược theo phút) |
| `GET` / `POST` | `/api/system/retention` & `/run` | Xem chính sách nén/dọn DB (`B-11`) và kích hoạt chạy thủ công |
| `GET` | `/api/devices/sensors/hourly` | Truy vấn dữ liệu cảm biến đã nén theo giờ (`min/avg/max/sampleCount`) |
| `POST` | `/api/ai/chat` | Hỏi đáp Trợ lý AI & đề xuất hành động chờ xác nhận (`pendingActions`, HITL) |
| `POST` | `/api/ai/voice` & `/api/ai/voice-file` | Nhận giọng nói (Base64 hoặc `FormData` audio), chuyển văn bản (STT) và xử lý câu lệnh |
| `POST` | `/api/ai/actions/{actionId}/confirm` & `/cancel` | Xác nhận thực thi thật hoặc hủy hành động AI đề xuất (hết hạn sau 5 phút, dùng 1 lần) |
| `GET` | `/api/ai/tts?text=...` | Tổng hợp giọng nữ Tiếng Việt chuẩn (`audio/mpeg`) cho App đọc phản hồi AI |

> Xem sơ đồ kiến trúc và chi tiết 6 luồng hoạt động End-to-End tại **[../README.md](../README.md)**.

---

## 6. Tài liệu kỹ thuật chi tiết (`docs/`)

- [../HARDWARE_PREP_NOTES.md](../HARDWARE_PREP_NOTES.md) — Checklist nâng cấp phần mềm & hướng dẫn chuẩn bị phần cứng ESP32
- [docs/mqtt-topic-contract.md](docs/mqtt-topic-contract.md) — Quy ước MQTT Topic, Payload & Luật Validate (B1, B3)
- [docs/api-contract.md](docs/api-contract.md) — Đặc tả đầy đủ REST API Request/Response (B4)
- [docs/firebase-schema.md](docs/firebase-schema.md) — Cấu trúc cây dữ liệu Firebase RTDB & Security Rules (B5)
- [docs/recovery-and-operations-guide.md](docs/recovery-and-operations-guide.md) — Hướng dẫn Logging, Idempotency & Khôi phục sự cố (B7)
- [docs/backend-report.md](docs/backend-report.md) — Báo cáo Backend, sơ đồ kiến trúc, bảng kiểm thử & hướng dẫn chạy E2E (B8)
