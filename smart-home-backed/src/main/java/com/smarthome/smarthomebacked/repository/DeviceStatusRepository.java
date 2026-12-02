package com.smarthome.smarthomebacked.repository;

import com.smarthome.smarthomebacked.entity.DeviceStatusEntity;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface DeviceStatusRepository extends JpaRepository<DeviceStatusEntity, Long> {

    Optional<DeviceStatusEntity> findTopByDeviceIdOrderByTimestampDesc(String deviceId);

    Optional<DeviceStatusEntity> findTopByDeviceIdOrderByIdDesc(String deviceId);

    List<DeviceStatusEntity> findByDeviceIdOrderByTimestampDesc(String deviceId);

    List<DeviceStatusEntity> findByDeviceIdOrderByIdDesc(String deviceId);

    List<DeviceStatusEntity> findByDeviceIdOrderByIdDesc(String deviceId, Pageable pageable);

    List<DeviceStatusEntity> findAllByOrderByTimestampDesc();

    List<DeviceStatusEntity> findAllByOrderByIdDesc();

    List<DeviceStatusEntity> findAllByOrderByIdDesc(Pageable pageable);

    @Query("""
            SELECT d FROM DeviceStatusEntity d
            WHERE d.id IN (SELECT MAX(d2.id) FROM DeviceStatusEntity d2 GROUP BY d2.deviceId)
            ORDER BY d.id DESC
            """)
    List<DeviceStatusEntity> findLatestPerDevice();

    @Query("""
            SELECT d FROM DeviceStatusEntity d
            WHERE LOWER(d.type) IN :types
              AND (:fromTime IS NULL OR d.createdAt >= :fromTime)
              AND (:toTime IS NULL OR d.createdAt <= :toTime)
            ORDER BY d.id DESC
            """)
    List<DeviceStatusEntity> findByTypesAndRange(
            @Param("types") Collection<String> types,
            @Param("fromTime") Instant fromTime,
            @Param("toTime") Instant toTime,
            Pageable pageable
    );

    @Query("""
            SELECT d FROM DeviceStatusEntity d
            WHERE (:fromTime IS NULL OR d.createdAt >= :fromTime)
              AND (:toTime IS NULL OR d.createdAt <= :toTime)
            ORDER BY d.id DESC
            """)
    List<DeviceStatusEntity> findAllInRange(
            @Param("fromTime") Instant fromTime,
            @Param("toTime") Instant toTime,
            Pageable pageable
    );

    @Query("""
            SELECT d FROM DeviceStatusEntity d
            WHERE LOWER(d.type) = LOWER(:type)
              AND d.value IS NOT NULL
              AND (:fromTime IS NULL OR d.createdAt >= :fromTime)
              AND (:toTime IS NULL OR d.createdAt <= :toTime)
            ORDER BY d.id DESC
            """)
    List<DeviceStatusEntity> findSensorReadings(
            @Param("type") String type,
            @Param("fromTime") Instant fromTime,
            @Param("toTime") Instant toTime,
            Pageable pageable
    );

    @Query("""
            SELECT d FROM DeviceStatusEntity d
            WHERE LOWER(d.type) IN :types
              AND d.createdAt < :cutoff
            ORDER BY d.id ASC
            """)
    List<DeviceStatusEntity> findByTypesBefore(
            @Param("types") Collection<String> types,
            @Param("cutoff") Instant cutoff,
            Pageable pageable
    );

    @Query("""
            SELECT d.id FROM DeviceStatusEntity d
            WHERE (d.type IS NULL OR LOWER(d.type) NOT IN :excludedTypes)
              AND d.createdAt < :cutoff
            ORDER BY d.id ASC
            """)
    List<Long> findNonSensorIdsBefore(
            @Param("excludedTypes") Collection<String> excludedTypes,
            @Param("cutoff") Instant cutoff,
            Pageable pageable
    );

    void deleteByDeviceId(String deviceId);
}
