package com.smarthome.smarthomebacked.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Prevents duplicate MQTT commands via both short-window deduplication and explicit Idempotency-Key tracking (B7).
 */
@Service
public class MqttCommandTracker {

    private static final Logger log = LoggerFactory.getLogger(MqttCommandTracker.class);
    private static final Duration COMMAND_TTL = Duration.ofSeconds(10);
    private static final Duration IDEMPOTENCY_KEY_TTL = Duration.ofMinutes(5);

    private record CommandRecord(String command, Instant timestamp) {}

    private final Map<String, CommandRecord> lastDeviceCommands = new ConcurrentHashMap<>();
    private final Map<String, Instant> idempotencyKeys = new ConcurrentHashMap<>();

    public boolean tryPublish(String deviceId, String roomId, String command, Instant now) {
        pruneExpired(now);
        String deviceKey = buildDeviceKey(deviceId, roomId);
        String normalizedCommand = command == null ? "unknown" : command;

        final boolean[] allowed = {true};
        lastDeviceCommands.compute(deviceKey, (key, previous) -> {
            if (previous != null
                    && previous.command().equals(normalizedCommand)
                    && Duration.between(previous.timestamp(), now).compareTo(COMMAND_TTL) < 0) {
                log.warn("Duplicate MQTT command ignored for deviceId={}, roomId={}, command={}, previousAt={}",
                        deviceId, roomId, normalizedCommand, previous.timestamp());
                allowed[0] = false;
                return previous;
            }
            return new CommandRecord(normalizedCommand, now);
        });

        return allowed[0];
    }

    public boolean tryAcquireIdempotencyKey(String idempotencyKey, Instant now) {
        if (!StringUtils.hasText(idempotencyKey)) {
            return true;
        }
        pruneExpired(now);
        String normalized = idempotencyKey.trim();
        final boolean[] acquired = {true};
        idempotencyKeys.compute(normalized, (key, previous) -> {
            if (previous != null && Duration.between(previous, now).compareTo(IDEMPOTENCY_KEY_TTL) < 0) {
                log.warn("Duplicate Idempotency-Key ignored: key={}, previousAt={}", normalized, previous);
                acquired[0] = false;
                return previous;
            }
            return now;
        });
        return acquired[0];
    }

    private void pruneExpired(Instant now) {
        if (lastDeviceCommands.size() > 500) {
            lastDeviceCommands.entrySet().removeIf(e ->
                    Duration.between(e.getValue().timestamp(), now).compareTo(COMMAND_TTL.multipliedBy(6)) > 0);
        }
        if (idempotencyKeys.size() > 500) {
            idempotencyKeys.entrySet().removeIf(e ->
                    Duration.between(e.getValue(), now).compareTo(IDEMPOTENCY_KEY_TTL) > 0);
        }
    }

    private String buildDeviceKey(String deviceId, String roomId) {
        return (deviceId == null ? "unknown" : deviceId) + ":"
                + (roomId == null ? "unknown" : roomId);
    }
}
