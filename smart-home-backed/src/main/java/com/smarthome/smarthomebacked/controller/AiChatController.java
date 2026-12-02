package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.service.AiActionService;
import com.smarthome.smarthomebacked.service.AiChatService;
import com.smarthome.smarthomebacked.service.AiTtsService;
import com.smarthome.smarthomebacked.service.DeviceAvailabilityService;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import com.smarthome.smarthomebacked.service.SystemConfigService;
import com.smarthome.smarthomebacked.service.ai.AiProviderAdapter;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/ai")
public class AiChatController {

    private final AiChatService aiChatService;
    private final AiActionService aiActionService;
    private final AiTtsService aiTtsService;
    private final MqttDeviceService mqttDeviceService;
    private final DeviceAvailabilityService availabilityService;
    private final SystemConfigService systemConfigService;

    public AiChatController(AiChatService aiChatService,
                            AiActionService aiActionService,
                            AiTtsService aiTtsService,
                            MqttDeviceService mqttDeviceService,
                            DeviceAvailabilityService availabilityService,
                            SystemConfigService systemConfigService) {
        this.aiChatService = aiChatService;
        this.aiActionService = aiActionService;
        this.aiTtsService = aiTtsService;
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
        return buildChatResponse(question, null);
    }

    @PostMapping("/voice")
    public Map<String, Object> voice(@RequestBody(required = false) Map<String, Object> request) {
        String audioBase64 = request == null ? "" : String.valueOf(request.getOrDefault("audioBase64", "")).trim();
        String mimeType = request == null ? "audio/mp4" : String.valueOf(request.getOrDefault("mimeType", "audio/mp4")).trim();
        if (audioBase64.isBlank()) {
            throw new IllegalArgumentException("audioBase64 is required");
        }
        return transcribeAndRespond(audioBase64, mimeType);
    }

    @PostMapping(value = "/voice-file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> voiceFile(@RequestParam("file") MultipartFile file,
                                         @RequestParam(value = "mimeType", required = false) String mimeType) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Tệp ghi âm trống. Vui lòng nói rõ hơn rồi thử lại.");
        }
        byte[] bytes = file.getBytes();
        String resolvedMime = (mimeType != null && !mimeType.isBlank())
                ? mimeType.trim()
                : (file.getContentType() != null && !file.getContentType().isBlank()
                ? file.getContentType().trim()
                : "audio/mp4");
        String base64 = Base64.getEncoder().encodeToString(bytes);
        return transcribeAndRespond(base64, resolvedMime);
    }

    @GetMapping(value = "/tts", produces = "audio/mpeg")
    public ResponseEntity<byte[]> tts(@RequestParam("text") String text) {
        byte[] mp3 = aiTtsService.synthesizeVietnameseMp3(text);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, "audio/mpeg")
                .cacheControl(CacheControl.maxAge(10, TimeUnit.MINUTES).cachePublic())
                .body(mp3);
    }

    private Map<String, Object> transcribeAndRespond(String audioBase64, String mimeType) {
        AiProviderAdapter.ProviderResult transcription = aiChatService.transcribeVoice(audioBase64, mimeType);
        if (!transcription.success() || transcription.content() == null || transcription.content().isBlank()) {
            throw new IllegalArgumentException(
                    transcription.errorReason() != null
                            ? transcription.errorReason()
                            : "Không thể nhận diện giọng nói. Vui lòng thử lại."
            );
        }

        String transcript = transcription.content().trim();
        return buildChatResponse(transcript, transcript);
    }

    @PostMapping("/actions/{actionId}/confirm")
    public ResponseEntity<Map<String, Object>> confirmAction(@PathVariable String actionId) {
        return aiActionService.confirmAction(actionId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @PostMapping("/actions/{actionId}/cancel")
    public ResponseEntity<Map<String, Object>> cancelAction(@PathVariable String actionId) {
        return aiActionService.cancelAction(actionId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    private Map<String, Object> buildChatResponse(String question, String transcript) {
        AiChatService.AiReply reply = aiChatService.answerWithContext(
                question,
                mqttDeviceService.getLatestStatuses(),
                availabilityService.getAllAvailability(),
                systemConfigService.getConfig()
        );
        Map<String, Object> response = new LinkedHashMap<>();
        if (transcript != null) {
            response.put("transcript", transcript);
        }
        response.put("answer", reply.answer());
        response.put("source", reply.source());
        if (reply.fallbackReason() != null) {
            response.put("fallbackReason", reply.fallbackReason());
        }
        response.put("pendingActions", reply.pendingActions());
        response.put("requiresConfirmation", !reply.pendingActions().isEmpty());
        response.put("timestamp", Instant.now().toString());
        return response;
    }
}
