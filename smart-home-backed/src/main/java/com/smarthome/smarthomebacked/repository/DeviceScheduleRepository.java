package com.smarthome.smarthomebacked.repository;

import com.smarthome.smarthomebacked.entity.DeviceScheduleEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface DeviceScheduleRepository extends JpaRepository<DeviceScheduleEntity, Long> {

    List<DeviceScheduleEntity> findAllByOrderByCreatedAtDescIdDesc();

    List<DeviceScheduleEntity> findByEnabledTrue();
}
