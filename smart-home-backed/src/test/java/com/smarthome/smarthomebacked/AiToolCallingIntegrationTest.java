package com.smarthome.smarthomebacked;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthome.smarthomebacked.repository.DeviceScheduleRepository;
import com.smarthome.smarthomebacked.service.MqttDeviceService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class AiToolCallingIntegrationTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private MqttDeviceService mqttDeviceService;

    @Autowired
    private DeviceScheduleRepository scheduleRepository;

    @Test
    void shouldProposeFanSpeedAndExecuteOnlyAfterUserConfirms() throws Exception {
        // 1. Ask AI to set fan speed 3 -> must NOT execute yet, must stage PENDING_CONFIRMATION
        MvcResult chatResult = mockMvc.perform(post("/api/ai/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"Bật quạt mức 3 giúp tôi\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.requiresConfirmation", is(true)))
                .andExpect(jsonPath("$.pendingActions", hasSize(1)))
                .andExpect(jsonPath("$.pendingActions[0].actionType", is("DEVICE_COMMAND")))
                .andExpect(jsonPath("$.pendingActions[0].status", is("PENDING_CONFIRMATION")))
                .andReturn();

        JsonNode chatJson = objectMapper.readTree(chatResult.getResponse().getContentAsString());
        String actionId = chatJson.path("pendingActions").get(0).path("actionId").asText();
        assertNotNull(actionId);
        assertTrue(!actionId.isBlank());

        // Verify fan1 was NOT turned to speed 3 before confirmation
        var fanBefore = mqttDeviceService.getLatestStatuses().get("fan1");
        if (fanBefore != null && fanBefore.getValue() != null) {
            assertTrue(fanBefore.getValue() != 3.0, "Fan speed must not change before user confirmation");
        }

        // 2. Confirm action -> executes command on fan1
        mockMvc.perform(post("/api/ai/actions/" + actionId + "/confirm"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("executed")))
                .andExpect(jsonPath("$.actionId", is(actionId)))
                .andExpect(jsonPath("$.actionType", is("DEVICE_COMMAND")));

        var fanAfter = mqttDeviceService.getLatestStatuses().get("fan1");
        assertNotNull(fanAfter);
        assertEquals("ON", fanAfter.getStatus());
        assertEquals(3.0, fanAfter.getValue());

        // 3. Re-confirming the same single-use action must be rejected with 400
        mockMvc.perform(post("/api/ai/actions/" + actionId + "/confirm"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void shouldCancelPendingActionAndPreventSubsequentExecution() throws Exception {
        MvcResult chatResult = mockMvc.perform(post("/api/ai/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"Tắt đèn phòng đi\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.requiresConfirmation", is(true)))
                .andExpect(jsonPath("$.pendingActions", hasSize(1)))
                .andReturn();

        JsonNode chatJson = objectMapper.readTree(chatResult.getResponse().getContentAsString());
        String actionId = chatJson.path("pendingActions").get(0).path("actionId").asText();

        mockMvc.perform(post("/api/ai/actions/" + actionId + "/cancel"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("cancelled")))
                .andExpect(jsonPath("$.actionId", is(actionId)));

        // Confirming a cancelled action must fail with 400
        mockMvc.perform(post("/api/ai/actions/" + actionId + "/confirm"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void shouldProposeAndCreateScheduleOnlyAfterConfirm() throws Exception {
        long countBefore = scheduleRepository.count();

        MvcResult chatResult = mockMvc.perform(post("/api/ai/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"Hẹn tắt quạt sau 30 phút\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.requiresConfirmation", is(true)))
                .andExpect(jsonPath("$.pendingActions", hasSize(1)))
                .andExpect(jsonPath("$.pendingActions[0].actionType", is("CREATE_SCHEDULE")))
                .andReturn();

        // Schedule must NOT exist yet before confirmation
        assertEquals(countBefore, scheduleRepository.count());

        JsonNode chatJson = objectMapper.readTree(chatResult.getResponse().getContentAsString());
        String actionId = chatJson.path("pendingActions").get(0).path("actionId").asText();

        mockMvc.perform(post("/api/ai/actions/" + actionId + "/confirm"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("executed")))
                .andExpect(jsonPath("$.actionType", is("CREATE_SCHEDULE")));

        assertEquals(countBefore + 1, scheduleRepository.count());

        mockMvc.perform(get("/api/schedules"))
                .andExpect(status().isOk());
    }

    @Test
    void shouldNotProposeActionsForPureStatusQuestion() throws Exception {
        mockMvc.perform(post("/api/ai/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"Đèn và quạt đang bật hay tắt?\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.requiresConfirmation", is(false)))
                .andExpect(jsonPath("$.pendingActions", hasSize(0)));
    }
}
