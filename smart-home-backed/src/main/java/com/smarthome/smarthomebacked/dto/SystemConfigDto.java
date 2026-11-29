package com.smarthome.smarthomebacked.dto;

public class SystemConfigDto {

    private String roomName;
    private Integer targetHumidity;
    private Boolean autoCoolingEnabled;
    private Double autoFanTempThreshold;
    private Double alertHighTempThreshold;
    private Integer alertHighHumidityThreshold;
    private String updatedAt;

    public SystemConfigDto() {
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
