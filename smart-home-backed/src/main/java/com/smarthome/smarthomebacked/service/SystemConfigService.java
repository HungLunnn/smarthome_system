package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import com.smarthome.smarthomebacked.entity.SystemConfigEntity;
import com.smarthome.smarthomebacked.repository.SystemConfigRepository;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;

/**
 * Manages persisted smart-home thresholds and configuration in MySQL + Firebase RTDB (B5).
 */
@Service
public class SystemConfigService {

    public static final String DEFAULT_KEY = "default";

    private final SystemConfigRepository systemConfigRepository;
    private final FirebaseRtdbService firebaseRtdbService;
    private final RealtimeEventService realtimeEventService;

    public SystemConfigService(SystemConfigRepository systemConfigRepository,
                               FirebaseRtdbService firebaseRtdbService,
                               RealtimeEventService realtimeEventService) {
        this.systemConfigRepository = systemConfigRepository;
        this.firebaseRtdbService = firebaseRtdbService;
        this.realtimeEventService = realtimeEventService;
    }

    public SystemConfigDto getConfig() {
        SystemConfigEntity entity = systemConfigRepository.findById(DEFAULT_KEY)
                .orElseGet(this::createDefaultEntity);
        return toDto(entity);
    }

    public SystemConfigDto updateConfig(SystemConfigDto incoming) {
        if (incoming == null) {
            throw new IllegalArgumentException("Config payload is required");
        }

        SystemConfigEntity entity = systemConfigRepository.findById(DEFAULT_KEY)
                .orElseGet(this::createDefaultEntity);

        if (StringUtils.hasText(incoming.getRoomName())) {
            entity.setRoomName(incoming.getRoomName().trim());
        }
        if (incoming.getTargetHumidity() != null) {
            int hum = incoming.getTargetHumidity();
            if (hum < 30 || hum > 80) {
                throw new IllegalArgumentException("targetHumidity must be between 30 and 80");
            }
            entity.setTargetHumidity(hum);
        }
        if (incoming.getAutoCoolingEnabled() != null) {
            entity.setAutoCoolingEnabled(incoming.getAutoCoolingEnabled());
        }
        if (incoming.getAutoFanTempThreshold() != null) {
            double temp = incoming.getAutoFanTempThreshold();
            if (temp < 18.0 || temp > 40.0) {
                throw new IllegalArgumentException("autoFanTempThreshold must be between 18 and 40");
            }
            entity.setAutoFanTempThreshold(temp);
        }
        if (incoming.getAlertHighTempThreshold() != null) {
            double alertTemp = incoming.getAlertHighTempThreshold();
            if (alertTemp < 25.0 || alertTemp > 60.0) {
                throw new IllegalArgumentException("alertHighTempThreshold must be between 25 and 60");
            }
            entity.setAlertHighTempThreshold(alertTemp);
        }
        if (incoming.getAlertHighHumidityThreshold() != null) {
            int alertHum = incoming.getAlertHighHumidityThreshold();
            if (alertHum < 50 || alertHum > 95) {
                throw new IllegalArgumentException("alertHighHumidityThreshold must be between 50 and 95");
            }
            entity.setAlertHighHumidityThreshold(alertHum);
        }

        entity.setUpdatedAt(Instant.now().toString());
        SystemConfigEntity saved = systemConfigRepository.save(entity);
        SystemConfigDto dto = toDto(saved);
        firebaseRtdbService.saveConfig(dto);
        realtimeEventService.publish("config", dto);
        return dto;
    }

    private SystemConfigEntity createDefaultEntity() {
        SystemConfigEntity entity = new SystemConfigEntity();
        entity.setConfigKey(DEFAULT_KEY);
        entity.setRoomName("Phòng khách (room1)");
        entity.setTargetHumidity(55);
        entity.setAutoCoolingEnabled(false);
        entity.setAutoFanTempThreshold(29.0);
        entity.setAlertHighTempThreshold(35.0);
        entity.setAlertHighHumidityThreshold(75);
        entity.setUpdatedAt(Instant.now().toString());
        return systemConfigRepository.save(entity);
    }

    private SystemConfigDto toDto(SystemConfigEntity entity) {
        SystemConfigDto dto = new SystemConfigDto();
        dto.setRoomName(entity.getRoomName());
        dto.setTargetHumidity(entity.getTargetHumidity());
        dto.setAutoCoolingEnabled(entity.getAutoCoolingEnabled());
        dto.setAutoFanTempThreshold(entity.getAutoFanTempThreshold());
        dto.setAlertHighTempThreshold(entity.getAlertHighTempThreshold());
        dto.setAlertHighHumidityThreshold(entity.getAlertHighHumidityThreshold());
        dto.setUpdatedAt(entity.getUpdatedAt());
        return dto;
    }
}
