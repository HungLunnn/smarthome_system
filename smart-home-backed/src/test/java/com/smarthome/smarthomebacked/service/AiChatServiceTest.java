package com.smarthome.smarthomebacked.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import com.smarthome.smarthomebacked.service.ai.AiPromptTemplate;
import com.smarthome.smarthomebacked.service.ai.AiProviderAdapter;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class AiChatServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final AiPromptTemplate promptTemplate = new AiPromptTemplate(objectMapper, 20);

    @Test
    void shouldReturnExternalProviderAnswerWhenAdapterSucceeds() {
        AiProviderAdapter mockAdapter = new AiProviderAdapter() {
            @Override
            public boolean isConfigured() {
                return true;
            }

            @Override
            public ProviderResult complete(String systemPrompt, String userPrompt) {
                assertThat(systemPrompt).contains("SmartHome IoT");
                assertThat(userPrompt).contains("29.5");
                return ProviderResult.ok("Phòng đang 29.5°C, bạn nên bật quạt mức 2.", "openai");
            }
        };

        IntegrationMetricsService metrics = new IntegrationMetricsService();
        AiChatService service = new AiChatService(mockAdapter, promptTemplate, metrics);

        AiChatService.AiReply reply = service.answerWithContext(
                "Nhiệt độ bao nhiêu?",
                sampleStatuses(),
                Map.of(),
                sampleConfig()
        );

        assertThat(reply.source()).isEqualTo("openai");
        assertThat(reply.fallbackReason()).isNull();
        assertThat(reply.answer()).contains("29.5°C");
    }

    @Test
    void shouldFallbackGracefullyOnProviderTimeoutOrError() {
        AiProviderAdapter failingAdapter = new AiProviderAdapter() {
            @Override
            public boolean isConfigured() {
                return true;
            }

            @Override
            public ProviderResult complete(String systemPrompt, String userPrompt) {
                return ProviderResult.failure("openai", "AI request timed out after 20s");
            }
        };

        IntegrationMetricsService metrics = new IntegrationMetricsService();
        AiChatService service = new AiChatService(failingAdapter, promptTemplate, metrics);

        AiChatService.AiReply reply = service.answerWithContext(
                "Nhiệt độ và độ ẩm hiện tại thế nào?",
                sampleStatuses(),
                Map.of(),
                sampleConfig()
        );

        assertThat(reply.source()).isEqualTo("local");
        assertThat(reply.fallbackReason()).contains("timed out");
        assertThat(reply.answer()).contains("29.5°C").contains("65%").contains("55%");
        assertThat(metrics.snapshot().get("aiProviderFallbacks")).isEqualTo(1L);
    }

    private Map<String, DeviceStatusDto> sampleStatuses() {
        DeviceStatusDto temp = new DeviceStatusDto();
        temp.setDeviceId("temp1");
        temp.setRoomId("room1");
        temp.setType("temperature");
        temp.setStatus("ACTIVE");
        temp.setValue(29.5);
        temp.setUnit("C");

        DeviceStatusDto hum = new DeviceStatusDto();
        hum.setDeviceId("hum1");
        hum.setRoomId("room1");
        hum.setType("humidity");
        hum.setStatus("ACTIVE");
        hum.setValue(65.0);
        hum.setUnit("%");

        return Map.of("temp1", temp, "hum1", hum);
    }

    private SystemConfigDto sampleConfig() {
        SystemConfigDto cfg = new SystemConfigDto();
        cfg.setRoomName("Phòng khách");
        cfg.setTargetHumidity(55);
        cfg.setAutoFanTempThreshold(29.0);
        cfg.setAlertHighHumidityThreshold(75);
        return cfg;
    }
}
