package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.service.AlertService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/alerts")
public class AlertController {

    private final AlertService alertService;

    public AlertController(AlertService alertService) {
        this.alertService = alertService;
    }

    @GetMapping
    public List<Map<String, Object>> listAlerts(
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(defaultValue = "50") int limit
    ) {
        return alertService.getAlerts(unreadOnly, limit);
    }

    @PostMapping("/{id}/ack")
    public ResponseEntity<Map<String, Object>> acknowledgeAlert(@PathVariable Long id) {
        return alertService.acknowledge(id)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @DeleteMapping
    public Map<String, Object> clearAlerts() {
        alertService.clearAll();
        return Map.of("status", "cleared", "timestamp", Instant.now().toString());
    }
}
