package com.smarthome.smarthomebacked.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.dto.DeviceAvailabilityDto;
import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Optional;

/**
 * REST synchronization layer for Firebase Realtime Database (B5).
 * Syncs device status, device availability, system config, and history.
 * MySQL remains the primary local source of truth; Firebase outages never block core flows.
 */
@Service
public class FirebaseRtdbService {

    private static final Logger log = LoggerFactory.getLogger(FirebaseRtdbService.class);

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final IntegrationMetricsService metricsService;
    private final boolean enabled;
    private final String databaseUrl;
    private final String authToken;
    private final String rootPath;

    public FirebaseRtdbService(ObjectMapper objectMapper,
                               IntegrationMetricsService metricsService,
                               @Value("${firebase.enabled:false}") boolean enabled,
                               @Value("${firebase.database-url:}") String databaseUrl,
                               @Value("${firebase.auth-token:}") String authToken,
                               @Value("${firebase.root-path:smart-home}") String rootPath,
                               @Value("${firebase.connect-timeout-seconds:5}") int timeoutSeconds) {
        this.objectMapper = objectMapper;
        this.metricsService = metricsService;
        this.enabled = enabled && databaseUrl != null && !databaseUrl.isBlank();
        this.databaseUrl = databaseUrl == null ? "" : databaseUrl.replaceAll("/$", "");
        this.authToken = authToken == null ? "" : authToken;
        this.rootPath = rootPath == null ? "smart-home" : rootPath.replaceAll("^/+|/+$", "");
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.max(timeoutSeconds, 1)))
                .build();
    }

    public boolean isEnabled() {
        return enabled;
    }

    public String getRootPath() {
        return rootPath;
    }

    public void saveStatus(DeviceStatusDto status) {
        if (!enabled || status == null || status.getDeviceId() == null) {
            return;
        }
        try {
            String encodedId = encodeKey(status.getDeviceId());
            String payload = objectMapper.writeValueAsString(status);
            put(rootPath + "/devices/" + encodedId, payload);
            put(rootPath + "/device_history/" + encodedId + "/" + System.currentTimeMillis(), payload);
            metricsService.recordFirebaseSuccess();
        } catch (Exception ex) {
            metricsService.recordFirebaseFailure(ex.getMessage());
            log.warn("Could not sync device status to Firebase RTDB: {}", ex.getMessage());
        }
    }

    public void saveAvailability(DeviceAvailabilityDto availability) {
        if (!enabled || availability == null || availability.getDeviceId() == null) {
            return;
        }
        try {
            String encodedId = encodeKey(availability.getDeviceId());
            String payload = objectMapper.writeValueAsString(availability);
            put(rootPath + "/availability/" + encodedId, payload);
            metricsService.recordFirebaseSuccess();
        } catch (Exception ex) {
            metricsService.recordFirebaseFailure(ex.getMessage());
            log.warn("Could not sync device availability to Firebase RTDB: {}", ex.getMessage());
        }
    }

    public void saveConfig(SystemConfigDto config) {
        if (!enabled || config == null) {
            return;
        }
        try {
            String payload = objectMapper.writeValueAsString(config);
            put(rootPath + "/config/default", payload);
            metricsService.recordFirebaseSuccess();
        } catch (Exception ex) {
            metricsService.recordFirebaseFailure(ex.getMessage());
            log.warn("Could not sync system config to Firebase RTDB: {}", ex.getMessage());
        }
    }

    public Optional<SystemConfigDto> fetchConfig() {
        if (!enabled) {
            return Optional.empty();
        }
        try {
            String body = get(rootPath + "/config/default");
            if (body == null || body.isBlank() || "null".equals(body.trim())) {
                return Optional.empty();
            }
            metricsService.recordFirebaseSuccess();
            return Optional.of(objectMapper.readValue(body, SystemConfigDto.class));
        } catch (Exception ex) {
            metricsService.recordFirebaseFailure(ex.getMessage());
            log.warn("Could not read system config from Firebase RTDB: {}", ex.getMessage());
            return Optional.empty();
        }
    }

    public void clearHistory(String deviceId) {
        if (!enabled) {
            return;
        }
        try {
            String target = deviceId == null
                    ? rootPath + "/device_history"
                    : rootPath + "/device_history/" + encodeKey(deviceId);
            delete(target);
            metricsService.recordFirebaseSuccess();
        } catch (Exception ex) {
            metricsService.recordFirebaseFailure(ex.getMessage());
            log.warn("Could not clear history in Firebase RTDB: {}", ex.getMessage());
        }
    }

    private String encodeKey(String key) {
        return key.replaceAll("[.$#\\[\\]/]", "_");
    }

    private String buildUrl(String path) {
        String url = databaseUrl + "/" + path + ".json";
        if (!authToken.isBlank()) {
            url += "?auth=" + URLEncoder.encode(authToken, StandardCharsets.UTF_8);
        }
        return url;
    }

    private String get(String path) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(buildUrl(path)))
                .timeout(Duration.ofSeconds(8))
                .header("Accept", "application/json")
                .GET()
                .build();
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("Firebase GET returned HTTP " + response.statusCode());
        }
        return response.body();
    }

    private void put(String path, String payload) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(buildUrl(path)))
                .timeout(Duration.ofSeconds(8))
                .header("Content-Type", "application/json")
                .PUT(HttpRequest.BodyPublishers.ofString(payload))
                .build();
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("Firebase PUT returned HTTP " + response.statusCode());
        }
    }

    private void delete(String path) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create(buildUrl(path)))
                .timeout(Duration.ofSeconds(8))
                .DELETE()
                .build();
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("Firebase DELETE returned HTTP " + response.statusCode());
        }
    }
}
