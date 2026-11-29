# MQTT Topic Contract cho Smart Home Backend

## 1. Mục đích

Tài liệu này định nghĩa các topic MQTT dùng giữa thiết bị IoT, broker Mosquitto và Spring Boot backend.

Mục tiêu:
- đồng bộ tên topic
- đồng bộ payload JSON
- dễ test bằng `mosquitto_pub` / `mosquitto_sub`
- dễ mở rộng cho nhiều phòng, thiết bị và sensor

---

## 2. Topic base

Tất cả topic đều bắt đầu bằng prefix:

`home/`

Ví dụ:

- `home/room1/lamp1/status`
- `home/room1/lamp1/command`
- `home/room1/temperature1/telemetry`
- `home/room1/door1/alert`

Backend hiện tại đang subscribe theo wildcard:

`home/#`

Vì vậy backend sẽ nhận tất cả message trong prefix `home/`.

---

## 3. Cấu trúc topic

### 3.1 Topic trạng thái thiết bị

`home/{roomId}/{deviceId}/status`

Mục đích:
- thiết bị gửi trạng thái hiện tại của chính nó lên broker

Ví dụ:

`home/room1/lamp1/status`

Payload mẫu:

```json
{
  "deviceId": "lamp1",
  "roomId": "room1",
  "type": "light",
  "status": "ON",
  "timestamp": "2026-10-28T14:20:00+07:00"
}
```

---

### 3.2 Topic lệnh điều khiển

`home/{roomId}/{deviceId}/command`

Mục đích:
- backend hoặc ứng dụng gửi lệnh điều khiển xuống thiết bị

Ví dụ:

`home/room1/lamp1/command`

Payload mẫu:

```json
{
  "deviceId": "lamp1",
  "roomId": "room1",
  "command": "ON",
  "timestamp": "2026-10-28T14:20:00+07:00"
}
```

---

### 3.3 Topic dữ liệu telemetry

`home/{roomId}/{deviceId}/telemetry`

Mục đích:
- thiết bị gửi dữ liệu cảm biến như nhiệt độ, độ ẩm, ánh sáng

Ví dụ:

`home/room1/temp1/telemetry`

Payload mẫu:

```json
{
  "deviceId": "temp1",
  "roomId": "room1",
  "type": "temperature",
  "value": 28.5,
  "unit": "C",
  "timestamp": "2026-10-28T14:20:00+07:00"
}
```

---

### 3.4 Topic cảnh báo

`home/{roomId}/{deviceId}/alert`

Mục đích:
- thiết bị gửi cảnh báo nguy hiểm hoặc sự cố

Ví dụ:

`home/room1/smoke1/alert`

Payload mẫu:

```json
{
  "deviceId": "smoke1",
  "roomId": "room1",
  "type": "smoke",
  "level": "HIGH",
  "message": "Phát hiện khói",
  "timestamp": "2026-10-28T14:20:00+07:00"
}
```

---

### 3.5 Topic trạng thái kết nối thiết bị (Availability / LWT)

`home/{roomId}/{deviceId}/availability`

Mục đích:
- thiết bị gửi tín hiệu `ONLINE` khi kết nối thành công và cấu hình MQTT Last Will & Testament (LWT) gửi `OFFLINE` khi mất nguồn/mất mạng đột ngột.

Ví dụ:

`home/room1/esp32-node1/availability`

Payload mẫu (JSON hoặc plain-text `ONLINE` / `OFFLINE` đều được hỗ trợ):

```json
{
  "deviceId": "esp32-node1",
  "roomId": "room1",
  "status": "ONLINE",
  "message": "Thiết bị đang trực tuyến",
  "timestamp": "2026-11-23T14:20:00Z"
}
```

### 3.6 Quy tắc Validate Payload (B3)

Backend kiểm tra hợp lệ trước khi lưu vào DB:
- `deviceId` và `roomId` bắt buộc hợp lệ (từ payload hoặc suy ra từ topic `home/{roomId}/{deviceId}/...`).
- Nhiệt độ (`type: "temperature"`): bắt buộc là số nằm trong khoảng `-40°C .. 85°C`.
- Độ ẩm (`type: "humidity"`): bắt buộc là số nằm trong khoảng `0% .. 100%`.
- Tốc độ quạt (`type: "fan"`): giá trị `value` / `speed` nằm trong `0 .. 3`.
- Trạng thái (`status`): thuộc tập hợp lệ `ON, OFF, ACTIVE, IDLE, ONLINE, OFFLINE, ALERT, OK, WARNING, ERROR`.
- Payload không hợp lệ sẽ bị từ chối, ghi `WARN` log và cộng vào chỉ số `mqttPayloadsRejected` trong `/api/system/diagnostics`.

---

## 4. Luật payload bắt buộc

Mọi payload JSON nên tuân thủ các nguyên tắc sau:

- JSON hợp lệ
- phải có `deviceId`
- phải có `roomId`
- phải có `timestamp`
- dùng ISO-8601 format time
- không gửi payload dạng plain text nếu không cần thiết

Ví dụ chuẩn:

```json
{
  "deviceId": "lamp1",
  "roomId": "room1",
  "timestamp": "2026-10-28T14:20:00+07:00"
}
```

---

## 5. Ví dụ publish/subscribe test

### 5.1 Subscribe tất cả topic dưới `home/`

```bash
mosquitto_sub -h localhost -t "home/#" -v
```

### 5.2 Publish trạng thái thiết bị

```bash
mosquitto_pub -h localhost -t "home/room1/lamp1/status" -m "{\"deviceId\":\"lamp1\",\"roomId\":\"room1\",\"type\":\"light\",\"status\":\"ON\",\"timestamp\":\"2026-10-28T14:20:00+07:00\"}"
```

### 5.3 Publish lệnh điều khiển

```bash
mosquitto_pub -h localhost -t "home/room1/lamp1/command" -m "{\"deviceId\":\"lamp1\",\"roomId\":\"room1\",\"command\":\"OFF\",\"timestamp\":\"2026-10-28T14:20:00+07:00\"}"
```

### 5.4 Publish telemetry

```bash
mosquitto_pub -h localhost -t "home/room1/temp1/telemetry" -m "{\"deviceId\":\"temp1\",\"roomId\":\"room1\",\"type\":\"temperature\",\"value\":28.5,\"unit\":\"C\",\"timestamp\":\"2026-10-28T14:20:00+07:00\"}"
```

---

## 6. Dạng kết quả mong đợi khi test

Nếu app đang chạy với topic `home/#`, output log mong muốn là:

```text
MQTT received from topic home/room1/lamp1/status: {"deviceId":"lamp1","roomId":"room1","type":"light","status":"ON","timestamp":"2026-10-28T14:20:00+07:00"}
```

---

## 7. Ghi chú triển khai

- backend nên subscribe theo `home/#`
- thiết bị publish theo topic định nghĩa ở trên
- nếu dùng Docker cho Mosquitto, có thể thay localhost bằng `host.docker.internal`
- nếu broker có auth, cấu hình username/password trong `application.properties`

---

## 8. Bản ghi trạng thái hiện tại

Hiện tại project đã sử dụng topic wildcard `home/#` và có thể nhận message từ Mosquitto trong test context. Đây là topic contract chuẩn để mở rộng cho các thiết bị tiếp theo.
