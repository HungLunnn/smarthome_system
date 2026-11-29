package com.smarthome.smarthomebacked.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.entity.DeviceStatusEntity;
import com.smarthome.smarthomebacked.repository.DeviceStatusRepository;
import jakarta.annotation.PostConstruct;
import jakarta.transaction.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class MqttDeviceService {

    private static final Logger log = LoggerFactory.getLogger(MqttDeviceService.class);

    private final Map<String, DeviceStatusDto> latestStatuses = new ConcurrentHashMap<>();
    private final DeviceStatusRepository deviceStatusRepository;
    private final FirebaseRtdbService firebaseRtdbService;
    private final ObjectMapper objectMapper;
    private final MqttPayloadValidator payloadValidator;
    private final DeviceAvailabilityService availabilityService;
    private final IntegrationMetricsService metricsService;
    private final DeviceCommandTrackerService commandTrackerService;
    private final AlertService alertService;
    private final RealtimeEventService realtimeEventService;
    private final ApplicationEventPublisher eventPublisher;

    public MqttDeviceService(DeviceStatusRepository deviceStatusRepository,
                             FirebaseRtdbService firebaseRtdbService,
                             ObjectMapper objectMapper,
                             MqttPayloadValidator payloadValidator,
                             DeviceAvailabilityService availabilityService,
                             IntegrationMetricsService metricsService,
                             DeviceCommandTrackerService commandTrackerService,
                             AlertService alertService,
                             RealtimeEventService realtimeEventService,
                             ApplicationEventPublisher eventPublisher) {
        this.deviceStatusRepository = deviceStatusRepository;
        this.firebaseRtdbService = firebaseRtdbService;
        this.objectMapper = objectMapper;
        this.payloadValidator = payloadValidator;
        this.availabilityService = availabilityService;
        this.metricsService = metricsService;
        this.commandTrackerService = commandTrackerService;
        this.alertService = alertService;
        this.realtimeEventService = realtimeEventService;
        this.eventPublisher = eventPublisher;
    }

    @PostConstruct
    public void initLatestStatuses() {
        refreshLatestStatusesFromDatabase();
    }

    public void handleIncomingMessage(String topic, Object payload) {
        if (payload == null) {
            return;
        }

        String rawPayload = payload.toString().trim();
        if (!StringUtils.hasText(rawPayload)) {
            return;
        }

        metricsService.recordMqttReceived();

        if (StringUtils.hasText(topic) && topic.endsWith("/availability")) {
            handleAvailabilityMessage(topic, rawPayload);
            return;
        }

        try {
            JsonNode root = objectMapper.readTree(rawPayload);
            if (!root.isObject()) {
                metricsService.recordMqttPayloadRejected("Non-object JSON payload on topic " + topic);
                log.warn("Rejected non-object MQTT payload on topic {}: {}", topic, rawPayload);
                return;
            }

            String source = getText(root, "source");
            if (StringUtils.hasText(topic) && topic.endsWith("/command") && "backend-api".equalsIgnoreCase(source)) {
                log.debug("Ignoring self-echoed backend-api command on topic {}", topic);
                return;
            }

            DeviceStatusDto dto = parseJsonNode(root, topic);
            MqttPayloadValidator.ValidationResult validation = payloadValidator.validate(dto, topic);
            if (!validation.valid()) {
                metricsService.recordMqttPayloadRejected(validation.errorMessage());
                log.warn("Rejected invalid MQTT payload on topic {}: {} | raw={}",
                        topic, validation.errorMessage(), rawPayload);
                return;
            }

            recordDeviceEvent(dto);
            availabilityService.markSeenOnline(dto.getDeviceId(), dto.getRoomId(), dto.getTimestamp());

            if (StringUtils.hasText(topic) && topic.endsWith("/status")) {
                commandTrackerService.acknowledgeFromHardwareStatus(dto);
            } else if (StringUtils.hasText(topic) && topic.endsWith("/alert")) {
                alertService.createAlert(
                        dto.getDeviceId(),
                        dto.getRoomId(),
                        dto.getType(),
                        StringUtils.hasText(dto.getLevel()) ? dto.getLevel() : "HIGH",
                        dto.getMessage(),
                        dto.getValue(),
                        false
                );
            }

            log.info("Processed MQTT message from topic {}: deviceId={}, type={}, status={}, value={}",
                    topic, dto.getDeviceId(), dto.getType(), dto.getStatus(), dto.getValue());
        } catch (Exception ex) {
            metricsService.recordMqttPayloadRejected("Malformed JSON on topic " + topic + ": " + ex.getMessage());
            log.warn("Rejected unparseable MQTT payload for topic {}. Raw payload: {}", topic, rawPayload);
        }
    }

    private void handleAvailabilityMessage(String topic, String rawPayload) {
        String deviceId = resolveDeviceId(null, topic);
        String roomId = resolveRoomId(null, topic);
        String state = rawPayload;
        String timestamp = Instant.now().toString();
        String message = null;

        if (rawPayload.startsWith("{")) {
            try {
                JsonNode root = objectMapper.readTree(rawPayload);
                deviceId = resolveDeviceId(getText(root, "deviceId"), topic);
                roomId = resolveRoomId(getText(root, "roomId"), topic);
                String parsedState = getText(root, "status");
                if (!StringUtils.hasText(parsedState)) {
                    parsedState = getText(root, "state");
                }
                if (StringUtils.hasText(parsedState)) {
                    state = parsedState;
                }
                String parsedTs = getText(root, "timestamp");
                if (StringUtils.hasText(parsedTs)) {
                    timestamp = parsedTs;
                }
                message = getText(root, "message");
            } catch (Exception ex) {
                metricsService.recordMqttPayloadRejected("Malformed availability JSON on topic " + topic);
                log.warn("Malformed availability JSON on topic {}: {}", topic, rawPayload);
                return;
            }
        }

        if ("unknown-device".equals(deviceId)) {
            metricsService.recordMqttPayloadRejected("Availability message missing deviceId on topic " + topic);
            log.warn("Rejected availability message missing deviceId on topic {}", topic);
            return;
        }

        availabilityService.updateAvailability(deviceId, roomId, state, timestamp, message);
    }

    public DeviceStatusDto recordDeviceEvent(DeviceStatusDto dto) {
        if (!StringUtils.hasText(dto.getDeviceId())) {
            dto.setDeviceId("unknown-device");
        }
        if (!StringUtils.hasText(dto.getRoomId())) {
            dto.setRoomId("room1");
        }
        if (!StringUtils.hasText(dto.getType())) {
            dto.setType(inferType(dto.getDeviceId()));
        }
        Instant normalizedTime = DeviceStatusEntity.parseInstantOrNow(dto.getTimestamp());
        dto.setTimestamp(normalizedTime.toString());

        saveToDatabase(dto, normalizedTime);

        String lowerType = dto.getType().toLowerCase(Locale.ROOT);
        if ("temperature".equals(lowerType) || "humidity".equals(lowerType)) {
            eventPublisher.publishEvent(new AutomationService.TelemetryRecordedEvent(dto));
        }

        return dto;
    }

    @Transactional
    public void clearAllHistory() {
        deviceStatusRepository.deleteAll();
        latestStatuses.clear();
        firebaseRtdbService.clearHistory(null);
    }

    @Transactional
    public void clearDeviceHistory(String deviceId) {
        deviceStatusRepository.deleteByDeviceId(deviceId);
        latestStatuses.remove(deviceId);
        firebaseRtdbService.clearHistory(deviceId);
    }

    private void saveToDatabase(DeviceStatusDto dto, Instant createdAt) {
        DeviceStatusEntity entity = new DeviceStatusEntity();
        entity.setDeviceId(dto.getDeviceId());
        entity.setRoomId(dto.getRoomId());
        entity.setType(dto.getType());
        entity.setStatus(dto.getStatus());
        entity.setCommand(dto.getCommand());
        entity.setValue(dto.getValue());
        entity.setUnit(dto.getUnit());
        entity.setLevel(dto.getLevel());
        entity.setMessage(dto.getMessage());
        entity.setTimestamp(createdAt.toString());
        entity.setCreatedAt(createdAt);

        deviceStatusRepository.save(entity);
        firebaseRtdbService.saveStatus(dto);
        latestStatuses.put(dto.getDeviceId(), dto);
        realtimeEventService.publish("device_status", dto);
    }

    private void refreshLatestStatusesFromDatabase() {
        // Efficient grouped query (B-2): avoids full table scan!
        List<DeviceStatusEntity> entities = deviceStatusRepository.findLatestPerDevice();
        Map<String, DeviceStatusDto> refreshed = new LinkedHashMap<>();
        for (DeviceStatusEntity entity : entities) {
            refreshed.putIfAbsent(entity.getDeviceId(), toDto(entity));
        }
        latestStatuses.clear();
        latestStatuses.putAll(refreshed);
    }

    public DeviceStatusDto toDto(DeviceStatusEntity entity) {
        DeviceStatusDto dto = new DeviceStatusDto();
        dto.setDeviceId(entity.getDeviceId());
        dto.setRoomId(entity.getRoomId());
        dto.setType(entity.getType());
        dto.setStatus(entity.getStatus());
        dto.setCommand(entity.getCommand());
        dto.setValue(entity.getValue());
        dto.setUnit(entity.getUnit());
        dto.setLevel(entity.getLevel());
        dto.setMessage(entity.getMessage());
        dto.setTimestamp(entity.getTimestamp());
        return dto;
    }

    private DeviceStatusDto parseJsonNode(JsonNode root, String topic) {
        DeviceStatusDto dto = new DeviceStatusDto();
        String deviceId = resolveDeviceId(getText(root, "deviceId"), topic);
        String roomId = resolveRoomId(getText(root, "roomId"), topic);
        String type = getText(root, "type");
        if (!StringUtils.hasText(type)) {
            type = inferType(deviceId);
        }

        String status = getText(root, "status");
        String command = getText(root, "command");
        Double value = getDouble(root, "value");
        Double speed = getDouble(root, "speed");
        if (value == null && speed != null) {
            value = speed;
        }

        if (!StringUtils.hasText(status) && StringUtils.hasText(command)) {
            String normalizedCmd = command.trim().toUpperCase(Locale.ROOT);
            if ("OFF".equals(normalizedCmd) || (value != null && value == 0.0 && "fan".equalsIgnoreCase(type))) {
                status = "OFF";
            } else if ("ON".equals(normalizedCmd) || normalizedCmd.startsWith("SET") || normalizedCmd.startsWith("SPEED")) {
                status = "ON";
            }
        }

        if (!StringUtils.hasText(status) && ("temperature".equalsIgnoreCase(type) || "humidity".equalsIgnoreCase(type)) && value != null) {
            status = "ACTIVE";
        }

        dto.setDeviceId(deviceId);
        dto.setRoomId(roomId);
        dto.setType(type);
        dto.setStatus(status);
        dto.setCommand(command);
        dto.setValue(value);
        dto.setUnit(getText(root, "unit"));
        dto.setLevel(getText(root, "level"));
        dto.setMessage(getText(root, "message"));
        String ts = getText(root, "timestamp");
        dto.setTimestamp(StringUtils.hasText(ts) ? ts : Instant.now().toString());
        return dto;
    }

    private String getText(JsonNode node, String field) {
        JsonNode child = node.get(field);
        if (child == null || child.isNull()) {
            return null;
        }
        String text = child.asText();
        return StringUtils.hasText(text) ? text : null;
    }

    private Double getDouble(JsonNode node, String field) {
        JsonNode child = node.get(field);
        if (child == null || child.isNull()) {
            return null;
        }
        if (child.isNumber()) {
            return child.asDouble();
        }
        if (child.isTextual()) {
            try {
                return Double.parseDouble(child.asText().trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    public static String inferType(String deviceId) {
        if (!StringUtils.hasText(deviceId)) {
            return "unknown";
        }
        String lower = deviceId.toLowerCase(Locale.ROOT);
        if (lower.contains("lamp") || lower.contains("light") || lower.contains("den")) {
            return "light";
        }
        if (lower.contains("fan") || lower.contains("quat")) {
            return "fan";
        }
        if (lower.contains("temp")) {
            return "temperature";
        }
        if (lower.contains("hum")) {
            return "humidity";
        }
        if (lower.contains("smoke") || lower.contains("gas")) {
            return "smoke";
        }
        if (lower.contains("door")) {
            return "door";
        }
        return "device";
    }

    public Map<String, DeviceStatusDto> getLatestStatuses() {
        refreshLatestStatusesFromDatabase();
        return new LinkedHashMap<>(latestStatuses);
    }

    public Optional<DeviceStatusDto> getLatestStatus(String deviceId) {
        Optional<DeviceStatusEntity> persisted = deviceStatusRepository
                .findTopByDeviceIdOrderByIdDesc(deviceId);
        if (persisted.isPresent()) {
            DeviceStatusDto dto = toDto(persisted.get());
            latestStatuses.put(deviceId, dto);
            return Optional.of(dto);
        }
        return Optional.ofNullable(latestStatuses.get(deviceId));
    }

    private String resolveDeviceId(String deviceId, String topic) {
        if (StringUtils.hasText(deviceId)) {
            return deviceId;
        }

        if (StringUtils.hasText(topic)) {
            String[] segments = topic.split("/");
            if (segments.length >= 3) {
                return segments[segments.length - 2];
            }
        }

        return "unknown-device";
    }

    private String resolveRoomId(String roomId, String topic) {
        if (StringUtils.hasText(roomId)) {
            return roomId;
        }

        if (StringUtils.hasText(topic)) {
            String[] segments = topic.split("/");
            if (segments.length >= 3) {
                return segments[1];
            }
        }

        return "unknown-room";
    }
}
