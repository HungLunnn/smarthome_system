package com.smarthome.smarthomebacked.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Tracks desired commands vs hardware ACK state (PENDING -> ACKED / TIMEOUT / LOCAL_APPLIED) (B-1).
 */
@Entity
@Table(
        name = "device_command",
        indexes = {
                @Index(name = "idx_device_command_device_state", columnList = "deviceId, deliveryState"),
                @Index(name = "idx_device_command_sent_at", columnList = "sentAt")
        }
)
public class DeviceCommandEntity {

    @Id
    @Column(length = 64)
    private String requestId;

    @Column(nullable = false)
    private String deviceId;

    @Column(nullable = false)
    private String roomId;

    private String type;

    @Column(nullable = false)
    private String command;

    private Integer desiredSpeed;

    @Column(nullable = false)
    private String desiredStatus;

    private String reportedStatus;
    private Double reportedValue;

    @Column(nullable = false, length = 32)
    private String deliveryState; // PENDING, ACKED, TIMEOUT, LOCAL_APPLIED, DUPLICATE_IGNORED

    @Column(nullable = false)
    private Boolean mqttDelivered;

    @Column(nullable = false)
    private Instant sentAt;

    private Instant ackAt;

    @Column(length = 512)
    private String message;

    public DeviceCommandEntity() {
    }

    public String getRequestId() {
        return requestId;
    }

    public void setRequestId(String requestId) {
        this.requestId = requestId;
    }

    public String getDeviceId() {
        return deviceId;
    }

    public void setDeviceId(String deviceId) {
        this.deviceId = deviceId;
    }

    public String getRoomId() {
        return roomId;
    }

    public void setRoomId(String roomId) {
        this.roomId = roomId;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public String getCommand() {
        return command;
    }

    public void setCommand(String command) {
        this.command = command;
    }

    public Integer getDesiredSpeed() {
        return desiredSpeed;
    }

    public void setDesiredSpeed(Integer desiredSpeed) {
        this.desiredSpeed = desiredSpeed;
    }

    public String getDesiredStatus() {
        return desiredStatus;
    }

    public void setDesiredStatus(String desiredStatus) {
        this.desiredStatus = desiredStatus;
    }

    public String getReportedStatus() {
        return reportedStatus;
    }

    public void setReportedStatus(String reportedStatus) {
        this.reportedStatus = reportedStatus;
    }

    public Double getReportedValue() {
        return reportedValue;
    }

    public void setReportedValue(Double reportedValue) {
        this.reportedValue = reportedValue;
    }

    public String getDeliveryState() {
        return deliveryState;
    }

    public void setDeliveryState(String deliveryState) {
        this.deliveryState = deliveryState;
    }

    public Boolean getMqttDelivered() {
        return mqttDelivered;
    }

    public void setMqttDelivered(Boolean mqttDelivered) {
        this.mqttDelivered = mqttDelivered;
    }

    public Instant getSentAt() {
        return sentAt;
    }

    public void setSentAt(Instant sentAt) {
        this.sentAt = sentAt;
    }

    public Instant getAckAt() {
        return ackAt;
    }

    public void setAckAt(Instant ackAt) {
        this.ackAt = ackAt;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
