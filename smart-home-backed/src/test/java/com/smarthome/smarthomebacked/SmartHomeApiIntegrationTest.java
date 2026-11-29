package com.smarthome.smarthomebacked;

import com.smarthome.smarthomebacked.service.DeviceCommandTrackerService;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.in;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SmartHomeApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private MqttDeviceService mqttDeviceService;

    @Autowired
    private DeviceCommandTrackerService commandTrackerService;

    @BeforeEach
    void clearBeforeEach() throws Exception {
        mockMvc.perform(delete("/api/devices/history"))
                .andExpect(status().isOk());
        mockMvc.perform(delete("/api/alerts"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetHumidity\":55,\"autoCoolingEnabled\":false,\"autoFanTempThreshold\":29.0,\"alertHighTempThreshold\":35.0,\"alertHighHumidityThreshold\":75}"))
                .andExpect(status().isOk());
    }

    @Test
    void healthAndDiagnosticsEndpointsShouldReturnUpAndMetrics() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("UP")))
                .andExpect(jsonPath("$.services", is("smart-home-backend")))
                .andExpect(jsonPath("$.mqttConnected", notNullValue()));

        mockMvc.perform(get("/api/system/diagnostics"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("UP")))
                .andExpect(jsonPath("$.mqtt.brokerUrl", notNullValue()))
                .andExpect(jsonPath("$.firebase.rootPath", is("smart-home")))
                .andExpect(jsonPath("$.metrics.uptimeSeconds", greaterThanOrEqualTo(0)));
    }

    @Test
    void fullDeviceCommandTelemetryConfigAvailabilityHistoryAndAiFlow() throws Exception {
        // 1. B3 & B-7 Persisted Availability MQTT messages (JSON + plain-text LWT)
        mqttDeviceService.handleIncomingMessage(
                "home/room1/esp32-node1/availability",
                "{\"deviceId\":\"esp32-node1\",\"roomId\":\"room1\",\"status\":\"ONLINE\"}"
        );
        mqttDeviceService.handleIncomingMessage(
                "home/room1/sensor-offline/availability",
                "OFFLINE"
        );

        mockMvc.perform(get("/api/devices/availability"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.esp32-node1.state", is("ONLINE")))
                .andExpect(jsonPath("$.sensor-offline.state", is("OFFLINE")));

        // 2. B3 Invalid telemetry rejected with 400
        mockMvc.perform(post("/api/devices/telemetry")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"temperature\":150.0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error", is("BAD_REQUEST")));

        // 3. Valid telemetry + sensor summary
        mockMvc.perform(post("/api/devices/telemetry")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"temperature\":30.5,\"humidity\":64}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("recorded")))
                .andExpect(jsonPath("$.devices.temp1.value", is(30.5)))
                .andExpect(jsonPath("$.devices.hum1.value", is(64.0)));

        mockMvc.perform(get("/api/devices/sensors/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.temperature.count", is(1)))
                .andExpect(jsonPath("$.temperature.avg", is(30.5)))
                .andExpect(jsonPath("$.humidity.avg", is(64.0)));

        // 4. B5 System Config GET / PUT + validation
        mockMvc.perform(put("/api/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetHumidity\":60,\"autoCoolingEnabled\":false,\"autoFanTempThreshold\":28.5}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targetHumidity", is(60)));

        mockMvc.perform(put("/api/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetHumidity\":99}"))
                .andExpect(status().isBadRequest());

        // 5. B4/B7/B-1 Command + Idempotency-Key + Command Status endpoint
        mockMvc.perform(post("/api/devices/lamp1/command")
                        .header("Idempotency-Key", "cmd-light-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"command\":\"ON\",\"type\":\"light\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("sent")))
                .andExpect(jsonPath("$.requestId", is("cmd-light-001")))
                .andExpect(jsonPath("$.deliveryState", is("LOCAL_APPLIED")))
                .andExpect(jsonPath("$.deduplicated", is(false)))
                .andExpect(jsonPath("$.device.status", is("ON")));

        mockMvc.perform(get("/api/commands/cmd-light-001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deliveryState", is("LOCAL_APPLIED")))
                .andExpect(jsonPath("$.deviceId", is("lamp1")));

        mockMvc.perform(post("/api/devices/lamp1/command")
                        .header("Idempotency-Key", "cmd-light-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"command\":\"OFF\",\"type\":\"light\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("duplicate_ignored")))
                .andExpect(jsonPath("$.deduplicated", is(true)));

        // 6. Fan speed change 2 -> 3
        mockMvc.perform(post("/api/devices/fan1/command")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"command\":\"SET_SPEED\",\"speed\":2,\"type\":\"fan\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.device.value", is(2.0)));

        mockMvc.perform(post("/api/devices/fan1/command")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"command\":\"SET_SPEED\",\"speed\":3,\"type\":\"fan\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.device.value", is(3.0)));

        // 7. B-3 SQL type filter ensures telemetry never drowns light/fan history
        mockMvc.perform(get("/api/devices/history?types=light,fan&limit=50"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[*].type", everyItem(in(java.util.List.of("light", "fan")))));

        // 8. B6 AI Chat includes live data & persisted config
        mockMvc.perform(post("/api/ai/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"Nhiệt độ, độ ẩm và trạng thái đèn quạt hiện tại thế nào?\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.answer", containsString("30.5")))
                .andExpect(jsonPath("$.answer", containsString("60%")))
                .andExpect(jsonPath("$.answer", containsString("Đang bật")))
                .andExpect(jsonPath("$.source", is("local")));
    }

    @Test
    void pendingCommandShouldBecomeAckedWhenHardwarePublishesStatus() throws Exception {
        // Simulate B-1 PENDING command waiting for ESP32 MQTT ACK
        commandTrackerService.recordCommand(
                "req-hw-ack-1", "lamp1", "room1", "light", "ON", null, "ON", "PENDING", true, "Bật đèn"
        );

        mockMvc.perform(get("/api/commands/req-hw-ack-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deliveryState", is("PENDING")));

        // Hardware replies on status topic
        mqttDeviceService.handleIncomingMessage(
                "home/room1/lamp1/status",
                "{\"deviceId\":\"lamp1\",\"roomId\":\"room1\",\"type\":\"light\",\"status\":\"ON\",\"value\":1}"
        );

        mockMvc.perform(get("/api/commands/req-hw-ack-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deliveryState", is("ACKED")))
                .andExpect(jsonPath("$.reportedStatus", is("ON")))
                .andExpect(jsonPath("$.ackAt", notNullValue()));
    }

    @Test
    void autoCoolingAutomationAndAlertsShouldTriggerOnTelemetryAndMqttAlert() throws Exception {
        // Enable auto-cooling at 29°C and high-temp alert at 34°C
        mockMvc.perform(put("/api/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"autoCoolingEnabled\":true,\"autoFanTempThreshold\":29.0,\"alertHighTempThreshold\":34.0,\"alertHighHumidityThreshold\":75}"))
                .andExpect(status().isOk());

        // High temperature 35.0°C -> triggers BOTH auto-cooling fan ON (speed 3) AND high-temp alert
        mockMvc.perform(post("/api/devices/telemetry")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"temperature\":35.0,\"humidity\":60}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/devices/status/fan1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("ON")))
                .andExpect(jsonPath("$.value", is(3.0)))
                .andExpect(jsonPath("$.message", containsString("Tự động bật quạt")));

        // Temperature drops to 27.5°C (<= 29 - 1°C hysteresis) -> auto turns fan OFF
        mockMvc.perform(post("/api/devices/telemetry")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"room1\",\"temperature\":27.5}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/devices/status/fan1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("OFF")))
                .andExpect(jsonPath("$.message", containsString("Tự động tắt quạt")));

        // MQTT smoke alert topic -> persisted in /api/alerts
        mqttDeviceService.handleIncomingMessage(
                "home/room1/smoke1/alert",
                "{\"deviceId\":\"smoke1\",\"roomId\":\"room1\",\"type\":\"smoke\",\"level\":\"HIGH\",\"message\":\"Phát hiện khói bếp\"}"
        );

        mockMvc.perform(get("/api/alerts?unreadOnly=true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(2))));
    }

    @Test
    void corsPreflightShouldAllowExpoOrigins() throws Exception {
        mockMvc.perform(options("/api/devices/status")
                        .header("Origin", "http://localhost:8081")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:8081"));
    }
}
