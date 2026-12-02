package com.smarthome.smarthomebacked;

import com.smarthome.smarthomebacked.service.DeviceScheduleService;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class DeviceScheduleIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private DeviceScheduleService scheduleService;

    @Autowired
    private MqttDeviceService mqttDeviceService;

    @BeforeEach
    void resetState() throws Exception {
        mockMvc.perform(delete("/api/schedules")).andExpect(status().isOk());
        mockMvc.perform(delete("/api/devices/history")).andExpect(status().isOk());
    }

    @Test
    void shouldCreateToggleDeleteAndValidateSchedules() throws Exception {
        // Invalid HH:mm rejected with 400
        mockMvc.perform(post("/api/schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"lamp1\",\"command\":\"ON\",\"scheduleType\":\"DAILY\",\"timeOfDay\":\"25:99\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error", is("BAD_REQUEST")));

        // Valid DAILY schedule
        MvcResult createResult = mockMvc.perform(post("/api/schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"lamp1\",\"command\":\"ON\",\"scheduleType\":\"DAILY\",\"timeOfDay\":\"18:00\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id", notNullValue()))
                .andExpect(jsonPath("$.name", is("Bật đèn lúc 18:00")))
                .andExpect(jsonPath("$.scheduleType", is("DAILY")))
                .andExpect(jsonPath("$.timeOfDay", is("18:00")))
                .andExpect(jsonPath("$.enabled", is(true)))
                .andReturn();

        String body = createResult.getResponse().getContentAsString();
        long id = Long.parseLong(body.replaceAll(".*\"id\":(\\d+).*", "$1"));

        // Toggle off
        mockMvc.perform(patch("/api/schedules/" + id + "/toggle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled", is(false)));

        // List returns 1 schedule
        mockMvc.perform(get("/api/schedules"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        // Delete removes schedule
        mockMvc.perform(delete("/api/schedules/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("deleted")));

        mockMvc.perform(get("/api/schedules"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void shouldExecuteDueOnceAndDailySchedulesWithoutDoubleFiring() throws Exception {
        Instant targetOnce = Instant.parse("2026-12-02T10:00:00Z");

        // Create ONCE timer for sched-fan1 OFF (isolated deviceId so dedup cache never affects other test classes)
        mockMvc.perform(post("/api/schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"sched-fan1\",\"type\":\"fan\",\"command\":\"OFF\",\"scheduleType\":\"ONCE\",\"executeAt\":\"" + targetOnce + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled", is(true)));

        // Not due yet 1 minute before
        assertEquals(0, scheduleService.executeDueSchedules(targetOnce.minusSeconds(60)));

        // Due at targetOnce -> executes once and auto-disables
        assertEquals(1, scheduleService.executeDueSchedules(targetOnce));
        assertTrue(mqttDeviceService.getLatestStatus("sched-fan1").isPresent());
        assertEquals("OFF", mqttDeviceService.getLatestStatus("sched-fan1").get().getStatus());

        // Calling again does not re-execute ONCE timer
        assertEquals(0, scheduleService.executeDueSchedules(targetOnce.plusSeconds(30)));

        // Create DAILY schedule for sched-lamp1 ON at 18:30 Asia/Ho_Chi_Minh
        mockMvc.perform(post("/api/schedules")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"sched-lamp1\",\"type\":\"light\",\"command\":\"ON\",\"scheduleType\":\"DAILY\",\"timeOfDay\":\"18:30\"}"))
                .andExpect(status().isOk());

        ZoneId vn = ZoneId.of("Asia/Ho_Chi_Minh");
        Instant at1830 = ZonedDateTime.of(LocalDate.of(2026, 12, 2), LocalTime.of(18, 30, 5), vn).toInstant();
        Instant at1830Later = ZonedDateTime.of(LocalDate.of(2026, 12, 2), LocalTime.of(18, 30, 45), vn).toInstant();

        assertEquals(1, scheduleService.executeDueSchedules(at1830));
        assertTrue(mqttDeviceService.getLatestStatus("sched-lamp1").isPresent());
        assertEquals("ON", mqttDeviceService.getLatestStatus("sched-lamp1").get().getStatus());

        // Same minute does not double-fire
        assertEquals(0, scheduleService.executeDueSchedules(at1830Later));
    }
}
