package com.smarthome.smarthomebacked.service;

import com.smarthome.smarthomebacked.entity.DeviceStatusEntity;
import com.smarthome.smarthomebacked.entity.SensorHourlyRollupEntity;
import com.smarthome.smarthomebacked.repository.AlertRepository;
import com.smarthome.smarthomebacked.repository.DeviceCommandRepository;
import com.smarthome.smarthomebacked.repository.DeviceStatusRepository;
import com.smarthome.smarthomebacked.repository.SensorHourlyRollupRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

/**
 * Automated Data Retention & Hourly Sensor Downsampling Service (B-11).
 *
 * Strategy 2 (Downsampling / Rollup):
 *   Raw high-frequency sensor readings (temperature/humidity) older than `rawSensorDays` (default 7d)
 *   are aggregated into hourly Min / Avg / Max buckets in `sensor_hourly_rollup`, then deleted in batches.
 *
 * Strategy 1 (Time-based TTL Retention):
 *   - Hourly rollups older than `hourlyRollupDays` (default 365d) are pruned.
 *   - Device control events (light/fan), commands, and alerts older than `deviceEventDays` (default 90d)
 *     are pruned in batches while ALWAYS preserving the single latest status row per deviceId.
 */
@Service
public class DataRetentionService {

    private static final Logger log = LoggerFactory.getLogger(DataRetentionService.class);
    private static final List<String> SENSOR_TYPES = List.of("temperature", "humidity");
    private static final int MAX_BATCHES_PER_CYCLE = 200;

    private final DeviceStatusRepository deviceStatusRepository;
    private final SensorHourlyRollupRepository rollupRepository;
    private final DeviceCommandRepository commandRepository;
    private final AlertRepository alertRepository;

    private final boolean enabled;
    private final int rawSensorDays;
    private final int hourlyRollupDays;
    private final int deviceEventDays;
    private final int batchSize;

    private final AtomicReference<Map<String, Object>> lastRunReport = new AtomicReference<>();

    public DataRetentionService(
            DeviceStatusRepository deviceStatusRepository,
            SensorHourlyRollupRepository rollupRepository,
            DeviceCommandRepository commandRepository,
            AlertRepository alertRepository,
            @Value("${app.retention.enabled:true}") boolean enabled,
            @Value("${app.retention.raw-sensor-days:7}") int rawSensorDays,
            @Value("${app.retention.hourly-rollup-days:365}") int hourlyRollupDays,
            @Value("${app.retention.device-event-days:90}") int deviceEventDays,
            @Value("${app.retention.batch-size:500}") int batchSize
    ) {
        this.deviceStatusRepository = deviceStatusRepository;
        this.rollupRepository = rollupRepository;
        this.commandRepository = commandRepository;
        this.alertRepository = alertRepository;
        this.enabled = enabled;
        this.rawSensorDays = Math.max(1, rawSensorDays);
        this.hourlyRollupDays = Math.max(7, hourlyRollupDays);
        this.deviceEventDays = Math.max(1, deviceEventDays);
        this.batchSize = Math.max(50, Math.min(batchSize, 5000));
    }

    @Scheduled(cron = "${app.retention.cron:0 0 3 * * *}", zone = "${app.schedule.timezone:Asia/Ho_Chi_Minh}")
    @Transactional
    public void scheduledRetentionJob() {
        if (!enabled) {
            return;
        }
        runRetentionCycle(Instant.now());
    }

    /**
     * Executes both Strategy 2 (hourly sensor rollup + raw batch delete)
     * and Strategy 1 (TTL pruning of old rollups, device events, commands, alerts).
     * Exposed publicly for manual trigger & deterministic testing.
     */
    @Transactional
    public Map<String, Object> runRetentionCycle(Instant now) {
        Instant rawSensorCutoff = now.minus(rawSensorDays, ChronoUnit.DAYS);
        Instant hourlyRollupCutoff = now.minus(hourlyRollupDays, ChronoUnit.DAYS);
        Instant deviceEventCutoff = now.minus(deviceEventDays, ChronoUnit.DAYS);

        // Always protect the latest row of every deviceId so Dashboard never loses current state
        Set<Long> protectedLatestIds = deviceStatusRepository.findLatestPerDevice()
                .stream()
                .map(DeviceStatusEntity::getId)
                .collect(Collectors.toSet());

        // 1. Strategy 2: Downsample raw sensor readings older than rawSensorDays -> sensor_hourly_rollup
        long rawSensorsRolledUp = 0;
        long hourlyBucketsUpserted = 0;
        long rawSensorsDeleted = 0;

        for (int batchIdx = 0; batchIdx < MAX_BATCHES_PER_CYCLE; batchIdx++) {
            List<DeviceStatusEntity> rawBatch = deviceStatusRepository.findByTypesBefore(
                    SENSOR_TYPES, rawSensorCutoff, PageRequest.of(0, batchSize)
            );
            List<DeviceStatusEntity> eligible = rawBatch.stream()
                    .filter(row -> !protectedLatestIds.contains(row.getId()))
                    .toList();
            if (eligible.isEmpty()) {
                break;
            }

            Map<RollupKey, BucketAccumulator> grouped = new LinkedHashMap<>();
            List<Long> idsToDelete = new ArrayList<>(eligible.size());

            for (DeviceStatusEntity row : eligible) {
                idsToDelete.add(row.getId());
                if (row.getValue() == null || row.getType() == null || row.getCreatedAt() == null) {
                    continue;
                }
                String normalizedType = row.getType().trim().toLowerCase(Locale.ROOT);
                Instant bucketStart = row.getCreatedAt().truncatedTo(ChronoUnit.HOURS);
                RollupKey key = new RollupKey(row.getDeviceId(), normalizedType, bucketStart);

                BucketAccumulator acc = grouped.computeIfAbsent(
                        key,
                        k -> new BucketAccumulator(row.getRoomId(), row.getUnit())
                );
                acc.add(row.getValue());
                rawSensorsRolledUp++;
            }

            for (Map.Entry<RollupKey, BucketAccumulator> entry : grouped.entrySet()) {
                upsertHourlyBucket(entry.getKey(), entry.getValue());
                hourlyBucketsUpserted++;
            }

            deviceStatusRepository.deleteAllByIdInBatch(idsToDelete);
            rawSensorsDeleted += idsToDelete.size();

            if (rawBatch.size() < batchSize) {
                break;
            }
        }

        // 2. Strategy 1: Prune old hourly rollups (> hourlyRollupDays)
        long rollupsPruned = rollupRepository.deleteByBucketStartBefore(hourlyRollupCutoff);

        // 3. Strategy 1: Prune old non-sensor device events (> deviceEventDays) in batches
        long deviceEventsDeleted = 0;
        for (int batchIdx = 0; batchIdx < MAX_BATCHES_PER_CYCLE; batchIdx++) {
            List<Long> candidateIds = deviceStatusRepository.findNonSensorIdsBefore(
                    SENSOR_TYPES, deviceEventCutoff, PageRequest.of(0, batchSize)
            );
            List<Long> deletableIds = candidateIds.stream()
                    .filter(id -> !protectedLatestIds.contains(id))
                    .toList();
            if (deletableIds.isEmpty()) {
                break;
            }
            deviceStatusRepository.deleteAllByIdInBatch(deletableIds);
            deviceEventsDeleted += deletableIds.size();

            if (candidateIds.size() < batchSize) {
                break;
            }
        }

        // 4. Prune old command logs & alerts (> deviceEventDays)
        long commandsDeleted = commandRepository.deleteBySentAtBefore(deviceEventCutoff);
        long alertsDeleted = alertRepository.deleteByCreatedAtBefore(deviceEventCutoff);

        Map<String, Object> report = new LinkedHashMap<>();
        report.put("executedAt", now.toString());
        report.put("rawSensorCutoff", rawSensorCutoff.toString());
        report.put("deviceEventCutoff", deviceEventCutoff.toString());
        report.put("hourlyRollupCutoff", hourlyRollupCutoff.toString());
        report.put("rawSensorsRolledUp", rawSensorsRolledUp);
        report.put("hourlyBucketsUpserted", hourlyBucketsUpserted);
        report.put("rawSensorsDeleted", rawSensorsDeleted);
        report.put("rollupsPruned", rollupsPruned);
        report.put("deviceEventsDeleted", deviceEventsDeleted);
        report.put("commandsDeleted", commandsDeleted);
        report.put("alertsDeleted", alertsDeleted);
        lastRunReport.set(report);

        log.info("Data retention cycle complete: rolledUp={} -> buckets={}, rawDeleted={}, rollupsPruned={}, eventsDeleted={}, cmdsDeleted={}, alertsDeleted={}",
                rawSensorsRolledUp, hourlyBucketsUpserted, rawSensorsDeleted,
                rollupsPruned, deviceEventsDeleted, commandsDeleted, alertsDeleted);
        return report;
    }

    public List<Map<String, Object>> getHourlyRollups(String type, Instant fromTime, Instant toTime, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 720));
        String normalizedType = (type == null || type.isBlank()) ? null : type.trim().toLowerCase(Locale.ROOT);
        return rollupRepository.findByTypeAndRange(normalizedType, fromTime, toTime, PageRequest.of(0, safeLimit))
                .stream()
                .map(this::toRollupMap)
                .toList();
    }

    public Map<String, Object> getPolicyAndStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("enabled", enabled);
        status.put("rawSensorRetentionDays", rawSensorDays);
        status.put("hourlyRollupRetentionDays", hourlyRollupDays);
        status.put("deviceEventRetentionDays", deviceEventDays);
        status.put("batchSize", batchSize);
        status.put("hourlyRollupCount", rollupRepository.count());
        status.put("lastRun", lastRunReport.get());
        return status;
    }

    private void upsertHourlyBucket(RollupKey key, BucketAccumulator acc) {
        SensorHourlyRollupEntity entity = rollupRepository
                .findByDeviceIdAndTypeAndBucketStart(key.deviceId(), key.type(), key.bucketStart())
                .orElseGet(() -> {
                    SensorHourlyRollupEntity created = new SensorHourlyRollupEntity();
                    created.setDeviceId(key.deviceId());
                    created.setRoomId(acc.roomId != null ? acc.roomId : "room1");
                    created.setType(key.type());
                    created.setUnit(acc.unit);
                    created.setBucketStart(key.bucketStart());
                    created.setSampleCount(0L);
                    created.setMinValue(Double.POSITIVE_INFINITY);
                    created.setMaxValue(Double.NEGATIVE_INFINITY);
                    created.setAvgValue(0.0);
                    return created;
                });

        long prevCount = entity.getSampleCount();
        long newCount = prevCount + acc.count;
        double weightedSum = (entity.getAvgValue() * prevCount) + acc.sum;
        double mergedAvg = Math.round((weightedSum / newCount) * 100.0) / 100.0;
        double mergedMin = Math.round(Math.min(entity.getMinValue(), acc.min) * 100.0) / 100.0;
        double mergedMax = Math.round(Math.max(entity.getMaxValue(), acc.max) * 100.0) / 100.0;

        entity.setSampleCount(newCount);
        entity.setMinValue(mergedMin);
        entity.setMaxValue(mergedMax);
        entity.setAvgValue(mergedAvg);
        rollupRepository.save(entity);
    }

    private Map<String, Object> toRollupMap(SensorHourlyRollupEntity entity) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", entity.getId());
        map.put("deviceId", entity.getDeviceId());
        map.put("roomId", entity.getRoomId());
        map.put("type", entity.getType());
        map.put("unit", entity.getUnit());
        map.put("bucketStart", entity.getBucketStart().toString());
        map.put("sampleCount", entity.getSampleCount());
        map.put("min", entity.getMinValue());
        map.put("avg", entity.getAvgValue());
        map.put("max", entity.getMaxValue());
        return map;
    }

    private record RollupKey(String deviceId, String type, Instant bucketStart) {}

    private static final class BucketAccumulator {
        final String roomId;
        final String unit;
        long count = 0;
        double sum = 0.0;
        double min = Double.POSITIVE_INFINITY;
        double max = Double.NEGATIVE_INFINITY;

        BucketAccumulator(String roomId, String unit) {
            this.roomId = roomId;
            this.unit = unit;
        }

        void add(double value) {
            count++;
            sum += value;
            if (value < min) {
                min = value;
            }
            if (value > max) {
                max = value;
            }
        }
    }
}
