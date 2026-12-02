package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.service.DeviceScheduleService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * REST endpoints for managing device timers and daily schedules (B-12).
 */
@RestController
@RequestMapping("/api/schedules")
public class DeviceScheduleController {

    private final DeviceScheduleService scheduleService;

    public DeviceScheduleController(DeviceScheduleService scheduleService) {
        this.scheduleService = scheduleService;
    }

    @GetMapping
    public List<Map<String, Object>> listSchedules() {
        return scheduleService.listSchedules();
    }

    @PostMapping
    public Map<String, Object> createSchedule(@RequestBody Map<String, Object> body) {
        return scheduleService.createSchedule(body);
    }

    @PatchMapping("/{id}/toggle")
    public ResponseEntity<Map<String, Object>> toggleSchedule(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        Boolean enabled = null;
        if (body != null && body.containsKey("enabled") && body.get("enabled") != null) {
            Object raw = body.get("enabled");
            enabled = raw instanceof Boolean b ? b : Boolean.parseBoolean(raw.toString());
        }
        return scheduleService.toggleSchedule(id, enabled)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteSchedule(@PathVariable Long id) {
        if (!scheduleService.deleteSchedule(id)) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(Map.of(
                "status", "deleted",
                "id", id,
                "timestamp", Instant.now().toString()
        ));
    }

    @DeleteMapping
    public Map<String, Object> clearAllSchedules() {
        scheduleService.clearAllSchedules();
        return Map.of(
                "status", "cleared",
                "timestamp", Instant.now().toString()
        );
    }
}
