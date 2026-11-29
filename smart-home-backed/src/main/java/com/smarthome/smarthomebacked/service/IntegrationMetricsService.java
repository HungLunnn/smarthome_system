package com.smarthome.smarthomebacked.service;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Tracks runtime metrics and integration errors for diagnostics and operations (B7).
 */
@Service
public class IntegrationMetricsService {

    private final Instant startedAt = Instant.now();
    private final AtomicLong mqttMessagesReceived = new AtomicLong();
    private final AtomicLong mqttPayloadsRejected = new AtomicLong();
    private final AtomicLong mqttCommandsPublished = new AtomicLong();
    private final AtomicLong mqttCommandsDeduplicated = new AtomicLong();
    private final AtomicLong mqttFallbackSaves = new AtomicLong();
    private final AtomicLong firebaseSyncSuccess = new AtomicLong();
    private final AtomicLong firebaseSyncFailures = new AtomicLong();
    private final AtomicLong aiRequestsTotal = new AtomicLong();
    private final AtomicLong aiProviderFallbacks = new AtomicLong();

    private final Map<String, String> lastErrors = new ConcurrentHashMap<>();

    public void recordMqttReceived() {
        mqttMessagesReceived.incrementAndGet();
    }

    public void recordMqttPayloadRejected(String reason) {
        mqttPayloadsRejected.incrementAndGet();
        lastErrors.put("mqttPayload", Instant.now() + " - " + reason);
    }

    public void recordMqttCommandPublished() {
        mqttCommandsPublished.incrementAndGet();
    }

    public void recordMqttCommandDeduplicated() {
        mqttCommandsDeduplicated.incrementAndGet();
    }

    public void recordMqttFallbackSave(String reason) {
        mqttFallbackSaves.incrementAndGet();
        lastErrors.put("mqttPublish", Instant.now() + " - " + reason);
    }

    public void recordFirebaseSuccess() {
        firebaseSyncSuccess.incrementAndGet();
    }

    public void recordFirebaseFailure(String reason) {
        firebaseSyncFailures.incrementAndGet();
        lastErrors.put("firebase", Instant.now() + " - " + reason);
    }

    public void recordAiRequest() {
        aiRequestsTotal.incrementAndGet();
    }

    public void recordAiFallback(String reason) {
        aiProviderFallbacks.incrementAndGet();
        lastErrors.put("ai", Instant.now() + " - " + reason);
    }

    public Map<String, Object> snapshot() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("startedAt", startedAt.toString());
        map.put("uptimeSeconds", Math.max(0, Instant.now().getEpochSecond() - startedAt.getEpochSecond()));
        map.put("mqttMessagesReceived", mqttMessagesReceived.get());
        map.put("mqttPayloadsRejected", mqttPayloadsRejected.get());
        map.put("mqttCommandsPublished", mqttCommandsPublished.get());
        map.put("mqttCommandsDeduplicated", mqttCommandsDeduplicated.get());
        map.put("mqttFallbackSaves", mqttFallbackSaves.get());
        map.put("firebaseSyncSuccess", firebaseSyncSuccess.get());
        map.put("firebaseSyncFailures", firebaseSyncFailures.get());
        map.put("aiRequestsTotal", aiRequestsTotal.get());
        map.put("aiProviderFallbacks", aiProviderFallbacks.get());
        map.put("lastErrors", new LinkedHashMap<>(lastErrors));
        return map;
    }
}
