package com.smarthome.smarthomebacked.dto;

public class DeviceAvailabilityDto {

    private String deviceId;
    private String roomId;
    private String state; // ONLINE or OFFLINE
    private String lastSeenAt;
    private String message;

    public DeviceAvailabilityDto() {
    }

    public DeviceAvailabilityDto(String deviceId, String roomId, String state, String lastSeenAt, String message) {
        this.deviceId = deviceId;
        this.roomId = roomId;
        this.state = state;
        this.lastSeenAt = lastSeenAt;
        this.message = message;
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

    public String getLastSeenAt() {
        return lastSeenAt;
    }

    public void setLastSeenAt(String lastSeenAt) {
        this.lastSeenAt = lastSeenAt;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
