package com.smarthome.smarthomebacked.repository;

import com.smarthome.smarthomebacked.entity.DeviceCommandEntity;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface DeviceCommandRepository extends JpaRepository<DeviceCommandEntity, String> {

    List<DeviceCommandEntity> findByDeviceIdAndDeliveryStateOrderBySentAtDesc(String deviceId, String deliveryState);

    List<DeviceCommandEntity> findByDeliveryStateAndSentAtBefore(String deliveryState, Instant cutoff);

    List<DeviceCommandEntity> findAllByOrderBySentAtDesc(Pageable pageable);

    long deleteBySentAtBefore(Instant cutoff);
}
