package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.service.AiChatService;
import com.smarthome.smarthomebacked.service.DeviceAvailabilityService;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import com.smarthome.smarthomebacked.service.SystemConfigService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/ai")
public class AiChatController {

    private final AiChatService aiChatService;
    private final MqttDeviceService mqttDeviceService;
    private final DeviceAvailabilityService availabilityService;
    private final SystemConfigService systemConfigService;

    public AiChatController(AiChatService aiChatService,
                            MqttDeviceService mqttDeviceService,
                            DeviceAvailabilityService availabilityService,
                            SystemConfigService systemConfigService) {
        this.aiChatService = aiChatService;
        this.mqttDeviceService = mqttDeviceService;
        this.availabilityService = availabilityService;
        this.systemConfigService = systemConfigService;
    }

    @PostMapping("/chat")
    public Map<String, Object> chat(@RequestBody(required = false) Map<String, Object> request) {
        String question = request == null ? "" : String.valueOf(request.getOrDefault("question", "")).trim();
        if (question.isBlank()) {
            throw new IllegalArgumentException("question is required");
        }
        AiChatService.AiReply reply = aiChatService.answerWithContext(
                question,
                mqttDeviceService.getLatestStatuses(),
                availabilityService.getAllAvailability(),
                systemConfigService.getConfig()
        );
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("answer", reply.answer());
        response.put("source", reply.source());
        if (reply.fallbackReason() != null) {
            response.put("fallbackReason", reply.fallbackReason());
        }
        response.put("timestamp", Instant.now().toString());
        return response;
    }
}
