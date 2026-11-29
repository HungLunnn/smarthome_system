package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.service.MqttConnectionState;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class HealthController {

    private final MqttConnectionState mqttConnectionState;
    private final MqttDeviceService mqttDeviceService;

    @Value("${mqtt.broker-url:tcp://localhost:1883}")
    private String mqttBrokerUrl;

    public HealthController(MqttConnectionState mqttConnectionState,
                            MqttDeviceService mqttDeviceService) {
        this.mqttConnectionState = mqttConnectionState;
        this.mqttDeviceService = mqttDeviceService;
    }

    @GetMapping("/api/health")
    public Map<String, Object> health() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "UP");
        result.put("services", "smart-home-backend");
        result.put("mqttConnected", mqttConnectionState.isConnected());
        result.put("mqttBrokerUrl", mqttBrokerUrl);
        if (mqttConnectionState.getLastError() != null) {
            result.put("mqttError", mqttConnectionState.getLastError());
        }
        result.put("deviceCount", mqttDeviceService.getLatestStatuses().size());
        result.put("timestamp", Instant.now().toString());
        return result;
    }
}
