package com.smarthome.smarthomebacked.service.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * OpenAI-compatible HTTP chat completions adapter (OpenAI, Gemini, Groq, Ollama)
 * plus multimodal audio transcription (Gemini native generateContent & OpenAI/Groq Whisper).
 */
@Component
public class OpenAiCompatibleAdapter implements AiProviderAdapter {

    private static final Logger log = LoggerFactory.getLogger(OpenAiCompatibleAdapter.class);
    private static final List<String> GEMINI_FALLBACK_MODELS = List.of(
            "gemini-3-flash-preview",
            "gemini-3.1-flash-lite-preview",
            "gemini-flash-latest"
    );

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String baseUrl;
    private final String apiKey;
    private final String model;
    private final boolean enabled;
    private final int timeoutSeconds;

    public OpenAiCompatibleAdapter(ObjectMapper objectMapper,
                                   @Value("${ai.base-url:https://api.openai.com/v1}") String baseUrl,
                                   @Value("${ai.api-key:}") String apiKey,
                                   @Value("${ai.model:gpt-4o-mini}") String model,
                                   @Value("${ai.enabled:true}") boolean enabled,
                                   @Value("${ai.timeout-seconds:20}") int timeoutSeconds) {
        this.objectMapper = objectMapper;
        this.baseUrl = baseUrl == null ? "https://api.openai.com/v1" : baseUrl.trim().replaceAll("/$", "");
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model == null ? "gpt-4o-mini" : model.trim();
        this.enabled = enabled;
        this.timeoutSeconds = Math.max(1, timeoutSeconds);
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(this.timeoutSeconds))
                .build();
    }

    @Override
    public boolean isConfigured() {
        return enabled && !apiKey.isBlank();
    }

    private boolean isGemini() {
        return baseUrl.contains("generativelanguage.googleapis.com");
    }

    private boolean isGroq() {
        return baseUrl.contains("api.groq.com");
    }

    private String resolveProviderLabel() {
        if (isGemini()) {
            return "gemini";
        }
        if (isGroq()) {
            return "groq";
        }
        return "openai";
    }

    private List<String> resolveCandidateModels() {
        if (!isGemini()) {
            return List.of(model);
        }
        Set<String> ordered = new LinkedHashSet<>();
        if (!model.isBlank()) {
            ordered.add(model);
        }
        ordered.addAll(GEMINI_FALLBACK_MODELS);
        return new ArrayList<>(ordered);
    }

    private String normalizeAudioMimeType(String rawMime) {
        if (rawMime == null || rawMime.isBlank()) {
            return "audio/mp4";
        }
        String lower = rawMime.trim().toLowerCase(Locale.ROOT);
        int semi = lower.indexOf(';');
        if (semi > 0) {
            lower = lower.substring(0, semi).trim();
        }
        return switch (lower) {
            case "audio/m4a", "audio/x-m4a", "audio/mp4a-latm", "application/octet-stream" -> "audio/mp4";
            case "audio/x-wav", "audio/wave" -> "audio/wav";
            case "audio/mpeg" -> "audio/mp3";
            default -> lower;
        };
    }

    @Override
    public ProviderResult complete(String systemPrompt, String userPrompt) {
        String provider = resolveProviderLabel();
        if (!enabled) {
            return ProviderResult.failure(provider, "AI provider is disabled via configuration");
        }
        if (apiKey.isBlank()) {
            return ProviderResult.failure(provider, "AI_API_KEY is not configured");
        }

        List<String> modelsToTry = resolveCandidateModels();
        ProviderResult lastFailure = ProviderResult.failure(provider, "AI request failed");

        for (String candidateModel : modelsToTry) {
            ProviderResult attempt = completeWithModel(provider, candidateModel, systemPrompt, userPrompt);
            if (attempt.success()) {
                return attempt;
            }
            lastFailure = attempt;
            String err = attempt.errorReason() == null ? "" : attempt.errorReason();
            boolean retryable = err.contains("HTTP 404") || err.contains("HTTP 429") || err.contains("HTTP 503");
            if (!retryable) {
                return attempt;
            }
        }
        return lastFailure;
    }

    private ProviderResult completeWithModel(String provider, String targetModel, String systemPrompt, String userPrompt) {
        try {
            String requestBody = objectMapper.writeValueAsString(Map.of(
                    "model", targetModel,
                    "messages", new Object[]{
                            Map.of("role", "system", "content", systemPrompt),
                            Map.of("role", "user", "content", userPrompt)
                    },
                    "temperature", 0.25
            ));

            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/chat/completions"))
                    .timeout(Duration.ofSeconds(timeoutSeconds))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            int statusCode = response.statusCode();
            if (statusCode == 429) {
                log.warn("AI provider ({}) model={} rate limited (HTTP 429)", provider, targetModel);
                return ProviderResult.failure(provider, "AI provider rate limited (HTTP 429)");
            }
            if (statusCode < 200 || statusCode >= 300) {
                log.warn("AI provider ({}) model={} returned HTTP {}", provider, targetModel, statusCode);
                return ProviderResult.failure(provider, "AI provider returned HTTP " + statusCode);
            }

            JsonNode content = objectMapper.readTree(response.body())
                    .path("choices").path(0).path("message").path("content");
            if (content.isTextual() && !content.asText().isBlank()) {
                return ProviderResult.ok(content.asText().trim(), provider);
            }
            return ProviderResult.failure(provider, "AI provider returned empty completion content");
        } catch (HttpTimeoutException ex) {
            log.warn("AI provider timed out after {}s", timeoutSeconds);
            return ProviderResult.failure(provider, "AI request timed out after " + timeoutSeconds + "s");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("AI provider request interrupted");
            return ProviderResult.failure(provider, "AI request was interrupted");
        } catch (Exception ex) {
            log.warn("AI provider request failed: {}", ex.getMessage());
            return ProviderResult.failure(provider, "AI request error: " + ex.getMessage());
        }
    }

    @Override
    public ProviderResult transcribeAudio(String audioBase64, String mimeType) {
        String provider = resolveProviderLabel();
        if (!isConfigured()) {
            return ProviderResult.failure(provider, "Chưa cấu hình AI_API_KEY trên backend để nhận diện giọng nói từ điện thoại.");
        }
        if (audioBase64 == null || audioBase64.isBlank()) {
            return ProviderResult.failure(provider, "Dữ liệu âm thanh trống.");
        }

        String safeMime = normalizeAudioMimeType(mimeType);

        if (isGemini()) {
            return transcribeWithGeminiFallback(audioBase64, safeMime);
        }
        return transcribeWithWhisperCompatible(provider, audioBase64, safeMime);
    }

    private ProviderResult transcribeWithGeminiFallback(String audioBase64, String safeMime) {
        List<String> modelsToTry = resolveCandidateModels();
        int lastHttpStatus = 0;

        for (String candidateModel : modelsToTry) {
            try {
                String endpoint = "https://generativelanguage.googleapis.com/v1beta/models/"
                        + candidateModel + ":generateContent?key=" + apiKey;
                Map<String, Object> body = Map.of(
                        "contents", List.of(Map.of(
                                "parts", List.of(
                                        Map.of("text", "Hãy nghe đoạn âm thanh và chép chính xác nội dung câu nói thành văn bản tiếng Việt có dấu. Chỉ trả về đúng lời nói tiếng Việt, tuyệt đối không dịch sang tiếng Anh và không giải thích thêm."),
                                        Map.of("inline_data", Map.of(
                                                "mime_type", safeMime,
                                                "data", audioBase64
                                        ))
                                )
                        ))
                );
                String payload = objectMapper.writeValueAsString(body);
                HttpRequest request = HttpRequest.newBuilder(URI.create(endpoint))
                        .timeout(Duration.ofSeconds(Math.max(timeoutSeconds, 25)))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(payload))
                        .build();
                HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
                lastHttpStatus = response.statusCode();

                if (lastHttpStatus >= 200 && lastHttpStatus < 300) {
                    JsonNode textNode = objectMapper.readTree(response.body())
                            .path("candidates").path(0).path("content").path("parts").path(0).path("text");
                    if (textNode.isTextual() && !textNode.asText().isBlank()) {
                        return ProviderResult.ok(textNode.asText().trim(), "gemini");
                    }
                    return ProviderResult.failure("gemini", "Không nghe rõ nội dung giọng nói. Bạn hãy nói gần micro hơn nhé.");
                }

                log.warn("Gemini voice model={} mime={} returned HTTP {}", candidateModel, safeMime, lastHttpStatus);
                if (lastHttpStatus != 404 && lastHttpStatus != 429 && lastHttpStatus != 503) {
                    return ProviderResult.failure("gemini", formatVoiceHttpError(lastHttpStatus));
                }
            } catch (HttpTimeoutException ex) {
                log.warn("Gemini voice model={} timed out", candidateModel);
                lastHttpStatus = 504;
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                return ProviderResult.failure("gemini", "Yêu cầu nhận diện giọng nói bị gián đoạn.");
            } catch (Exception ex) {
                log.warn("Gemini audio transcription failed on {}: {}", candidateModel, ex.getMessage());
                return ProviderResult.failure("gemini", "Lỗi nhận diện giọng nói: " + ex.getMessage());
            }
        }

        return ProviderResult.failure("gemini", formatVoiceHttpError(lastHttpStatus));
    }

    private ProviderResult transcribeWithWhisperCompatible(String provider, String audioBase64, String safeMime) {
        try {
            byte[] audioBytes = Base64.getDecoder().decode(audioBase64);
            String ext = safeMime.contains("wav") ? "wav" : (safeMime.contains("mp3") ? "mp3" : "m4a");
            String whisperModel = isGroq() ? "whisper-large-v3-turbo" : "whisper-1";
            String boundary = "----SmartHomeVoice" + UUID.randomUUID().toString().replace("-", "");

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            writeMultipartField(out, boundary, "model", whisperModel);
            writeMultipartField(out, boundary, "language", "vi");
            out.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(("Content-Disposition: form-data; name=\"file\"; filename=\"voice." + ext + "\"\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(("Content-Type: " + safeMime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(audioBytes);
            out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/audio/transcriptions"))
                    .timeout(Duration.ofSeconds(Math.max(timeoutSeconds, 25)))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                    .POST(HttpRequest.BodyPublishers.ofByteArray(out.toByteArray()))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("Whisper voice ({}) returned HTTP {}", provider, response.statusCode());
                return ProviderResult.failure(provider, formatVoiceHttpError(response.statusCode()));
            }
            JsonNode textNode = objectMapper.readTree(response.body()).path("text");
            if (textNode.isTextual() && !textNode.asText().isBlank()) {
                return ProviderResult.ok(textNode.asText().trim(), provider);
            }
            return ProviderResult.failure(provider, "Không nghe rõ nội dung giọng nói. Bạn hãy thử nói lại nhé.");
        } catch (Exception ex) {
            log.warn("Whisper audio transcription failed: {}", ex.getMessage());
            return ProviderResult.failure(provider, "Lỗi nhận diện giọng nói: " + ex.getMessage());
        }
    }

    private void writeMultipartField(ByteArrayOutputStream out, String boundary, String name, String value) throws Exception {
        out.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
        out.write(("Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        out.write((value + "\r\n").getBytes(StandardCharsets.UTF_8));
    }

    private String formatVoiceHttpError(int statusCode) {
        if (statusCode == 429) {
            return "API key Gemini đã hết lượt miễn phí trong ngày (Free Tier giới hạn 20 lượt/ngày). Bạn có thể bấm nút Micro trên bàn phím điện thoại để nhập giọng nói tiếng Việt miễn phí, hoặc đổi sang Groq API key (14.400 lượt/ngày).";
        }
        if (statusCode == 503 || statusCode == 504) {
            return "Máy chủ AI nhận diện giọng nói đang quá tải tạm thời. Vui lòng thử lại sau vài giây.";
        }
        if (statusCode == 400) {
            return "Đoạn ghi âm quá ngắn hoặc không hợp lệ. Hãy bấm Micro, nói rõ câu lệnh (1-2 giây) rồi bấm Dừng.";
        }
        return "Không thể nhận diện giọng nói (HTTP " + statusCode + "). Vui lòng thử lại.";
    }
}
