package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.dto.DeviceAvailabilityDto;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import com.smarthome.smarthomebacked.service.ai.AiPromptTemplate;
import com.smarthome.smarthomebacked.service.ai.AiProviderAdapter;
import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.Map;

@Service
public class AiChatService {

    public record AiReply(String answer, String source, String fallbackReason) {}

    private final AiProviderAdapter providerAdapter;
    private final AiPromptTemplate promptTemplate;
    private final IntegrationMetricsService metricsService;

    public AiChatService(AiProviderAdapter providerAdapter,
                         AiPromptTemplate promptTemplate,
                         IntegrationMetricsService metricsService) {
        this.providerAdapter = providerAdapter;
        this.promptTemplate = promptTemplate;
        this.metricsService = metricsService;
    }

    public String answer(String question, Map<String, DeviceStatusDto> statuses) {
        return answerWithContext(question, statuses, Map.of(), null).answer();
    }

    public AiReply answerWithMetadata(String question, Map<String, DeviceStatusDto> statuses) {
        return answerWithContext(question, statuses, Map.of(), null);
    }

    public AiReply answerWithContext(String question,
                                     Map<String, DeviceStatusDto> statuses,
                                     Map<String, DeviceAvailabilityDto> availability,
                                     SystemConfigDto config) {
        metricsService.recordAiRequest();

        if (!providerAdapter.isConfigured()) {
            return new AiReply(localAnswer(question, statuses, config), "local", "AI_API_KEY not configured");
        }

        String systemPrompt = promptTemplate.systemPrompt();
        String userPrompt = promptTemplate.buildUserPrompt(question, statuses, availability, config);
        AiProviderAdapter.ProviderResult result = providerAdapter.complete(systemPrompt, userPrompt);

        if (result.success() && result.content() != null && !result.content().isBlank()) {
            return new AiReply(result.content(), result.providerName(), null);
        }

        String reason = result.errorReason() != null ? result.errorReason() : "Unknown provider error";
        metricsService.recordAiFallback(reason);
        return new AiReply(localAnswer(question, statuses, config), "local", reason);
    }

    private String localAnswer(String question, Map<String, DeviceStatusDto> statuses, SystemConfigDto config) {
        if (statuses == null || statuses.isEmpty()) {
            return "Hiện tại hệ thống chưa nhận được dữ liệu thiết bị hay cảm biến nào từ backend. "
                    + "Bạn hãy thử bật/tắt đèn, quạt hoặc gửi dữ liệu cảm biến trong mục Cài đặt để tôi có thể phân tích chính xác hơn.";
        }

        DeviceStatusDto temp = findDevice(statuses, "temperature", "temp");
        DeviceStatusDto hum = findDevice(statuses, "humidity", "hum");
        DeviceStatusDto light = findDevice(statuses, "light", "lamp");
        DeviceStatusDto fan = findDevice(statuses, "fan", "quat");

        String q = question.toLowerCase(Locale.ROOT);
        StringBuilder sb = new StringBuilder();

        boolean askedTemp = q.contains("nhiệt") || q.contains("nhiet") || q.contains("nóng") || q.contains("lạnh") || q.contains("temp");
        boolean askedHum = q.contains("ẩm") || q.contains("am") || q.contains("khô") || q.contains("hum");
        boolean askedLight = q.contains("đèn") || q.contains("den") || q.contains("sáng") || q.contains("light") || q.contains("lamp");
        boolean askedFan = q.contains("quạt") || q.contains("quat") || q.contains("gió") || q.contains("fan");
        boolean askedEnergy = q.contains("điện") || q.contains("dien") || q.contains("tiết kiệm") || q.contains("tiet kiem") || q.contains("gợi ý") || q.contains("goi y");

        if (askedTemp) {
            appendTemperatureInfo(sb, temp);
        }
        if (askedHum) {
            appendHumidityInfo(sb, hum, config);
        }
        if (askedLight) {
            appendLightInfo(sb, light);
        }
        if (askedFan) {
            appendFanInfo(sb, fan);
        }
        if (askedEnergy) {
            appendAdvice(sb, temp, hum, light, fan, config);
        }

        if (sb.isEmpty()) {
            sb.append("Tổng quan ngôi nhà hiện tại:\n");
            appendTemperatureInfo(sb, temp);
            appendHumidityInfo(sb, hum, config);
            appendLightInfo(sb, light);
            appendFanInfo(sb, fan);
            appendAdvice(sb, temp, hum, light, fan, config);
        }

        return sb.toString().trim();
    }

    private DeviceStatusDto findDevice(Map<String, DeviceStatusDto> statuses, String typeKeyword, String idKeyword) {
        for (DeviceStatusDto dto : statuses.values()) {
            String type = dto.getType() == null ? "" : dto.getType().toLowerCase(Locale.ROOT);
            String id = dto.getDeviceId() == null ? "" : dto.getDeviceId().toLowerCase(Locale.ROOT);
            if (type.equals(typeKeyword) || id.contains(idKeyword) || id.contains(typeKeyword)) {
                return dto;
            }
        }
        return null;
    }

    private void appendTemperatureInfo(StringBuilder sb, DeviceStatusDto temp) {
        if (temp == null || temp.getValue() == null) {
            sb.append("• Nhiệt độ: Chưa có dữ liệu từ cảm biến.\n");
            return;
        }
        double t = temp.getValue();
        String assessment = t < 20 ? "khá lạnh" : (t <= 27 ? "lý tưởng" : (t <= 29 ? "hơi ấm" : "nóng"));
        sb.append(String.format(Locale.ROOT, "• Nhiệt độ: %.1f°C (%s).\n", t, assessment));
    }

    private void appendHumidityInfo(StringBuilder sb, DeviceStatusDto hum, SystemConfigDto config) {
        if (hum == null || hum.getValue() == null) {
            sb.append("• Độ ẩm: Chưa có dữ liệu từ cảm biến.\n");
            return;
        }
        double h = hum.getValue();
        String assessment = h < 40 ? "khô" : (h <= 65 ? "lý tưởng" : "ẩm cao");
        String targetNote = (config != null && config.getTargetHumidity() != null)
                ? " · Mục tiêu: " + config.getTargetHumidity() + "%"
                : "";
        sb.append(String.format(Locale.ROOT, "• Độ ẩm: %.0f%% (%s%s).\n", h, assessment, targetNote));
    }

    private void appendLightInfo(StringBuilder sb, DeviceStatusDto light) {
        if (light == null) {
            sb.append("• Đèn: Chưa ghi nhận trạng thái.\n");
            return;
        }
        boolean isOn = "ON".equalsIgnoreCase(light.getStatus());
        sb.append("• Đèn (").append(light.getDeviceId()).append("): ")
                .append(isOn ? "Đang bật" : "Đang tắt").append(".\n");
    }

    private void appendFanInfo(StringBuilder sb, DeviceStatusDto fan) {
        if (fan == null) {
            sb.append("• Quạt: Chưa ghi nhận trạng thái.\n");
            return;
        }
        boolean isOn = "ON".equalsIgnoreCase(fan.getStatus());
        int speed = fan.getValue() == null ? (isOn ? 1 : 0) : (int) Math.round(fan.getValue());
        sb.append("• Quạt (").append(fan.getDeviceId()).append("): ")
                .append(isOn ? "Đang bật ở mức " + Math.max(1, speed) : "Đang tắt").append(".\n");
    }

    private void appendAdvice(StringBuilder sb, DeviceStatusDto temp, DeviceStatusDto hum,
                              DeviceStatusDto light, DeviceStatusDto fan, SystemConfigDto config) {
        boolean fanOn = fan != null && "ON".equalsIgnoreCase(fan.getStatus());
        boolean lightOn = light != null && "ON".equalsIgnoreCase(light.getStatus());
        double hotThreshold = (config != null && config.getAutoFanTempThreshold() != null)
                ? config.getAutoFanTempThreshold()
                : 29.0;
        int highHumThreshold = (config != null && config.getAlertHighHumidityThreshold() != null)
                ? config.getAlertHighHumidityThreshold()
                : 70;

        if (temp != null && temp.getValue() != null && temp.getValue() > hotThreshold && !fanOn) {
            sb.append(String.format(Locale.ROOT,
                    "💡 Gợi ý: Phòng đang nóng (>%.1f°C), bạn nên bật quạt mức 2 hoặc 3 để làm mát.\n", hotThreshold));
        } else if (temp != null && temp.getValue() != null && temp.getValue() < 22 && fanOn) {
            sb.append("💡 Gợi ý: Nhiệt độ đang mát (<22°C), bạn có thể tắt quạt để tiết kiệm điện.\n");
        } else if (hum != null && hum.getValue() != null && hum.getValue() > highHumThreshold && !fanOn) {
            sb.append("💡 Gợi ý: Độ ẩm cao (>").append(highHumThreshold)
                    .append("%), nên bật quạt thông gió giúp không khí khô thoáng.\n");
        } else if (lightOn && fanOn) {
            sb.append("💡 Gợi ý: Cả đèn và quạt đều đang bật — hãy tắt bớt thiết bị khi rời phòng để tiết kiệm điện.\n");
        } else {
            sb.append("💡 Môi trường và thiết bị trong nhà đang ở trạng thái ổn định.\n");
        }
    }
}
