package com.smarthome.smarthomebacked.service;

import jakarta.annotation.PreDestroy;
import org.eclipse.paho.client.mqttv3.IMqttClient;
import org.eclipse.paho.client.mqttv3.MqttConnectOptions;
import org.eclipse.paho.client.mqttv3.MqttException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.integration.mqtt.core.MqttPahoClientFactory;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.UUID;

/**
 * Persistent reusable MQTT publisher client (B-5) with idempotency tracking and graceful fallback.
 */
@Service
public class MqttPublisherService {

    public enum PublishResult {
        PUBLISHED,
        DUPLICATE_SKIPPED,
        BROKER_UNAVAILABLE
    }

    private static final Logger log = LoggerFactory.getLogger(MqttPublisherService.class);

    private final MqttPahoClientFactory mqttClientFactory;
    private final MqttCommandTracker mqttCommandTracker;
    private final MqttConnectionState mqttConnectionState;
    private final IntegrationMetricsService metricsService;
    private final Object clientLock = new Object();
    private final String persistentClientId = "smart-home-backend-pub-" + UUID.randomUUID();
    private IMqttClient persistentClient;

    @Value("${mqtt.broker-url}")
    private String brokerUrl;

    @Value("${mqtt.fallback-to-local-state:true}")
    private boolean fallbackToLocalState;

    public MqttPublisherService(MqttPahoClientFactory mqttClientFactory,
                                MqttCommandTracker mqttCommandTracker,
                                MqttConnectionState mqttConnectionState,
                                IntegrationMetricsService metricsService) {
        this.mqttClientFactory = mqttClientFactory;
        this.mqttCommandTracker = mqttCommandTracker;
        this.mqttConnectionState = mqttConnectionState;
        this.metricsService = metricsService;
    }

    public void publish(String topic, String payload) {
        publish(topic, payload, null, null, null);
    }

    public void publish(String topic, String payload, String deviceId, String roomId, String command) {
        publishWithResult(topic, payload, deviceId, roomId, command, null);
    }

    public PublishResult publishWithResult(String topic, String payload, String deviceId, String roomId, String commandKey) {
        return publishWithResult(topic, payload, deviceId, roomId, commandKey, null);
    }

    public PublishResult publishWithResult(String topic, String payload, String deviceId, String roomId,
                                           String commandKey, String idempotencyKey) {
        if (topic == null || topic.isBlank()) {
            throw new IllegalArgumentException("Topic cannot be blank");
        }

        if (payload == null) {
            throw new IllegalArgumentException("Payload cannot be null");
        }

        Instant now = Instant.now();
        if (!mqttCommandTracker.tryAcquireIdempotencyKey(idempotencyKey, now)) {
            metricsService.recordMqttCommandDeduplicated();
            return PublishResult.DUPLICATE_SKIPPED;
        }

        if (deviceId != null && roomId != null && commandKey != null) {
            boolean allowed = mqttCommandTracker.tryPublish(deviceId, roomId, commandKey, now);
            if (!allowed) {
                metricsService.recordMqttCommandDeduplicated();
                log.info("Skip duplicate MQTT command for deviceId={}, roomId={}, command={}", deviceId, roomId, commandKey);
                return PublishResult.DUPLICATE_SKIPPED;
            }
        }

        synchronized (clientLock) {
            try {
                IMqttClient client = getOrConnectClient();
                client.publish(topic, payload.getBytes(StandardCharsets.UTF_8), 1, false);
                mqttConnectionState.markConnected();
                metricsService.recordMqttCommandPublished();
                log.info("Published MQTT message to topic {}: {}", topic, payload);
                return PublishResult.PUBLISHED;
            } catch (MqttException ex) {
                closeClientQuietly();
                mqttConnectionState.markDisconnected(ex.getMessage());
                if (fallbackToLocalState) {
                    metricsService.recordMqttFallbackSave(ex.getMessage());
                    log.warn("MQTT broker unavailable when publishing to topic {} (fallback local state enabled): {}", topic, ex.getMessage());
                    return PublishResult.BROKER_UNAVAILABLE;
                }
                log.error("Failed to publish MQTT message to topic {}: {}", topic, payload, ex);
                throw new RuntimeException("Cannot publish MQTT message", ex);
            }
        }
    }

    private IMqttClient getOrConnectClient() throws MqttException {
        if (persistentClient == null) {
            persistentClient = mqttClientFactory.getClientInstance(brokerUrl, persistentClientId);
        }
        if (!persistentClient.isConnected()) {
            MqttConnectOptions options = mqttClientFactory.getConnectionOptions();
            if (options != null) {
                persistentClient.connect(options);
            } else {
                persistentClient.connect();
            }
        }
        return persistentClient;
    }

    @PreDestroy
    public void shutdown() {
        synchronized (clientLock) {
            closeClientQuietly();
        }
    }

    private void closeClientQuietly() {
        if (persistentClient != null) {
            try {
                if (persistentClient.isConnected()) {
                    persistentClient.disconnectForcibly(500, 500);
                }
            } catch (MqttException ignored) {
                // ignore disconnect error
            }
            try {
                persistentClient.close();
            } catch (MqttException ignored) {
                // ignore close error
            }
            persistentClient = null;
        }
    }
}
