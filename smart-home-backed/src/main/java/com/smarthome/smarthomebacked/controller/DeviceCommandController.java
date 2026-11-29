package com.smarthome.smarthomebacked.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.entity.DeviceCommandEntity;
import com.smarthome.smarthomebacked.service.DeviceCommandTrackerService;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import com.smarthome.smarthomebacked.service.MqttPublisherService;
import com.smarthome.smarthomebacked.service.MqttPublisherService.PublishResult;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class DeviceCommandController {

    private final MqttPublisherService mqttPublisherService;
    private final MqttDeviceService mqttDeviceService;
    private final DeviceCommandTrackerService commandTrackerService;
    private final ObjectMapper objectMapper;

    public DeviceCommandController(MqttPublisherService mqttPublisherService,
                                   MqttDeviceService mqttDeviceService,
                                   DeviceCommandTrackerService commandTrackerService,
                                   ObjectMapper objectMapper) {
        this.mqttPublisherService = mqttPublisherService;
        this.mqttDeviceService = mqttDeviceService;
        this.commandTrackerService = commandTrackerService;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/commands/{requestId}")
    public ResponseEntity<Map<String, Object>> getCommandStatus(@PathVariable String requestId) {
        return commandTrackerService.getCommandStatus(requestId)
                .map(cmd -> ResponseEntity.ok(commandTrackerService.toMap(cmd)))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/commands/recent")
    public List<Map<String, Object>> getRecentCommands(@RequestParam(defaultValue = "30") int limit) {
        return commandTrackerService.getRecentCommands(limit);
    }

    @PostMapping("/devices/{deviceId}/command")
    public Map<String, Object> sendCommand(
            @PathVariable String deviceId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyHeader,
            @RequestBody(required = false) Map<String, Object> request
    ) {
        if (!StringUtils.hasText(deviceId)) {
            throw new IllegalArgumentException("deviceId is required");
        }
        Map<String, Object> body = request != null ? request : Map.of();

        String roomId = getString(body, "roomId", "room1");
        String command = getString(body, "command", "ON").toUpperCase(Locale.ROOT);
        String type = getString(body, "type", MqttDeviceService.inferType(deviceId)).toLowerCase(Locale.ROOT);
        Integer speed = parseSpeed(body.get("speed"));

        if ("fan".equals(type)) {
            if ("OFF".equals(command)) {
                speed = 0;
            } else if (speed != null) {
                if (speed < 0 || speed > 3) {
                    throw new IllegalArgumentException("Fan speed must be between 0 and 3");
                }
                if (speed == 0) {
                    command = "OFF";
                }
            } else if ("ON".equals(command)) {
                speed = 1;
            }
        }

        String desiredStatus = resolveStatus(command, type, speed);
        String timestamp = Instant.now().toString();
        String topic = "home/" + roomId + "/" + deviceId + "/command";

        Double value = resolveValue(type, desiredStatus, speed);
        String unit = "fan".equals(type) ? "level" : ("light".equals(type) ? "bool" : null);
        String customMessage = getString(body, "message", null);
        String actionMessage = StringUtils.hasText(customMessage)
                ? customMessage
                : buildVietnameseActionMessage(type, command, desiredStatus, speed, deviceId);

        String idempotencyKey = StringUtils.hasText(idempotencyHeader)
                ? idempotencyHeader.trim()
                : getString(body, "requestId", null);
        String requestId = StringUtils.hasText(idempotencyKey)
                ? idempotencyKey
                : "cmd-" + UUID.randomUUID().toString().substring(0, 12);

        Map<String, Object> mqttPayloadMap = new LinkedHashMap<>();
        mqttPayloadMap.put("requestId", requestId);
        mqttPayloadMap.put("deviceId", deviceId);
        mqttPayloadMap.put("roomId", roomId);
        mqttPayloadMap.put("type", type);
        mqttPayloadMap.put("command", command);
        mqttPayloadMap.put("status", desiredStatus);
        mqttPayloadMap.put("speed", speed);
        mqttPayloadMap.put("value", value);
        mqttPayloadMap.put("unit", unit);
        mqttPayloadMap.put("message", actionMessage);
        mqttPayloadMap.put("timestamp", timestamp);
        mqttPayloadMap.put("source", "backend-api");

        String payload;
        try {
            payload = objectMapper.writeValueAsString(mqttPayloadMap);
        } catch (Exception ex) {
            throw new IllegalStateException("Cannot serialize command payload", ex);
        }

        String dedupCommandKey = speed != null ? command + ":" + speed : command;
        PublishResult publishResult = mqttPublisherService.publishWithResult(
                topic, payload, deviceId, roomId, dedupCommandKey, idempotencyKey
        );

        String finalCommand = command;
        String deliveryState;
        DeviceStatusDto deviceDto;

        if (publishResult == PublishResult.DUPLICATE_SKIPPED) {
            deliveryState = "DUPLICATE_IGNORED";
            deviceDto = mqttDeviceService.getLatestStatus(deviceId).orElseGet(() ->
                    buildStatusDto(deviceId, roomId, type, desiredStatus, finalCommand, value, unit, actionMessage, timestamp));
        } else if (publishResult == PublishResult.PUBLISHED) {
            // Real hardware mode (B-1): mark PENDING and wait for ESP32 status ACK before mutating reported device state!
            deliveryState = "PENDING";
            commandTrackerService.recordCommand(
                    requestId, deviceId, roomId, type, finalCommand, speed, desiredStatus, deliveryState, true, actionMessage
            );
            deviceDto = mqttDeviceService.getLatestStatus(deviceId).orElseGet(() ->
                    buildStatusDto(deviceId, roomId, type, "PENDING", finalCommand, value, unit, actionMessage, timestamp));
        } else {
            // Broker offline fallback mode: record command + local state immediately with explicit LOCAL_APPLIED marker
            deliveryState = "LOCAL_APPLIED";
            commandTrackerService.recordCommand(
                    requestId, deviceId, roomId, type, finalCommand, speed, desiredStatus, deliveryState, false, actionMessage
            );
            deviceDto = buildStatusDto(deviceId, roomId, type, desiredStatus, finalCommand, value, unit, actionMessage, timestamp);
            mqttDeviceService.recordDeviceEvent(deviceDto);
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("status", publishResult == PublishResult.DUPLICATE_SKIPPED ? "duplicate_ignored" : "sent");
        response.put("requestId", requestId);
        response.put("deliveryState", deliveryState);
        response.put("deviceId", deviceId);
        response.put("roomId", roomId);
        response.put("type", type);
        response.put("command", finalCommand);
        response.put("speed", speed);
        response.put("desiredStatus", desiredStatus);
        response.put("topic", topic);
        response.put("mqttDelivered", publishResult == PublishResult.PUBLISHED);
        response.put("deduplicated", publishResult == PublishResult.DUPLICATE_SKIPPED);
        if (publishResult == PublishResult.BROKER_UNAVAILABLE) {
            response.put("warning", "MQTT broker unavailable; state saved locally");
        }
        response.put("device", deviceDto);
        return response;
    }

    private DeviceStatusDto buildStatusDto(String deviceId, String roomId, String type, String status,
                                           String command, Double value, String unit, String message, String timestamp) {
        DeviceStatusDto dto = new DeviceStatusDto();
        dto.setDeviceId(deviceId);
        dto.setRoomId(roomId);
        dto.setType(type);
        dto.setStatus(status);
        dto.setCommand(command);
        dto.setValue(value);
        dto.setUnit(unit);
        dto.setMessage(message);
        dto.setTimestamp(timestamp);
        return dto;
    }

    private String resolveStatus(String command, String type, Integer speed) {
        if ("OFF".equals(command)) {
            return "OFF";
        }
        if ("fan".equals(type) && speed != null && speed == 0) {
            return "OFF";
        }
        return "ON";
    }

    private Double resolveValue(String type, String status, Integer speed) {
        if ("fan".equals(type)) {
            if ("OFF".equals(status)) {
                return 0.0;
            }
            return speed != null ? speed.doubleValue() : 1.0;
        }
        if ("light".equals(type)) {
            return "ON".equals(status) ? 1.0 : 0.0;
        }
        return speed != null ? speed.doubleValue() : null;
    }

    private String buildVietnameseActionMessage(String type, String command, String status, Integer speed, String deviceId) {
        if ("light".equals(type)) {
            return "ON".equals(status) ? "Bật đèn" : "Tắt đèn";
        }
        if ("fan".equals(type)) {
            if ("OFF".equals(status)) {
                return "Tắt quạt";
            }
            int activeSpeed = speed != null && speed > 0 ? speed : 1;
            if ("SET_SPEED".equals(command)) {
                return "Đổi tốc độ quạt • Mức " + activeSpeed;
            }
            return "Bật quạt • Mức " + activeSpeed;
        }
        return deviceId + " • " + command;
    }

    private String getString(Map<String, Object> body, String key, String defaultValue) {
        Object val = body.get(key);
        if (val == null) {
            return defaultValue;
        }
        String text = val.toString().trim();
        return text.isEmpty() ? defaultValue : text;
    }

    private Integer parseSpeed(Object rawSpeed) {
        if (rawSpeed == null) {
            return null;
        }
        if (rawSpeed instanceof Number number) {
            return number.intValue();
        }
        String text = rawSpeed.toString().trim();
        if (text.isEmpty()) {
            return null;
        }
        try {
            return Integer.parseInt(text);
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid speed value: " + text);
        }
    }
}
