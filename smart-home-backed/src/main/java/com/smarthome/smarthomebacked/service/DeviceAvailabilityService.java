package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.dto.DeviceAvailabilityDto;
import com.smarthome.smarthomebacked.entity.DeviceAvailabilityEntity;
import com.smarthome.smarthomebacked.entity.DeviceStatusEntity;
import com.smarthome.smarthomebacked.repository.DeviceAvailabilityRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Persisted IoT device online/offline availability service with stale-heartbeat timeout (B3, B-7).
 */
@Service
public class DeviceAvailabilityService {

    private static final Logger log = LoggerFactory.getLogger(DeviceAvailabilityService.class);

    private final DeviceAvailabilityRepository availabilityRepository;
    private final FirebaseRtdbService firebaseRtdbService;
    private final RealtimeEventService realtimeEventService;
    private final long staleSeconds;

    public DeviceAvailabilityService(DeviceAvailabilityRepository availabilityRepository,
                                     FirebaseRtdbService firebaseRtdbService,
                                     RealtimeEventService realtimeEventService,
                                     @Value("${mqtt.availability.stale-seconds:180}") long staleSeconds) {
        this.availabilityRepository = availabilityRepository;
        this.firebaseRtdbService = firebaseRtdbService;
        this.realtimeEventService = realtimeEventService;
        this.staleSeconds = Math.max(15, staleSeconds);
    }

    public DeviceAvailabilityDto updateAvailability(String deviceId, String roomId, String rawState, String timestamp, String message) {
        if (!StringUtils.hasText(deviceId)) {
            throw new IllegalArgumentException("deviceId is required for availability update");
        }
        String normalizedRoom = StringUtils.hasText(roomId) ? roomId : "room1";
        String normalizedState = normalizeState(rawState);
        Instant seenAt = DeviceStatusEntity.parseInstantOrNow(timestamp);
        String note = StringUtils.hasText(message)
                ? message
                : ("ONLINE".equals(normalizedState) ? "Thiết bị đang trực tuyến" : "Thiết bị ngoại tuyến");

        DeviceAvailabilityEntity entity = availabilityRepository.findById(deviceId)
                .orElseGet(DeviceAvailabilityEntity::new);
        entity.setDeviceId(deviceId);
        entity.setRoomId(normalizedRoom);
        entity.setState(normalizedState);
        entity.setLastSeenAt(seenAt);
        entity.setMessage(note);
        availabilityRepository.save(entity);

        DeviceAvailabilityDto dto = toDto(entity);
        firebaseRtdbService.saveAvailability(dto);
        realtimeEventService.publish("availability", dto);
        log.info("Updated availability for deviceId={} (room={}): {}", deviceId, normalizedRoom, normalizedState);
        return dto;
    }

    public void markSeenOnline(String deviceId, String roomId, String timestamp) {
        if (!StringUtils.hasText(deviceId) || "unknown-device".equals(deviceId)) {
            return;
        }
        Instant seenAt = DeviceStatusEntity.parseInstantOrNow(timestamp);
        Optional<DeviceAvailabilityEntity> existing = availabilityRepository.findById(deviceId);
        if (existing.isEmpty() || !"ONLINE".equals(existing.get().getState())) {
            updateAvailability(deviceId, roomId, "ONLINE", seenAt.toString(), "Nhận dữ liệu từ thiết bị");
        } else {
            DeviceAvailabilityEntity entity = existing.get();
            entity.setLastSeenAt(seenAt);
            availabilityRepository.save(entity);
        }
    }

    @Scheduled(fixedDelay = 30000)
    public void markStaleDevicesOffline() {
        Instant cutoff = Instant.now().minusSeconds(staleSeconds);
        List<DeviceAvailabilityEntity> stale = availabilityRepository.findByStateAndLastSeenAtBefore("ONLINE", cutoff);
        for (DeviceAvailabilityEntity entity : stale) {
            entity.setState("OFFLINE");
            entity.setMessage("Không nhận tín hiệu quá " + staleSeconds + " giây");
            availabilityRepository.save(entity);
            DeviceAvailabilityDto dto = toDto(entity);
            firebaseRtdbService.saveAvailability(dto);
            realtimeEventService.publish("availability", dto);
            log.warn("Marked stale device OFFLINE: deviceId={}, lastSeenAt={}", entity.getDeviceId(), entity.getLastSeenAt());
        }
    }

    public Map<String, DeviceAvailabilityDto> getAllAvailability() {
        Map<String, DeviceAvailabilityDto> result = new LinkedHashMap<>();
        for (DeviceAvailabilityEntity entity : availabilityRepository.findAll()) {
            result.put(entity.getDeviceId(), toDto(entity));
        }
        return result;
    }

    public Optional<DeviceAvailabilityDto> getDeviceAvailability(String deviceId) {
        return availabilityRepository.findById(deviceId).map(this::toDto);
    }

    public void clearAll() {
        availabilityRepository.deleteAll();
    }

    private DeviceAvailabilityDto toDto(DeviceAvailabilityEntity entity) {
        return new DeviceAvailabilityDto(
                entity.getDeviceId(),
                entity.getRoomId(),
                entity.getState(),
                entity.getLastSeenAt() != null ? entity.getLastSeenAt().toString() : null,
                entity.getMessage()
        );
    }

    private String normalizeState(String rawState) {
        if (!StringUtils.hasText(rawState)) {
            return "OFFLINE";
        }
        String upper = rawState.trim().toUpperCase(Locale.ROOT);
        if ("ONLINE".equals(upper) || "CONNECTED".equals(upper) || "UP".equals(upper) || "1".equals(upper) || "TRUE".equals(upper)) {
            return "ONLINE";
        }
        return "OFFLINE";
    }
}
