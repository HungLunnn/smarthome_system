package com.smarthome.smarthomebacked.repository;

import com.smarthome.smarthomebacked.entity.SensorHourlyRollupEntity;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface SensorHourlyRollupRepository extends JpaRepository<SensorHourlyRollupEntity, Long> {

    Optional<SensorHourlyRollupEntity> findByDeviceIdAndTypeAndBucketStart(
            String deviceId,
            String type,
            Instant bucketStart
    );

    @Query("""
            SELECT r FROM SensorHourlyRollupEntity r
            WHERE (:type IS NULL OR LOWER(r.type) = LOWER(:type))
              AND (:fromTime IS NULL OR r.bucketStart >= :fromTime)
              AND (:toTime IS NULL OR r.bucketStart <= :toTime)
            ORDER BY r.bucketStart DESC
            """)
    List<SensorHourlyRollupEntity> findByTypeAndRange(
            @Param("type") String type,
            @Param("fromTime") Instant fromTime,
            @Param("toTime") Instant toTime,
            Pageable pageable
    );

    long deleteByBucketStartBefore(Instant cutoff);
}
