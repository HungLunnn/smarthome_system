package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.entity.DeviceStatusEntity;
import com.smarthome.smarthomebacked.repository.DeviceStatusRepository;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import org.springframework.data.domain.PageRequest;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
public class DeviceHistoryController {

    private final DeviceStatusRepository deviceStatusRepository;
    private final MqttDeviceService mqttDeviceService;

    public DeviceHistoryController(DeviceStatusRepository deviceStatusRepository,
                                   MqttDeviceService mqttDeviceService) {
        this.deviceStatusRepository = deviceStatusRepository;
        this.mqttDeviceService = mqttDeviceService;
    }

    @GetMapping("/devices/{deviceId}/history")
    public List<DeviceStatusDto> getHistory(
            @PathVariable String deviceId,
            @RequestParam(defaultValue = "100") int limit
    ) {
        int safeLimit = Math.max(1, Math.min(limit, 500));
        return deviceStatusRepository.findByDeviceIdOrderByIdDesc(deviceId, PageRequest.of(0, safeLimit))
                .stream()
                .map(mqttDeviceService::toDto)
                .collect(Collectors.toList());
    }

    @GetMapping("/devices/history")
    public List<DeviceStatusDto> getAllHistory(
            @RequestParam(required = false) String types,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "100") int limit
    ) {
        int safeLimit = Math.max(1, Math.min(limit, 500));
        Instant fromInstant = parseOptionalInstant(from);
        Instant toInstant = parseOptionalInstant(to);
        PageRequest page = PageRequest.of(0, safeLimit);

        List<DeviceStatusEntity> entities;
        if (StringUtils.hasText(types)) {
            List<String> typeList = Arrays.stream(types.split(","))
                    .map(String::trim)
                    .filter(StringUtils::hasText)
                    .map(t -> t.toLowerCase(Locale.ROOT))
                    .toList();
            entities = typeList.isEmpty()
                    ? deviceStatusRepository.findAllInRange(fromInstant, toInstant, page)
                    : deviceStatusRepository.findByTypesAndRange(typeList, fromInstant, toInstant, page);
        } else {
            entities = deviceStatusRepository.findAllInRange(fromInstant, toInstant, page);
        }

        return entities.stream()
                .map(mqttDeviceService::toDto)
                .collect(Collectors.toList());
    }

    @DeleteMapping("/devices/history")
    public Map<String, Object> clearAllHistory() {
        mqttDeviceService.clearAllHistory();
        return Map.of(
                "status", "cleared",
                "timestamp", Instant.now().toString()
        );
    }

    @DeleteMapping("/devices/{deviceId}/history")
    public Map<String, Object> clearDeviceHistory(@PathVariable String deviceId) {
        mqttDeviceService.clearDeviceHistory(deviceId);
        return Map.of(
                "status", "cleared",
                "deviceId", deviceId,
                "timestamp", Instant.now().toString()
        );
    }

    private Instant parseOptionalInstant(String raw) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        return DeviceStatusEntity.parseInstantOrNow(raw);
    }
}
