# REST API Contract — Smart Home Backend (B4)

- **Base URL mặc định:** `http://localhost:8090`
- **Content-Type:** `application/json; charset=utf-8`
- **CORS:** Cho phép các origin `http://localhost:*`, `http://127.0.0.1:*`, `http://192.168.*:*`, `http://10.*:*` với các method `GET, POST, PUT, PATCH, DELETE, OPTIONS`.

---

## 1. Kiểm tra sức khỏe & Chẩn đoán hệ thống

### `GET /api/health`
Kiểm tra backend còn sống và tình trạng kết nối MQTT.

**Response `200 OK`:**
```json
{
  "status": "UP",
  "services": "smart-home-backend",
  "mqttConnected": true,
  "mqttBrokerUrl": "tcp://localhost:1883",
  "deviceCount": 4,
  "timestamp": "2026-11-23T14:00:00Z"
}
```

### `GET /api/system/diagnostics`
Trả về thông số vận hành chi tiết (số lần reconnect MQTT, số message nhận, số payload lỗi bị chặn, số lệnh trùng lặp, trạng thái Firebase & AI).

---

## 2. Trạng thái Thiết bị & Cảm biến

### `GET /api/devices/status`
Lấy trạng thái mới nhất của tất cả thiết bị/cảm biến (MySQL là nguồn dữ liệu chuẩn).

**Response `200 OK`:**
```json
{
  "lamp1": {
    "deviceId": "lamp1",
    "roomId": "room1",
    "type": "light",
    "status": "ON",
    "command": "ON",
    "value": 1.0,
    "unit": "bool",
    "message": "Bật đèn",
    "timestamp": "2026-11-23T14:01:00Z"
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
    "timestamp": "2026-11-23T14:01:10Z"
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
}
```

### `GET /api/devices/status/{deviceId}`
Lấy trạng thái mới nhất của 1 thiết bị (nếu chưa có trả về `status: "NOT_FOUND"`).

### `GET /api/devices/availability`
Trả về trạng thái trực tuyến/ngoại tuyến (`ONLINE` / `OFFLINE`) và thời điểm `lastSeenAt` của từng thiết bị IoT.

### `GET /api/devices/sensors/summary?limit=50`
Thống kê `min`, `max`, `avg`, `count` và chuỗi mẫu (`samples`) cho cảm biến nhiệt độ & độ ẩm để vẽ biểu đồ trên frontend.

### `POST /api/devices/telemetry`
Gửi dữ liệu cảm biến trực tiếp qua HTTP (hữu ích khi test/demo không có Mosquitto).

**Request:**
```json
{
  "roomId": "room1",
  "temperature": 29.4,
  "humidity": 63
}
```

---

## 3. Điều khiển Thiết bị (Publish MQTT + Lưu DB)

### `POST /api/devices/{deviceId}/command`
- **Header tùy chọn:** `Idempotency-Key: <uuid>` (chống gửi trùng lặp trong 5 phút).
- **Chống spam mặc định:** Chặn cùng một lệnh giống hệt nhau trên cùng thiết bị trong cửa sổ `10 giây` (nhưng vẫn cho phép đổi trạng thái `ON -> OFF -> ON` hoặc đổi mức quạt `1 -> 2 -> 3` ngay lập tức).

**Request bật đèn (`deviceId = lamp1`):**
```json
{
  "roomId": "room1",
  "command": "ON",
  "type": "light"
}
```

**Request chỉnh tốc độ quạt (`deviceId = fan1`):**
```json
{
  "roomId": "room1",
  "command": "SET_SPEED",
  "speed": 2,
  "type": "fan"
}
```

**Response `200 OK`:**
```json
{
  "status": "sent",
  "deviceId": "fan1",
  "roomId": "room1",
  "type": "fan",
  "command": "SET_SPEED",
  "speed": 2,
  "topic": "home/room1/fan1/command",
  "mqttDelivered": true,
  "deduplicated": false,
  "device": {
    "deviceId": "fan1",
    "roomId": "room1",
    "type": "fan",
    "status": "ON",
    "command": "SET_SPEED",
    "value": 2.0,
    "unit": "level",
    "message": "Đổi tốc độ quạt • Mức 2",
    "timestamp": "2026-11-23T14:05:00Z"
  }
}
```

---

## 4. Lịch sử Hoạt động

- `GET /api/devices/history?limit=100`: Lấy danh sách lịch sử mới nhất toàn hệ thống (tối đa 500 bản ghi/lần).
- `GET /api/devices/{deviceId}/history?limit=100`: Lịch sử theo từng `deviceId`.
- `DELETE /api/devices/history`: Xóa toàn bộ lịch sử (MySQL + Firebase RTDB nếu bật).
- `DELETE /api/devices/{deviceId}/history`: Xóa lịch sử của một thiết bị.

---

## 5. Cấu hình Hệ thống (B5)

### `GET /api/config`
Trả về cấu hình ngưỡng hoạt động đang lưu trong bảng `system_config` (và đồng bộ Firebase RTDB `smart-home/config/default`).

### `PUT /api/config`
Cập nhật từng phần hoặc toàn bộ cấu hình:
```json
{
  "roomName": "Phòng khách (room1)",
  "targetHumidity": 55,
  "autoCoolingEnabled": true,
  "autoFanTempThreshold": 29.0,
  "alertHighTempThreshold": 35.0,
  "alertHighHumidityThreshold": 75
}
```
> Ràng buộc validate: `targetHumidity ∈ [30, 80]`, `autoFanTempThreshold ∈ [18, 40]`, `alertHighTempThreshold ∈ [25, 60]`, `alertHighHumidityThreshold ∈ [50, 95]`.

---

## 6. Trợ lý AI (B6)

### `POST /api/ai/chat`
**Request:**
```json
{
  "question": "Nhiệt độ, độ ẩm và trạng thái đèn quạt hiện tại thế nào?"
}
```

**Response `200 OK`:**
```json
{
  "answer": "• Nhiệt độ: 29.4°C (nóng).\n• Độ ẩm: 63% (lý tưởng · Mục tiêu: 55%).\n...",
  "source": "openai | local",
  "fallbackReason": "AI_API_KEY not configured",
  "timestamp": "2026-11-23T14:06:00Z"
}
```

---

## 7. Chuẩn định dạng Lỗi (`400` / `500`)

```json
{
  "error": "BAD_REQUEST",
  "message": "question is required",
  "status": 400,
  "timestamp": "2026-11-23T14:07:00Z"
}
```
