package com.smarthome.smarthomebacked.service.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceAvailabilityDto;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Builds structured system and user prompts for SmartHome AI Assistant (B6).
 */
@Component
public class AiPromptTemplate {

    private static final String SYSTEM_PROMPT = """
            Bạn là trợ lý AI của hệ thống Nhà thông minh (SmartHome IoT).
            Quy tắc bắt buộc:
            1. Trả lời bằng tiếng Việt ngắn gọn, rõ ràng, dễ hiểu (tối đa 5-6 dòng trừ khi người dùng hỏi chi tiết).
            2. Chỉ đưa ra nhận định dựa trên dữ liệu JSON thiết bị, cảm biến, trạng thái kết nối và cấu hình ngưỡng hiện có.
            3. Không bịa đặt giá trị cảm biến nếu trường đó chưa có trong dữ liệu; hãy nói rõ thiết bị chưa gửi dữ liệu.
            4. Đưa ra gợi ý thực tế về thoải mái và tiết kiệm điện (ví dụ bật/tắt quạt theo nhiệt độ, độ ẩm mục tiêu).
            """;

    private final ObjectMapper objectMapper;
    private final int maxContextDevices;

    public AiPromptTemplate(ObjectMapper objectMapper,
                            @Value("${ai.max-context-devices:20}") int maxContextDevices) {
        this.objectMapper = objectMapper;
        this.maxContextDevices = Math.max(1, maxContextDevices);
    }

    public String systemPrompt() {
        return SYSTEM_PROMPT;
    }

    public String buildUserPrompt(String question,
                                  Map<String, DeviceStatusDto> statuses,
                                  Map<String, DeviceAvailabilityDto> availability,
                                  SystemConfigDto config) {
        Map<String, DeviceStatusDto> limitedStatuses = new LinkedHashMap<>();
        if (statuses != null) {
            statuses.entrySet().stream()
                    .limit(maxContextDevices)
                    .forEach(entry -> limitedStatuses.put(entry.getKey(), entry.getValue()));
        }

        Map<String, Object> context = new LinkedHashMap<>();
        context.put("devices", limitedStatuses);
        if (availability != null && !availability.isEmpty()) {
            context.put("availability", availability);
        }
        if (config != null) {
            context.put("config", config);
        }

        String contextJson;
        try {
            contextJson = objectMapper.writeValueAsString(context);
        } catch (JsonProcessingException ex) {
            contextJson = "{}";
        }

        return "Ngữ cảnh nhà thông minh hiện tại (JSON):\n" + contextJson + "\n\nCâu hỏi của người dùng: " + question;
    }
}
