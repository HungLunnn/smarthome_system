package com.smarthome.smarthomebacked.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Persists IoT device ONLINE/OFFLINE availability across backend restarts (B-7).
 */
@Entity
@Table(name = "device_availability")
public class DeviceAvailabilityEntity {

    @Id
    @Column(length = 128)
    private String deviceId;

    @Column(nullable = false)
    private String roomId;

    @Column(nullable = false, length = 32)
    private String state; // ONLINE or OFFLINE

    @Column(nullable = false)
    private Instant lastSeenAt;

    @Column(length = 512)
    private String message;

    public DeviceAvailabilityEntity() {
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

    public String getState() {
        return state;
    }

    public void setState(String state) {
        this.state = state;
    }

    public Instant getLastSeenAt() {
        return lastSeenAt;
    }

    public void setLastSeenAt(Instant lastSeenAt) {
        this.lastSeenAt = lastSeenAt;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
