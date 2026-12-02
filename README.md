# SmartHome IoT — Hệ thống Nhà Thông Minh (Full-Stack + AI Assistant)

Đồ án tốt nghiệp xây dựng hệ thống quản lý, giám sát và điều khiển nhà thông minh toàn diện kết hợp **IoT (ESP32 + MQTT)**, **Spring Boot 4 Backend (Java 21)**, **React Native / Expo Mobile & Web App (Liquid Glass UI)**, **MySQL 8 / Firebase RTDB** và **Trợ lý AI điều khiển có xác nhận (Human-in-the-Loop) + Giao tiếp giọng nói 2 chiều tiếng Việt**.

---

## 1. Kiến trúc tổng thể hệ thống

```mermaid
flowchart LR
    subgraph Hardware["Tầng Phần cứng IoT"]
        ESP["ESP32 (hoặc firmware_simulator.py)<br/>DHT22 + Đèn (lamp1) + Quạt 3 mức (fan1)"]
    end

    subgraph Broker["Tầng Truyền tin MQTT"]
        MQTT["Mosquitto MQTT Broker<br/>Port 1883 · Topic: home/room1/#"]
    end

    subgraph Backend["Tầng Backend · Spring Boot 4 (Port 8090)"]
        API["REST API + SSE (/api/stream)<br/>Bảo mật X-API-Key & Rate Limit"]
        CORE["MqttDeviceService · CommandTracker<br/>AutomationService · AlertService"]
        SCHED["DeviceScheduleService (Hẹn giờ)<br/>DataRetentionService (Nén & Dọn DB)"]
        AI["AiChatService · AiActionService (HITL)<br/>AiTtsService (MP3 Tiếng Việt)"]
    end

    subgraph Data["Lưu trữ & Cloud"]
        DB[("MySQL 8 / H2<br/>7 bảng dữ liệu")]
        FB[("Firebase RTDB<br/>(Tùy chọn đồng bộ)")]
        LLM["Gemini / Groq / OpenAI API<br/>(+ Fallback AI Cục bộ)"]
    end

    subgraph Client["Tầng Ứng dụng Người dùng (Port 8081)"]
        APP["Smarthome-app (Expo Android / iOS / Web)<br/>Liquid Glass UI · Voice 2 chiều · AsyncStorage"]
    end

    ESP <-->|"MQTT Pub/Sub (QoS 1 + LWT)"| MQTT
    MQTT <-->|"Inbound/Outbound"| CORE
    CORE <--> DB
    SCHED <--> DB
    CORE -->|"Sync bất đồng bộ"| FB
    AI <--> LLM
    AI -->|"Chỉ thực thi sau khi user xác nhận"| CORE
    AI -->|"Tạo lịch sau khi xác nhận"| SCHED
    APP <-->|"REST API / FormData / MP3 TTS"| API
    API <--> CORE
    API <--> SCHED
    API <--> AI
```

---

## 2. Chi tiết 6 luồng hoạt động chính của hệ thống

### Luồng 1: Điều khiển thiết bị & Xác nhận phần cứng 2 chiều (`PENDING → ACKED / TIMEOUT`)
Đảm bảo giao diện App phản ánh **trạng thái thật của phần cứng**, chống bấm đúp (Idempotency) và không bị treo nếu ESP32 mất điện/mất Wi-Fi.

```mermaid
sequenceDiagram
    actor User as Người dùng (App)
    participant BE as Spring Boot Backend
    participant DB as MySQL (device_command / device_status)
    participant MQTT as Mosquitto (1883)
    participant ESP as ESP32 / Simulator

    User->>BE: POST /api/devices/fan1/command<br/>{command: "SET_SPEED", speed: 2} + Idempotency-Key
    BE->>BE: Kiểm tra chống trùng lệnh (MqttCommandTracker)
    BE->>DB: Lưu device_command (deliveryState = PENDING)
    BE->>MQTT: Publish home/room1/fan1/command
    BE-->>User: 200 OK {requestId, deliveryState: "PENDING"}

    Note over User: App hiển thị spinner chờ và poll<br/>GET /api/commands/{requestId} mỗi 350ms

    MQTT->>ESP: Gửi lệnh điều khiển quạt mức 2
    ESP->>ESP: Bật relay / xuất PWM mức 2
    ESP->>MQTT: Publish ACK lên home/room1/fan1/status<br/>{status: "ON", value: 2}
    MQTT->>BE: Nhận tin nhắn status
    BE->>DB: Cập nhật device_command -> ACKED<br/>Lưu device_status + Đồng bộ Firebase + Phát SSE
    User->>BE: GET /api/commands/{requestId}
    BE-->>User: {deliveryState: "ACKED", reportedStatus: "ON", reportedValue: 2}
    Note over User: App cập nhật nút Quạt = Mức 2 + phát âm thanh phản hồi
```

- Nếu sau **5 giây** ESP32 không phản hồi `status`, `DeviceCommandTrackerService` tự chuyển lệnh sang `TIMEOUT` và App báo *"Thiết bị không phản hồi"* (giữ nguyên trạng thái cũ).
- Nếu Mosquitto tạm offline khi test local (`mqtt.fallback-to-local-state=true`), Backend áp dụng trực tiếp và trả về `LOCAL_APPLIED`.

---

### Luồng 2: Cảm biến thời gian thực, Tự động làm mát (Auto-Cooling) & Cảnh báo
```mermaid
flowchart TD
    A["ESP32 / Simulator gửi nhiệt độ & độ ẩm<br/>(MQTT telemetry hoặc POST /api/devices/telemetry)"] --> B["MqttPayloadValidator<br/>Kiểm tra hợp lệ: T ∈ [-40..85°C], H ∈ [0..100%]"]
    B -->|Không hợp lệ| X["Bỏ qua & tăng metric payload lỗi"]
    B -->|Hợp lệ| C["Lưu device_status + Cập nhật Availability ONLINE"]
    C --> D["AutomationService (nếu autoCoolingEnabled = true)"]
    C --> E["AlertService (kiểm tra ngưỡng cảnh báo)"]
    D -->|"T ≥ autoFanTempThreshold"| D1["Tự động gửi lệnh MQTT BẬT QUẠT<br/>(Ghi log: Tự động bật quạt)"]
    D -->|"T ≤ autoFanTempThreshold - 1°C<br/>(Hysteresis chống bật/tắt liên tục)"| D2["Tự động gửi lệnh MQTT TẮT QUẠT"]
    E -->|"T ≥ alertHighTemp hoặc H ≥ alertHighHumidity<br/>hoặc MQTT topic .../alert (khói/gas/cửa)"| E1["Tạo bản ghi device_alert (cooldown 60s)<br/>Hiển thị banner cảnh báo trên App"]
```

---

### Luồng 3: Trợ lý AI Tool Calling có xác nhận (Human-in-the-Loop) & Voice 2 chiều
Mọi hành động AI đề xuất (bật/tắt đèn, chỉnh tốc độ quạt, tạo hẹn giờ, đổi ngưỡng làm mát tự động) **bắt buộc qua bước xác nhận của người dùng** — AI tuyệt đối không tự ý điều khiển thiết bị.

```mermaid
sequenceDiagram
    actor User as Người dùng (App)
    participant App as AIAssistantScreen
    participant BE as AiChatController & AiChatService
    participant LLM as Gemini / Groq / OpenAI<br/>(hoặc AI Cục bộ)
    participant HITL as AiActionService<br/>(Bộ đệm xác nhận 5 phút)
    participant TTS as AiTtsService (MP3 Tiếng Việt)

    alt Nhập bằng giọng nói (Mobile)
        User->>App: Bấm Micro -> Nói "Bật quạt mức 2" -> Bấm Dừng
        App->>BE: POST /api/ai/voice-file (FormData audio/mp4)
        BE->>LLM: Chuyển giọng nói thành văn bản tiếng Việt (STT)
        LLM-->>BE: transcript = "Bật quạt mức 2"
    else Nhập bằng giọng nói (Web) hoặc Gõ chữ
        User->>App: Web Speech API (vi-VN) hoặc TextInput
        App->>BE: POST /api/ai/chat {question: "Bật quạt mức 2"}
    end

    BE->>LLM: Gửi ngữ cảnh JSON thiết bị/cảm biến/cấu hình + câu hỏi
    LLM-->>BE: JSON {reply: "...", actions: [{DEVICE_COMMAND, fan1, speed: 2}]}
    Note over BE,LLM: Nếu không có AI_API_KEY hoặc hết quota (429/503),<br/>tự động fallback bộ phân tích ý định tiếng Việt cục bộ
    BE->>HITL: Đưa lệnh vào hàng đợi PENDING_CONFIRMATION (TTL 5 phút, dùng 1 lần)
    BE-->>App: {answer, pendingActions: [{actionId, summary, status: "PENDING_CONFIRMATION"}]}

    App->>TTS: GET /api/ai/tts?text=... (nếu bật tự động đọc)
    TTS-->>App: Trả file audio/mpeg giọng nữ Tiếng Việt
    App->>User: Phát giọng đọc Tiếng Việt + Hiện thẻ [Xác nhận] / [Hủy]

    alt Người dùng bấm "Xác nhận"
        User->>App: Chạm nút Xác nhận
        App->>BE: POST /api/ai/actions/{actionId}/confirm
        BE->>HITL: Kiểm tra còn hạn & chưa dùng -> Thực thi MQTT / Schedule / Config
        BE-->>App: {status: "executed"} -> App đồng bộ lại Dashboard & Thiết bị
    else Người dùng bấm "Hủy"
        User->>App: Chạm nút Hủy
        App->>BE: POST /api/ai/actions/{actionId}/cancel
        BE-->>App: {status: "cancelled"} -> Không có lệnh nào được gửi tới phần cứng
    end
```

---

### Luồng 4: Hẹn giờ thiết bị tự động (`DAILY` / `ONCE`)
1. Người dùng tạo lịch ở màn **Thiết bị** hoặc nhờ **Trợ lý AI** (sau khi xác nhận):
   - **Lặp hàng ngày (`DAILY`):** ví dụ *"Bật đèn lúc 18:00"* (`timeOfDay = "18:00"`, múi giờ `Asia/Ho_Chi_Minh`).
   - **Đếm ngược 1 lần (`ONCE`):** ví dụ *"Tắt quạt sau 30 phút"* (`delayMinutes = 30`).
2. `DeviceScheduleService` lưu lịch vào bảng `device_schedule`.
3. Job `@Scheduled` quét mỗi `10 giây`: khi đến thời điểm khớp, tự động gửi lệnh qua `MqttPublisherService` + ghi lịch sử `device_status`. Lịch `ONCE` tự động tắt (`enabled = false`) sau khi thực thi; lịch `DAILY` ghi nhận `lastExecutedAt` để không chạy lặp trong cùng 1 phút.

---

### Luồng 5: Nén dữ liệu cảm biến theo giờ & Dọn dẹp lịch sử tự động (Data Retention)
Tránh phình to cơ sở dữ liệu MySQL khi cảm biến gửi mẫu liên tục 24/7. Job `DataRetentionService` tự chạy vào **03:00 sáng mỗi ngày** (có thể kích hoạt thủ công qua `POST /api/system/retention/run`):

```mermaid
flowchart LR
    RAW["device_status (Cảm biến thô)<br/>Giữ chi tiết 7 ngày gần nhất"] -->|"Cũ hơn 7 ngày<br/>Gộp Min / Avg / Max / Count"| ROLLUP["sensor_hourly_rollup<br/>(Thống kê theo giờ · Giữ 365 ngày)"]
    RAW -->|"Xóa theo lô 500 dòng<br/>sau khi nén xong"| DEL1["Giải phóng dung lượng DB"]
    ROLLUP -->|"Cũ hơn 365 ngày"| DEL2["Tự động xóa bản ghi hết hạn"]
    EVT["Lịch sử bật/tắt Đèn-Quạt,<br/>device_command, device_alert"] -->|"Cũ hơn 90 ngày<br/>(Luôn giữ lại bản ghi mới nhất của từng thiết bị)"| DEL3["Tự động dọn gọn"]
```

---

### Luồng 6: Giám sát trực tuyến / ngoại tuyến (`ONLINE` / `OFFLINE`)
- **Last Will and Testament (LWT):** Khi ESP32 / Simulator kết nối Mosquitto, nó đăng ký sẵn gói tin di chúc lên `home/room1/esp32-node1/availability` (`status: OFFLINE`). Nếu ESP32 mất điện hoặc rớt Wi-Fi đột ngột, Mosquitto tự động phát gói `OFFLINE` này cho Backend.
- **Phát hiện im lặng (Stale Detection):** Backend lưu bảng `device_availability` vào MySQL (không mất khi restart) và chạy job định kỳ tự đánh dấu `OFFLINE` nếu thiết bị không gửi bất kỳ tín hiệu nào quá `180 giây`.
- Trên App, khi thiết bị `OFFLINE`, thẻ điều khiển hiển thị huy hiệu cảnh báo mất kết nối.

---

## 3. Cấu trúc thư mục & Cơ sở dữ liệu

```text
smarthome_system/
├── smart-home-backed/              # Backend Spring Boot 4.1.2 (Java 21, MQTT, MySQL/H2, Firebase, AI, TTS)
│   ├── .env                        # Biến môi trường chạy local (DB_PASSWORD, AI_API_KEY, FIREBASE_*)
│   ├── .env.example                # File mẫu cấu hình Backend
│   ├── src/main/java/...
│   │   ├── config/                 # MqttConfig, ApiKeyAuthFilter, AiRateLimitFilter, CorsConfig
│   │   ├── controller/             # Device, Command, Config, Alert, Schedule, Retention, Stream, AiChat
│   │   ├── service/                # MqttDevice, CommandTracker, Automation, Alert, Schedule, Retention, AiChat, AiAction, AiTts
│   │   ├── service/ai/             # AiPromptTemplate, OpenAiCompatibleAdapter (Gemini / Groq / OpenAI)
│   │   └── entity/ & repository/   # 7 thực thể JPA & Repository tối ưu index
│   ├── src/test/java/...           # 28 bài kiểm thử Unit & Integration (JUnit 5 + MockMvc)
│   ├── scripts/                    # firmware_simulator.py (giả lập ESP32 MQTT/HTTP)
│   └── docs/                       # Đặc tả MQTT, REST API, Firebase Schema, Recovery Guide, Report
├── Smarthome-app/                  # Frontend Mobile & Web (Expo SDK 58, React Native, TypeScript)
│   ├── .env                        # EXPO_PUBLIC_API_URL (URL Backend mặc định)
│   ├── assets/sounds/              # Âm thanh phản hồi nút bấm (tap, toggle_on, toggle_off)
│   └── src/
│       ├── constants/theme.ts      # Bộ màu Liquid Glass (Midnight Aurora Dark & Glacial Pearl Light)
│       ├── components/             # LiquidGlass (LiquidBackground, GlassCard, AnimatedFanIcon), SensorTrendChart
│       ├── context/                # IoTContext (polling + ACK + AppState), ThemeContext
│       ├── services/api.ts         # HTTP Client, FormData voice upload, TTS URL, AsyncStorage
│       ├── utils/                  # sound.ts (audio + haptics), dialog.ts (Web + Mobile Alert/Confirm)
│       └── screens/                # Dashboard, Devices, History, AIAssistant, Settings, Splash
├── scripts/
│   ├── start-dev.ps1               # Launcher 1 lệnh: tự lọc IP LAN thật (bỏ qua VPN), bật BE + FE (+ Simulator)
│   └── setup-mosquitto-auth.ps1    # Bật xác thực username/password cho Mosquitto trên Windows
├── docker-compose.yml              # Dựng trọn bộ MySQL 8 + Mosquitto + Backend bằng 1 lệnh
├── .env.docker.example             # File mẫu biến môi trường cho Docker Compose
└── HARDWARE_PREP_NOTES.md          # Checklist tính năng & hướng dẫn chuẩn bị lắp mạch ESP32
```

### 7 bảng dữ liệu MySQL (`smart_home_db`)
| Bảng | Vai trò |
|---|---|
| `device_status` | Dữ liệu cảm biến thô (nhiệt độ, độ ẩm) và lịch sử trạng thái bật/tắt đèn, tốc độ quạt |
| `sensor_hourly_rollup` | Thống kê cảm biến nén theo giờ (`min`, `avg`, `max`, `sample_count`) sau 7 ngày |
| `device_command` | Vòng đời lệnh điều khiển (`requestId`, `PENDING` / `ACKED` / `TIMEOUT` / `LOCAL_APPLIED`) |
| `device_availability` | Trạng thái `ONLINE` / `OFFLINE` bền vững và mốc `last_seen_at` của từng thiết bị |
| `device_alert` | Cảnh báo vượt ngưỡng nhiệt độ/độ ẩm và cảnh báo khói/gas/cửa từ topic `/alert` |
| `device_schedule` | Danh sách lịch hẹn giờ tự động (`DAILY` / `ONCE`) |
| `system_config` | Cấu hình phòng, độ ẩm mục tiêu, bật/tắt làm mát tự động và các ngưỡng cảnh báo |

---

## 4. Phân biệt 3 file `.env` trong dự án

| File | Ai đọc? | Mục đích |
|---|---|---|
| **[smart-home-backed/.env](smart-home-backed/.env)** | Spring Boot khi chạy `mvnw spring-boot:run` | Chứa `DB_PASSWORD`, `MQTT_*`, `APP_API_KEY`, `FIREBASE_*`, **`AI_API_KEY`**, **`AI_BASE_URL`**, **`AI_MODEL`** |
| **`.env.docker`** *(copy từ `.env.docker.example`)* | `docker compose --env-file .env.docker up` | Cấu hình khi chạy toàn bộ stack bằng Docker |
| **[Smarthome-app/.env](Smarthome-app/.env)** | Expo App (`Smarthome-app`) | Chỉ chứa `EXPO_PUBLIC_API_URL` (trỏ tới Backend). **Không** lưu `AI_API_KEY` trên App để tránh lộ key |

### Cấu hình Trợ lý AI (trong `smart-home-backed/.env`)
- **Không điền `AI_API_KEY`:** Hệ thống vẫn chạy bình thường bằng **AI Cục bộ tiếng Việt** (trả lời trạng thái nhà, đề xuất thẻ xác nhận bật/tắt đèn quạt, hẹn giờ, chỉnh làm mát tự động + đọc giọng nữ Tiếng Việt MP3).
- **Dùng Groq (khuyên dùng cho Voice trên điện thoại — miễn phí 14.400 lượt/ngày, có Whisper tiếng Việt cực nhanh):**
  ```properties
  AI_BASE_URL=https://api.groq.com/openai/v1
  AI_MODEL=llama-3.3-70b-versatile
  AI_API_KEY=gsk_...
  ```
- **Dùng Google Gemini (Free Tier ~20 lượt/ngày):**
  ```properties
  AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
  AI_MODEL=gemini-3-flash-preview
  AI_API_KEY=AIza...
  ```

---

## 5. Hướng dẫn Cài đặt & Khởi chạy

### Yêu cầu môi trường
- **Backend:** JDK 21+, MySQL 8 (hoặc chạy nhanh với profile `h2`), Eclipse Mosquitto (port `1883`), Python 3.10+ (`pip install paho-mqtt` cho simulator).
- **Frontend:** Node.js 20+, npm, app **Expo Go** trên điện thoại (nếu test trên điện thoại thật).

### Cài đặt lần đầu
```powershell
# 1. Tạo file .env cho Backend từ file mẫu và điền DB_PASSWORD (+ AI_API_KEY nếu dùng)
Copy-Item smart-home-backed\.env.example smart-home-backed\.env

# 2. Cài thư viện Frontend và tạo file .env
cd Smarthome-app
Copy-Item .env.example .env
npm install
cd ..
```

### Cách 1 (Khuyên dùng): Chạy nhanh 1 lệnh bằng `scripts/start-dev.ps1`
Script tự động tìm đúng **IP LAN thật** (tự bỏ qua Radmin VPN / WSL / card ảo), tránh chạy trùng simulator, khởi chạy Backend + Simulator và hiển thị mã QR Expo chuẩn IP LAN:

```powershell
cd "d:\do an tot nghiep\smarthome_system"

# Chạy Backend + Frontend + Giả lập ESP32 (MQTT):
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1 -WithSimulator

# Nếu dùng mạch ESP32 thật (không cần giả lập):
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1

# Nếu điện thoại khác mạng Wi-Fi / bị tường lửa chặn (chạy Expo chế độ Tunnel):
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1 -Tunnel
```

> **Trên điện thoại:** Quét mã QR bằng **Expo Go** -> vào tab **Cài đặt** -> nhập đúng dòng `Backend URL (App): http://<IP-LAN>:8090` mà script in ra -> bấm **Lưu**. (Khi đổi sang Wi-Fi khác chỉ cần cập nhật lại IP mới ngay trong tab Cài đặt.)

### Cách 2: Chạy thủ công từng thành phần
```powershell
# 1. Đảm bảo dịch vụ nền đang chạy (PowerShell Administrator nếu cần)
Start-Service mosquitto
Start-Service MYSQL80

# 2. Chạy Backend (port 8090) — hoặc thêm "-Dspring-boot.run.profiles=h2" nếu không dùng MySQL
cd smart-home-backed
.\mvnw.cmd spring-boot:run

# 3. (Terminal 2) Chạy giả lập ESP32 qua MQTT
cd smart-home-backed
python scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883

# 4. (Terminal 3) Chạy Frontend Web + Expo QR (port 8081)
cd Smarthome-app
npx expo start --web --port 8081
```

### Cách 3: Chạy bằng Docker Compose (MySQL 8 + Mosquitto + Backend)
```powershell
Copy-Item .env.docker.example .env.docker
docker compose --env-file .env.docker up -d --build
docker compose ps
# Dừng hệ thống (giữ nguyên dữ liệu DB):
docker compose down
```

---

## 6. Kiểm thử tự động

```powershell
# Kiểm thử Backend (28 bài Unit & Integration test: MQTT, ACK, Auto-Cooling, Alerts, Schedules, Retention, AI HITL, Security)
cd smart-home-backed
.\mvnw.cmd test

# Kiểm tra TypeScript Frontend (0 lỗi)
cd ..\Smarthome-app
npx tsc --noEmit
```

---

## 7. Tài liệu kỹ thuật chi tiết

- Checklist tiến độ & hướng dẫn lắp phần cứng ESP32: [HARDWARE_PREP_NOTES.md](HARDWARE_PREP_NOTES.md)
- Chi tiết Backend, biến môi trường & bảng API đầy đủ: [smart-home-backed/README.md](smart-home-backed/README.md)
- Quy ước MQTT Topic & Payload: [smart-home-backed/docs/mqtt-topic-contract.md](smart-home-backed/docs/mqtt-topic-contract.md)
- Đặc tả REST API Contract: [smart-home-backed/docs/api-contract.md](smart-home-backed/docs/api-contract.md)
- Schema Firebase RTDB: [smart-home-backed/docs/firebase-schema.md](smart-home-backed/docs/firebase-schema.md)
- Hướng dẫn xử lý lỗi & khôi phục sự cố: [smart-home-backed/docs/recovery-and-operations-guide.md](smart-home-backed/docs/recovery-and-operations-guide.md)
- Báo cáo tổng hợp Backend: [smart-home-backed/docs/backend-report.md](smart-home-backed/docs/backend-report.md)
