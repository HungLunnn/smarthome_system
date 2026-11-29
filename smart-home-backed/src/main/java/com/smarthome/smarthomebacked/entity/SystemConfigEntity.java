package com.smarthome.smarthomebacked.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "system_config")
public class SystemConfigEntity {

    @Id
    @Column(name = "config_key", length = 64)
    private String configKey;

    @Column(nullable = false)
    private String roomName;

    @Column(nullable = false)
    private Integer targetHumidity;

    @Column(nullable = false)
    private Boolean autoCoolingEnabled;

    @Column(nullable = false)
    private Double autoFanTempThreshold;

    @Column(nullable = false)
    private Double alertHighTempThreshold;

    @Column(nullable = false)
    private Integer alertHighHumidityThreshold;

    @Column(nullable = false)
    private String updatedAt;

    public SystemConfigEntity() {
    }

    public String getConfigKey() {
        return configKey;
    }

    public void setConfigKey(String configKey) {
        this.configKey = configKey;
    }

    public String getRoomName() {
        return roomName;
    }

    public void setRoomName(String roomName) {
        this.roomName = roomName;
    }

    public Integer getTargetHumidity() {
        return targetHumidity;
    }

    public void setTargetHumidity(Integer targetHumidity) {
        this.targetHumidity = targetHumidity;
    }

    public Boolean getAutoCoolingEnabled() {
        return autoCoolingEnabled;
    }

    public void setAutoCoolingEnabled(Boolean autoCoolingEnabled) {
        this.autoCoolingEnabled = autoCoolingEnabled;
    }

    public Double getAutoFanTempThreshold() {
        return autoFanTempThreshold;
    }

    public void setAutoFanTempThreshold(Double autoFanTempThreshold) {
        this.autoFanTempThreshold = autoFanTempThreshold;
    }

    public Double getAlertHighTempThreshold() {
        return alertHighTempThreshold;
    }

    public void setAlertHighTempThreshold(Double alertHighTempThreshold) {
        this.alertHighTempThreshold = alertHighTempThreshold;
    }

    public Integer getAlertHighHumidityThreshold() {
        return alertHighHumidityThreshold;
    }

    public void setAlertHighHumidityThreshold(Integer alertHighHumidityThreshold) {
        this.alertHighHumidityThreshold = alertHighHumidityThreshold;
    }

    public String getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(String updatedAt) {
        this.updatedAt = updatedAt;
    }
}
