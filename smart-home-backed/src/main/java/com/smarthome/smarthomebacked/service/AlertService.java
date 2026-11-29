package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.entity.AlertEntity;
import com.smarthome.smarthomebacked.repository.AlertRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Manages persisted IoT & threshold alerts with spam-cooldown protection (B-6, B-8).
 */
@Service
public class AlertService {

    private static final Logger log = LoggerFactory.getLogger(AlertService.class);
    private static final Duration THRESHOLD_ALERT_COOLDOWN = Duration.ofSeconds(60);

    private final AlertRepository alertRepository;
    private final RealtimeEventService realtimeEventService;
    private final Map<String, Instant> lastAlertByKey = new ConcurrentHashMap<>();

    public AlertService(AlertRepository alertRepository, RealtimeEventService realtimeEventService) {
        this.alertRepository = alertRepository;
        this.realtimeEventService = realtimeEventService;
    }

    public AlertEntity createAlert(String deviceId, String roomId, String category, String level,
                                   String message, Double triggerValue, boolean applyCooldown) {
        String safeDevice = StringUtils.hasText(deviceId) ? deviceId : "system";
        String safeRoom = StringUtils.hasText(roomId) ? roomId : "room1";
        String safeCategory = StringUtils.hasText(category) ? category.toLowerCase(Locale.ROOT) : "system";
        String safeLevel = StringUtils.hasText(level) ? level.toUpperCase(Locale.ROOT) : "WARNING";
        String safeMessage = StringUtils.hasText(message) ? message : ("Cảnh báo từ " + safeDevice);

        Instant now = Instant.now();
        if (applyCooldown) {
            String key = safeDevice + ":" + safeCategory;
            Instant previous = lastAlertByKey.get(key);
            if (previous != null && Duration.between(previous, now).compareTo(THRESHOLD_ALERT_COOLDOWN) < 0) {
                return null;
            }
            lastAlertByKey.put(key, now);
        }

        AlertEntity entity = new AlertEntity();
        entity.setDeviceId(safeDevice);
        entity.setRoomId(safeRoom);
        entity.setCategory(safeCategory);
        entity.setLevel(safeLevel);
        entity.setMessage(safeMessage);
        entity.setTriggerValue(triggerValue);
        entity.setAcknowledged(false);
        entity.setCreatedAt(now);

        AlertEntity saved = alertRepository.save(entity);
        log.warn("Alert recorded [{}] deviceId={} category={}: {}", safeLevel, safeDevice, safeCategory, safeMessage);
        realtimeEventService.publish("alert", toMap(saved));
        return saved;
    }

    public List<Map<String, Object>> getAlerts(boolean onlyUnacknowledged, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 200));
        List<AlertEntity> list = onlyUnacknowledged
                ? alertRepository.findByAcknowledgedFalseOrderByIdDesc(PageRequest.of(0, safeLimit))
                : alertRepository.findAllByOrderByIdDesc(PageRequest.of(0, safeLimit));
        return list.stream().map(this::toMap).toList();
    }

    public Optional<Map<String, Object>> acknowledge(Long id) {
        return alertRepository.findById(id).map(entity -> {
            entity.setAcknowledged(true);
            return toMap(alertRepository.save(entity));
        });
    }

    public void clearAll() {
        alertRepository.deleteAll();
        lastAlertByKey.clear();
    }

    public Map<String, Object> toMap(AlertEntity entity) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", entity.getId());
        map.put("deviceId", entity.getDeviceId());
        map.put("roomId", entity.getRoomId());
        map.put("category", entity.getCategory());
        map.put("level", entity.getLevel());
        map.put("message", entity.getMessage());
        map.put("triggerValue", entity.getTriggerValue());
        map.put("acknowledged", entity.getAcknowledged());
        map.put("createdAt", entity.getCreatedAt() != null ? entity.getCreatedAt().toString() : null);
        return map;
    }
}
