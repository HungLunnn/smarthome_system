package com.smarthome.smarthomebacked.service.ai;

/**
 * Adapter contract for external LLM providers (OpenAI, Gemini OpenAI-compat, Groq, Ollama) (B6).
 */
public interface AiProviderAdapter {

    record ProviderResult(boolean success, String content, String providerName, String errorReason) {
        public static ProviderResult ok(String content, String providerName) {
            return new ProviderResult(true, content, providerName, null);
        }

        public static ProviderResult failure(String providerName, String errorReason) {
            return new ProviderResult(false, null, providerName, errorReason);
        }
    }

    boolean isConfigured();

    ProviderResult complete(String systemPrompt, String userPrompt);

    default ProviderResult transcribeAudio(String audioBase64, String mimeType) {
        return ProviderResult.failure("voice", "Voice transcription is not supported by this provider");
    }
}
