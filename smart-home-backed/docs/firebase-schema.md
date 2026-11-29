# Firebase Realtime Database Schema & Integration Design (B5)

## 1. Chiến lược đồng bộ dữ liệu

- **MySQL** là **nguồn dữ liệu chính (Primary Source of Truth)** để đảm bảo hệ thống vẫn hoạt động ổn định khi mất Internet hoặc mất kết nối Firebase.
- **Firebase RTDB** đóng vai trò **đồng bộ đám mây (Cloud Mirror)** thông qua REST API trong `FirebaseRtdbService`.
- Mọi lỗi kết nối/timeout từ Firebase đều được bắt ngoại lệ, ghi vào `IntegrationMetricsService` (`firebaseSyncFailures`) và **không bao giờ làm gián đoạn luồng MQTT hoặc lưu MySQL**.

## 2. Cấu trúc cây JSON (Data Schema)

Prefix gốc mặc định cấu hình bởi `firebase.root-path=smart-home`:

```json
{
  "smart-home": {
    "devices": {
      "lamp1": {
        "deviceId": "lamp1",
        "roomId": "room1",
        "type": "light",
        "status": "ON",
        "command": "ON",
        "value": 1.0,
        "unit": "bool",
        "message": "Bật đèn",
        "timestamp": "2026-11-23T14:00:00Z"
      },
      "fan1": {
        "deviceId": "fan1",
        "roomId": "room1",
        "type": "fan",
        "status": "ON",
        "command": "SET_SPEED",
        "value": 2.0,
        "unit": "level",
        "message": "Đổi tốc độ quạt • Mức 2",
        "timestamp": "2026-11-23T14:01:00Z"
      },
      "temp1": {
        "deviceId": "temp1",
        "roomId": "room1",
        "type": "temperature",
        "status": "ACTIVE",
        "value": 28.5,
        "unit": "C",
        "timestamp": "2026-11-23T14:01:12Z"
      },
      "hum1": {
        "deviceId": "hum1",
        "roomId": "room1",
        "type": "humidity",
        "status": "ACTIVE",
        "value": 62.0,
        "unit": "%",
        "timestamp": "2026-11-23T14:01:12Z"
      }
    },
    "availability": {
      "esp32-node1": {
        "deviceId": "esp32-node1",
        "roomId": "room1",
        "state": "ONLINE",
        "lastSeenAt": "2026-11-23T14:01:12Z",
        "message": "Thiết bị đang trực tuyến"
      }
    },
    "config": {
      "default": {
        "roomName": "Phòng khách (room1)",
        "targetHumidity": 55,
        "autoCoolingEnabled": false,
        "autoFanTempThreshold": 29.0,
        "alertHighTempThreshold": 35.0,
        "alertHighHumidityThreshold": 75,
        "updatedAt": "2026-11-23T14:02:00Z"
      }
    },
    "device_history": {
      "lamp1": {
        "1795442400000": {
          "deviceId": "lamp1",
          "roomId": "room1",
          "type": "light",
          "status": "ON",
          "command": "ON",
          "value": 1.0,
          "timestamp": "2026-11-23T14:00:00Z"
        }
      }
    }
  }
}
```

## 3. Ánh xạ Service & Repository

| Thành phần | MySQL (JPA) | Firebase RTDB (`FirebaseRtdbService`) | REST API |
|---|---|---|---|
| Trạng thái thiết bị & cảm biến | `DeviceStatusEntity` / `DeviceStatusRepository` | `saveStatus()` -> `smart-home/devices/{id}` | `GET /api/devices/status` |
| Lịch sử hoạt động | `DeviceStatusRepository` | `saveStatus()` -> `smart-home/device_history/{id}/{ms}`, `clearHistory()` | `GET/DELETE /api/devices/history` |
| Cấu hình ngưỡng hệ thống | `SystemConfigEntity` / `SystemConfigRepository` | `saveConfig()` / `fetchConfig()` -> `smart-home/config/default` | `GET/PUT /api/config` |
| Trạng thái kết nối thiết bị | `DeviceAvailabilityService` | `saveAvailability()` -> `smart-home/availability/{id}` | `GET /api/devices/availability` |

## 4. Biến môi trường kích hoạt Firebase

```powershell
$env:FIREBASE_ENABLED="true"
$env:FIREBASE_DATABASE_URL="https://<project-id>-default-rtdb.asia-southeast1.firebasedatabase.app"
$env:FIREBASE_AUTH_TOKEN="<oauth-access-token-hoac-database-secret>"
$env:FIREBASE_ROOT_PATH="smart-home"
```

> **Bảo mật:** Không commit `FIREBASE_AUTH_TOKEN` vào git và không đặt token server-side này trong ứng dụng Expo Frontend.

## 5. Firebase Security Rules mẫu (Production)

```json
{
  "rules": {
    "smart-home": {
      ".read": "auth != null",
      ".write": "auth != null"
    }
  }
}
```
