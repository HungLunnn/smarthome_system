package com.smarthome.smarthomebacked.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.integration.mqtt.event.MqttConnectionFailedEvent;
import org.springframework.integration.mqtt.event.MqttSubscribedEvent;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Tracks real-time MQTT connection status, reconnect counters, and error diagnostics (B7).
 */
@Component
public class MqttConnectionState {

    private static final Logger log = LoggerFactory.getLogger(MqttConnectionState.class);

    private final AtomicBoolean connected = new AtomicBoolean(false);
    private final AtomicLong connectCount = new AtomicLong();
    private final AtomicLong disconnectCount = new AtomicLong();
    private final AtomicReference<String> lastError = new AtomicReference<>(null);
    private final AtomicReference<String> lastChangedAt = new AtomicReference<>(Instant.now().toString());
    private final AtomicReference<String> connectedSince = new AtomicReference<>(null);

    @EventListener
    public void onSubscribed(MqttSubscribedEvent event) {
        markConnected();
        log.info("MQTT inbound adapter subscribed successfully (total connects={})", connectCount.get());
    }

    @EventListener
    public void onConnectionFailed(MqttConnectionFailedEvent event) {
        Throwable cause = event.getCause();
        String message = cause != null ? cause.getMessage() : "MQTT connection failed";
        markDisconnected(message);
        log.warn("MQTT connection failed (total disconnects={}): {}", disconnectCount.get(), message);
    }

    public void markConnected() {
        boolean wasConnected = connected.getAndSet(true);
        String now = Instant.now().toString();
        lastError.set(null);
        lastChangedAt.set(now);
        if (!wasConnected) {
            connectCount.incrementAndGet();
            connectedSince.set(now);
        }
    }

    public void markDisconnected(String error) {
        boolean wasConnected = connected.getAndSet(false);
        lastError.set(error);
        lastChangedAt.set(Instant.now().toString());
        connectedSince.set(null);
        if (wasConnected || disconnectCount.get() == 0) {
            disconnectCount.incrementAndGet();
        }
    }

    public boolean isConnected() {
        return connected.get();
    }

    public String getLastError() {
        return lastError.get();
    }

    public String getLastChangedAt() {
        return lastChangedAt.get();
    }

    public long getConnectCount() {
        return connectCount.get();
    }

    public long getDisconnectCount() {
        return disconnectCount.get();
    }

    public long getReconnectCount() {
        return Math.max(0, connectCount.get() - 1);
    }

    public Map<String, Object> snapshot(String brokerUrl) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("connected", isConnected());
        map.put("brokerUrl", brokerUrl);
        map.put("connectCount", getConnectCount());
        map.put("reconnectCount", getReconnectCount());
        map.put("disconnectCount", getDisconnectCount());
        map.put("connectedSince", connectedSince.get());
        map.put("lastChangedAt", lastChangedAt.get());
        map.put("lastError", lastError.get());
        return map;
    }
}
