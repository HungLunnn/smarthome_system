package com.smarthome.smarthomebacked.service.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.Map;

/**
 * OpenAI-compatible HTTP chat completions adapter with explicit timeout and error classification (B6).
 */
@Component
public class OpenAiCompatibleAdapter implements AiProviderAdapter {

    private static final Logger log = LoggerFactory.getLogger(OpenAiCompatibleAdapter.class);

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
        this.baseUrl = baseUrl == null ? "https://api.openai.com/v1" : baseUrl.replaceAll("/$", "");
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model;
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

    @Override
    public ProviderResult complete(String systemPrompt, String userPrompt) {
        if (!enabled) {
            return ProviderResult.failure("openai", "AI provider is disabled via configuration");
        }
        if (apiKey.isBlank()) {
            return ProviderResult.failure("openai", "AI_API_KEY is not configured");
        }

        try {
            String requestBody = objectMapper.writeValueAsString(Map.of(
                    "model", model,
                    "messages", new Object[]{
                            Map.of("role", "system", "content", systemPrompt),
                            Map.of("role", "user", "content", userPrompt)
                    },
                    "temperature", 0.3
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
                log.warn("AI provider rate limited (HTTP 429)");
                return ProviderResult.failure("openai", "AI provider rate limited (HTTP 429)");
            }
            if (statusCode < 200 || statusCode >= 300) {
                log.warn("AI provider returned HTTP {}", statusCode);
                return ProviderResult.failure("openai", "AI provider returned HTTP " + statusCode);
            }

            JsonNode content = objectMapper.readTree(response.body())
                    .path("choices").path(0).path("message").path("content");
            if (content.isTextual() && !content.asText().isBlank()) {
                return ProviderResult.ok(content.asText().trim(), "openai");
            }
            return ProviderResult.failure("openai", "AI provider returned empty completion content");
        } catch (HttpTimeoutException ex) {
            log.warn("AI provider timed out after {}s", timeoutSeconds);
            return ProviderResult.failure("openai", "AI request timed out after " + timeoutSeconds + "s");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("AI provider request interrupted");
            return ProviderResult.failure("openai", "AI request was interrupted");
        } catch (Exception ex) {
            log.warn("AI provider request failed: {}", ex.getMessage());
            return ProviderResult.failure("openai", "AI request error: " + ex.getMessage());
        }
    }
}
