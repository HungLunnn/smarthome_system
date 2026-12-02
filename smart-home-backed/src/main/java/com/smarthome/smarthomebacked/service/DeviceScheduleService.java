package com.smarthome.smarthomebacked.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.entity.DeviceScheduleEntity;
import com.smarthome.smarthomebacked.repository.DeviceScheduleRepository;
import com.smarthome.smarthomebacked.service.MqttPublisherService.PublishResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Manages and executes scheduled device actions (DAILY clock schedules & ONCE countdown timers) (B-12).
 */
@Service
public class DeviceScheduleService {

    private static final Logger log = LoggerFactory.getLogger(DeviceScheduleService.class);
    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");
    private static final Map<String, DayOfWeek> DAY_ALIASES = Map.of(
            "MON", DayOfWeek.MONDAY,
            "TUE", DayOfWeek.TUESDAY,
            "WED", DayOfWeek.WEDNESDAY,
            "THU", DayOfWeek.THURSDAY,
            "FRI", DayOfWeek.FRIDAY,
            "SAT", DayOfWeek.SATURDAY,
            "SUN", DayOfWeek.SUNDAY
    );

    private final DeviceScheduleRepository scheduleRepository;
    private final MqttPublisherService mqttPublisherService;
    private final MqttDeviceService mqttDeviceService;
    private final DeviceCommandTrackerService commandTrackerService;
    private final RealtimeEventService realtimeEventService;
    private final ObjectMapper objectMapper;
    private final ZoneId scheduleZoneId;

    public DeviceScheduleService(DeviceScheduleRepository scheduleRepository,
                                 MqttPublisherService mqttPublisherService,
                                 MqttDeviceService mqttDeviceService,
                                 DeviceCommandTrackerService commandTrackerService,
                                 RealtimeEventService realtimeEventService,
                                 ObjectMapper objectMapper,
                                 @Value("${app.schedule.timezone:Asia/Ho_Chi_Minh}") String timezone) {
        this.scheduleRepository = scheduleRepository;
        this.mqttPublisherService = mqttPublisherService;
        this.mqttDeviceService = mqttDeviceService;
        this.commandTrackerService = commandTrackerService;
        this.realtimeEventService = realtimeEventService;
        this.objectMapper = objectMapper;
        this.scheduleZoneId = resolveZoneId(timezone);
    }

    public List<Map<String, Object>> listSchedules() {
        return scheduleRepository.findAllByOrderByCreatedAtDescIdDesc()
                .stream()
                .map(this::toMap)
                .toList();
    }

    public Map<String, Object> createSchedule(Map<String, Object> body) {
        if (body == null) {
            throw new IllegalArgumentException("Schedule payload is required");
        }

        String deviceId = getString(body, "deviceId", null);
        if (!StringUtils.hasText(deviceId)) {
            throw new IllegalArgumentException("deviceId is required");
        }
        String roomId = getString(body, "roomId", "room1");
        String type = getString(body, "type", MqttDeviceService.inferType(deviceId)).toLowerCase(Locale.ROOT);
        String command = getString(body, "command", "ON").toUpperCase(Locale.ROOT);
        if (!Set.of("ON", "OFF", "SET_SPEED").contains(command)) {
            throw new IllegalArgumentException("command must be ON, OFF, or SET_SPEED");
        }

        Integer speed = parseInteger(body.get("speed"), "speed");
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
            } else if ("ON".equals(command) || "SET_SPEED".equals(command)) {
                speed = 1;
            }
        } else {
            speed = null;
        }

        Integer delayMinutes = parseInteger(body.get("delayMinutes"), "delayMinutes");
        String executeAtRaw = getString(body, "executeAt", null);
        String timeOfDayRaw = getString(body, "timeOfDay", null);
        String scheduleType = getString(body, "scheduleType", null);

        if (!StringUtils.hasText(scheduleType)) {
            scheduleType = (delayMinutes != null || StringUtils.hasText(executeAtRaw)) ? "ONCE" : "DAILY";
        } else {
            scheduleType = scheduleType.toUpperCase(Locale.ROOT);
        }

        if (!"DAILY".equals(scheduleType) && !"ONCE".equals(scheduleType)) {
            throw new IllegalArgumentException("scheduleType must be DAILY or ONCE");
        }

        String normalizedTimeOfDay = null;
        String normalizedDays = null;
        Instant executeAt = null;

        if ("DAILY".equals(scheduleType)) {
            if (!StringUtils.hasText(timeOfDayRaw)) {
                throw new IllegalArgumentException("timeOfDay (HH:mm) is required for DAILY schedules");
            }
            LocalTime parsedTime;
            try {
                parsedTime = LocalTime.parse(timeOfDayRaw.trim(), HH_MM);
            } catch (DateTimeParseException ex) {
                throw new IllegalArgumentException("timeOfDay must follow HH:mm format (e.g. 18:00)");
            }
            normalizedTimeOfDay = parsedTime.format(HH_MM);
            normalizedDays = normalizeDaysOfWeek(getString(body, "daysOfWeek", null));
        } else {
            if (delayMinutes != null) {
                if (delayMinutes < 1 || delayMinutes > 1440) {
                    throw new IllegalArgumentException("delayMinutes must be between 1 and 1440");
                }
                executeAt = Instant.now().plusSeconds(delayMinutes * 60L);
            } else if (StringUtils.hasText(executeAtRaw)) {
                try {
                    executeAt = Instant.parse(executeAtRaw.trim());
                } catch (Exception ex) {
                    throw new IllegalArgumentException("executeAt must be an ISO-8601 UTC timestamp");
                }
            } else {
                throw new IllegalArgumentException("ONCE schedule requires delayMinutes or executeAt");
            }
        }

        String customName = getString(body, "name", null);
        String resolvedName = StringUtils.hasText(customName)
                ? customName
                : buildDefaultName(type, deviceId, command, speed, scheduleType, normalizedTimeOfDay, delayMinutes, executeAt);

        DeviceScheduleEntity entity = new DeviceScheduleEntity();
        entity.setName(resolvedName);
        entity.setDeviceId(deviceId);
        entity.setRoomId(roomId);
        entity.setType(type);
        entity.setCommand(command);
        entity.setSpeed(speed);
        entity.setScheduleType(scheduleType);
        entity.setTimeOfDay(normalizedTimeOfDay);
        entity.setDaysOfWeek(normalizedDays);
        entity.setExecuteAt(executeAt);
        entity.setEnabled(parseBoolean(body.get("enabled"), true));

        DeviceScheduleEntity saved = scheduleRepository.save(entity);
        Map<String, Object> dto = toMap(saved);
        realtimeEventService.publish("schedule_updated", dto);
        return dto;
    }

    public Optional<Map<String, Object>> toggleSchedule(Long id, Boolean enabled) {
        return scheduleRepository.findById(id).map(entity -> {
            boolean nextEnabled = enabled != null ? enabled : !entity.isEnabled();
            entity.setEnabled(nextEnabled);
            DeviceScheduleEntity saved = scheduleRepository.save(entity);
            Map<String, Object> dto = toMap(saved);
            realtimeEventService.publish("schedule_updated", dto);
            return dto;
        });
    }

    public boolean deleteSchedule(Long id) {
        if (!scheduleRepository.existsById(id)) {
            return false;
        }
        scheduleRepository.deleteById(id);
        realtimeEventService.publish("schedule_deleted", Map.of("id", id, "timestamp", Instant.now().toString()));
        return true;
    }

    public void clearAllSchedules() {
        scheduleRepository.deleteAll();
    }

    @Scheduled(fixedDelayString = "${app.schedule.poll-interval-ms:10000}")
    public void pollDueSchedules() {
        executeDueSchedules(Instant.now());
    }

    /**
     * Evaluates and executes all enabled schedules due at the given instant.
     * Exposed publicly for deterministic testing.
     */
    public int executeDueSchedules(Instant now) {
        List<DeviceScheduleEntity> enabledSchedules = scheduleRepository.findByEnabledTrue();
        if (enabledSchedules.isEmpty()) {
            return 0;
        }

        int executedCount = 0;
        ZonedDateTime zonedNow = now.atZone(scheduleZoneId);

        for (DeviceScheduleEntity schedule : enabledSchedules) {
            if (!isDue(schedule, now, zonedNow)) {
                continue;
            }
            executeSingleSchedule(schedule, now);
            executedCount++;
        }
        return executedCount;
    }

    private boolean isDue(DeviceScheduleEntity schedule, Instant now, ZonedDateTime zonedNow) {
        if ("ONCE".equalsIgnoreCase(schedule.getScheduleType())) {
            return schedule.getExecuteAt() != null && !now.isBefore(schedule.getExecuteAt());
        }

        if ("DAILY".equalsIgnoreCase(schedule.getScheduleType()) && StringUtils.hasText(schedule.getTimeOfDay())) {
            String currentHhMm = zonedNow.format(HH_MM);
            if (!schedule.getTimeOfDay().equals(currentHhMm)) {
                return false;
            }
            if (StringUtils.hasText(schedule.getDaysOfWeek())) {
                Set<DayOfWeek> allowedDays = Arrays.stream(schedule.getDaysOfWeek().split(","))
                        .map(String::trim)
                        .map(s -> s.toUpperCase(Locale.ROOT))
                        .map(DAY_ALIASES::get)
                        .filter(d -> d != null)
                        .collect(Collectors.toSet());
                if (!allowedDays.isEmpty() && !allowedDays.contains(zonedNow.getDayOfWeek())) {
                    return false;
                }
            }
            if (schedule.getLastExecutedAt() != null) {
                ZonedDateTime lastZoned = schedule.getLastExecutedAt().atZone(scheduleZoneId);
                boolean sameDayAndMinute = lastZoned.toLocalDate().equals(zonedNow.toLocalDate())
                        && lastZoned.format(HH_MM).equals(currentHhMm);
                if (sameDayAndMinute) {
                    return false;
                }
            }
            return true;
        }

        return false;
    }

    private void executeSingleSchedule(DeviceScheduleEntity schedule, Instant now) {
        String requestId = "sched-" + schedule.getId() + "-" + UUID.randomUUID().toString().substring(0, 8);
        String timestamp = now.toString();
        String roomId = StringUtils.hasText(schedule.getRoomId()) ? schedule.getRoomId() : "room1";
        String deviceId = schedule.getDeviceId();
        String type = schedule.getType();
        String command = schedule.getCommand();
        Integer speed = schedule.getSpeed();

        String desiredStatus = ("OFF".equals(command) || ("fan".equals(type) && speed != null && speed == 0)) ? "OFF" : "ON";
        Double value = "fan".equals(type)
                ? ("OFF".equals(desiredStatus) ? 0.0 : (speed != null ? speed.doubleValue() : 1.0))
                : ("light".equals(type) ? ("ON".equals(desiredStatus) ? 1.0 : 0.0) : null);
        String unit = "fan".equals(type) ? "level" : ("light".equals(type) ? "bool" : null);
        String actionMessage = "Hẹn giờ: " + schedule.getName();
        String topic = "home/" + roomId + "/" + deviceId + "/command";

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
        mqttPayload.put("message", actionMessage);
        mqttPayload.put("timestamp", timestamp);
        mqttPayload.put("source", "backend-api");

        try {
            String payloadJson = objectMapper.writeValueAsString(mqttPayload);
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
                        requestId, deviceId, roomId, type, command, speed, desiredStatus, deliveryState, mqttDelivered, actionMessage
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
                dto.setMessage(actionMessage);
                dto.setTimestamp(timestamp);
                mqttDeviceService.recordDeviceEvent(dto);
            }

            schedule.setLastExecutedAt(now);
            schedule.setLastExecutionStatus(deliveryState);
            if ("ONCE".equalsIgnoreCase(schedule.getScheduleType())) {
                schedule.setEnabled(false);
            }
            DeviceScheduleEntity saved = scheduleRepository.save(schedule);
            realtimeEventService.publish("schedule_executed", toMap(saved));
            log.info("Executed schedule id={} ({}) -> deviceId={}, command={}, state={}",
                    schedule.getId(), schedule.getName(), deviceId, command, deliveryState);
        } catch (Exception ex) {
            schedule.setLastExecutedAt(now);
            schedule.setLastExecutionStatus("ERROR");
            if ("ONCE".equalsIgnoreCase(schedule.getScheduleType())) {
                schedule.setEnabled(false);
            }
            scheduleRepository.save(schedule);
            log.warn("Failed to execute schedule id={}: {}", schedule.getId(), ex.getMessage());
        }
    }

    public Map<String, Object> toMap(DeviceScheduleEntity entity) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", entity.getId());
        map.put("name", entity.getName());
        map.put("deviceId", entity.getDeviceId());
        map.put("roomId", entity.getRoomId());
        map.put("type", entity.getType());
        map.put("command", entity.getCommand());
        map.put("speed", entity.getSpeed());
        map.put("scheduleType", entity.getScheduleType());
        map.put("timeOfDay", entity.getTimeOfDay());
        map.put("daysOfWeek", entity.getDaysOfWeek());
        map.put("executeAt", entity.getExecuteAt() != null ? entity.getExecuteAt().toString() : null);
        map.put("enabled", entity.isEnabled());
        map.put("timezone", scheduleZoneId.getId());
        map.put("lastExecutedAt", entity.getLastExecutedAt() != null ? entity.getLastExecutedAt().toString() : null);
        map.put("lastExecutionStatus", entity.getLastExecutionStatus());
        map.put("createdAt", entity.getCreatedAt() != null ? entity.getCreatedAt().toString() : null);
        return map;
    }

    private String normalizeDaysOfWeek(String raw) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        List<String> valid = Arrays.stream(raw.split(","))
                .map(String::trim)
                .map(s -> s.toUpperCase(Locale.ROOT))
                .filter(StringUtils::hasText)
                .distinct()
                .toList();
        for (String day : valid) {
            if (!DAY_ALIASES.containsKey(day)) {
                throw new IllegalArgumentException("Invalid day in daysOfWeek: " + day + " (expected MON..SUN)");
            }
        }
        return valid.isEmpty() ? null : String.join(",", valid);
    }

    private String buildDefaultName(String type, String deviceId, String command, Integer speed,
                                    String scheduleType, String timeOfDay, Integer delayMinutes, Instant executeAt) {
        String deviceLabel = "light".equals(type) ? "đèn" : ("fan".equals(type) ? "quạt" : deviceId);
        String actionLabel;
        if ("OFF".equals(command)) {
            actionLabel = "Tắt " + deviceLabel;
        } else if ("fan".equals(type) && speed != null && speed > 0) {
            actionLabel = "Bật quạt mức " + speed;
        } else {
            actionLabel = "Bật " + deviceLabel;
        }

        if ("DAILY".equals(scheduleType)) {
            return actionLabel + " lúc " + timeOfDay;
        }
        if (delayMinutes != null) {
            return actionLabel + " sau " + delayMinutes + " phút";
        }
        String formattedTime = executeAt != null ? executeAt.atZone(scheduleZoneId).format(HH_MM) : "";
        return actionLabel + " lúc " + formattedTime;
    }

    private ZoneId resolveZoneId(String timezone) {
        try {
            return ZoneId.of(StringUtils.hasText(timezone) ? timezone.trim() : "Asia/Ho_Chi_Minh");
        } catch (Exception ex) {
            return ZoneId.of("Asia/Ho_Chi_Minh");
        }
    }

    private String getString(Map<String, Object> body, String key, String defaultValue) {
        Object val = body.get(key);
        if (val == null) {
            return defaultValue;
        }
        String text = val.toString().trim();
        return text.isEmpty() ? defaultValue : text;
    }

    private Integer parseInteger(Object raw, String field) {
        if (raw == null) {
            return null;
        }
        if (raw instanceof Number number) {
            return number.intValue();
        }
        String text = raw.toString().trim();
        if (text.isEmpty()) {
            return null;
        }
        try {
            return Integer.parseInt(text);
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid integer for " + field + ": " + text);
        }
    }

    private boolean parseBoolean(Object raw, boolean defaultValue) {
        if (raw == null) {
            return defaultValue;
        }
        if (raw instanceof Boolean b) {
            return b;
        }
        return Boolean.parseBoolean(raw.toString().trim());
    }
}
