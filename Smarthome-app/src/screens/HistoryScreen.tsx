import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import SensorTrendChart from '../components/SensorTrendChart';
import { useIoT } from '../context/IoTContext';
import { COLORS } from '../constants/theme';
import type { DeviceHistoryLog } from '../types/iot';
import { showConfirm } from '../utils/dialog';

type HistoryFilter = 'ALL' | 'LIGHT' | 'FAN';

const FILTERS: { key: HistoryFilter; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'LIGHT', label: 'Đèn' },
  { key: 'FAN', label: 'Quạt' },
];

function formatLogTime(timestamp: string) {
  const [time, date] = timestamp.split(' - ');
  const now = new Date();
  const today = `${String(now.getDate()).padStart(2, '0')}/${String(
    now.getMonth() + 1,
  ).padStart(2, '0')}/${now.getFullYear()}`;

  return date === today ? `${time} - Hôm nay` : timestamp;
}

function HistoryCard({ item }: { item: DeviceHistoryLog }) {
  const isLight = item.deviceType === 'LIGHT';
  const iconColor = item.isOn
    ? isLight
      ? COLORS.warning
      : COLORS.primary
    : COLORS.muted;

  return (
    <View style={styles.logCard}>
      <View
        style={[
          styles.deviceIcon,
          item.isOn ? styles.activeDeviceIcon : styles.inactiveDeviceIcon,
        ]}
      >
        {isLight ? (
          <Ionicons
            name={item.isOn ? 'bulb' : 'bulb-outline'}
            size={22}
            color={iconColor}
          />
        ) : (
          <MaterialCommunityIcons name="fan" size={22} color={iconColor} />
        )}
      </View>

      <View style={styles.logDetails}>
        <Text style={styles.deviceName}>{item.deviceName}</Text>
        <Text style={styles.action}>{item.action}</Text>
        <View style={styles.timeRow}>
          <Ionicons
            name="time-outline"
            size={14}
            color={COLORS.textSecondary}
          />
          <Text style={styles.timestamp}>{formatLogTime(item.timestamp)}</Text>
        </View>
      </View>

      <View
        style={[
          styles.statusBadge,
          item.isOn ? styles.onBadge : styles.offBadge,
        ]}
      >
        <Text
          style={[
            styles.statusText,
            item.isOn ? styles.onText : styles.offText,
          ]}
        >
          {item.isOn ? 'Bật' : 'Tắt'}
        </Text>
      </View>
    </View>
  );
}

export default function HistoryScreen() {
  const { historyLogs, sensorSummary, clearHistory, refreshData } = useIoT();
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  }, [refreshData]);

  const filteredLogs = useMemo(
    () =>
      filter === 'ALL'
        ? historyLogs
        : historyLogs.filter((log) => log.deviceType === filter),
    [filter, historyLogs],
  );

  const confirmClearHistory = () => {
    showConfirm(
      'Xóa lịch sử',
      'Bạn có chắc muốn xóa toàn bộ lịch sử?',
      clearHistory,
      'Xóa',
    );
  };

  const listHeader = (
    <>
      <Text style={styles.eyebrow}>SMART HOME</Text>
      <Text style={styles.title}>Lịch sử</Text>

      <SensorTrendChart summary={sensorSummary} />

      <View style={styles.listToolbar}>
        <Text style={styles.sectionTitle}>Hoạt động thiết bị</Text>
        {historyLogs.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={confirmClearHistory}
            style={({ pressed }) => [
              styles.clearButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="trash-outline" size={15} color={COLORS.danger} />
            <Text style={styles.clearButtonText}>Xóa lịch sử</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.filterRow}>
        {FILTERS.map(({ key, label }) => {
          const selected = filter === key;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={key}
              onPress={() => setFilter(key)}
              style={({ pressed }) => [
                styles.filterChip,
                selected && styles.selectedFilterChip,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.filterLabel,
                  selected && styles.selectedFilterLabel,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );

  const emptyList = (
    <View style={styles.emptyCard}>
      <View style={styles.emptyIcon}>
        <Ionicons
          name="file-tray-outline"
          size={27}
          color={COLORS.textSecondary}
        />
      </View>
      <Text style={styles.emptyTitle}>
        {historyLogs.length === 0
          ? 'Chưa có hoạt động nào'
          : 'Không có hoạt động phù hợp'}
      </Text>
      <Text style={styles.emptyMessage}>
        {historyLogs.length === 0
          ? 'Hãy thử bật/tắt Đèn hoặc Quạt để xem lịch sử tại đây.'
          : 'Thử chọn bộ lọc khác để xem lịch sử thiết bị.'}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={[]}>
      <FlatList
        data={filteredLogs}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <HistoryCard item={item} />}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={emptyList}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
            colors={[COLORS.primary]}
          />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: COLORS.background,
    flex: 1,
  },
  content: {
    paddingBottom: 28,
    paddingHorizontal: 20,
    paddingTop: 16,
    flexGrow: 1,
  },
  eyebrow: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  title: {
    color: COLORS.text,
    fontSize: 29,
    fontWeight: '700',
    marginTop: 5,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 5,
  },
  listToolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 26,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '700',
  },
  clearButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  clearButtonText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 14,
    marginTop: 12,
  },
  filterChip: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  selectedFilterChip: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  selectedFilterLabel: {
    color: COLORS.surface,
  },
  logCard: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: 10,
    paddingHorizontal: 13,
    paddingVertical: 14,
  },
  deviceIcon: {
    alignItems: 'center',
    borderRadius: 24,
    height: 46,
    justifyContent: 'center',
    marginRight: 12,
    width: 46,
  },
  activeDeviceIcon: {
    backgroundColor: '#EFF6FF',
  },
  inactiveDeviceIcon: {
    backgroundColor: '#F1F5F9',
  },
  logDetails: {
    flex: 1,
  },
  deviceName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
  },
  action: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  timeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 8,
  },
  timestamp: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  statusBadge: {
    borderRadius: 12,
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  onBadge: {
    backgroundColor: COLORS.successLight,
  },
  offBadge: {
    backgroundColor: '#F1F5F9',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  onText: {
    color: COLORS.success,
  },
  offText: {
    color: COLORS.textSecondary,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 4,
    paddingHorizontal: 24,
    paddingVertical: 30,
  },
  emptyIcon: {
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 25,
    height: 50,
    justifyContent: 'center',
    width: 50,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 14,
  },
  emptyMessage: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 7,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
});
