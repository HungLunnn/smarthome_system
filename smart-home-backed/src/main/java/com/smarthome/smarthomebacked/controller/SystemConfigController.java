package com.smarthome.smarthomebacked.controller;

import com.smarthome.smarthomebacked.dto.SystemConfigDto;
import com.smarthome.smarthomebacked.service.SystemConfigService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/config")
public class SystemConfigController {

    private final SystemConfigService systemConfigService;

    public SystemConfigController(SystemConfigService systemConfigService) {
        this.systemConfigService = systemConfigService;
    }

    @GetMapping
    public SystemConfigDto getConfig() {
        return systemConfigService.getConfig();
    }

    @PutMapping
    public SystemConfigDto updateConfig(@RequestBody SystemConfigDto request) {
        return systemConfigService.updateConfig(request);
    }
}
