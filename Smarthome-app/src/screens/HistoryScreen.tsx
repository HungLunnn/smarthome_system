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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassCard, LiquidBackground } from '../components/LiquidGlass';
import SensorTrendChart from '../components/SensorTrendChart';
import type { AppTheme } from '../constants/theme';
import { useIoT } from '../context/IoTContext';
import { useTheme } from '../context/ThemeContext';
import type { DeviceHistoryLog } from '../types/iot';
import { showConfirm } from '../utils/dialog';
import { playTapFeedback } from '../utils/sound';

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

  return date === today ? `${time} · Hôm nay` : timestamp;
}

function HistoryCard({
  item,
  theme,
}: {
  item: DeviceHistoryLog;
  theme: AppTheme;
}) {
  const isLight = item.deviceType === 'LIGHT';
  const accentColor = item.isOn
    ? isLight
      ? theme.amber
      : theme.primary
    : theme.muted;
  const accentSoft = item.isOn
    ? isLight
      ? theme.amberSoft
      : theme.primarySoft
    : theme.trackBg;

  return (
    <GlassCard style={styles.logCard} radius={20}>
      <View style={styles.logRow}>
        <View style={[styles.deviceIcon, { backgroundColor: accentSoft }]}>
          {isLight ? (
            <Ionicons
              name={item.isOn ? 'bulb' : 'bulb-outline'}
              size={21}
              color={accentColor}
            />
          ) : (
            <MaterialCommunityIcons name="fan" size={21} color={accentColor} />
          )}
        </View>

        <View style={styles.logDetails}>
          <Text style={[styles.deviceName, { color: theme.text }]}>
            {item.deviceName}
          </Text>
          <Text style={[styles.action, { color: theme.textSecondary }]}>
            {item.action}
          </Text>
          <View style={styles.timeRow}>
            <Ionicons
              name="time-outline"
              size={13}
              color={theme.textSecondary}
            />
            <Text style={[styles.timestamp, { color: theme.textSecondary }]}>
              {formatLogTime(item.timestamp)}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: item.isOn ? theme.successLight : theme.trackBg,
              borderColor: item.isOn ? theme.successBorder : theme.glassBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.statusText,
              { color: item.isOn ? theme.success : theme.textSecondary },
            ]}
          >
            {item.isOn ? 'Bật' : 'Tắt'}
          </Text>
        </View>
      </View>
    </GlassCard>
  );
}

export default function HistoryScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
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
      'Bạn có chắc muốn xóa toàn bộ lịch sử hoạt động của các thiết bị không?',
      () => clearHistory(),
      'Xóa tất cả',
    );
  };

  return (
    <LiquidBackground>
      <FlatList
        data={filteredLogs}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.responsiveColumn}>
            <HistoryCard item={item} theme={theme} />
          </View>
        )}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 98 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        ListHeaderComponent={
          <View style={styles.responsiveColumn}>
            <View style={styles.header}>
              <View>
                <Text style={[styles.eyebrow, { color: theme.primary }]}>
                  NHẬT KÝ & XU HƯỚNG
                </Text>
                <Text style={[styles.title, { color: theme.text }]}>
                  Lịch sử
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  Biểu đồ cảm biến và lịch sử bật/tắt thiết bị
                </Text>
              </View>
              {historyLogs.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Xóa toàn bộ lịch sử"
                  onPress={confirmClearHistory}
                  style={({ pressed }) => [
                    styles.clearButton,
                    {
                      backgroundColor: theme.dangerLight,
                      borderColor: theme.dangerBorder,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="trash-outline"
                    size={16}
                    color={theme.danger}
                  />
                  <Text style={[styles.clearText, { color: theme.danger }]}>
                    Xóa
                  </Text>
                </Pressable>
              )}
            </View>

            <SensorTrendChart summary={sensorSummary} />

            <View style={styles.filterHeader}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Nhật ký điều khiển ({filteredLogs.length})
              </Text>
            </View>

            <View style={styles.filterRow}>
              {FILTERS.map(({ key, label }) => {
                const selected = filter === key;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      playTapFeedback();
                      setFilter(key);
                    }}
                    style={({ pressed }) => [
                      styles.filterPill,
                      {
                        backgroundColor: selected
                          ? theme.primarySoft
                          : theme.glassSurface,
                        borderColor: selected
                          ? theme.primaryBorder
                          : theme.glassBorder,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterLabel,
                        {
                          color: selected
                            ? theme.primary
                            : theme.textSecondary,
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.responsiveColumn}>
            <GlassCard style={styles.emptyCard} radius={22}>
              <View
                style={[styles.emptyIcon, { backgroundColor: theme.trackBg }]}
              >
                <Ionicons name="time-outline" size={28} color={theme.muted} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                Chưa có lịch sử hoạt động
              </Text>
              <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>
                Thao tác bật/tắt đèn, quạt hoặc chạy lịch hẹn giờ sẽ được ghi
                nhận tại đây.
              </Text>
            </GlassCard>
          </View>
        }
      />
    </LiquidBackground>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 18,
    paddingTop: 18,
  },
  responsiveColumn: {
    alignSelf: 'center',
    maxWidth: 720,
    width: '100%',
  },
  header: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 5,
  },
  subtitle: {
    fontSize: 13.5,
    marginTop: 4,
  },
  clearButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  clearText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  filterHeader: {
    marginBottom: 10,
    marginTop: 22,
  },
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  filterPill: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingVertical: 8,
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  logCard: {
    marginBottom: 10,
    padding: 14,
  },
  logRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  deviceIcon: {
    alignItems: 'center',
    borderRadius: 14,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  logDetails: {
    flex: 1,
  },
  deviceName: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  action: {
    fontSize: 12.5,
    marginTop: 2,
  },
  timeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 5,
  },
  timestamp: {
    fontSize: 11.5,
  },
  statusBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 22,
    paddingVertical: 30,
  },
  emptyIcon: {
    alignItems: 'center',
    borderRadius: 20,
    height: 54,
    justifyContent: 'center',
    marginBottom: 12,
    width: 54,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptyDesc: {
    fontSize: 12.5,
    lineHeight: 19,
    marginTop: 6,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
