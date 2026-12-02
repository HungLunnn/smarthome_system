package com.smarthome.smarthomebacked.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceAvailabilityDto;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import com.smarthome.smarthomebacked.service.ai.AiPromptTemplate;
import com.smarthome.smarthomebacked.service.ai.AiProviderAdapter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class AiChatService {

    public record AiReply(
            String answer,
            String source,
            String fallbackReason,
            List<Map<String, Object>> pendingActions
    ) {
        public AiReply(String answer, String source, String fallbackReason) {
            this(answer, source, fallbackReason, List.of());
        }
    }

    private static final Pattern DELAY_MIN_PATTERN = Pattern.compile("sau\\s+(\\d{1,4})\\s*(phut|p\\b)");
    private static final Pattern TIME_HHMM_PATTERN = Pattern.compile("\\b([01]?\\d|2[0-3]):([0-5]\\d)\\b");
    private static final Pattern SPEED_PATTERN = Pattern.compile("(?:muc|so|cap|toc do|level)\\s*([1-3])");
    private static final Pattern TEMP_THRESHOLD_PATTERN = Pattern.compile("(\\d{2}(?:\\.\\d)?)\\s*(?:do|c\\b)");

    private final AiProviderAdapter providerAdapter;
    private final AiPromptTemplate promptTemplate;
    private final IntegrationMetricsService metricsService;
    private final AiActionService aiActionService;
    private final ObjectMapper objectMapper;

    public AiChatService(AiProviderAdapter providerAdapter,
                         AiPromptTemplate promptTemplate,
                         IntegrationMetricsService metricsService) {
        this(providerAdapter, promptTemplate, metricsService, null, new ObjectMapper());
    }

    @Autowired
    public AiChatService(AiProviderAdapter providerAdapter,
                         AiPromptTemplate promptTemplate,
                         IntegrationMetricsService metricsService,
                         AiActionService aiActionService,
                         ObjectMapper objectMapper) {
        this.providerAdapter = providerAdapter;
        this.promptTemplate = promptTemplate;
        this.metricsService = metricsService;
        this.aiActionService = aiActionService;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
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
            return buildLocalReply(question, statuses, config, "AI_API_KEY not configured");
        }

        String systemPrompt = promptTemplate.systemPrompt();
        String userPrompt = promptTemplate.buildUserPrompt(question, statuses, availability, config);
        AiProviderAdapter.ProviderResult result = providerAdapter.complete(systemPrompt, userPrompt);

        if (result.success() && result.content() != null && !result.content().isBlank()) {
            ParsedProviderResponse parsed = parseStructuredProviderResponse(result.content());
            List<Map<String, Object>> rawActions = parsed.actions();
            if (rawActions.isEmpty()) {
                // Supplement with deterministic local intent detection if user clearly asked for a device action
                rawActions = detectLocalIntentActions(question);
            }
            List<Map<String, Object>> staged = stageActions(rawActions);
            return new AiReply(parsed.reply(), result.providerName(), null, staged);
        }

        String reason = result.errorReason() != null ? result.errorReason() : "Unknown provider error";
        metricsService.recordAiFallback(reason);
        return buildLocalReply(question, statuses, config, reason);
    }

    public AiProviderAdapter.ProviderResult transcribeVoice(String audioBase64, String mimeType) {
        return providerAdapter.transcribeAudio(audioBase64, mimeType);
    }

    private AiReply buildLocalReply(String question,
                                    Map<String, DeviceStatusDto> statuses,
                                    SystemConfigDto config,
                                    String fallbackReason) {
        List<Map<String, Object>> detectedRaw = detectLocalIntentActions(question);
        List<Map<String, Object>> staged = stageActions(detectedRaw);

        if (!staged.isEmpty()) {
            StringBuilder sb = new StringBuilder("Tôi đã chuẩn bị yêu cầu điều khiển cho bạn:\n");
            for (Map<String, Object> action : staged) {
                sb.append("• ").append(action.get("summary")).append("\n");
            }
            sb.append("Vui lòng bấm \"Xác nhận\" bên dưới để hệ thống thực thi an toàn.");
            return new AiReply(sb.toString().trim(), "local", fallbackReason, staged);
        }

        return new AiReply(localAnswer(question, statuses, config), "local", fallbackReason, List.of());
    }

    private List<Map<String, Object>> stageActions(List<Map<String, Object>> rawActions) {
        if (aiActionService == null || rawActions == null || rawActions.isEmpty()) {
            return List.of();
        }
        return aiActionService.proposeActions(rawActions);
    }

    private ParsedProviderResponse parseStructuredProviderResponse(String rawContent) {
        String cleaned = rawContent.trim();
        if (cleaned.startsWith("```")) {
            cleaned = cleaned.replaceFirst("^```(?:json)?\\s*", "").replaceFirst("\\s*```$", "").trim();
        }

        int jsonStart = cleaned.indexOf('{');
        int jsonEnd = cleaned.lastIndexOf('}');
        if (jsonStart >= 0 && jsonEnd > jsonStart) {
            String candidate = cleaned.substring(jsonStart, jsonEnd + 1);
            try {
                JsonNode root = objectMapper.readTree(candidate);
                if (root.isObject() && root.has("reply")) {
                    String replyText = root.path("reply").asText("").trim();
                    List<Map<String, Object>> actions = new ArrayList<>();
                    JsonNode actionsNode = root.path("actions");
                    if (actionsNode.isArray()) {
                        for (JsonNode item : actionsNode) {
                            if (item.isObject()) {
                                actions.add(objectMapper.convertValue(item, new TypeReference<>() {}));
                            }
                        }
                    }
                    if (!replyText.isBlank()) {
                        return new ParsedProviderResponse(replyText, actions);
                    }
                }
            } catch (Exception ignored) {
                // fall back to treating response as plain text
            }
        }
        return new ParsedProviderResponse(rawContent.trim(), List.of());
    }

    /**
     * Deterministic Vietnamese command/intent parser (works offline or when AI_API_KEY is unset).
     * Never executes directly; returns action specs to be staged as PENDING_CONFIRMATION.
     */
    List<Map<String, Object>> detectLocalIntentActions(String question) {
        if (question == null || question.isBlank()) {
            return List.of();
        }
        String norm = normalizeVietnamese(question);
        List<Map<String, Object>> actions = new ArrayList<>();

        // Ignore pure status questions like "đèn và quạt đang bật hay tắt?"
        boolean isPureQuestion = (norm.contains("hay tat") || norm.contains("dang bat hay")
                || norm.contains("co dang") || norm.contains("trang thai") || norm.contains("bao nhieu"))
                && !norm.contains("giup") && !norm.contains("hay bat") && !norm.contains("hen");
        if (isPureQuestion) {
            return List.of();
        }

        boolean wantsTurnOn = norm.contains("bat ") || norm.contains("mo ") || norm.startsWith("bat") || norm.startsWith("mo ");
        boolean wantsTurnOff = norm.contains("tat ") || norm.contains("ngung ") || norm.contains("dung ") || norm.startsWith("tat");
        boolean mentionsLight = norm.contains("den") || norm.contains("lamp") || norm.contains("light");
        boolean mentionsFan = norm.contains("quat") || norm.contains("fan");
        boolean mentionsAutoCooling = norm.contains("lam mat tu dong") || norm.contains("auto cooling") || norm.contains("tu dong lam mat");

        // 1. Check schedule / countdown intent first
        Matcher delayMatcher = DELAY_MIN_PATTERN.matcher(norm);
        Matcher timeMatcher = TIME_HHMM_PATTERN.matcher(norm);
        boolean isScheduleIntent = norm.contains("hen") || norm.contains("lich") || delayMatcher.find() || timeMatcher.find();

        if (isScheduleIntent && (mentionsLight || mentionsFan) && (wantsTurnOn || wantsTurnOff)) {
            delayMatcher.reset();
            timeMatcher.reset();
            String deviceId = mentionsFan ? "fan1" : "lamp1";
            String command = wantsTurnOff && !wantsTurnOn ? "OFF" : "ON";
            Integer speed = extractSpeed(norm);
            if ("fan1".equals(deviceId) && "ON".equals(command) && speed != null) {
                command = "SET_SPEED";
            }

            if (delayMatcher.find()) {
                int mins = Integer.parseInt(delayMatcher.group(1));
                Map<String, Object> sched = new LinkedHashMap<>();
                sched.put("actionType", "CREATE_SCHEDULE");
                sched.put("deviceId", deviceId);
                sched.put("command", command);
                if (speed != null) {
                    sched.put("speed", speed);
                }
                sched.put("scheduleType", "ONCE");
                sched.put("delayMinutes", mins);
                actions.add(sched);
                return actions;
            }
            if (timeMatcher.find()) {
                String hh = String.format("%02d", Integer.parseInt(timeMatcher.group(1)));
                String mm = timeMatcher.group(2);
                Map<String, Object> sched = new LinkedHashMap<>();
                sched.put("actionType", "CREATE_SCHEDULE");
                sched.put("deviceId", deviceId);
                sched.put("command", command);
                if (speed != null) {
                    sched.put("speed", speed);
                }
                sched.put("scheduleType", "DAILY");
                sched.put("timeOfDay", hh + ":" + mm);
                actions.add(sched);
                return actions;
            }
        }

        // 2. Check Auto-Cooling config intent
        if (mentionsAutoCooling && (wantsTurnOn || wantsTurnOff)) {
            Map<String, Object> cfg = new LinkedHashMap<>();
            cfg.put("actionType", "UPDATE_CONFIG");
            cfg.put("autoCoolingEnabled", !wantsTurnOff || wantsTurnOn);
            Matcher tempMatcher = TEMP_THRESHOLD_PATTERN.matcher(norm);
            if (tempMatcher.find()) {
                cfg.put("autoFanTempThreshold", Double.parseDouble(tempMatcher.group(1)));
            }
            actions.add(cfg);
            return actions;
        }

        // 3. Direct light / fan command intents
        if (mentionsLight && (wantsTurnOn || wantsTurnOff)) {
            String cmd = (wantsTurnOff && !wantsTurnOn) ? "OFF" : "ON";
            actions.add(Map.of(
                    "actionType", "DEVICE_COMMAND",
                    "deviceId", "lamp1",
                    "command", cmd
            ));
        }

        Integer speed = extractSpeed(norm);
        if (mentionsFan && (wantsTurnOn || wantsTurnOff || speed != null)) {
            if (wantsTurnOff && !wantsTurnOn && speed == null) {
                actions.add(Map.of(
                        "actionType", "DEVICE_COMMAND",
                        "deviceId", "fan1",
                        "command", "OFF",
                        "speed", 0
                ));
            } else {
                int resolvedSpeed = speed != null ? speed : 1;
                actions.add(Map.of(
                        "actionType", "DEVICE_COMMAND",
                        "deviceId", "fan1",
                        "command", speed != null ? "SET_SPEED" : "ON",
                        "speed", resolvedSpeed
                ));
            }
        }

        return actions;
    }

    private Integer extractSpeed(String norm) {
        Matcher matcher = SPEED_PATTERN.matcher(norm);
        if (matcher.find()) {
            return Integer.parseInt(matcher.group(1));
        }
        return null;
    }

    private String normalizeVietnamese(String input) {
        String normalized = Normalizer.normalize(input, Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'D')
                .toLowerCase(Locale.ROOT);
        return normalized.replaceAll("\\s+", " ").trim();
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
        if (temp != null && temp.getValue() != null) {
            double v = temp.getValue();
            String label = v < 20 ? "lạnh" : (v <= 27 ? "lý tưởng" : (v > 29 ? "nóng" : "bình thường"));
            sb.append(String.format(Locale.ROOT, "• Nhiệt độ hiện tại: %.1f°C (%s).\n", v, label));
        } else {
            sb.append("• Chưa có dữ liệu nhiệt độ từ cảm biến.\n");
        }
    }

    private void appendHumidityInfo(StringBuilder sb, DeviceStatusDto hum, SystemConfigDto config) {
        if (hum != null && hum.getValue() != null) {
            double v = hum.getValue();
            String label = v < 40 ? "hơi khô" : (v <= 65 ? "lý tưởng" : "ẩm cao");
            String targetText = config != null && config.getTargetHumidity() != null
                    ? String.format(Locale.ROOT, " (ngưỡng mục tiêu %d%%)", config.getTargetHumidity())
                    : "";
            sb.append(String.format(Locale.ROOT, "• Độ ẩm hiện tại: %.0f%% (%s)%s.\n", v, label, targetText));
        } else {
            sb.append("• Chưa có dữ liệu độ ẩm từ cảm biến.\n");
        }
    }

    private void appendLightInfo(StringBuilder sb, DeviceStatusDto light) {
        if (light != null && light.getStatus() != null) {
            boolean on = "ON".equalsIgnoreCase(light.getStatus());
            sb.append("• Đèn phòng khách: ").append(on ? "Đang bật" : "Đang tắt").append(".\n");
        } else {
            sb.append("• Đèn phòng khách: chưa ghi nhận trạng thái.\n");
        }
    }

    private void appendFanInfo(StringBuilder sb, DeviceStatusDto fan) {
        if (fan != null && fan.getStatus() != null) {
            boolean on = "ON".equalsIgnoreCase(fan.getStatus());
            if (on) {
                int speed = fan.getValue() != null ? (int) Math.round(fan.getValue()) : 1;
                sb.append("• Quạt gió: Đang bật ở mức ").append(Math.max(1, speed)).append(".\n");
            } else {
                sb.append("• Quạt gió: Đang tắt.\n");
            }
        } else {
            sb.append("• Quạt gió: chưa ghi nhận trạng thái.\n");
        }
    }

    private void appendAdvice(StringBuilder sb,
                              DeviceStatusDto temp,
                              DeviceStatusDto hum,
                              DeviceStatusDto light,
                              DeviceStatusDto fan,
                              SystemConfigDto config) {
        boolean fanOn = fan != null && "ON".equalsIgnoreCase(fan.getStatus());
        boolean lightOn = light != null && "ON".equalsIgnoreCase(light.getStatus());
        double autoFanThreshold = config != null && config.getAutoFanTempThreshold() != null
                ? config.getAutoFanTempThreshold() : 29.0;

        if (temp != null && temp.getValue() != null && temp.getValue() > autoFanThreshold && !fanOn) {
            sb.append("• Gợi ý: Phòng đang nóng, bạn có thể nói \"Bật quạt mức 2\" để làm mát.\n");
        } else if (lightOn && temp != null && temp.getValue() != null && temp.getValue() <= 27) {
            sb.append("• Gợi ý: Nếu không có người trong phòng, hãy tắt đèn để tiết kiệm điện.\n");
        } else if (hum != null && hum.getValue() != null && hum.getValue() > 75 && !fanOn) {
            sb.append("• Gợi ý: Độ ẩm khá cao, nên bật quạt thông gió để tránh ẩm mốc.\n");
        }
    }

    private record ParsedProviderResponse(String reply, List<Map<String, Object>> actions) {}
}
