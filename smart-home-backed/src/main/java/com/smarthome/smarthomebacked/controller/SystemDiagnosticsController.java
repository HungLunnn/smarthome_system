package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.service.DeviceAvailabilityService;
import com.smarthome.smarthomebacked.service.FirebaseRtdbService;
import com.smarthome.smarthomebacked.service.IntegrationMetricsService;
import com.smarthome.smarthomebacked.service.MqttConnectionState;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import com.smarthome.smarthomebacked.service.ai.AiProviderAdapter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Operational diagnostics endpoint for monitoring MQTT reconnects, idempotency, Firebase, and AI health (B7).
 */
@RestController
@RequestMapping("/api/system")
public class SystemDiagnosticsController {

    private final MqttConnectionState mqttConnectionState;
    private final IntegrationMetricsService metricsService;
    private final MqttDeviceService mqttDeviceService;
    private final DeviceAvailabilityService availabilityService;
    private final FirebaseRtdbService firebaseRtdbService;
    private final AiProviderAdapter aiProviderAdapter;

    @Value("${mqtt.broker-url:tcp://localhost:1883}")
    private String mqttBrokerUrl;

    public SystemDiagnosticsController(MqttConnectionState mqttConnectionState,
                                       IntegrationMetricsService metricsService,
                                       MqttDeviceService mqttDeviceService,
                                       DeviceAvailabilityService availabilityService,
                                       FirebaseRtdbService firebaseRtdbService,
                                       AiProviderAdapter aiProviderAdapter) {
        this.mqttConnectionState = mqttConnectionState;
        this.metricsService = metricsService;
        this.mqttDeviceService = mqttDeviceService;
        this.availabilityService = availabilityService;
        this.firebaseRtdbService = firebaseRtdbService;
        this.aiProviderAdapter = aiProviderAdapter;
    }

    @GetMapping("/diagnostics")
    public Map<String, Object> diagnostics() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "UP");
        result.put("timestamp", Instant.now().toString());
        result.put("mqtt", mqttConnectionState.snapshot(mqttBrokerUrl));
        result.put("firebase", Map.of(
                "enabled", firebaseRtdbService.isEnabled(),
                "rootPath", firebaseRtdbService.getRootPath()
        ));
        result.put("ai", Map.of(
                "externalProviderConfigured", aiProviderAdapter.isConfigured()
        ));
        result.put("devicesTracked", mqttDeviceService.getLatestStatuses().size());
        result.put("availabilityTracked", availabilityService.getAllAvailability().size());
        result.put("metrics", metricsService.snapshot());
        return result;
    }
}
