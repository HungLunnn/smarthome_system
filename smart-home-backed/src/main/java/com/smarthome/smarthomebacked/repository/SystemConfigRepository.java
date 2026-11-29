package com.smarthome.smarthomebacked.repository;

import com.smarthome.smarthomebacked.entity.SystemConfigEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SystemConfigRepository extends JpaRepository<SystemConfigEntity, String> {
}
