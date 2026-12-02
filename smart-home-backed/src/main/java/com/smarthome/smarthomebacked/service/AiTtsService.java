package com.smarthome.smarthomebacked.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Vietnamese Text-to-Speech synthesizer returning natural Vietnamese MP3 audio.
 * Ensures consistent Vietnamese voice output across all Android, iOS, and Web clients
 * even when the device OS does not have a local Vietnamese TTS voice pack installed.
 */
@Service
public class AiTtsService {

    private static final Logger log = LoggerFactory.getLogger(AiTtsService.class);
    private static final int MAX_TEXT_LENGTH = 600;
    private static final int MAX_CHUNK_LENGTH = 175;
    private static final int MAX_CACHE_ENTRIES = 64;

    private final HttpClient httpClient;
    private final Map<String, byte[]> cache = Collections.synchronizedMap(
            new LinkedHashMap<>(MAX_CACHE_ENTRIES + 1, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
                    return size() > MAX_CACHE_ENTRIES;
                }
            }
    );

    public AiTtsService() {
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(6))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public byte[] synthesizeVietnameseMp3(String rawText) {
        String clean = sanitizeText(rawText);
        if (clean.isBlank()) {
            throw new IllegalArgumentException("text is required");
        }

        byte[] cached = cache.get(clean);
        if (cached != null && cached.length > 0) {
            return cached;
        }

        List<String> chunks = splitIntoChunks(clean, MAX_CHUNK_LENGTH);
        ByteArrayOutputStream merged = new ByteArrayOutputStream();

        for (String chunk : chunks) {
            byte[] part = fetchGoogleTranslateTts(chunk);
            if (part.length > 0) {
                merged.writeBytes(part);
            }
        }

        byte[] result = merged.toByteArray();
        if (result.length == 0) {
            throw new IllegalStateException("Không thể tạo âm thanh giọng nói tiếng Việt.");
        }
        cache.put(clean, result);
        return result;
    }

    String sanitizeText(String raw) {
        if (raw == null) {
            return "";
        }
        String text = raw
                .replaceAll("[*_`#•·]+", " ")
                .replaceAll("(?i)°\\s*C", " độ C")
                .replace("%", " phần trăm")
                .replaceAll("(?i)\\blamp1\\b", "đèn phòng khách")
                .replaceAll("(?i)\\bfan1\\b", "quạt gió")
                .replaceAll("\\s+", " ")
                .trim();
        if (text.length() > MAX_TEXT_LENGTH) {
            text = text.substring(0, MAX_TEXT_LENGTH).trim();
        }
        return text;
    }

    List<String> splitIntoChunks(String text, int maxLen) {
        List<String> chunks = new ArrayList<>();
        String remaining = text.trim();
        while (remaining.length() > maxLen) {
            int splitIdx = -1;
            for (int i = maxLen; i >= maxLen / 2; i--) {
                char c = remaining.charAt(i);
                if (c == '.' || c == '!' || c == '?' || c == ';' || c == ',') {
                    splitIdx = i + 1;
                    break;
                }
            }
            if (splitIdx < 0) {
                splitIdx = remaining.lastIndexOf(' ', maxLen);
            }
            if (splitIdx <= 0) {
                splitIdx = maxLen;
            }
            chunks.add(remaining.substring(0, splitIdx).trim());
            remaining = remaining.substring(splitIdx).trim();
        }
        if (!remaining.isEmpty()) {
            chunks.add(remaining);
        }
        return chunks;
    }

    private byte[] fetchGoogleTranslateTts(String chunk) {
        try {
            String encoded = URLEncoder.encode(chunk, StandardCharsets.UTF_8);
            String url = "https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=" + encoded;
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(8))
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
                    .header("Referer", "https://translate.google.com/")
                    .GET()
                    .build();
            HttpResponse<byte[]> response = httpClient.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() >= 200 && response.statusCode() < 300 && response.body() != null) {
                return response.body();
            }
            log.warn("Vietnamese TTS upstream returned HTTP {}", response.statusCode());
            return new byte[0];
        } catch (Exception ex) {
            log.warn("Vietnamese TTS synthesis failed: {}", ex.getMessage());
            return new byte[0];
        }
    }
}
