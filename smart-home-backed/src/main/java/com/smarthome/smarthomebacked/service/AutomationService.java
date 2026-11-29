package com.smarthome.smarthomebacked.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import com.smarthome.smarthomebacked.service.MqttPublisherService.PublishResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Executes threshold alerts and automatic cooling rules with hysteresis when sensor telemetry arrives (B-6).
 */
@Service
public class AutomationService {

    public record TelemetryRecordedEvent(DeviceStatusDto dto) {}

    private static final Logger log = LoggerFactory.getLogger(AutomationService.class);
    private static final double HYSTERESIS_C = 1.0;

    private final SystemConfigService systemConfigService;
    private final MqttDeviceService mqttDeviceService;
    private final MqttPublisherService mqttPublisherService;
    private final DeviceCommandTrackerService commandTrackerService;
    private final AlertService alertService;
    private final ObjectMapper objectMapper;

    public AutomationService(SystemConfigService systemConfigService,
                             MqttDeviceService mqttDeviceService,
                             MqttPublisherService mqttPublisherService,
                             DeviceCommandTrackerService commandTrackerService,
                             AlertService alertService,
                             ObjectMapper objectMapper) {
        this.systemConfigService = systemConfigService;
        this.mqttDeviceService = mqttDeviceService;
        this.mqttPublisherService = mqttPublisherService;
        this.commandTrackerService = commandTrackerService;
        this.alertService = alertService;
        this.objectMapper = objectMapper;
    }

    @EventListener
    public void onTelemetryRecorded(TelemetryRecordedEvent event) {
        DeviceStatusDto dto = event.dto();
        if (dto == null || dto.getValue() == null || dto.getType() == null) {
            return;
        }

        String type = dto.getType().toLowerCase(Locale.ROOT);
        SystemConfigDto config = systemConfigService.getConfig();
        String roomId = dto.getRoomId() != null ? dto.getRoomId() : "room1";

        if ("temperature".equals(type)) {
            handleTemperatureRules(dto.getDeviceId(), roomId, dto.getValue(), config);
        } else if ("humidity".equals(type)) {
            handleHumidityRules(dto.getDeviceId(), roomId, dto.getValue(), config);
        }
    }

    private void handleTemperatureRules(String sensorDeviceId, String roomId, double temperature, SystemConfigDto config) {
        Double highAlertThreshold = config.getAlertHighTempThreshold();
        if (highAlertThreshold != null && temperature >= highAlertThreshold) {
            String msg = String.format(Locale.ROOT,
                    "Cảnh báo nhiệt độ cao: %.1f°C (ngưỡng %.1f°C)", temperature, highAlertThreshold);
            alertService.createAlert(sensorDeviceId, roomId, "temperature", "HIGH", msg, temperature, true);
        }

        if (!Boolean.TRUE.equals(config.getAutoCoolingEnabled()) || config.getAutoFanTempThreshold() == null) {
            return;
        }

        double threshold = config.getAutoFanTempThreshold();
        Optional<DeviceStatusDto> fanLatest = mqttDeviceService.getLatestStatus("fan1");
        boolean fanIsOn = fanLatest.isPresent() && "ON".equalsIgnoreCase(fanLatest.get().getStatus());

        if (temperature >= threshold && !fanIsOn) {
            int targetSpeed = temperature >= threshold + 2.0 ? 3 : 2;
            String msg = String.format(Locale.ROOT,
                    "Tự động bật quạt mức %d do nhiệt độ %.1f°C (ngưỡng %.1f°C)",
                    targetSpeed, temperature, threshold);
            triggerFanAutomation(roomId, "SET_SPEED", targetSpeed, "ON", msg);
        } else if (temperature <= (threshold - HYSTERESIS_C) && fanIsOn) {
            String msg = String.format(Locale.ROOT,
                    "Tự động tắt quạt do nhiệt độ đã hạ còn %.1f°C", temperature);
            triggerFanAutomation(roomId, "OFF", 0, "OFF", msg);
        }
    }

    private void handleHumidityRules(String sensorDeviceId, String roomId, double humidity, SystemConfigDto config) {
        Integer highHumidityThreshold = config.getAlertHighHumidityThreshold();
        if (highHumidityThreshold != null && humidity >= highHumidityThreshold) {
            String msg = String.format(Locale.ROOT,
                    "Cảnh báo độ ẩm cao: %.0f%% (ngưỡng %d%%)", humidity, highHumidityThreshold);
            alertService.createAlert(sensorDeviceId, roomId, "humidity", "WARNING", msg, humidity, true);
        }
    }

    private void triggerFanAutomation(String roomId, String command, int speed, String status, String message) {
        String requestId = "auto-" + UUID.randomUUID().toString().substring(0, 8);
        String timestamp = Instant.now().toString();
        String topic = "home/" + roomId + "/fan1/command";

        Map<String, Object> mqttPayload = new LinkedHashMap<>();
        mqttPayload.put("requestId", requestId);
        mqttPayload.put("deviceId", "fan1");
        mqttPayload.put("roomId", roomId);
        mqttPayload.put("type", "fan");
        mqttPayload.put("command", command);
        mqttPayload.put("status", status);
        mqttPayload.put("speed", speed);
        mqttPayload.put("value", (double) speed);
        mqttPayload.put("unit", "level");
        mqttPayload.put("message", message);
        mqttPayload.put("timestamp", timestamp);
        mqttPayload.put("source", "backend-api");

        try {
            String payloadJson = objectMapper.writeValueAsString(mqttPayload);
            String dedupKey = command + ":" + speed;
            PublishResult result = mqttPublisherService.publishWithResult(topic, payloadJson, "fan1", roomId, dedupKey, requestId);
            if (result == PublishResult.DUPLICATE_SKIPPED) {
                return;
            }

            boolean mqttDelivered = result == PublishResult.PUBLISHED;
            String deliveryState = mqttDelivered ? "PENDING" : "LOCAL_APPLIED";
            commandTrackerService.recordCommand(
                    requestId, "fan1", roomId, "fan", command, speed, status, deliveryState, mqttDelivered, message
            );

            if (!mqttDelivered) {
                DeviceStatusDto dto = new DeviceStatusDto();
                dto.setDeviceId("fan1");
                dto.setRoomId(roomId);
                dto.setType("fan");
                dto.setStatus(status);
                dto.setCommand(command);
                dto.setValue((double) speed);
                dto.setUnit("level");
                dto.setMessage(message);
                dto.setTimestamp(timestamp);
                mqttDeviceService.recordDeviceEvent(dto);
            }
            log.info("Auto-cooling executed: {}", message);
        } catch (Exception ex) {
            log.warn("Failed to execute auto-cooling command: {}", ex.getMessage());
        }
    }
}
