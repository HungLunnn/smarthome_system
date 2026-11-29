package com.smarthome.smarthomebacked.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Dedicated storage for IoT alerts (smoke/gas/door MQTT alerts and threshold alerts) (B-6, B-8).
 */
@Entity
@Table(
        name = "device_alert",
        indexes = {
                @Index(name = "idx_device_alert_created_at", columnList = "createdAt"),
                @Index(name = "idx_device_alert_ack", columnList = "acknowledged")
        }
)
public class AlertEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String deviceId;

    @Column(nullable = false)
    private String roomId;

    @Column(nullable = false, length = 64)
    private String category; // temperature, humidity, smoke, gas, door, system

    @Column(nullable = false, length = 32)
    private String level; // INFO, WARNING, HIGH, CRITICAL

    @Column(nullable = false, length = 1024)
    private String message;

    private Double triggerValue;

    @Column(nullable = false)
    private Boolean acknowledged;

    @Column(nullable = false)
    private Instant createdAt;

    public AlertEntity() {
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

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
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

    public Double getTriggerValue() {
        return triggerValue;
    }

    public void setTriggerValue(Double triggerValue) {
        this.triggerValue = triggerValue;
    }

    public Boolean getAcknowledged() {
        return acknowledged;
    }

    public void setAcknowledged(Boolean acknowledged) {
        this.acknowledged = acknowledged;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
