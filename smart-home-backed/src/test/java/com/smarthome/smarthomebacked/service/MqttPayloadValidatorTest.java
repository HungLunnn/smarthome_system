package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MqttPayloadValidatorTest {

    private final MqttPayloadValidator validator = new MqttPayloadValidator();

    @Test
    void shouldAcceptValidTemperatureAndHumidityPayloads() {
        DeviceStatusDto temp = new DeviceStatusDto();
        temp.setDeviceId("temp1");
        temp.setRoomId("room1");
        temp.setType("temperature");
        temp.setStatus("ACTIVE");
        temp.setValue(28.5);

        DeviceStatusDto hum = new DeviceStatusDto();
        hum.setDeviceId("hum1");
        hum.setRoomId("room1");
        hum.setType("humidity");
        hum.setStatus("ACTIVE");
        hum.setValue(60.0);

        assertThat(validator.validate(temp, "home/room1/temp1/telemetry").valid()).isTrue();
        assertThat(validator.validate(hum, "home/room1/hum1/telemetry").valid()).isTrue();
    }

    @Test
    void shouldRejectOutOfRangeSensorAndFanValues() {
        DeviceStatusDto extremeTemp = new DeviceStatusDto();
        extremeTemp.setDeviceId("temp1");
        extremeTemp.setRoomId("room1");
        extremeTemp.setType("temperature");
        extremeTemp.setValue(120.0);

        DeviceStatusDto badHum = new DeviceStatusDto();
        badHum.setDeviceId("hum1");
        badHum.setRoomId("room1");
        badHum.setType("humidity");
        badHum.setValue(150.0);

        DeviceStatusDto badFan = new DeviceStatusDto();
        badFan.setDeviceId("fan1");
        badFan.setRoomId("room1");
        badFan.setType("fan");
        badFan.setStatus("ON");
        badFan.setValue(5.0);

        assertThat(validator.validate(extremeTemp, "home/room1/temp1/telemetry").valid()).isFalse();
        assertThat(validator.validate(badHum, "home/room1/hum1/telemetry").valid()).isFalse();
        assertThat(validator.validate(badFan, "home/room1/fan1/status").valid()).isFalse();
    }

    @Test
    void shouldRejectUnsupportedStatusOrMissingIds() {
        DeviceStatusDto badStatus = new DeviceStatusDto();
        badStatus.setDeviceId("lamp1");
        badStatus.setRoomId("room1");
        badStatus.setType("light");
        badStatus.setStatus("EXPLODED");

        DeviceStatusDto missingRoom = new DeviceStatusDto();
        missingRoom.setDeviceId("lamp1");
        missingRoom.setRoomId("unknown-room");
        missingRoom.setStatus("ON");

        assertThat(validator.validate(badStatus, "home/room1/lamp1/status").valid()).isFalse();
        assertThat(validator.validate(missingRoom, "home/lamp1").valid()).isFalse();
    }
}
