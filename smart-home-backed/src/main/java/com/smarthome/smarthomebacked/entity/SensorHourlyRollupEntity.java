package com.smarthome.smarthomebacked.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;

/**
 * Downsampled hourly sensor statistics (Min / Avg / Max / Sample Count) (B-11).
 * Raw 5-second telemetry older than raw-sensor-days is aggregated here before deletion.
 */
@Entity
@Table(
        name = "sensor_hourly_rollup",
        uniqueConstraints = {
                @UniqueConstraint(
                        name = "uk_sensor_rollup_device_type_bucket",
                        columnNames = {"deviceId", "type", "bucketStart"}
                )
        },
        indexes = {
                @Index(name = "idx_sensor_rollup_type_bucket", columnList = "type, bucketStart"),
                @Index(name = "idx_sensor_rollup_bucket", columnList = "bucketStart")
        }
)
public class SensorHourlyRollupEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 64)
    private String deviceId;

    @Column(nullable = false, length = 64)
    private String roomId;

    @Column(nullable = false, length = 32)
    private String type;

    @Column(length = 16)
    private String unit;

    @Column(nullable = false)
    private Instant bucketStart;

    @Column(nullable = false)
    private long sampleCount;

    @Column(nullable = false)
    private double minValue;

    @Column(nullable = false)
    private double maxValue;

    @Column(nullable = false)
    private double avgValue;

    @Column(nullable = false)
    private Instant updatedAt;

    @PrePersist
    @PreUpdate
    public void touchUpdatedAt() {
        this.updatedAt = Instant.now();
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

    public String getUnit() {
        return unit;
    }

    public void setUnit(String unit) {
        this.unit = unit;
    }

    public Instant getBucketStart() {
        return bucketStart;
    }

    public void setBucketStart(Instant bucketStart) {
        this.bucketStart = bucketStart;
    }

    public long getSampleCount() {
        return sampleCount;
    }

    public void setSampleCount(long sampleCount) {
        this.sampleCount = sampleCount;
    }

    public double getMinValue() {
        return minValue;
    }

    public void setMinValue(double minValue) {
        this.minValue = minValue;
    }

    public double getMaxValue() {
        return maxValue;
    }

    public void setMaxValue(double maxValue) {
        this.maxValue = maxValue;
    }

    public double getAvgValue() {
        return avgValue;
    }

    public void setAvgValue(double avgValue) {
        this.avgValue = avgValue;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
