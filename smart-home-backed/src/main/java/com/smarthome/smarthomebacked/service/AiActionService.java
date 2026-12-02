package com.smarthome.smarthomebacked.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import com.smarthome.smarthomebacked.service.MqttPublisherService.PublishResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Human-in-the-Loop (HITL) AI Tool Execution Service.
 * AI tool calls are ALWAYS staged as PENDING_CONFIRMATION first and NEVER executed
 * until the user explicitly confirms via POST /api/ai/actions/{actionId}/confirm.
 */
@Service
public class AiActionService {

    private static final Logger log = LoggerFactory.getLogger(AiActionService.class);
    private static final Duration ACTION_TTL = Duration.ofMinutes(5);
    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    private final MqttPublisherService mqttPublisherService;
    private final MqttDeviceService mqttDeviceService;
    private final DeviceCommandTrackerService commandTrackerService;
    private final DeviceScheduleService deviceScheduleService;
    private final SystemConfigService systemConfigService;
    private final ObjectMapper objectMapper;

    private final ConcurrentHashMap<String, PendingAction> pendingActions = new ConcurrentHashMap<>();

    public AiActionService(MqttPublisherService mqttPublisherService,
                           MqttDeviceService mqttDeviceService,
                           DeviceCommandTrackerService commandTrackerService,
                           DeviceScheduleService deviceScheduleService,
                           SystemConfigService systemConfigService,
                           ObjectMapper objectMapper) {
        this.mqttPublisherService = mqttPublisherService;
        this.mqttDeviceService = mqttDeviceService;
        this.commandTrackerService = commandTrackerService;
        this.deviceScheduleService = deviceScheduleService;
        this.systemConfigService = systemConfigService;
        this.objectMapper = objectMapper;
    }

    public List<Map<String, Object>> proposeActions(List<Map<String, Object>> rawActions) {
        pruneExpired();
        if (rawActions == null || rawActions.isEmpty()) {
            return List.of();
        }
        List<Map<String, Object>> staged = new ArrayList<>();
        for (Map<String, Object> raw : rawActions) {
            if (staged.size() >= 3) {
                break; // safety cap: max 3 proposed actions per turn
            }
            PendingAction validated = validateAndBuild(raw);
            if (validated != null) {
                pendingActions.put(validated.actionId, validated);
                staged.add(validated.toMap());
            }
        }
        return staged;
    }

    public Optional<Map<String, Object>> confirmAction(String actionId) {
        pruneExpired();
        PendingAction action = pendingActions.get(actionId);
        if (action == null) {
            return Optional.empty();
        }

        synchronized (action) {
            if (!"PENDING_CONFIRMATION".equals(action.status)) {
                throw new IllegalArgumentException("Hành động này đã được xử lý trước đó (" + action.status + ").");
            }
            if (Instant.now().isAfter(action.expiresAt)) {
                action.status = "EXPIRED";
                throw new IllegalArgumentException("Yêu cầu xác nhận đã hết hạn (quá 5 phút). Vui lòng ra lệnh lại.");
            }

            Map<String, Object> execResult = executeValidatedAction(action);
            action.status = "EXECUTED";
            action.executedAt = Instant.now();

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("status", "executed");
            response.put("actionId", action.actionId);
            response.put("actionType", action.actionType);
            response.put("summary", action.summary);
            response.put("executedAt", action.executedAt.toString());
            response.put("result", execResult);
            return Optional.of(response);
        }
    }

    public Optional<Map<String, Object>> cancelAction(String actionId) {
        PendingAction action = pendingActions.get(actionId);
        if (action == null) {
            return Optional.empty();
        }
        synchronized (action) {
            if ("PENDING_CONFIRMATION".equals(action.status)) {
                action.status = "CANCELLED";
            }
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("status", action.status.toLowerCase(Locale.ROOT));
            response.put("actionId", action.actionId);
            response.put("summary", action.summary);
            response.put("timestamp", Instant.now().toString());
            return Optional.of(response);
        }
    }

    public Optional<Map<String, Object>> getAction(String actionId) {
        PendingAction action = pendingActions.get(actionId);
        return action == null ? Optional.empty() : Optional.of(action.toMap());
    }

    public void clearPending() {
        pendingActions.clear();
    }

    private Map<String, Object> executeValidatedAction(PendingAction action) {
        return switch (action.actionType) {
            case "DEVICE_COMMAND" -> executeDeviceCommand(action);
            case "CREATE_SCHEDULE" -> deviceScheduleService.createSchedule(action.params);
            case "UPDATE_CONFIG" -> {
                SystemConfigDto patch = new SystemConfigDto();
                if (action.params.get("autoCoolingEnabled") instanceof Boolean b) {
                    patch.setAutoCoolingEnabled(b);
                }
                if (action.params.get("autoFanTempThreshold") instanceof Number n) {
                    patch.setAutoFanTempThreshold(n.doubleValue());
                }
                if (action.params.get("targetHumidity") instanceof Number n) {
                    patch.setTargetHumidity(n.intValue());
                }
                SystemConfigDto updated = systemConfigService.updateConfig(patch);
                Map<String, Object> cfgMap = new LinkedHashMap<>();
                cfgMap.put("autoCoolingEnabled", updated.getAutoCoolingEnabled());
                cfgMap.put("autoFanTempThreshold", updated.getAutoFanTempThreshold());
                cfgMap.put("targetHumidity", updated.getTargetHumidity());
                yield cfgMap;
            }
            default -> throw new IllegalArgumentException("Unsupported actionType: " + action.actionType);
        };
    }

    private Map<String, Object> executeDeviceCommand(PendingAction action) {
        String deviceId = String.valueOf(action.params.get("deviceId"));
        String roomId = String.valueOf(action.params.getOrDefault("roomId", "room1"));
        String type = String.valueOf(action.params.get("type"));
        String command = String.valueOf(action.params.get("command"));
        Integer speed = action.params.get("speed") instanceof Number n ? n.intValue() : null;

        String desiredStatus = ("OFF".equals(command) || ("fan".equals(type) && speed != null && speed == 0))
                ? "OFF" : "ON";
        Double value = "fan".equals(type)
                ? ("OFF".equals(desiredStatus) ? 0.0 : (speed != null ? speed.doubleValue() : 1.0))
                : ("light".equals(type) ? ("ON".equals(desiredStatus) ? 1.0 : 0.0) : null);
        String unit = "fan".equals(type) ? "level" : ("light".equals(type) ? "bool" : null);

        String requestId = "ai-" + UUID.randomUUID().toString().substring(0, 10);
        String timestamp = Instant.now().toString();
        String topic = "home/" + roomId + "/" + deviceId + "/command";
        String message = "Trợ lý AI (đã xác nhận): " + action.summary;

        Map<String, Object> mqttPayload = new LinkedHashMap<>();
        mqttPayload.put("requestId", requestId);
        mqttPayload.put("deviceId", deviceId);
        mqttPayload.put("roomId", roomId);
        mqttPayload.put("type", type);
        mqttPayload.put("command", command);
        mqttPayload.put("status", desiredStatus);
        mqttPayload.put("speed", speed);
        mqttPayload.put("value", value);
        mqttPayload.put("unit", unit);
        mqttPayload.put("message", message);
        mqttPayload.put("timestamp", timestamp);
        mqttPayload.put("source", "backend-api");

        String payloadJson;
        try {
            payloadJson = objectMapper.writeValueAsString(mqttPayload);
        } catch (Exception ex) {
            throw new IllegalStateException("Cannot serialize AI command payload", ex);
        }

        String dedupKey = speed != null ? command + ":" + speed : command;
        PublishResult result = mqttPublisherService.publishWithResult(
                topic, payloadJson, deviceId, roomId, dedupKey, requestId
        );

        boolean mqttDelivered = result == PublishResult.PUBLISHED;
        String deliveryState = result == PublishResult.DUPLICATE_SKIPPED
                ? "DUPLICATE_IGNORED"
                : (mqttDelivered ? "PENDING" : "LOCAL_APPLIED");

        if (result != PublishResult.DUPLICATE_SKIPPED) {
            commandTrackerService.recordCommand(
                    requestId, deviceId, roomId, type, command, speed, desiredStatus, deliveryState, mqttDelivered, message
            );
        }

        if (result == PublishResult.BROKER_UNAVAILABLE) {
            DeviceStatusDto dto = new DeviceStatusDto();
            dto.setDeviceId(deviceId);
            dto.setRoomId(roomId);
            dto.setType(type);
            dto.setStatus(desiredStatus);
            dto.setCommand(command);
            dto.setValue(value);
            dto.setUnit(unit);
            dto.setMessage(message);
            dto.setTimestamp(timestamp);
            mqttDeviceService.recordDeviceEvent(dto);
        }

        log.info("Executed user-confirmed AI action {}: {} -> {}", action.actionId, action.summary, deliveryState);

        Map<String, Object> exec = new LinkedHashMap<>();
        exec.put("requestId", requestId);
        exec.put("deviceId", deviceId);
        exec.put("command", command);
        exec.put("speed", speed);
        exec.put("desiredStatus", desiredStatus);
        exec.put("deliveryState", deliveryState);
        exec.put("mqttDelivered", mqttDelivered);
        return exec;
    }

    private PendingAction validateAndBuild(Map<String, Object> raw) {
        if (raw == null) {
            return null;
        }
        String actionType = getString(raw, "actionType", "").toUpperCase(Locale.ROOT);
        if (!StringUtils.hasText(actionType)) {
            actionType = getString(raw, "type", "").toUpperCase(Locale.ROOT);
        }

        Instant now = Instant.now();
        Instant expiresAt = now.plus(ACTION_TTL);
        String actionId = "act-" + UUID.randomUUID().toString().substring(0, 8);

        if ("DEVICE_COMMAND".equals(actionType)) {
            String deviceId = getString(raw, "deviceId", "").toLowerCase(Locale.ROOT);
            if (!Set.of("lamp1", "fan1").contains(deviceId)) {
                return null;
            }
            String deviceType = "lamp1".equals(deviceId) ? "light" : "fan";
            String command = getString(raw, "command", "").toUpperCase(Locale.ROOT);
            if (!Set.of("ON", "OFF", "SET_SPEED").contains(command)) {
                return null;
            }
            Integer speed = parseInteger(raw.get("speed"));
            if ("fan".equals(deviceType)) {
                if ("OFF".equals(command)) {
                    speed = 0;
                } else {
                    if (speed == null) {
                        speed = 1;
                    }
                    if (speed < 0 || speed > 3) {
                        return null;
                    }
                    if (speed == 0) {
                        command = "OFF";
                    }
                }
            } else {
                speed = null;
                if ("SET_SPEED".equals(command)) {
                    command = "ON";
                }
            }

            Map<String, Object> params = new LinkedHashMap<>();
            params.put("deviceId", deviceId);
            params.put("roomId", getString(raw, "roomId", "room1"));
            params.put("type", deviceType);
            params.put("command", command);
            if (speed != null) {
                params.put("speed", speed);
            }

            String summary = buildDeviceSummary(deviceType, command, speed);
            return new PendingAction(actionId, "DEVICE_COMMAND", summary, params, now, expiresAt);
        }

        if ("CREATE_SCHEDULE".equals(actionType)) {
            String deviceId = getString(raw, "deviceId", "").toLowerCase(Locale.ROOT);
            if (!Set.of("lamp1", "fan1").contains(deviceId)) {
                return null;
            }
            String deviceType = "lamp1".equals(deviceId) ? "light" : "fan";
            String command = getString(raw, "command", "ON").toUpperCase(Locale.ROOT);
            if (!Set.of("ON", "OFF", "SET_SPEED").contains(command)) {
                return null;
            }
            Integer speed = parseInteger(raw.get("speed"));
            if ("fan".equals(deviceType)) {
                if ("OFF".equals(command)) {
                    speed = 0;
                } else if (speed == null || speed < 1 || speed > 3) {
                    speed = 1;
                }
            } else {
                speed = null;
            }

            Integer delayMinutes = parseInteger(raw.get("delayMinutes"));
            String timeOfDay = getString(raw, "timeOfDay", null);
            String scheduleType = getString(raw, "scheduleType", delayMinutes != null ? "ONCE" : "DAILY")
                    .toUpperCase(Locale.ROOT);

            Map<String, Object> params = new LinkedHashMap<>();
            params.put("deviceId", deviceId);
            params.put("roomId", getString(raw, "roomId", "room1"));
            params.put("type", deviceType);
            params.put("command", command);
            if (speed != null) {
                params.put("speed", speed);
            }
            params.put("scheduleType", scheduleType);

            String summary;
            if ("ONCE".equals(scheduleType)) {
                if (delayMinutes == null || delayMinutes < 1 || delayMinutes > 1440) {
                    return null;
                }
                params.put("delayMinutes", delayMinutes);
                summary = "Hẹn " + buildDeviceSummary(deviceType, command, speed).toLowerCase(Locale.ROOT)
                        + " sau " + delayMinutes + " phút";
            } else if ("DAILY".equals(scheduleType)) {
                if (!StringUtils.hasText(timeOfDay)) {
                    return null;
                }
                try {
                    timeOfDay = LocalTime.parse(timeOfDay.trim(), HH_MM).format(HH_MM);
                } catch (Exception ex) {
                    return null;
                }
                params.put("timeOfDay", timeOfDay);
                summary = "Hẹn " + buildDeviceSummary(deviceType, command, speed).toLowerCase(Locale.ROOT)
                        + " hàng ngày lúc " + timeOfDay;
            } else {
                return null;
            }

            return new PendingAction(actionId, "CREATE_SCHEDULE", summary, params, now, expiresAt);
        }

        if ("UPDATE_CONFIG".equals(actionType)) {
            Map<String, Object> params = new LinkedHashMap<>();
            List<String> parts = new ArrayList<>();

            if (raw.containsKey("autoCoolingEnabled") && raw.get("autoCoolingEnabled") != null) {
                boolean enabled = Boolean.parseBoolean(raw.get("autoCoolingEnabled").toString());
                params.put("autoCoolingEnabled", enabled);
                parts.add(enabled ? "Bật làm mát tự động" : "Tắt làm mát tự động");
            }
            Double fanTemp = parseDouble(raw.get("autoFanTempThreshold"));
            if (fanTemp != null && fanTemp >= 18.0 && fanTemp <= 40.0) {
                params.put("autoFanTempThreshold", fanTemp);
                parts.add(String.format(Locale.ROOT, "ngưỡng bật quạt %.1f°C", fanTemp));
            }
            Integer targetHum = parseInteger(raw.get("targetHumidity"));
            if (targetHum != null && targetHum >= 30 && targetHum <= 80) {
                params.put("targetHumidity", targetHum);
                parts.add("độ ẩm mục tiêu " + targetHum + "%");
            }
            if (params.isEmpty()) {
                return null;
            }
            String summary = String.join(" · ", parts);
            return new PendingAction(actionId, "UPDATE_CONFIG", summary, params, now, expiresAt);
        }

        return null;
    }

    private String buildDeviceSummary(String deviceType, String command, Integer speed) {
        if ("light".equals(deviceType)) {
            return "OFF".equals(command) ? "Tắt đèn phòng khách" : "Bật đèn phòng khách";
        }
        if ("OFF".equals(command) || (speed != null && speed == 0)) {
            return "Tắt quạt gió";
        }
        int activeSpeed = (speed != null && speed >= 1 && speed <= 3) ? speed : 1;
        return "Bật quạt gió · Mức " + activeSpeed;
    }

    private void pruneExpired() {
        Instant now = Instant.now();
        pendingActions.entrySet().removeIf(entry ->
                entry.getValue().expiresAt.plus(Duration.ofMinutes(10)).isBefore(now));
    }

    private String getString(Map<String, Object> map, String key, String defaultVal) {
        Object val = map.get(key);
        if (val == null) {
            return defaultVal;
        }
        String text = val.toString().trim();
        return text.isEmpty() ? defaultVal : text;
    }

    private Integer parseInteger(Object raw) {
        if (raw == null) {
            return null;
        }
        if (raw instanceof Number n) {
            return n.intValue();
        }
        try {
            return Integer.parseInt(raw.toString().trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private Double parseDouble(Object raw) {
        if (raw == null) {
            return null;
        }
        if (raw instanceof Number n) {
            return n.doubleValue();
        }
        try {
            return Double.parseDouble(raw.toString().trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static final class PendingAction {
        final String actionId;
        final String actionType;
        final String summary;
        final Map<String, Object> params;
        final Instant createdAt;
        final Instant expiresAt;
        String status = "PENDING_CONFIRMATION";
        Instant executedAt;

        PendingAction(String actionId,
                      String actionType,
                      String summary,
                      Map<String, Object> params,
                      Instant createdAt,
                      Instant expiresAt) {
            this.actionId = actionId;
            this.actionType = actionType;
            this.summary = summary;
            this.params = params;
            this.createdAt = createdAt;
            this.expiresAt = expiresAt;
        }

        Map<String, Object> toMap() {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("actionId", actionId);
            map.put("actionType", actionType);
            map.put("summary", summary);
            map.put("params", params);
            map.put("status", status);
            map.put("createdAt", createdAt.toString());
            map.put("expiresAt", expiresAt.toString());
            if (executedAt != null) {
                map.put("executedAt", executedAt.toString());
            }
            return map;
        }
    }
}
