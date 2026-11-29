package com.smarthome.smarthomebacked;

import static org.assertj.core.api.Assertions.assertThat;

import com.smarthome.smarthomebacked.repository.DeviceStatusRepository;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest
class MqttDevicePersistenceTest {

    @Autowired
    private MqttDeviceService mqttDeviceService;

    @Autowired
    private DeviceStatusRepository deviceStatusRepository;

    @Test
    void shouldPersistIncomingMqttStatusToDatabase() {
        mqttDeviceService.handleIncomingMessage(
                "home/room1/lamp1/status",
                "{\"deviceId\":\"lamp1\",\"roomId\":\"room1\",\"type\":\"light\",\"status\":\"ON\",\"timestamp\":\"2026-11-14T10:00:00+07:00\"}"
        );

        assertThat(deviceStatusRepository.findByDeviceIdOrderByTimestampDesc("lamp1")).isNotEmpty();
        assertThat(mqttDeviceService.getLatestStatus("lamp1")).isPresent();
    }
}
