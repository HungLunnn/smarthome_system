package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Locale;
import java.util.Set;

/**
 * Validates incoming MQTT device/sensor/availability payloads before persistence (B3).
 */
@Component
public class MqttPayloadValidator {

    private static final Set<String> VALID_STATUSES = Set.of(
            "ON", "OFF", "ACTIVE", "IDLE", "ONLINE", "OFFLINE", "ALERT", "OK", "WARNING", "ERROR"
    );

    public record ValidationResult(boolean valid, String errorMessage) {
        public static ValidationResult ok() {
            return new ValidationResult(true, null);
        }

        public static ValidationResult invalid(String message) {
            return new ValidationResult(false, message);
        }
    }

    public ValidationResult validate(DeviceStatusDto dto, String topic) {
        if (dto == null) {
            return ValidationResult.invalid("Payload DTO is null");
        }
        if (!StringUtils.hasText(dto.getDeviceId()) || "unknown-device".equals(dto.getDeviceId())) {
            return ValidationResult.invalid("Missing valid deviceId in payload or topic: " + topic);
        }
        if (!StringUtils.hasText(dto.getRoomId()) || "unknown-room".equals(dto.getRoomId())) {
            return ValidationResult.invalid("Missing valid roomId in payload or topic: " + topic);
        }

        String type = dto.getType() == null ? "" : dto.getType().trim().toLowerCase(Locale.ROOT);
        Double value = dto.getValue();

        if ("temperature".equals(type)) {
            if (value == null) {
                return ValidationResult.invalid("Temperature telemetry requires a numeric value");
            }
            if (value < -40.0 || value > 85.0) {
                return ValidationResult.invalid("Temperature out of valid sensor range (-40..85 C): " + value);
            }
        } else if ("humidity".equals(type)) {
            if (value == null) {
                return ValidationResult.invalid("Humidity telemetry requires a numeric value");
            }
            if (value < 0.0 || value > 100.0) {
                return ValidationResult.invalid("Humidity out of valid sensor range (0..100 %): " + value);
            }
        } else if ("fan".equals(type) && value != null) {
            if (value < 0.0 || value > 3.0) {
                return ValidationResult.invalid("Fan speed out of valid range (0..3): " + value);
            }
        }

        if (StringUtils.hasText(dto.getStatus())) {
            String normalizedStatus = dto.getStatus().trim().toUpperCase(Locale.ROOT);
            if (!VALID_STATUSES.contains(normalizedStatus)) {
                return ValidationResult.invalid("Unsupported device status value: " + dto.getStatus());
            }
            dto.setStatus(normalizedStatus);
        } else if (!"temperature".equals(type) && !"humidity".equals(type) && !StringUtils.hasText(dto.getLevel()) && !StringUtils.hasText(dto.getCommand())) {
            return ValidationResult.invalid("Payload must contain at least status, command, level, or numeric sensor value");
        }

        return ValidationResult.ok();
    }
}
