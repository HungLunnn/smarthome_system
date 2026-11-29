package com.smarthome.smarthomebacked.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.OffsetDateTime;

@Entity
@Table(
        name = "device_status",
        indexes = {
                @Index(name = "idx_device_status_device_id", columnList = "deviceId, id"),
                @Index(name = "idx_device_status_type_id", columnList = "type, id"),
                @Index(name = "idx_device_status_created_at", columnList = "createdAt")
        }
)
public class DeviceStatusEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String deviceId;

    @Column(nullable = false)
    private String roomId;

    private String type;
    private String status;
    private String command;

    @Column(name = "device_value")
    private Double value;

    private String unit;
    private String level;

    @Column(length = 2048)
    private String message;

    @Column(nullable = false)
    private String timestamp;

    @Column(nullable = false)
    private Instant createdAt;

    public DeviceStatusEntity() {
    }

    @PrePersist
    public void normalizeTimestamps() {
        Instant parsed = parseInstantOrNow(this.timestamp);
        if (this.createdAt == null) {
            this.createdAt = parsed;
        }
        this.timestamp = this.createdAt.toString();
    }

    public static Instant parseInstantOrNow(String raw) {
        if (raw == null || raw.isBlank()) {
            return Instant.now();
        }
        try {
            return Instant.parse(raw.trim());
        } catch (Exception ignored) {
            try {
                return OffsetDateTime.parse(raw.trim()).toInstant();
            } catch (Exception ignoredAgain) {
                return Instant.now();
            }
        }
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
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

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getCommand() {
        return command;
    }

    public void setCommand(String command) {
        this.command = command;
    }

    public Double getValue() {
        return value;
    }

    public void setValue(Double value) {
        this.value = value;
    }

    public String getUnit() {
        return unit;
    }

    public void setUnit(String unit) {
        this.unit = unit;
    }

    public String getLevel() {
        return level;
    }

    public void setLevel(String level) {
        this.level = level;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }

    public String getTimestamp() {
        return timestamp;
    }

    public void setTimestamp(String timestamp) {
        this.timestamp = timestamp;
        this.createdAt = parseInstantOrNow(timestamp);
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
