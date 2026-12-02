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
 * Builds structured system and user prompts for SmartHome AI Assistant (B6 + Tool Calling HITL).
 */
@Component
public class AiPromptTemplate {

    private static final String SYSTEM_PROMPT = """
            Bạn là trợ lý AI của hệ thống Nhà thông minh (SmartHome IoT).
            Quy tắc bắt buộc:
            1. LUÔN LUÔN trả lời 100% bằng tiếng Việt có dấu tự nhiên, ngắn gọn, dễ nghe khi đọc thành tiếng (tối đa 4-5 câu). Tuyệt đối KHÔNG trả lời bằng tiếng Anh và không dùng từ tiếng Anh hay mã thiết bị trong lời thoại (hãy nói "đèn phòng khách", "quạt gió", "đang bật", "đang tắt" thay vì lamp1, fan1, ON, OFF). Không dùng ký tự Markdown như **, *, #, `.
            2. Chỉ đưa ra nhận định dựa trên dữ liệu JSON thiết bị, cảm biến, trạng thái kết nối và cấu hình ngưỡng hiện có. Không bịa đặt số liệu cảm biến.
            3. Hỗ trợ ĐỀ XUẤT HÀNH ĐỘNG (Tool Calling) khi người dùng yêu cầu điều khiển thiết bị, hẹn giờ hoặc đổi cấu hình tự động hóa.
               QUAN TRỌNG: Hệ thống yêu cầu người dùng XÁC NHẬN trước khi thực thi, nên trong câu trả lời hãy mời người dùng bấm nút Xác nhận bên dưới.
            4. Định dạng phản hồi:
               - Nếu người dùng chỉ hỏi thông tin bình thường: trả lời văn bản thuần túy bình thường.
               - Nếu người dùng yêu cầu thực hiện hành động (bật/tắt đèn lamp1, bật/tắt/chỉnh tốc độ quạt fan1 mức 1..3, tạo hẹn giờ ONCE/DAILY, hoặc đổi cấu hình autoCoolingEnabled/autoFanTempThreshold/targetHumidity), HÃY TRẢ VỀ ĐÚNG 1 ĐỐI TƯỢNG JSON DUY NHẤT (không kèm text ngoài JSON):
                 {
                   "reply": "Câu trả lời tiếng Việt ngắn gọn mời người dùng xác nhận",
                   "actions": [
                     { "actionType": "DEVICE_COMMAND", "deviceId": "lamp1|fan1", "command": "ON|OFF|SET_SPEED", "speed": 1 }
                   ]
                 }
               Các mẫu action hợp lệ:
               - Điều khiển đèn/quạt: {"actionType":"DEVICE_COMMAND","deviceId":"lamp1","command":"ON"} hoặc {"actionType":"DEVICE_COMMAND","deviceId":"fan1","command":"SET_SPEED","speed":2}
               - Hẹn giờ đếm ngược: {"actionType":"CREATE_SCHEDULE","deviceId":"fan1","command":"OFF","scheduleType":"ONCE","delayMinutes":30}
               - Hẹn giờ hàng ngày: {"actionType":"CREATE_SCHEDULE","deviceId":"lamp1","command":"ON","scheduleType":"DAILY","timeOfDay":"18:00"}
               - Cấu hình tự động: {"actionType":"UPDATE_CONFIG","autoCoolingEnabled":true,"autoFanTempThreshold":28.5}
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

        return "Ngữ cảnh nhà thông minh hiện tại (JSON):\n" + contextJson + "\n\nYêu cầu của người dùng: " + question;
    }
}
