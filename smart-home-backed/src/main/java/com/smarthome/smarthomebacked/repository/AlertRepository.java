package com.smarthome.smarthomebacked.repository;

import com.smarthome.smarthomebacked.entity.AlertEntity;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AlertRepository extends JpaRepository<AlertEntity, Long> {

    List<AlertEntity> findAllByOrderByIdDesc(Pageable pageable);

    List<AlertEntity> findByAcknowledgedFalseOrderByIdDesc(Pageable pageable);

    long deleteByCreatedAtBefore(java.time.Instant cutoff);
}
