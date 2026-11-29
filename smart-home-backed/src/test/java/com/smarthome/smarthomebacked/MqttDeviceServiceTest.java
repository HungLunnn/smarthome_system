package com.smarthome.smarthomebacked;

import static org.assertj.core.api.Assertions.assertThat;

import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest
class MqttDeviceServiceTest {

    @Autowired
    private MqttDeviceService mqttDeviceService;

    @Test
    void shouldParseIncomingMqttJsonPayloadAndStoreLatestStatus() {
        mqttDeviceService.handleIncomingMessage(
                "home/room1/lamp1/status",
                "{\"deviceId\":\"lamp1\",\"roomId\":\"room1\",\"type\":\"light\",\"status\":\"ON\",\"timestamp\":\"2026-10-28T14:20:00+07:00\"}"
        );

        DeviceStatusDto status = mqttDeviceService.getLatestStatus("lamp1").orElseThrow();

        assertThat(status.getDeviceId()).isEqualTo("lamp1");
        assertThat(status.getRoomId()).isEqualTo("room1");
        assertThat(status.getStatus()).isEqualTo("ON");
        assertThat(status.getType()).isEqualTo("light");
    }
}
