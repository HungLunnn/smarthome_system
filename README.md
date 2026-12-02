# SmartHome IoT — Hệ thống Nhà Thông Minh (Full-Stack)

Đồ án tốt nghiệp xây dựng hệ thống quản lý, giám sát và điều khiển nhà thông minh kết hợp **IoT (MQTT)**, **Spring Boot Backend**, **React Native / Expo Frontend**, **MySQL / Firebase RTDB** và **Trợ lý AI**.

## 1. Cấu trúc thư mục

```text
DATN-Full/
├── smart-home-backed/            # Backend Spring Boot 4.1.2 (Java 21, MQTT, JPA, Firebase, AI, SSE)
│   ├── src/main/java/...         # Controllers, Services, Entities, Repositories, AI Adapter, Automation
│   ├── src/test/java/...         # 19 bài kiểm thử Unit & Integration (JUnit 5 + MockMvc)
│   ├── scripts/                  # firmware_simulator.py (giả lập ESP32 MQTT/HTTP)
│   └── docs/                     # MQTT Contract, API Contract, Firebase Schema, Recovery Guide, Report
├── Smarthome-app/                # Frontend Mobile & Web (Expo, React Native, TypeScript)
│   ├── src/services/api.ts       # HTTP Client (AsyncStorage URL, Idempotency-Key, ACK polling)
│   ├── src/context/IoTContext.tsx# Đồng bộ trạng thái, cảm biến, cảnh báo, cấu hình & AppState
│   ├── src/components/           # AppLogo, SensorTrendChart (SVG)
│   ├── src/utils/dialog.ts       # Hộp thoại Alert/Confirm tương thích Web + Android + iOS
│   └── src/screens/              # Dashboard, Devices, History, AIAssistant, Settings, Splash
├── HARDWARE_PREP_NOTES.md        # Checklist cải thiện phần mềm & chuẩn bị phần cứng ESP32
└── Bảng phân công nhiệm vụ.xlsx  # Kế hoạch và phân công công việc 2 thành viên
```

---

## 2. Tính năng nổi bật toàn hệ thống

### Backend (`smart-home-backed`)
- **MQTT Pub/Sub kết nối bền vững & Auto-Reconnect:** Kết nối Mosquitto (`home/#`), giữ 1 MQTT Publisher client cố định tái sử dụng (giảm độ trễ gửi lệnh), nhận trạng thái, cảm biến, cảnh báo và LWT `availability` (`ONLINE`/`OFFLINE`), kèm fallback local khi broker tạm offline.
- **Theo dõi xác nhận lệnh phần cứng (`PENDING → ACKED / TIMEOUT / LOCAL_APPLIED`):** Lưu vòng đời lệnh trong bảng `device_command`, chỉ chuyển `ACKED` khi ESP32 phản hồi qua topic `status` (tự chuyển `TIMEOUT` sau 5 giây nếu phần cứng không phản hồi), cung cấp qua `GET /api/commands/{requestId}`.
- **Tự động hóa làm mát (Auto-Cooling) & Cảnh báo (`device_alert`):**
  - Tự bật quạt khi nhiệt độ ≥ ngưỡng cấu hình và tự tắt khi hạ dưới `ngưỡng - 1°C` (hysteresis chống bật/tắt liên tục).
  - Lưu riêng cảnh báo khói/gas/cửa từ topic MQTT `/alert` và cảnh báo vượt ngưỡng nhiệt độ/độ ẩm (`GET/POST/DELETE /api/alerts`, cooldown 60 giây chống spam).
- **Hiệu năng DB & Chuẩn hóa thời gian UTC:** Đánh index `device_status` (`deviceId`, `type`, `createdAt`), dùng query nhóm `MAX(id) GROUP BY device_id` thay cho full-table scan, lọc SQL theo `types=light,fan` và khoảng thời gian `from`/`to` để dữ liệu cảm biến không đẩy mất lịch sử đèn/quạt.
- **Availability bền vững & Đẩy dữ liệu Real-time (SSE):** Lưu trạng thái trực tuyến thiết bị trong bảng `device_availability` (tự đánh dấu `OFFLINE` nếu mất tín hiệu quá 180 giây) và cung cấp luồng `GET /api/stream` (Server-Sent Events).
- **Hẹn giờ bật/tắt thiết bị (`device_schedule`, `/api/schedules`):** Hỗ trợ cả **lịch lặp hàng ngày (`DAILY`, định dạng `HH:mm` theo múi giờ `Asia/Ho_Chi_Minh`)** và **đếm ngược 1 lần (`ONCE`, sau X phút)** cho Đèn/Quạt (kèm tốc độ quạt 1/2/3), tự động gửi lệnh MQTT và ghi lịch sử khi đến giờ.
- **Bảo mật & Đồng bộ Cloud:** Không lưu cứng mật khẩu DB trong source (`DB_PASSWORD` qua `.env`), hỗ trợ xác thực Mosquitto (`MQTT_USERNAME`/`MQTT_PASSWORD` + script `scripts/setup-mosquitto-auth.ps1`), bảo vệ REST API bằng `X-API-Key` (`APP_API_KEY`), giới hạn tần suất gọi AI (`AiRateLimitFilter`, mặc định 20 req/phút/IP trả `429`), đồng bộ tùy chọn Firebase RTDB và Trợ lý AI (`/api/ai/chat`) có fallback cục bộ.
- **Giám sát & Logging:** Endpoint `/api/health`, `/api/system/diagnostics` và log xoay vòng `logs/smart-home-backend.log`.

### Frontend (`Smarthome-app`)
- **Tổng quan (Dashboard):** Nhiệt độ, độ ẩm thời gian thực, banner cảnh báo mới nhất (có nút xác nhận/đóng), trạng thái kết nối backend (chạm để đồng bộ lại), điều khiển nhanh Đèn/Quạt và ngưỡng độ ẩm đồng bộ với `PUT /api/config`.
- **Thiết bị (Devices):** Bật/tắt Đèn (`lamp1`) và Quạt (`fan1`, Mức 1/2/3), chờ xác nhận thực tế từ phần cứng (báo lỗi nếu `TIMEOUT`), hiển thị huy hiệu `Trực tuyến` / `Ngoại tuyến` và khu vực **Hẹn giờ thiết bị** (tạo lịch hàng ngày / đếm ngược, bật/tắt và xóa lịch).
- **Lịch sử (History):** Biểu đồ đường SVG trực quan cho Nhiệt độ & Độ ẩm (Min / Trung bình / Max), lịch sử bật/tắt lọc riêng Đèn/Quạt không bị lẫn cảm biến, nút xóa lịch sử hoạt động tốt trên cả Web và Mobile.
- **Trợ lý AI (AIAssistant):** Giao diện chat tiếng Việt kết nối `POST /api/ai/chat`, gợi ý câu hỏi nhanh, loading và nút thử lại khi lỗi.
- **Cài đặt (Settings):**
  - Lưu địa chỉ Backend và **Mã bảo mật API Key (`X-API-Key`)** bền vững trên cả Android, iOS và Web bằng `AsyncStorage`.
  - Kiểm tra sức khỏe `/api/health` (độ trễ ms, MQTT, số thiết bị) và nút gửi mẫu cảm biến (`Test API`).
  - Bật/tắt **Làm mát tự động (Auto-Cooling)** và tùy chỉnh ngưỡng bật quạt, ngưỡng cảnh báo nhiệt độ/độ ẩm đồng bộ với `PUT /api/config`.
- **Tối ưu pin & đa nền tảng:** Tự động dừng polling khi app chạy nền (`AppState`) và dùng hộp thoại tương thích cả Web (`window.alert/confirm`) lẫn Mobile (`Alert.alert`).

---

## 3. Yêu cầu & Setup môi trường

- **Backend:** JDK 21+ (Maven Wrapper đã có sẵn), MySQL 8 (hoặc dùng profile `h2` để chạy nhanh), Eclipse Mosquitto Broker (mặc định Windows thường cài ở `C:\Program Files (x86)\mosquitto`), Python 3.10+ (`paho-mqtt` cho simulator).
- **Frontend:** Node.js 20+ và npm.

### Cài đặt thư viện & biến môi trường Frontend (chạy lần đầu)
```powershell
cd Smarthome-app
Copy-Item .env.example .env
npm install
```
Kiểm tra/chỉnh sửa file `Smarthome-app/.env`:
```env
EXPO_PUBLIC_API_URL=http://localhost:8090
# Tùy chọn nếu backend bật APP_API_KEY:
# EXPO_PUBLIC_API_KEY=your-secret-key
```
- **Expo Web / iOS Simulator:** `http://localhost:8090`
- **Android Emulator:** `http://10.0.2.2:8090`
- **Điện thoại thật (cùng mạng Wi-Fi LAN):** `http://<IP-LAN-máy-tính>:8090` (hoặc chỉnh trực tiếp trong tab **Cài đặt** — được lưu bền vững bằng `AsyncStorage`).

---

## 4. Hướng dẫn Build, Test & Khởi chạy đầy đủ hệ thống

### Bước 1: Mosquitto MQTT Broker (cổng `1883`)
- Nếu cài Mosquitto trên Windows dưới dạng Service (ví dụ ở `C:\Program Files (x86)\mosquitto`), kiểm tra service đã chạy chưa:
  ```powershell
  Get-Service mosquitto
  # Nếu đang Stopped thì bật bằng PowerShell (Administrator):
  Start-Service mosquitto
  ```
- Nếu chạy thủ công bằng file cấu hình (khi không dùng Windows Service, dùng để mở kết nối LAN cho ESP32):
  ```powershell
  # Tạo mosquitto.conf gồm: listener 1883 0.0.0.0 và allow_anonymous true
  mosquitto -v -c mosquitto.conf
  ```
- *(Tùy chọn)* Mở một terminal riêng để theo dõi toàn bộ message MQTT đi qua:
  ```powershell
  & "C:\Program Files (x86)\mosquitto\mosquitto_sub.exe" -h localhost -t "home/#" -v
  ```

### Bước 2: Khởi động Database MySQL (`MYSQL80`)
- Đảm bảo service MySQL đang chạy (PowerShell Administrator hoặc `services.msc`):
  ```powershell
  Start-Service MYSQL80
  ```
- Backend tự tạo database `smart_home_db` và các bảng khi khởi động (`createDatabaseIfNotExist=true`, `ddl-auto=update`).
  > **Lưu ý:** Nếu máy bạn có database `smart_home_db` cũ từ phiên bản trước (chưa có cột `created_at`), hãy reset lại DB (`DROP DATABASE IF EXISTS smart_home_db; CREATE DATABASE smart_home_db;`) trước khi chạy Backend.

### Bước 3: Chạy Backend (`smart-home-backed`, cổng `8090`)
Tạo file `smart-home-backed/.env` từ `smart-home-backed/.env.example` và điền mật khẩu MySQL (`DB_PASSWORD=...`) cùng cấu hình Firebase (nếu dùng). Sau đó chỉ cần chạy:
```powershell
cd smart-home-backed

# (Tùy chọn) Chạy 19 bài test tự động (dùng H2 in-memory)
.\mvnw.cmd test

# Chạy Backend (tự đọc DB_URL, DB_USERNAME, DB_PASSWORD, FIREBASE_* từ file .env)
.\mvnw.cmd spring-boot:run
```
- *(Hoặc chạy nhanh không cần MySQL bằng H2)*:
  ```powershell
  .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=h2"
  ```
- Kiểm tra Backend đã sẵn sàng tại `http://localhost:8090/api/health` (và xem trạng thái Firebase/MQTT tại `http://localhost:8090/api/system/diagnostics`).

### Bước 4: Chạy giả lập Firmware ESP32 (test trước khi nối phần cứng)
```powershell
cd smart-home-backed

# Chế độ MQTT đầy đủ (khuyên dùng — test cả telemetry, availability và lệnh ACKED)
python scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883

# Hoặc gửi thẳng telemetry qua HTTP (không cần Mosquitto)
python scripts\firmware_simulator.py --mode http --api http://localhost:8090
```

### Bước 5: Kiểm tra & Chạy Frontend (`Smarthome-app`)
```powershell
cd Smarthome-app

# Kiểm tra kiểu TypeScript
npx tsc --noEmit

# Chạy trên trình duyệt Web
npm run web

# Hoặc chạy Expo Dev Server cho Android / iOS
npm start
```

---

## 5. Khởi chạy nhanh bằng Docker Compose (1 lệnh dựng MySQL + Mosquitto + Backend)

Yêu cầu máy đã cài **Docker Desktop**:
```powershell
# 1. Tạo file biến môi trường Docker từ bản mẫu và chỉnh mật khẩu / API Key / Firebase nếu cần
Copy-Item .env.docker.example .env.docker

# 2. Build và khởi chạy toàn bộ MySQL 8 + Mosquitto (có sẵn auth) + Backend
docker compose --env-file .env.docker up -d --build

# 3. Xem trạng thái & log
docker compose ps
docker compose logs -f backend

# 4. Dừng hệ thống (giữ nguyên dữ liệu DB)
docker compose down
```
> **Lưu ý khi bật bảo mật (`APP_API_KEY` & Mosquitto Auth):**
> - Trong `.env.docker`, mặc định đã bật tài khoản Mosquitto (`MQTT_USERNAME` / `MQTT_PASSWORD`) và `APP_API_KEY`.
> - Trên App (`Smarthome-app`), mở tab **Cài đặt** nhập đúng **Mã bảo mật API Key (`X-API-Key`)** khớp `APP_API_KEY` rồi bấm **Lưu & kết nối**.
> - Khi chạy giả lập kết nối vào Mosquitto có mật khẩu:
>   `python smart-home-backed\scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883 --username smarthome --password <MQTT_PASSWORD>`
> - Nếu chạy Mosquitto trực tiếp trên Windows (không dùng Docker) và muốn bật mật khẩu, chạy:
>   `.\scripts\setup-mosquitto-auth.ps1 -Username smarthome -Password "<mat-khau>"`

---

## 6. Tài liệu tham khảo nhanh

- Checklist cải thiện & chuẩn bị lắp phần cứng ESP32: [HARDWARE_PREP_NOTES.md](HARDWARE_PREP_NOTES.md)
- Chi tiết Backend & biến môi trường: [smart-home-backed/README.md](smart-home-backed/README.md)
- Quy ước MQTT Topic & Payload: [smart-home-backed/docs/mqtt-topic-contract.md](smart-home-backed/docs/mqtt-topic-contract.md)
- Đặc tả REST API Contract: [smart-home-backed/docs/api-contract.md](smart-home-backed/docs/api-contract.md)
- Schema Firebase RTDB: [smart-home-backed/docs/firebase-schema.md](smart-home-backed/docs/firebase-schema.md)
- Hướng dẫn xử lý lỗi & khôi phục: [smart-home-backed/docs/recovery-and-operations-guide.md](smart-home-backed/docs/recovery-and-operations-guide.md)
- Báo cáo tổng hợp Backend & Bảng kiểm thử: [smart-home-backed/docs/backend-report.md](smart-home-backed/docs/backend-report.md)
