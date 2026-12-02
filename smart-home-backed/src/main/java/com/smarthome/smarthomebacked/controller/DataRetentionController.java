package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.service.DataRetentionService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/**
 * REST endpoints for inspecting/triggering Data Retention (TTL + Hourly Rollup)
 * and querying downsampled hourly sensor statistics (B-11).
 */
@RestController
@RequestMapping("/api")
public class DataRetentionController {

    private final DataRetentionService dataRetentionService;

    public DataRetentionController(DataRetentionService dataRetentionService) {
        this.dataRetentionService = dataRetentionService;
    }

    @GetMapping("/system/retention")
    public Map<String, Object> getRetentionStatus() {
        return dataRetentionService.getPolicyAndStatus();
    }

    @PostMapping("/system/retention/run")
    public Map<String, Object> triggerRetentionNow() {
        return dataRetentionService.runRetentionCycle(Instant.now());
    }

    @GetMapping("/devices/sensors/hourly")
    public List<Map<String, Object>> getHourlySensorRollups(
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "48") int limit
    ) {
        Instant fromInstant = parseOptionalInstant(from, "from");
        Instant toInstant = parseOptionalInstant(to, "to");
        return dataRetentionService.getHourlyRollups(type, fromInstant, toInstant, limit);
    }

    private Instant parseOptionalInstant(String raw, String paramName) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(raw.trim());
        } catch (Exception ignored) {
            try {
                return OffsetDateTime.parse(raw.trim()).toInstant();
            } catch (Exception ex) {
                throw new IllegalArgumentException("Invalid ISO-8601 timestamp for '" + paramName + "': " + raw);
            }
        }
    }
}
