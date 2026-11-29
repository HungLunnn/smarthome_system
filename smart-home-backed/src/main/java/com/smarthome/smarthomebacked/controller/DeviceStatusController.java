package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.dto.DeviceAvailabilityDto;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.entity.DeviceStatusEntity;
import com.smarthome.smarthomebacked.repository.DeviceStatusRepository;
import com.smarthome.smarthomebacked.service.DeviceAvailabilityService;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import com.smarthome.smarthomebacked.service.MqttPayloadValidator;
import org.springframework.data.domain.PageRequest;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.ArrayList;
import java.util.DoubleSummaryStatistics;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class DeviceStatusController {

    private final MqttDeviceService mqttDeviceService;
    private final DeviceAvailabilityService availabilityService;
    private final DeviceStatusRepository deviceStatusRepository;
    private final MqttPayloadValidator payloadValidator;

    public DeviceStatusController(MqttDeviceService mqttDeviceService,
                                  DeviceAvailabilityService availabilityService,
                                  DeviceStatusRepository deviceStatusRepository,
                                  MqttPayloadValidator payloadValidator) {
        this.mqttDeviceService = mqttDeviceService;
        this.availabilityService = availabilityService;
        this.deviceStatusRepository = deviceStatusRepository;
        this.payloadValidator = payloadValidator;
    }

    @GetMapping("/devices/status")
    public Map<String, DeviceStatusDto> getAllLatestStatuses() {
        return mqttDeviceService.getLatestStatuses();
    }

    @GetMapping("/devices/status/{deviceId}")
    public DeviceStatusDto getLatestStatus(@PathVariable String deviceId) {
        return mqttDeviceService.getLatestStatus(deviceId)
                .orElseGet(() -> {
                    DeviceStatusDto empty = new DeviceStatusDto();
                    empty.setDeviceId(deviceId);
                    empty.setStatus("NOT_FOUND");
                    return empty;
                });
    }

    @GetMapping("/devices/availability")
    public Map<String, DeviceAvailabilityDto> getAllAvailability() {
        return availabilityService.getAllAvailability();
    }

    @GetMapping("/devices/sensors/summary")
    public Map<String, Object> getSensorSummary(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "50") int limit
    ) {
        int safeLimit = Math.max(1, Math.min(limit, 200));
        Instant fromInstant = StringUtils.hasText(from) ? DeviceStatusEntity.parseInstantOrNow(from) : null;
        Instant toInstant = StringUtils.hasText(to) ? DeviceStatusEntity.parseInstantOrNow(to) : null;
        PageRequest page = PageRequest.of(0, safeLimit);

        // Efficient SQL-filtered & limited queries (B-2, B-4)
        List<DeviceStatusEntity> tempEntities = deviceStatusRepository.findSensorReadings("temperature", fromInstant, toInstant, page);
        List<DeviceStatusEntity> humEntities = deviceStatusRepository.findSensorReadings("humidity", fromInstant, toInstant, page);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("temperature", summarizeReadings(tempEntities));
        result.put("humidity", summarizeReadings(humEntities));
        result.put("generatedAt", Instant.now().toString());
        return result;
    }

    @PostMapping("/devices/telemetry")
    public Map<String, Object> recordTelemetry(@RequestBody Map<String, Object> request) {
        if (request == null || request.isEmpty()) {
            throw new IllegalArgumentException("Telemetry payload is required");
        }

        String roomId = getString(request, "roomId", "room1");
        String timestamp = getString(request, "timestamp", Instant.now().toString());
        List<DeviceStatusDto> saved = new ArrayList<>();

        Double temperature = getDouble(request.get("temperature"));
        Double humidity = getDouble(request.get("humidity"));

        if (temperature != null) {
            DeviceStatusDto tempDto = new DeviceStatusDto();
            tempDto.setDeviceId(getString(request, "temperatureDeviceId", "temp1"));
            tempDto.setRoomId(roomId);
            tempDto.setType("temperature");
            tempDto.setStatus("ACTIVE");
            tempDto.setValue(temperature);
            tempDto.setUnit("C");
            tempDto.setMessage("Cập nhật nhiệt độ: " + temperature + "°C");
            tempDto.setTimestamp(timestamp);
            validateOrThrow(tempDto);
            saved.add(mqttDeviceService.recordDeviceEvent(tempDto));
            availabilityService.markSeenOnline(tempDto.getDeviceId(), roomId, timestamp);
        }

        if (humidity != null) {
            DeviceStatusDto humDto = new DeviceStatusDto();
            humDto.setDeviceId(getString(request, "humidityDeviceId", "hum1"));
            humDto.setRoomId(roomId);
            humDto.setType("humidity");
            humDto.setStatus("ACTIVE");
            humDto.setValue(humidity);
            humDto.setUnit("%");
            humDto.setMessage("Cập nhật độ ẩm: " + humidity + "%");
            humDto.setTimestamp(timestamp);
            validateOrThrow(humDto);
            saved.add(mqttDeviceService.recordDeviceEvent(humDto));
            availabilityService.markSeenOnline(humDto.getDeviceId(), roomId, timestamp);
        }

        if (saved.isEmpty()) {
            String deviceId = getString(request, "deviceId", null);
            Double value = getDouble(request.get("value"));
            if (!StringUtils.hasText(deviceId) || value == null) {
                throw new IllegalArgumentException("Provide temperature/humidity or deviceId + value");
            }
            DeviceStatusDto dto = new DeviceStatusDto();
            dto.setDeviceId(deviceId);
            dto.setRoomId(roomId);
            dto.setType(getString(request, "type", MqttDeviceService.inferType(deviceId)));
            dto.setStatus(getString(request, "status", "ACTIVE"));
            dto.setValue(value);
            dto.setUnit(getString(request, "unit", null));
            dto.setMessage(getString(request, "message", null));
            dto.setTimestamp(timestamp);
            validateOrThrow(dto);
            saved.add(mqttDeviceService.recordDeviceEvent(dto));
            availabilityService.markSeenOnline(dto.getDeviceId(), roomId, timestamp);
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("status", "recorded");
        response.put("recorded", saved);
        response.put("devices", mqttDeviceService.getLatestStatuses());
        return response;
    }

    private void validateOrThrow(DeviceStatusDto dto) {
        MqttPayloadValidator.ValidationResult result = payloadValidator.validate(dto, "api/telemetry");
        if (!result.valid()) {
            throw new IllegalArgumentException(result.errorMessage());
        }
    }

    private Map<String, Object> summarizeReadings(List<DeviceStatusEntity> entities) {
        DoubleSummaryStatistics stats = new DoubleSummaryStatistics();
        List<Map<String, Object>> series = new ArrayList<>();
        for (DeviceStatusEntity entity : entities) {
            if (entity.getValue() == null) {
                continue;
            }
            stats.accept(entity.getValue());
            series.add(Map.of(
                    "deviceId", entity.getDeviceId(),
                    "value", entity.getValue(),
                    "timestamp", entity.getTimestamp()
            ));
        }

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("count", stats.getCount());
        map.put("min", stats.getCount() > 0 ? round1(stats.getMin()) : null);
        map.put("max", stats.getCount() > 0 ? round1(stats.getMax()) : null);
        map.put("avg", stats.getCount() > 0 ? round1(stats.getAverage()) : null);
        map.put("samples", series);
        return map;
    }

    private double round1(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    private String getString(Map<String, Object> map, String key, String defaultValue) {
        Object value = map.get(key);
        if (value == null) {
            return defaultValue;
        }
        String text = value.toString().trim();
        return text.isEmpty() ? defaultValue : text;
    }

    private Double getDouble(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        try {
            return Double.parseDouble(value.toString().trim());
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid numeric value: " + value);
        }
    }
}
