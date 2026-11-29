package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.dto.DeviceStatusDto;
import com.smarthome.smarthomebacked.entity.DeviceCommandEntity;
import com.smarthome.smarthomebacked.repository.DeviceCommandRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Manages the full lifecycle of device commands: PENDING -> ACKED / TIMEOUT / LOCAL_APPLIED (B-1).
 */
@Service
public class DeviceCommandTrackerService {

    private static final Logger log = LoggerFactory.getLogger(DeviceCommandTrackerService.class);

    private final DeviceCommandRepository commandRepository;
    private final RealtimeEventService realtimeEventService;
    private final long ackTimeoutSeconds;

    public DeviceCommandTrackerService(DeviceCommandRepository commandRepository,
                                       RealtimeEventService realtimeEventService,
                                       @Value("${mqtt.command.ack-timeout-seconds:5}") long ackTimeoutSeconds) {
        this.commandRepository = commandRepository;
        this.realtimeEventService = realtimeEventService;
        this.ackTimeoutSeconds = Math.max(1, ackTimeoutSeconds);
    }

    public DeviceCommandEntity recordCommand(String requestId,
                                             String deviceId,
                                             String roomId,
                                             String type,
                                             String command,
                                             Integer desiredSpeed,
                                             String desiredStatus,
                                             String deliveryState,
                                             boolean mqttDelivered,
                                             String message) {
        DeviceCommandEntity entity = new DeviceCommandEntity();
        entity.setRequestId(requestId);
        entity.setDeviceId(deviceId);
        entity.setRoomId(roomId);
        entity.setType(type);
        entity.setCommand(command);
        entity.setDesiredSpeed(desiredSpeed);
        entity.setDesiredStatus(desiredStatus);
        entity.setDeliveryState(deliveryState);
        entity.setMqttDelivered(mqttDelivered);
        Instant now = Instant.now();
        entity.setSentAt(now);
        if ("LOCAL_APPLIED".equals(deliveryState)) {
            entity.setReportedStatus(desiredStatus);
            entity.setReportedValue(desiredSpeed != null ? desiredSpeed.doubleValue() : ("ON".equals(desiredStatus) ? 1.0 : 0.0));
            entity.setAckAt(now);
        }
        entity.setMessage(message);
        return commandRepository.save(entity);
    }

    public void acknowledgeFromHardwareStatus(DeviceStatusDto reported) {
        if (reported == null || reported.getDeviceId() == null) {
            return;
        }
        List<DeviceCommandEntity> pendingList = commandRepository
                .findByDeviceIdAndDeliveryStateOrderBySentAtDesc(reported.getDeviceId(), "PENDING");
        if (pendingList.isEmpty()) {
            return;
        }

        Instant now = Instant.now();
        for (DeviceCommandEntity cmd : pendingList) {
            cmd.setDeliveryState("ACKED");
            cmd.setReportedStatus(reported.getStatus());
            cmd.setReportedValue(reported.getValue());
            cmd.setAckAt(now);
            commandRepository.save(cmd);
            log.info("Hardware ACK confirmed command requestId={} for deviceId={} (reportedStatus={}, value={})",
                    cmd.getRequestId(), cmd.getDeviceId(), reported.getStatus(), reported.getValue());
            realtimeEventService.publish("command_ack", toMap(cmd));
        }
    }

    public Optional<DeviceCommandEntity> getCommandStatus(String requestId) {
        Optional<DeviceCommandEntity> found = commandRepository.findById(requestId);
        found.ifPresent(this::markTimedOutIfExpired);
        return found;
    }

    public List<Map<String, Object>> getRecentCommands(int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 100));
        List<DeviceCommandEntity> list = commandRepository.findAllByOrderBySentAtDesc(PageRequest.of(0, safeLimit));
        list.forEach(this::markTimedOutIfExpired);
        return list.stream().map(this::toMap).toList();
    }

    @Scheduled(fixedDelay = 2000)
    public void sweepTimedOutCommands() {
        Instant cutoff = Instant.now().minusSeconds(ackTimeoutSeconds);
        List<DeviceCommandEntity> expired = commandRepository.findByDeliveryStateAndSentAtBefore("PENDING", cutoff);
        for (DeviceCommandEntity cmd : expired) {
            cmd.setDeliveryState("TIMEOUT");
            commandRepository.save(cmd);
            log.warn("Command timed out waiting for hardware ACK: requestId={}, deviceId={}",
                    cmd.getRequestId(), cmd.getDeviceId());
            realtimeEventService.publish("command_ack", toMap(cmd));
        }
    }

    private void markTimedOutIfExpired(DeviceCommandEntity cmd) {
        if ("PENDING".equals(cmd.getDeliveryState())
                && Duration.between(cmd.getSentAt(), Instant.now()).getSeconds() >= ackTimeoutSeconds) {
            cmd.setDeliveryState("TIMEOUT");
            commandRepository.save(cmd);
        }
    }

    public Map<String, Object> toMap(DeviceCommandEntity entity) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("requestId", entity.getRequestId());
        map.put("deviceId", entity.getDeviceId());
        map.put("roomId", entity.getRoomId());
        map.put("type", entity.getType());
        map.put("command", entity.getCommand());
        map.put("desiredSpeed", entity.getDesiredSpeed());
        map.put("desiredStatus", entity.getDesiredStatus());
        map.put("reportedStatus", entity.getReportedStatus());
        map.put("reportedValue", entity.getReportedValue());
        map.put("deliveryState", entity.getDeliveryState());
        map.put("mqttDelivered", entity.getMqttDelivered());
        map.put("sentAt", entity.getSentAt() != null ? entity.getSentAt().toString() : null);
        map.put("ackAt", entity.getAckAt() != null ? entity.getAckAt().toString() : null);
        map.put("message", entity.getMessage());
        return map;
    }
}
