package com.smarthome.smarthomebacked.service;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MqttCommandTrackerTest {

    @Test
    void shouldRejectDuplicateCommandWithinShortWindow() {
        MqttCommandTracker tracker = new MqttCommandTracker();
        Instant now = Instant.now();

        assertTrue(tracker.tryPublish("lamp01", "room1", "ON", now));
        assertFalse(tracker.tryPublish("lamp01", "room1", "ON", now.plusSeconds(3)));
    }

    @Test
    void shouldAllowSameCommandAfterTTL() {
        MqttCommandTracker tracker = new MqttCommandTracker();
        Instant now = Instant.now();

        assertTrue(tracker.tryPublish("lamp01", "room1", "ON", now));
        assertTrue(tracker.tryPublish("lamp01", "room1", "ON", now.plus(11, ChronoUnit.SECONDS)));
    }

    @Test
    void shouldAllowTogglingStateAndChangingFanSpeedImmediately() {
        MqttCommandTracker tracker = new MqttCommandTracker();
        Instant now = Instant.now();

        assertTrue(tracker.tryPublish("lamp01", "room1", "ON", now));
        assertTrue(tracker.tryPublish("lamp01", "room1", "OFF", now.plusSeconds(1)));
        assertTrue(tracker.tryPublish("lamp01", "room1", "ON", now.plusSeconds(2)));

        assertTrue(tracker.tryPublish("fan1", "room1", "SET_SPEED:1", now));
        assertTrue(tracker.tryPublish("fan1", "room1", "SET_SPEED:2", now.plusSeconds(1)));
        assertFalse(tracker.tryPublish("fan1", "room1", "SET_SPEED:2", now.plusSeconds(2)));
    }

    @Test
    void shouldEnforceIdempotencyKeyWithinWindow() {
        MqttCommandTracker tracker = new MqttCommandTracker();
        Instant now = Instant.now();

        assertTrue(tracker.tryAcquireIdempotencyKey("req-123", now));
        assertFalse(tracker.tryAcquireIdempotencyKey("req-123", now.plusSeconds(30)));
        assertTrue(tracker.tryAcquireIdempotencyKey("req-123", now.plus(6, ChronoUnit.MINUTES)));
        assertTrue(tracker.tryAcquireIdempotencyKey(null, now));
    }
}
