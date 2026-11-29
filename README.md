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
- **Bảo mật & Đồng bộ Cloud:** Không lưu cứng mật khẩu DB trong source (`DB_PASSWORD` qua biến môi trường), hỗ trợ bảo vệ tùy chọn `X-API-Key` (`APP_API_KEY`), đồng bộ tùy chọn Firebase RTDB và Trợ lý AI (`/api/ai/chat`) có fallback cục bộ.
- **Giám sát & Logging:** Endpoint `/api/health`, `/api/system/diagnostics` và log xoay vòng `logs/smart-home-backend.log`.

### Frontend (`Smarthome-app`)
- **Tổng quan (Dashboard):** Nhiệt độ, độ ẩm thời gian thực, banner cảnh báo mới nhất (có nút xác nhận/đóng), trạng thái kết nối backend (chạm để đồng bộ lại), điều khiển nhanh Đèn/Quạt và ngưỡng độ ẩm đồng bộ với `PUT /api/config`.
- **Thiết bị (Devices):** Bật/tắt Đèn (`lamp1`) và Quạt (`fan1`, Mức 1/2/3), chờ xác nhận thực tế từ phần cứng (báo lỗi nếu `TIMEOUT`), hiển thị huy hiệu `Trực tuyến` / `Ngoại tuyến` của từng thiết bị.
- **Lịch sử (History):** Biểu đồ đường SVG trực quan cho Nhiệt độ & Độ ẩm (Min / Trung bình / Max), lịch sử bật/tắt lọc riêng Đèn/Quạt không bị lẫn cảm biến, nút xóa lịch sử hoạt động tốt trên cả Web và Mobile.
- **Trợ lý AI (AIAssistant):** Giao diện chat tiếng Việt kết nối `POST /api/ai/chat`, gợi ý câu hỏi nhanh, loading và nút thử lại khi lỗi.
- **Cài đặt (Settings):**
  - Lưu địa chỉ Backend bền vững trên cả Android, iOS và Web bằng `AsyncStorage`.
  - Kiểm tra sức khỏe `/api/health` (độ trễ ms, MQTT, số thiết bị) và nút gửi mẫu cảm biến (`Test API`).
  - Bật/tắt **Làm mát tự động (Auto-Cooling)** và tùy chỉnh ngưỡng bật quạt, ngưỡng cảnh báo nhiệt độ/độ ẩm đồng bộ với `PUT /api/config`.
- **Tối ưu pin & đa nền tảng:** Tự động dừng polling khi app chạy nền (`AppState`) và dùng hộp thoại tương thích cả Web (`window.alert/confirm`) lẫn Mobile (`Alert.alert`).

---

## 3. Yêu cầu & Setup môi trường

- **Backend:** JDK 21 (Maven Wrapper đã có sẵn), MySQL 8 (tùy chọn nếu dùng profile H2), Mosquitto Broker (tùy chọn), Python 3.10+ (tùy chọn cho simulator).
- **Frontend:** Node.js 20+ và npm.

### Cài đặt thư viện Frontend
```powershell
cd Smarthome-app
npm install
```

### Cấu hình địa chỉ Backend cho Frontend
Tạo/chỉnh sửa file `Smarthome-app/.env` (tham khảo `Smarthome-app/.env.example`):
```env
EXPO_PUBLIC_API_URL=http://localhost:8090
# Tùy chọn nếu backend bật APP_API_KEY:
# EXPO_PUBLIC_API_KEY=your-secret-key
```
- **Expo Web / iOS Simulator:** `http://localhost:8090`
- **Android Emulator:** `http://10.0.2.2:8090`
- **Điện thoại thật (cùng mạng Wi-Fi LAN):** `http://<IP-LAN-máy-tính>:8090` (hoặc chỉnh trực tiếp trong tab **Cài đặt** — được lưu bền vững bằng `AsyncStorage`).

---

## 4. Hướng dẫn Build, Test & Khởi chạy

### Bước 1: Kiểm thử & Build Backend
```powershell
$env:JAVA_HOME="C:\Users\Administrator\.jdks\ms-21.0.10"
$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
cd smart-home-backed

# Chạy 19 bài test tự động (dùng H2 in-memory, ~40 giây)
.\mvnw.cmd test

# Build file JAR
.\mvnw.cmd clean package -DskipTests
```

### Bước 2: Chạy Backend (cổng `8090`)
```powershell
# Chạy bằng MySQL (bắt buộc truyền mật khẩu MySQL trên máy của bạn qua DB_PASSWORD)
$env:DB_PASSWORD="<mat-khau-mysql>"
.\mvnw.cmd spring-boot:run

# Hoặc chạy nhanh bằng H2 (không cần MySQL)
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=h2"
```

### Bước 3: (Tùy chọn) Chạy giả lập Firmware ESP32
```powershell
cd smart-home-backed
# Gửi thẳng telemetry qua HTTP (không cần Mosquitto)
python scripts\firmware_simulator.py --mode http --api http://localhost:8090

# Hoặc chạy chế độ MQTT đầy đủ (khi Mosquitto đang chạy tại localhost:1883)
python scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883
```

### Bước 4: Kiểm tra & Chạy Frontend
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

## 5. Tài liệu tham khảo nhanh

- Checklist cải thiện & chuẩn bị lắp phần cứng ESP32: [HARDWARE_PREP_NOTES.md](HARDWARE_PREP_NOTES.md)
- Chi tiết Backend & biến môi trường: [smart-home-backed/README.md](smart-home-backed/README.md)
- Quy ước MQTT Topic & Payload: [smart-home-backed/docs/mqtt-topic-contract.md](smart-home-backed/docs/mqtt-topic-contract.md)
- Đặc tả REST API Contract: [smart-home-backed/docs/api-contract.md](smart-home-backed/docs/api-contract.md)
- Schema Firebase RTDB: [smart-home-backed/docs/firebase-schema.md](smart-home-backed/docs/firebase-schema.md)
- Hướng dẫn xử lý lỗi & khôi phục: [smart-home-backed/docs/recovery-and-operations-guide.md](smart-home-backed/docs/recovery-and-operations-guide.md)
- Báo cáo tổng hợp Backend & Bảng kiểm thử: [smart-home-backed/docs/backend-report.md](smart-home-backed/docs/backend-report.md)
