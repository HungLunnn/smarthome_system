package com.smarthome.smarthomebacked;

import com.smarthome.smarthomebacked.entity.DeviceStatusEntity;
import com.smarthome.smarthomebacked.entity.SensorHourlyRollupEntity;
import com.smarthome.smarthomebacked.repository.DeviceStatusRepository;
import com.smarthome.smarthomebacked.repository.SensorHourlyRollupRepository;
import com.smarthome.smarthomebacked.service.DataRetentionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class DataRetentionIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private DataRetentionService retentionService;

    @Autowired
    private DeviceStatusRepository deviceStatusRepository;

    @Autowired
    private SensorHourlyRollupRepository rollupRepository;

    @BeforeEach
    void cleanTables() {
        deviceStatusRepository.deleteAll();
        rollupRepository.deleteAll();
    }

    @Test
    void shouldRollupOldSensorsPruneExpiredDataAndProtectLatestDeviceState() throws Exception {
        Instant now = Instant.parse("2026-12-02T12:00:00Z");
        Instant tenDaysAgoBucket = now.minus(10, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS);

        // 3 old temperature readings (10d ago, same hour) -> should roll up to min=26, avg=28, max=30
        saveRow("ret-temp1", "temperature", "ACTIVE", 26.0, "C", tenDaysAgoBucket.plusSeconds(10));
        saveRow("ret-temp1", "temperature", "ACTIVE", 28.0, "C", tenDaysAgoBucket.plusSeconds(20));
        saveRow("ret-temp1", "temperature", "ACTIVE", 30.0, "C", tenDaysAgoBucket.plusSeconds(30));
        // 1 recent temperature reading (1h ago) -> stays in raw device_status
        saveRow("ret-temp1", "temperature", "ACTIVE", 27.5, "C", now.minus(1, ChronoUnit.HOURS));

        // 2 old light events (120d ago) -> older OFF deleted, latest ON PROTECTED!
        saveRow("ret-lamp1", "light", "OFF", 0.0, "bool", now.minus(120, ChronoUnit.DAYS).minusSeconds(60));
        saveRow("ret-lamp1", "light", "ON", 1.0, "bool", now.minus(120, ChronoUnit.DAYS));

        // 1 expired hourly rollup (400d ago) -> should be pruned (> 365d)
        SensorHourlyRollupEntity expiredRollup = new SensorHourlyRollupEntity();
        expiredRollup.setDeviceId("ret-temp1");
        expiredRollup.setRoomId("room1");
        expiredRollup.setType("temperature");
        expiredRollup.setUnit("C");
        expiredRollup.setBucketStart(now.minus(400, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS));
        expiredRollup.setSampleCount(12);
        expiredRollup.setMinValue(24.0);
        expiredRollup.setAvgValue(25.0);
        expiredRollup.setMaxValue(26.0);
        rollupRepository.save(expiredRollup);

        Map<String, Object> report = retentionService.runRetentionCycle(now);

        assertEquals(3L, report.get("rawSensorsRolledUp"));
        assertEquals(1L, report.get("hourlyBucketsUpserted"));
        assertEquals(3L, report.get("rawSensorsDeleted"));
        assertEquals(1L, report.get("rollupsPruned"));
        assertEquals(1L, report.get("deviceEventsDeleted"));

        // Verify raw table keeps only the 1 fresh temp reading + 1 protected latest lamp1 ON row
        List<DeviceStatusEntity> remainingRaw = deviceStatusRepository.findAll();
        assertEquals(2, remainingRaw.size());

        // Verify hourly rollup API returns the newly aggregated bucket (26 / 28 / 30, count 3)
        mockMvc.perform(get("/api/devices/sensors/hourly").param("type", "temperature"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].deviceId", is("ret-temp1")))
                .andExpect(jsonPath("$[0].sampleCount", is(3)))
                .andExpect(jsonPath("$[0].min", is(26.0)))
                .andExpect(jsonPath("$[0].avg", is(28.0)))
                .andExpect(jsonPath("$[0].max", is(30.0)));

        // Verify retention policy & manual run endpoints
        mockMvc.perform(get("/api/system/retention"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled", is(true)))
                .andExpect(jsonPath("$.rawSensorRetentionDays", is(7)))
                .andExpect(jsonPath("$.hourlyRollupRetentionDays", is(365)))
                .andExpect(jsonPath("$.deviceEventRetentionDays", is(90)))
                .andExpect(jsonPath("$.hourlyRollupCount", is(1)));

        mockMvc.perform(post("/api/system/retention/run"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rawSensorsDeleted", is(0)));
    }

    private void saveRow(String deviceId, String type, String status, double value, String unit, Instant at) {
        DeviceStatusEntity entity = new DeviceStatusEntity();
        entity.setDeviceId(deviceId);
        entity.setRoomId("room1");
        entity.setType(type);
        entity.setStatus(status);
        entity.setValue(value);
        entity.setUnit(unit);
        entity.setTimestamp(at.toString());
        entity.setCreatedAt(at);
        deviceStatusRepository.save(entity);
    }
}
