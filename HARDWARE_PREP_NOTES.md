# Ghi chú cải thiện hệ thống SmartHome (Phần mềm + Phần cứng)

> Danh sách việc nên làm trước và trong khi build phần cứng. Sắp theo mức độ ưu tiên.
> Đánh dấu `[x]` khi hoàn thành.
>
> **Ký hiệu:** 🐞 = lỗi thật đang tồn tại trong code · ✨ = cải thiện / tính năng mới

---

# PHẦN 1 — PHẦN MỀM

## 1.1 Backend (`smart-home-backed`) — Ưu tiên cao

### [x] B-1. 🐞 Tách trạng thái "đã ra lệnh" và trạng thái "thiết bị báo về" (quan trọng nhất)

**Vấn đề:**
- Khi app gửi lệnh (ví dụ bật quạt), backend ghi ngay `status: ON` vào DB, kể cả khi ESP32 chưa nhận lệnh.
- Nếu broker tắt, chế độ lưu tạm (`mqtt.fallback-to-local-state=true`) vẫn ghi `ON`.
- Hậu quả khi dùng phần cứng thật: app báo "Đang bật" trong khi quạt vẫn đứng yên.

**Cách sửa:**
- Lưu lệnh ở trạng thái `PENDING` (thêm trường `desiredState` / `reportedState`, hoặc bảng `device_command` riêng có `requestId`, `status`, `sentAt`, `ackAt`).
- Chỉ chuyển sang `ON`/`OFF` khi ESP32 gửi xác nhận về topic `home/{roomId}/{deviceId}/status`.
- Quá 5 giây không có xác nhận thì đánh dấu `TIMEOUT`.
- Thêm API `GET /api/commands/{requestId}` để app hỏi kết quả lệnh.
- Khi bật chế độ lưu tạm lúc broker offline, nên trả rõ `mqttDelivered:false` để app hiển thị cảnh báo thay vì báo thành công.

**File liên quan:** `DeviceCommandController.java`, `MqttDeviceService.java`, `MqttPublisherService.java`

---

### [x] B-2. 🐞 Đọc toàn bộ bảng DB mỗi lần app đồng bộ (sẽ chậm dần theo thời gian)

**Vấn đề:**
- `MqttDeviceService.refreshLatestStatusesFromDatabase()` gọi `findAllByOrderByIdDesc()`, tức là **tải toàn bộ bảng `device_status`** để lấy bản ghi mới nhất của từng thiết bị.
- Hàm này chạy mỗi lần gọi `/api/devices/status`, `/api/health`, `/api/ai/chat`, mà app gọi **4 giây một lần**.
- `GET /api/devices/sensors/summary` và `GET /api/devices/history` cũng tải toàn bộ bảng rồi mới cắt bằng `.limit()` trong Java.
- ESP32 gửi nhiệt độ + độ ẩm 5 giây một lần sẽ tạo khoảng **34.000 dòng/ngày**. Sau vài ngày demo, backend sẽ chậm rõ rệt.

**Cách sửa:**
- Dùng query lấy bản ghi mới nhất theo từng `deviceId` (subquery `MAX(id) GROUP BY device_id`), hoặc giữ bảng `device_latest_status` riêng (upsert mỗi lần nhận).
- Dùng `Pageable` / `PageRequest.of(0, limit)` để giới hạn số dòng ngay trong SQL.
- Thêm index cho cột `device_id`, `type` và `timestamp`.

---

### [x] B-3. 🐞 Lịch sử đèn/quạt trên app bị dữ liệu cảm biến "đẩy mất"

**Vấn đề:**
- Bảng `device_status` chứa chung cả lệnh đèn/quạt lẫn dữ liệu cảm biến.
- App gọi `GET /api/devices/history?limit=100` rồi mới lọc lấy đèn/quạt ở frontend.
- Khi ESP32 gửi cảm biến liên tục, 100 bản ghi mới nhất gần như toàn là nhiệt độ/độ ẩm, nên **màn Lịch sử sẽ trống hoặc chỉ còn vài dòng**.

**Cách sửa:**
- Thêm tham số lọc `GET /api/devices/history?types=light,fan&limit=100`, và lọc trong SQL.
- Tốt hơn: tách dữ liệu cảm biến sang bảng riêng `sensor_reading` (chỉ có `deviceId`, `value`, `timestamp`), còn `device_status` chỉ giữ sự kiện thiết bị.

---

### [x] B-4. 🐞 Thời gian (`timestamp`) đang lưu dạng chuỗi

**Vấn đề:**
- `timestamp` là cột `VARCHAR`. Firmware có thể gửi `+07:00`, còn backend tự gán dạng `Z` (UTC).
- Sắp xếp theo chuỗi sẽ sai thứ tự giữa hai định dạng, và không lọc được theo khoảng thời gian (ví dụ "24 giờ qua") cho biểu đồ.

**Cách sửa:**
- Đổi sang kiểu `Instant` / cột `TIMESTAMP`, chuẩn hóa về UTC khi lưu, và trả ISO-8601 cho frontend.
- Thêm tham số `from` / `to` cho API lịch sử và thống kê cảm biến.

---

### [x] B-5. Giữ một kết nối MQTT cố định để gửi lệnh

**Vấn đề:** `MqttPublisherService` mở rồi đóng một kết nối mới cho mỗi lệnh, tốn khoảng vài trăm ms mỗi lần. Khi bấm nhanh trên phần cứng thật sẽ thấy trễ.

**Cách sửa:** Dùng một client MQTT luôn kết nối (`MqttPahoMessageHandler` của Spring Integration hoặc một `MqttAsyncClient` dùng chung, có tự kết nối lại).

**File liên quan:** `MqttPublisherService.java`, `MqttConfig.java`

---

### [x] B-6. 🐞 Cấu hình "làm mát tự động" và ngưỡng cảnh báo mới chỉ được lưu, chưa có tác dụng

**Vấn đề:** `autoCoolingEnabled`, `autoFanTempThreshold`, `alertHighTempThreshold`, `alertHighHumidityThreshold` trong `/api/config` được lưu vào DB nhưng **chưa có logic nào sử dụng**.

**Cách sửa:**
- Thêm `AutomationService`: khi nhận nhiệt độ mới, nếu `autoCoolingEnabled = true` và nhiệt độ > ngưỡng thì tự gửi lệnh bật quạt; tắt khi nhiệt độ hạ dưới (ngưỡng − 1°C) để quạt không bật/tắt liên tục.
- Ghi lịch sử với message kiểu "Tự động bật quạt do nhiệt độ 30.5°C".
- Thêm `AlertService`: vượt ngưỡng cảnh báo thì tạo bản ghi cảnh báo (bảng `alert`), có API `GET /api/alerts`.
- Phần này demo trước hội đồng rất ăn điểm.

---

## 1.2 Backend — Ưu tiên trung bình

### [x] B-7. Lưu trạng thái online/offline vào DB
- `DeviceAvailabilityService` hiện chỉ giữ trong RAM, nên mỗi lần restart backend là mất.
- Thêm bảng `device_availability`. Thêm job định kỳ: thiết bị không gửi dữ liệu quá N phút thì tự chuyển `OFFLINE`, phòng trường hợp LWT không được gửi.

### [x] B-8. Xử lý topic `alert` riêng
- Hiện message trên `home/{roomId}/{deviceId}/alert` (khói, gas, cửa) được xử lý giống status thông thường.
- Nên lưu thành cảnh báo riêng (bảng `alert`) với mức độ `level`, và đẩy lên app.

### [x] B-9. Đẩy dữ liệu thời gian thực cho app (SSE / WebSocket)
- App đang hỏi backend 4 giây một lần.
- Thêm `GET /api/stream` (Server-Sent Events) hoặc WebSocket/STOMP để app cập nhật ngay khi ESP32 báo về, đồng thời giảm tải cho backend.

### [ ] B-10. Danh mục thiết bị (device registry)
- Frontend đang **cố định** `lamp1`, `fan1`, `room1`, `temp1`, `hum1`.
- Thêm bảng `device` (`deviceId`, tên hiển thị, loại, phòng, icon) và API `GET /api/devices`, để app tự hiển thị danh sách thiết bị và dễ mở rộng nhiều phòng / nhiều thiết bị.

### [x] B-11. Dọn dữ liệu cũ (retention) & Nén dữ liệu theo giờ (downsampling)
- Đã triển khai `DataRetentionService` + `SensorHourlyRollupEntity` (`@Scheduled(cron = "0 0 3 * * *")`):
  - **Nén theo giờ (Strategy 2):** Dữ liệu cảm biến thô cũ hơn `7 ngày` được gộp `Min / Avg / Max / sampleCount` theo từng giờ vào bảng `sensor_hourly_rollup`, sau đó xóa dữ liệu thô theo lô (`batch-size=500`).
  - **Xóa theo TTL (Strategy 1):** Xóa bản ghi nén cũ hơn `365 ngày`; xóa lịch sử điều khiển, lệnh và cảnh báo cũ hơn `90 ngày` (luôn giữ lại bản ghi mới nhất của từng thiết bị).
  - API quản lý: `GET /api/system/retention`, `POST /api/system/retention/run`, `GET /api/devices/sensors/hourly`.

### [x] B-12. Hẹn giờ bật/tắt thiết bị (✨ tính năng mới)
- API tạo lịch: "Bật đèn lúc 18:00" (`DAILY`), "Tắt quạt sau 30 phút" (`ONCE`) qua `/api/schedules` (`DeviceScheduleEntity`, `DeviceScheduleService`, `DeviceScheduleController`).
- Dùng `@Scheduled` chạy định kỳ theo múi giờ `Asia/Ho_Chi_Minh`, có giao diện tạo/bật/tắt/xóa lịch ngay trong màn **Thiết bị** của App.

### [ ] B-13. Tài liệu API tự động (Swagger / OpenAPI)
- Thêm `springdoc-openapi` để có trang `/swagger-ui.html`, vừa tiện cho Thành viên 2 vừa có ảnh đẹp đưa vào báo cáo.

---

## 1.3 Bảo mật

- [x] 🐞 Xóa mật khẩu MySQL `Hung1092004` đang để làm giá trị mặc định trong `application.properties` trước khi đưa code lên Git (chỉ truyền qua biến môi trường `DB_PASSWORD`).
- [x] Bật username/password cho Mosquitto:
  - Chạy script tự động trên Windows: `.\scripts\setup-mosquitto-auth.ps1 -Username smarthome -Password "<mat-khau>"`, hoặc dùng **Docker Compose** (tự tạo `passwd` từ `MQTT_USERNAME`/`MQTT_PASSWORD` trong `.env.docker`).
  - Sau đó đặt `MQTT_USERNAME` / `MQTT_PASSWORD` cho backend (`.env`) và nạp cùng thông tin vào firmware.
- [x] Thêm API key đơn giản cho REST API (header `X-API-Key`, nhập trực tiếp được trong tab **Cài đặt** của App).
- [x] Giới hạn tần suất gọi `/api/ai/chat` (rate limit `AiRateLimitFilter`, mặc định `20 req/phút/IP`, trả HTTP `429` + `Retry-After`).
- [ ] Thu hẹp danh sách CORS khi demo xong (hiện đang mở cho toàn bộ dải `192.168.*`, `10.*`, `172.*`).

---

## 1.4 Frontend (`Smarthome-app`) — phần việc chung với Thành viên 2

### [x] F-1. 🐞 Địa chỉ backend không được lưu trên điện thoại thật
- `api.ts` lưu URL backend bằng `window.localStorage`, thứ **chỉ có trên Web**.
- Trên Android/iOS, URL nhập trong tab Cài đặt sẽ **mất mỗi lần mở lại app**.
- **Cách sửa:** dùng `@react-native-async-storage/async-storage` (cài bằng `npx expo install`).

### [x] F-2. 🐞 Hộp thoại `Alert` không hoạt động trên bản Web
- `Alert.alert(...)` của React Native **không làm gì trên react-native-web**.
- Hậu quả trên Web: nút "Xóa lịch sử" không có hộp xác nhận nên không xóa được, và các thông báo lỗi điều khiển thiết bị / kiểm tra kết nối không hiện ra.
- **Cách sửa:** viết hàm `showAlert` / `confirm` dùng `window.confirm` / `window.alert` khi `Platform.OS === 'web'`, hoặc dùng component Modal/Toast tự làm.

### [x] F-3. Giữ trạng thái "Đang chờ xác nhận" đến khi ESP32 phản hồi
- Hiện spinner tắt ngay khi HTTP trả về. Làm cùng mục B-1: hiển thị chờ đến khi có xác nhận, hoặc báo "Thiết bị không phản hồi" khi `TIMEOUT`.

### [x] F-4. Biểu đồ nhiệt độ / độ ẩm (nhiệm vụ "biểu đồ cơ bản" của TV2)
- Backend đã có `GET /api/devices/sensors/summary` nhưng **app chưa dùng**.
- Thêm biểu đồ đường (ví dụ `react-native-svg` có sẵn, hoặc `victory-native` / `react-native-gifted-charts`) vào màn Lịch sử hoặc màn chi tiết nhiệt độ.

### [x] F-5. Hiển thị trạng thái thiết bị online/offline
- Backend đã có `GET /api/devices/availability` nhưng **app chưa dùng**.
- Hiển thị huy hiệu "Thiết bị mất kết nối" trên thẻ Đèn/Quạt và khóa nút điều khiển khi ESP32 offline.

### [x] F-6. Màn Cài đặt cho cấu hình tự động
- App mới đồng bộ `targetHumidity`. Thêm công tắc "Làm mát tự động" và ô chỉnh `autoFanTempThreshold`, ngưỡng cảnh báo (gọi `PUT /api/config`).

### [x] F-7. Dừng hỏi backend khi app chạy nền
- Dùng `AppState` để tạm dừng vòng hỏi 4 giây khi app ở chế độ nền, đỡ tốn pin và mạng trên điện thoại.

### [x] F-8. Bỏ nút giả lập Online/Offline
- Chạm vào huy hiệu kết nối ở màn Tổng quan vẫn có thể bật/tắt "offline thủ công" (tính năng còn sót từ bản giả lập). Với hệ thống thật thì dễ gây nhầm, nên bỏ hoặc chuyển vào mục Cài đặt cho nhà phát triển.

### [x] F-9. Lưu lịch sử chat AI & Nâng cấp AI Tool Calling (HITL) + Voice 2 chiều
- Lưu lịch sử hội thoại AI bằng `AsyncStorage` (`smarthome_ai_chat_history`, tối đa 40 tin nhắn) kèm nút xóa lịch sử.
- Tích hợp **Tool Calling có xác nhận người dùng (Human-in-the-Loop)**: AI đề xuất lệnh điều khiển (`lamp1`/`fan1`), hẹn giờ (`ONCE`/`DAILY`) hoặc cấu hình tự động (`POST /api/ai/chat` -> thẻ xác nhận -> `POST /api/ai/actions/{id}/confirm` hoặc `/cancel`).
- Tích hợp **Voice 2 chiều**: nói lệnh qua micro (Web Speech API trên Web, `expo-audio` -> `POST /api/ai/voice` trên Mobile) và đọc phản hồi qua `expo-speech` (`vi-VN`).

### [ ] F-10. Thêm lint
- Dự án chưa cấu hình ESLint. Chạy `npx expo lint` để thiết lập, rồi sửa cảnh báo.

---

## 1.5 Kiểm thử & DevOps

### [ ] T-1. Chạy thử toàn bộ vòng MQTT thật bằng simulator
Các test tự động đều chạy **không có Mosquitto**, nên luồng MQTT thật (publish → ESP32 → xác nhận → backend) chưa được kiểm chứng.
```powershell
# Terminal 1: broker
mosquitto -v -c mosquitto.conf

# Terminal 2: backend
cd smart-home-backed
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=h2"

# Terminal 3: giả lập ESP32
cd smart-home-backed
python scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883

# Terminal 4: theo dõi toàn bộ message
mosquitto_sub -h localhost -t "home/#" -v

# Terminal 5: app
cd Smarthome-app
npm run web
```
Bấm bật/tắt đèn, quạt trên app, kiểm tra simulator nhận lệnh và gửi xác nhận đúng.

### [x] T-2. 🐞 Bộ test backend chạy chậm (~3 phút)
- Mỗi lần khởi tạo context test, adapter MQTT cố kết nối broker không tồn tại; lúc tắt còn bị lỗi `Client is not connected (32104)` và Surefire phải chờ 30 giây để kill JVM.
- **Cách sửa:** trong `src/test/resources/application.properties` tắt tự khởi động adapter MQTT inbound (ví dụ thêm thuộc tính `mqtt.inbound.enabled=false` và dùng `@ConditionalOnProperty` / `adapter.setAutoStartup(false)`).

### [ ] T-3. Test MQTT tích hợp thật
- Dùng broker nhúng (ví dụ Moquette, hoặc Testcontainers + Mosquitto nếu máy có Docker) để test tự động luồng publish → nhận xác nhận.

### [ ] T-4. 🐞 Dự án chưa dùng Git
- `git status` không trả về gì, tức thư mục chưa được khởi tạo Git.
- Nên `git init`, commit trước khi sửa tiếp để có thể quay lại phiên bản ổn định.
- Kiểm tra `.gitignore` đã loại trừ: `target/`, `logs/`, `data/`, `.venv/`, `node_modules/`, `.env`, `.expo/`.

### [x] T-5. Docker Compose
- Đã gói MySQL 8 + Mosquitto (hỗ trợ tự bật auth username/password) + Spring Boot Backend vào `docker-compose.yml` + `.env.docker.example` để dựng toàn bộ hệ thống bằng 1 lệnh.

### [ ] T-6. CI tự động
- GitHub Actions chạy `mvnw test` cho backend và `npx tsc --noEmit` cho frontend mỗi lần push.

---

# PHẦN 2 — PHẦN CỨNG

## 2.1 Chuẩn bị môi trường cho ESP32

### [ ] H-1. Cấu hình Mosquitto nhận kết nối qua LAN
Mosquitto 2.x mặc định chỉ nhận kết nối từ chính máy chạy nó, nên ESP32 sẽ không kết nối được.

Tạo file `mosquitto.conf`:
```conf
listener 1883 0.0.0.0
allow_anonymous true
```

Mở firewall Windows (PowerShell với quyền Administrator):
```powershell
New-NetFirewallRule -DisplayName "Mosquitto MQTT 1883" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow
New-NetFirewallRule -DisplayName "SmartHome Backend 8090" -Direction Inbound -Protocol TCP -LocalPort 8090 -Action Allow
```

Lấy IP LAN của máy tính để nạp vào firmware ESP32:
```powershell
ipconfig
```
> Nên đặt IP tĩnh (hoặc DHCP reservation trên router) cho máy chạy broker, tránh IP đổi làm ESP32 mất kết nối.

---

## 2.2 Lưu ý khi làm mạch

### An toàn điện
- Nếu đóng cắt đèn/quạt 220V: dùng **module relay có cách ly quang (optocoupler)** và cấp nguồn riêng cho relay.
- Để demo, an toàn hơn là dùng **quạt DC 5V/12V + LED**, điều khiển tốc độ quạt bằng **PWM qua MOSFET** (ví dụ IRLZ44N) để làm đúng 3 mức tốc độ.
- Nối chung GND giữa ESP32 và mạch công suất; không cấp nguồn động cơ trực tiếp từ chân 3.3V/5V của ESP32. Thêm diode chống dòng ngược khi điều khiển động cơ.

### Thời gian trên ESP32
- ESP32 không có đồng hồ thời gian thực (RTC).
- Firmware có thể **bỏ trường `timestamp`** vì backend tự gán thời gian khi nhận, hoặc đồng bộ thời gian qua NTP (`configTime(...)`).

### Cảm biến DHT
- Chỉ đọc cách nhau **ít nhất 2 giây**.
- **DHT22** chính xác hơn DHT11 khá nhiều (±0.5°C so với ±2°C).
- Nếu đọc lỗi (`NaN`) thì bỏ qua, không gửi lên. Backend vẫn có validator chặn giá trị ngoài khoảng hợp lệ.

### Kết nối lại & mất kết nối đột ngột (LWT)
- Firmware phải tự kết nối lại cả Wi-Fi và MQTT khi mất mạng, và **subscribe lại** topic `home/room1/+/command` sau mỗi lần kết nối lại.
- Cấu hình LWT giống simulator:
  - Topic: `home/room1/esp32-node1/availability`
  - Payload LWT: `{"deviceId":"esp32-node1","roomId":"room1","status":"OFFLINE"}`
  - `retain = true`, QoS 1
  - Sau khi kết nối thành công, publish `status: ONLINE` (retained) lên cùng topic.
- Khi khởi động, publish trạng thái hiện tại của đèn/quạt để backend đồng bộ.

### Viết firmware theo đúng hợp đồng topic
Bám sát [mqtt-topic-contract.md](smart-home-backed/docs/mqtt-topic-contract.md). Simulator `scripts/firmware_simulator.py` là ví dụ tham khảo đúng định dạng.

| Hướng | Topic | Ví dụ payload |
|---|---|---|
| ESP32 → Backend | `home/room1/temp1/telemetry` | `{"deviceId":"temp1","roomId":"room1","type":"temperature","value":28.5,"unit":"C"}` |
| ESP32 → Backend | `home/room1/hum1/telemetry` | `{"deviceId":"hum1","roomId":"room1","type":"humidity","value":62,"unit":"%"}` |
| ESP32 → Backend | `home/room1/lamp1/status` | `{"deviceId":"lamp1","roomId":"room1","type":"light","status":"ON","value":1}` |
| ESP32 → Backend | `home/room1/fan1/status` | `{"deviceId":"fan1","roomId":"room1","type":"fan","status":"ON","value":2}` |
| Backend → ESP32 | `home/room1/lamp1/command` | `{"deviceId":"lamp1","command":"ON",...}` |
| Backend → ESP32 | `home/room1/fan1/command` | `{"deviceId":"fan1","command":"SET_SPEED","speed":2,...}` |
| ESP32 → Backend | `home/room1/esp32-node1/availability` | `{"deviceId":"esp32-node1","status":"ONLINE"}` |

> **Lưu ý cho firmware:** Lệnh từ backend có trường `"source":"backend-api"`. ESP32 chỉ cần đọc `deviceId`, `command`, `speed`; sau khi thực thi xong **bắt buộc publish lại lên topic `status`** để xác nhận. Kích thước buffer MQTT trên ESP32 (ví dụ `PubSubClient`) mặc định 256 byte, nên tăng lên 512–1024 byte vì payload lệnh dài hơn.

---

# PHẦN 3 — THỨ TỰ ĐỀ XUẤT

| Bước | Việc cần làm | Mục |
|---|---|---|
| 1 | Khởi tạo Git, commit bản hiện tại | T-4 |
| 2 | Xóa mật khẩu DB khỏi file cấu hình | 1.3 |
| 3 | Cấu hình Mosquitto LAN và chạy thử vòng MQTT với simulator | H-1, T-1 |
| 4 | Sửa hiệu năng DB + lọc lịch sử + kiểu thời gian | B-2, B-3, B-4 |
| 5 | Kết nối MQTT cố định + tách trạng thái lệnh/xác nhận (cả backend lẫn app) | B-5, B-1, F-3 |
| 6 | Sửa lỗi lưu URL trên điện thoại và `Alert` trên Web | F-1, F-2 |
| 7 | Viết firmware ESP32 theo bảng topic, test với Mosquitto trước khi nối relay/quạt | 2.2 |
| 8 | Làm mát tự động + cảnh báo (tăng điểm demo) | B-6, F-6 |
| 9 | Biểu đồ cảm biến + hiển thị online/offline trên app | F-4, F-5 |
| 10 | Các mục còn lại nếu còn thời gian (SSE, registry, hẹn giờ, Swagger, Docker, CI...) | B-7 → B-13, T-2 → T-6 |
