package com.smarthome.smarthomebacked.repository;

import com.smarthome.smarthomebacked.entity.DeviceAvailabilityEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface DeviceAvailabilityRepository extends JpaRepository<DeviceAvailabilityEntity, String> {

    List<DeviceAvailabilityEntity> findByStateAndLastSeenAtBefore(String state, Instant cutoff);
}
