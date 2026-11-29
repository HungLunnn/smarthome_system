# Báo cáo Phần Backend — Hệ thống Nhà Thông Minh IoT (B8)

- **Phụ trách Backend (Thành viên 1):** Nguyễn Mạnh Hùng
- **Công nghệ chính:** Java 21, Spring Boot 4.1.2, Spring Data JPA (MySQL 8 / H2), Spring Integration MQTT (Eclipse Paho), Firebase Realtime Database REST API, OpenAI-compatible AI Adapter.

---

## 1. Sơ đồ kiến trúc hệ thống tổng thể

```mermaid
flowchart LR
    subgraph IoT["Tầng Thiết bị IoT (ESP32 / Simulator)"]
        DHT["Cảm biến DHT (temp1, hum1)"]
        ACT["Thiết bị điều khiển (lamp1, fan1)"]
    end

    subgraph Broker["MQTT Broker"]
        MOSQ["Mosquitto (TCP :1883)\nTopic prefix: home/#"]
    end

    subgraph Backend["Spring Boot Backend (:8090)"]
        MQTT_IN["MqttConfig Inbound\n+ MqttPayloadValidator"]
        MQTT_PUB["MqttPublisherService\n+ MqttCommandTracker"]
        DEV_SVC["MqttDeviceService\n+ DeviceAvailabilityService"]
        CFG_SVC["SystemConfigService"]
        AI_SVC["AiChatService\n(AiPromptTemplate + AiProviderAdapter)"]
        REST["REST Controllers\n/api/health, /api/devices/*,\n/api/config, /api/ai/chat,\n/api/system/diagnostics"]
    end

    subgraph Storage["Tầng Lưu trữ & Cloud"]
        MYSQL["MySQL 8 (smart_home_db)\ndevice_status, system_config"]
        FB["Firebase RTDB (tùy chọn)\nsmart-home/{devices,config,availability,device_history}"]
        LLM["OpenAI-compatible LLM API\n(Fallback cục bộ khi offline)"]
    end

    subgraph FE["Frontend Mobile / Web"]
        APP["Smarthome-app\n(Expo React Native TypeScript)"]
    end

    DHT -->|telemetry & availability| MOSQ
    ACT <-->|command & status ACK| MOSQ
    MOSQ -->|subscribe home/#| MQTT_IN
    MQTT_IN --> DEV_SVC
    MQTT_PUB -->|publish command| MOSQ
    DEV_SVC --> MYSQL
    DEV_SVC --> FB
    CFG_SVC --> MYSQL
    CFG_SVC --> FB
    AI_SVC --> LLM
    REST --> DEV_SVC
    REST --> MQTT_PUB
    REST --> CFG_SVC
    REST --> AI_SVC
    APP <-->|HTTP REST JSON + CORS| REST
```

---

## 2. Sơ đồ tuần tự luồng điều khiển thiết bị (End-to-End Sequence)

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant App as Expo App (Frontend)
    participant API as DeviceCommandController
    participant Tracker as MqttCommandTracker
    participant Pub as MqttPublisherService
    participant Broker as Mosquitto Broker
    participant ESP as Firmware / Simulator
    participant DB as MySQL + Firebase

    User->>App: Bật quạt mức 2
    App->>API: POST /api/devices/fan1/command {command: SET_SPEED, speed: 2}
    API->>Tracker: Kiểm tra Idempotency-Key & trùng lệnh 10s
    alt Lệnh trùng lặp
        Tracker-->>API: DUPLICATE_SKIPPED
        API-->>App: 200 OK {status: "duplicate_ignored", deduplicated: true}
    else Lệnh hợp lệ
        Tracker-->>API: ALLOWED
        API->>Pub: Publish home/room1/fan1/command
        Pub->>Broker: MQTT Publish (QoS 1)
        Broker->>ESP: Gửi lệnh điều khiển quạt mức 2
        API->>DB: Lưu trạng thái & lịch sử (MySQL + Firebase)
        API-->>App: 200 OK {status: "sent", device: {...}}
        ESP->>Broker: Publish home/room1/fan1/status (ACK)
        Broker->>API: Cập nhật xác nhận cuối cùng từ phần cứng
    end
```

---

## 3. Bảng tổng hợp kết quả theo 8 nhiệm vụ Backend (B1 – B8)

| Mã | Nhiệm vụ | Thành phần triển khai chính | Tài liệu / Kiểm chứng |
|---|---|---|---|
| **B1** | Topic/payload & kiểm thử MQTT | Wildcard `home/#`, topic `status`, `command`, `telemetry`, `alert`, `availability` | [mqtt-topic-contract.md](./mqtt-topic-contract.md) |
| **B2** | Khởi tạo Spring Boot, MQTT Client & Health API | `MqttConfig`, `HealthController` (`GET /api/health`) | `MqttConfigTest`, `SmartHomeBackedApplicationTests` |
| **B3** | Subscriber xử lý state, sensor, availability & validate payload | `MqttDeviceService`, `MqttPayloadValidator`, `DeviceAvailabilityService` | `MqttDeviceServiceTest`, `MqttPayloadValidatorTest` |
| **B4** | Publisher lệnh, REST API điều khiển & truy vấn dữ liệu | `MqttPublisherService`, `DeviceCommandController`, `DeviceStatusController`, `DeviceHistoryController` | [api-contract.md](./api-contract.md), `SmartHomeApiIntegrationTest` |
| **B5** | Tích hợp Firebase RTDB cho trạng thái, cấu hình và lịch sử | `FirebaseRtdbService`, `SystemConfigEntity`, `SystemConfigRepository`, `SystemConfigService`, `SystemConfigController` | [firebase-schema.md](./firebase-schema.md), `SystemConfigAndFirebaseTest` |
| **B6** | Thiết kế AI Service & `/api/ai/chat` | `AiProviderAdapter`, `OpenAiCompatibleAdapter`, `AiPromptTemplate`, `AiChatService`, `AiChatController` | `AiChatServiceTest` |
| **B7** | Reconnect, idempotency, structured logging & lỗi tích hợp | `MqttConnectionState`, `MqttCommandTracker` (`Idempotency-Key` + TTL), `IntegrationMetricsService`, `SystemDiagnosticsController`, `logback-spring.xml` | [recovery-and-operations-guide.md](./recovery-and-operations-guide.md), `MqttCommandTrackerTest` |
| **B8** | Phối hợp firmware, tích hợp E2E & báo cáo Backend | `scripts/firmware_simulator.py`, kết nối hoàn chỉnh với `Smarthome-app` | Tài liệu này + bộ test tự động |

---

## 4. Bảng kiểm thử (Test Matrix)

| ID | Hạng mục kiểm thử | Kịch bản kiểm thử | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| **TC-01** | MQTT Config & Subscriber | Load cấu hình broker/credentials, gửi message vào `mqttInputChannel` | Load đúng properties, `automaticReconnect=true`, không lỗi ngoại lệ | PASS |
| **TC-02** | Validate Payload (B3) | Gửi nhiệt độ `120°C` / độ ẩm `150%` / tốc độ quạt `5` / JSON lỗi | Bị từ chối, không ghi đè trạng thái hợp lệ, tăng `mqttPayloadsRejected` | PASS |
| **TC-03** | Device Availability (B3) | Nhận `ONLINE` (JSON) và `OFFLINE` (plain-text LWT) trên `/availability` | Lưu đúng trạng thái trực tuyến và trả về qua `GET /api/devices/availability` | PASS |
| **TC-04** | REST Điều khiển & Lịch sử (B4) | Bật đèn, đổi tốc độ quạt `2 -> 3`, đọc `/status`, `/history`, xóa lịch sử | Lưu MySQL/H2 đầy đủ, đổi tốc độ liên tiếp không bị chặn nhầm | PASS |
| **TC-05** | System Config & Firebase (B5) | `GET/PUT /api/config` với `targetHumidity` hợp lệ (`60`) và sai (`99`) | Lưu DB thành công với `60`, trả `400 Bad Request` với `99` | PASS |
| **TC-06** | AI Chat Adapter & Fallback (B6) | Kiểm thử adapter trả kết quả thành công, timeout, lỗi HTTP và không có API key | Dùng câu trả lời provider khi thành công; fallback cục bộ mượt mà kèm `fallbackReason` khi lỗi | PASS |
| **TC-07** | Idempotency & Deduplication (B7) | Gửi trùng lệnh trong 3s, đổi trạng thái `ON -> OFF -> ON`, gửi trùng `Idempotency-Key` | Chặn đúng trùng lặp, cho phép đổi trạng thái và thực hiện lại sau TTL 10s | PASS |
| **TC-08** | CORS & Diagnostics (B7/B8) | Preflight `OPTIONS` từ `http://localhost:8081` và gọi `GET /api/system/diagnostics` | Trả header `Access-Control-Allow-Origin` và đầy đủ metrics hệ thống | PASS |

---

## 5. Hướng dẫn chạy End-to-End toàn hệ thống

### Bước 1: (Tùy chọn) Chạy Mosquitto MQTT Broker
```powershell
mosquitto -v
```

### Bước 2: Khởi động Spring Boot Backend (cổng `8090`)
- Chạy với MySQL:
```powershell
cd smart-home-backed
$env:DB_PASSWORD="<mat-khau-mysql>"
.\mvnw.cmd spring-boot:run
```
- Hoặc chạy nhanh với H2 (không cần MySQL):
```powershell
cd smart-home-backed
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=h2"
```

### Bước 3: (Tùy chọn) Chạy giả lập Firmware ESP32
- Nếu có Mosquitto:
```powershell
cd smart-home-backed
.\.venv\Scripts\python.exe scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883
```
- Nếu không có Mosquitto (gửi thẳng HTTP telemetry):
```powershell
cd smart-home-backed
.\.venv\Scripts\python.exe scripts\firmware_simulator.py --mode http --api http://localhost:8090
```

### Bước 4: Khởi động ứng dụng Frontend (`Smarthome-app`)
```powershell
cd Smarthome-app
npm run web   # hoặc npm start để chạy trên Expo Go
```

### Bước 5: Chạy toàn bộ bộ kiểm thử tự động Backend
```powershell
cd smart-home-backed
.\mvnw.cmd test
```
