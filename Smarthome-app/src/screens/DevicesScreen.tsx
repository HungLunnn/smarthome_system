import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useIoT } from '../context/IoTContext';
import { COLORS } from '../constants/theme';
import type { DeviceScheduleItem } from '../types/iot';
import { showAlert, showConfirm } from '../utils/dialog';

const FAN_SPEEDS = [1, 2, 3] as const;
const QUICK_DELAY_PRESETS = [5, 15, 30, 60] as const;

function formatScheduleTime(item: DeviceScheduleItem): string {
  if (item.scheduleType === 'DAILY') {
    return `Hàng ngày · ${item.timeOfDay ?? '--:--'}`;
  }
  if (item.executeAt) {
    const parsed = new Date(item.executeAt);
    if (!Number.isNaN(parsed.getTime())) {
      const pad = (v: number) => String(v).padStart(2, '0');
      return `1 lần · ${pad(parsed.getHours())}:${pad(parsed.getMinutes())} (${pad(parsed.getDate())}/${pad(parsed.getMonth() + 1)})`;
    }
  }
  return 'Hẹn 1 lần';
}

export default function DevicesScreen() {
  const {
    connectionStatus,
    devices,
    availability,
    schedules,
    refreshData,
    setLightOn,
    setFanOn,
    setFanSpeed,
    addSchedule,
    toggleScheduleEnabled,
    removeSchedule,
  } = useIoT();
  const [refreshing, setRefreshing] = useState(false);

  // Schedule form state
  const [schedDevice, setSchedDevice] = useState<'lamp1' | 'fan1'>('lamp1');
  const [schedAction, setSchedAction] = useState<'ON' | 'OFF'>('ON');
  const [schedSpeed, setSchedSpeed] = useState<1 | 2 | 3>(2);
  const [schedMode, setSchedMode] = useState<'DAILY' | 'ONCE'>('DAILY');
  const [timeInput, setTimeInput] = useState('18:00');
  const [delayInput, setDelayInput] = useState('30');
  const [isCreatingSchedule, setIsCreatingSchedule] = useState(false);

  const isOnline = connectionStatus === 'ONLINE';
  const lightAvail = availability.lamp1;
  const fanAvail = availability.fan1;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  }, [refreshData]);

  const handleCreateSchedule = async () => {
    if (!isOnline) {
      showAlert('Chưa kết nối', 'Vui lòng kết nối backend trước khi tạo lịch hẹn giờ.');
      return;
    }

    const type = schedDevice === 'lamp1' ? 'light' : 'fan';
    const command =
      type === 'fan' && schedAction === 'ON' ? 'SET_SPEED' : schedAction;

    if (schedMode === 'DAILY') {
      const trimmedTime = timeInput.trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmedTime)) {
        showAlert(
          'Giờ không hợp lệ',
          'Vui lòng nhập giờ theo định dạng HH:mm (ví dụ: 06:30 hoặc 18:00).',
        );
        return;
      }
      setIsCreatingSchedule(true);
      try {
        await addSchedule({
          deviceId: schedDevice,
          type,
          command,
          speed: type === 'fan' ? (schedAction === 'ON' ? schedSpeed : 0) : undefined,
          scheduleType: 'DAILY',
          timeOfDay: trimmedTime,
        });
        showAlert('Đã tạo lịch hẹn giờ', 'Lịch bật/tắt hàng ngày đã được lưu trên backend.');
      } catch (error) {
        showAlert(
          'Không thể tạo lịch',
          error instanceof Error ? error.message : 'Vui lòng thử lại.',
        );
      } finally {
        setIsCreatingSchedule(false);
      }
      return;
    }

    const mins = Number(delayInput);
    if (!Number.isInteger(mins) || mins < 1 || mins > 1440) {
      showAlert(
        'Thời gian không hợp lệ',
        'Số phút đếm ngược phải là số nguyên từ 1 đến 1440 phút.',
      );
      return;
    }

    setIsCreatingSchedule(true);
    try {
      await addSchedule({
        deviceId: schedDevice,
        type,
        command,
        speed: type === 'fan' ? (schedAction === 'ON' ? schedSpeed : 0) : undefined,
        scheduleType: 'ONCE',
        delayMinutes: mins,
      });
      showAlert('Đã tạo đếm ngược', `Thiết bị sẽ tự thực hiện sau ${mins} phút.`);
    } catch (error) {
      showAlert(
        'Không thể tạo hẹn giờ',
        error instanceof Error ? error.message : 'Vui lòng thử lại.',
      );
    } finally {
      setIsCreatingSchedule(false);
    }
  };

  const handleToggleSchedule = async (item: DeviceScheduleItem, enabled: boolean) => {
    try {
      await toggleScheduleEnabled(item.id, enabled);
    } catch (error) {
      showAlert(
        'Không thể cập nhật lịch',
        error instanceof Error ? error.message : 'Vui lòng thử lại.',
      );
    }
  };

  const handleDeleteSchedule = (item: DeviceScheduleItem) => {
    showConfirm(
      'Xóa lịch hẹn giờ',
      `Bạn có chắc muốn xóa lịch "${item.name}"?`,
      async () => {
        try {
          await removeSchedule(item.id);
        } catch (error) {
          showAlert(
            'Không thể xóa lịch',
            error instanceof Error ? error.message : 'Vui lòng thử lại.',
          );
        }
      },
      'Xóa',
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
            colors={[COLORS.primary]}
          />
        }
      >
        <Text style={styles.eyebrow}>SMART HOME</Text>
        <Text style={styles.title}>Thiết bị</Text>
        

        {!isOnline && (
          <View style={styles.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={19} color={COLORS.danger} />
            <Text style={styles.offlineText}>
              Mất kết nối. Lệnh sẽ không được xác nhận cho đến khi kết nối lại.
            </Text>
          </View>
        )}

        <View style={[styles.deviceCard, !isOnline && styles.offlineCard]}>
          <View style={styles.cardHeader}>
            <View
              style={[
                styles.deviceIcon,
                devices.light.isOn ? styles.lightOnIcon : styles.inactiveIcon,
              ]}
            >
              <Ionicons
                name={devices.light.isOn ? 'bulb' : 'bulb-outline'}
                size={27}
                color={devices.light.isOn ? COLORS.warning : COLORS.muted}
              />
            </View>
            <View style={styles.deviceInfo}>
              <Text style={styles.deviceName}>Đèn</Text>
              <Text style={styles.deviceDescription}>
                {devices.light.isOn ? 'Đèn đang bật' : 'Đèn đang tắt'}
              </Text>
            </View>
            {devices.light.isPending ? (
              <ActivityIndicator color={COLORS.primary} />
            ) : (
              <Switch
                accessibilityLabel="Bật hoặc tắt đèn"
                value={devices.light.isOn}
                onValueChange={(value) => void setLightOn(value)}
                disabled={devices.light.isPending}
                trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                thumbColor={devices.light.isOn ? COLORS.primary : '#F8FAFC'}
              />
            )}
          </View>
          <View style={styles.cardDivider} />
          <View style={styles.cardFooter}>
            <View style={[styles.stateDot, devices.light.isOn && styles.activeDot]} />
            <Text style={styles.stateText}>
              Trạng thái: {devices.light.isOn ? 'Bật' : 'Tắt'}
            </Text>
            {lightAvail && !devices.light.isPending && (
              <View
                style={[
                  styles.availBadge,
                  lightAvail.state === 'ONLINE'
                    ? styles.availOnlineBadge
                    : styles.availOfflineBadge,
                ]}
              >
                <Text
                  style={[
                    styles.availBadgeText,
                    lightAvail.state === 'ONLINE'
                      ? styles.availOnlineText
                      : styles.availOfflineText,
                  ]}
                >
                  {lightAvail.state === 'ONLINE' ? 'Trực tuyến' : 'Ngoại tuyến'}
                </Text>
              </View>
            )}
            {devices.light.isPending && (
              <Text style={styles.pendingText}>Đang chờ xác nhận...</Text>
            )}
          </View>
        </View>

        <View style={[styles.deviceCard, !isOnline && styles.offlineCard]}>
          <View style={styles.cardHeader}>
            <View
              style={[
                styles.deviceIcon,
                devices.fan.isOn ? styles.fanOnIcon : styles.inactiveIcon,
              ]}
            >
              <MaterialCommunityIcons
                name="fan"
                size={27}
                color={devices.fan.isOn ? COLORS.primary : COLORS.muted}
              />
            </View>
            <View style={styles.deviceInfo}>
              <Text style={styles.deviceName}>Quạt</Text>
              <Text style={styles.deviceDescription}>
                {devices.fan.isOn
                  ? `Đang chạy · Mức ${devices.fan.speed}`
                  : 'Quạt đang tắt'}
              </Text>
            </View>
            {devices.fan.isPending ? (
              <ActivityIndicator color={COLORS.primary} />
            ) : (
              <Switch
                accessibilityLabel="Bật hoặc tắt quạt"
                value={devices.fan.isOn}
                onValueChange={(value) => void setFanOn(value)}
                disabled={devices.fan.isPending}
                trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                thumbColor={devices.fan.isOn ? COLORS.primary : '#F8FAFC'}
              />
            )}
          </View>

          <View style={styles.speedSection}>
            <Text style={styles.speedLabel}>Tốc độ gió</Text>
            <View style={styles.speedOptions}>
              {FAN_SPEEDS.map((speed) => {
                const isSelected = devices.fan.speed === speed;
                const isDisabled = !devices.fan.isOn || devices.fan.isPending;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isDisabled, selected: isSelected }}
                    key={speed}
                    onPress={() => {
                      if (!isDisabled) {
                        void setFanSpeed(speed);
                      }
                    }}
                    style={[
                      styles.speedButton,
                      isSelected && devices.fan.isOn && styles.selectedSpeed,
                      isDisabled && styles.disabledControl,
                      !isOnline && styles.offlineControl,
                    ]}
                  >
                    <Text
                      style={[
                        styles.speedLabelText,
                        isSelected && devices.fan.isOn && styles.selectedSpeedText,
                      ]}
                    >
                      Mức {speed}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.cardDivider} />
          <View style={styles.cardFooter}>
            <View style={[styles.stateDot, devices.fan.isOn && styles.activeDot]} />
            <Text style={styles.stateText}>
              Trạng thái: {devices.fan.isOn ? `Mức ${devices.fan.speed}` : 'Tắt'}
            </Text>
            {fanAvail && !devices.fan.isPending && (
              <View
                style={[
                  styles.availBadge,
                  fanAvail.state === 'ONLINE'
                    ? styles.availOnlineBadge
                    : styles.availOfflineBadge,
                ]}
              >
                <Text
                  style={[
                    styles.availBadgeText,
                    fanAvail.state === 'ONLINE'
                      ? styles.availOnlineText
                      : styles.availOfflineText,
                  ]}
                >
                  {fanAvail.state === 'ONLINE' ? 'Trực tuyến' : 'Ngoại tuyến'}
                </Text>
              </View>
            )}
            {devices.fan.isPending && (
              <Text style={styles.pendingText}>Đang chờ xác nhận...</Text>
            )}
          </View>
        </View>

        <View style={[styles.deviceCard, !isOnline && styles.offlineCard]}>
          <View style={styles.scheduleHeader}>
            <View style={styles.scheduleTitleRow}>
              <Ionicons name="alarm-outline" size={20} color={COLORS.primary} />
              <Text style={styles.deviceName}>Hẹn giờ thiết bị</Text>
            </View>
            <Text style={styles.scheduleCountBadge}>{schedules.length} lịch</Text>
          </View>

          <Text style={styles.scheduleSubLabel}>Chọn thiết bị & hành động</Text>
          <View style={styles.pillRow}>
            <Pressable
              onPress={() => setSchedDevice('lamp1')}
              style={[styles.pillButton, schedDevice === 'lamp1' && styles.pillButtonActive]}
            >
              <Text style={[styles.pillText, schedDevice === 'lamp1' && styles.pillTextActive]}>
                Đèn
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSchedDevice('fan1')}
              style={[styles.pillButton, schedDevice === 'fan1' && styles.pillButtonActive]}
            >
              <Text style={[styles.pillText, schedDevice === 'fan1' && styles.pillTextActive]}>
                Quạt
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSchedAction('ON')}
              style={[styles.pillButton, schedAction === 'ON' && styles.pillButtonActive]}
            >
              <Text style={[styles.pillText, schedAction === 'ON' && styles.pillTextActive]}>
                Bật
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSchedAction('OFF')}
              style={[styles.pillButton, schedAction === 'OFF' && styles.pillButtonActive]}
            >
              <Text style={[styles.pillText, schedAction === 'OFF' && styles.pillTextActive]}>
                Tắt
              </Text>
            </Pressable>
          </View>

          {schedDevice === 'fan1' && schedAction === 'ON' && (
            <View style={styles.pillRow}>
              {FAN_SPEEDS.map((sp) => (
                <Pressable
                  key={sp}
                  onPress={() => setSchedSpeed(sp)}
                  style={[styles.pillButton, schedSpeed === sp && styles.pillButtonActive]}
                >
                  <Text style={[styles.pillText, schedSpeed === sp && styles.pillTextActive]}>
                    Mức {sp}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <Text style={styles.scheduleSubLabel}>Kiểu hẹn giờ</Text>
          <View style={styles.pillRow}>
            <Pressable
              onPress={() => setSchedMode('DAILY')}
              style={[styles.pillButton, schedMode === 'DAILY' && styles.pillButtonActive]}
            >
              <Text style={[styles.pillText, schedMode === 'DAILY' && styles.pillTextActive]}>
                Hàng ngày (HH:mm)
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSchedMode('ONCE')}
              style={[styles.pillButton, schedMode === 'ONCE' && styles.pillButtonActive]}
            >
              <Text style={[styles.pillText, schedMode === 'ONCE' && styles.pillTextActive]}>
                Đếm ngược (phút)
              </Text>
            </Pressable>
          </View>

          {schedMode === 'DAILY' ? (
            <View style={styles.scheduleInputRow}>
              <TextInput
                value={timeInput}
                onChangeText={setTimeInput}
                placeholder="18:00"
                placeholderTextColor={COLORS.muted}
                style={styles.scheduleInput}
              />
              <Pressable
                disabled={isCreatingSchedule || !isOnline}
                onPress={() => void handleCreateSchedule()}
                style={[
                  styles.addScheduleButton,
                  (isCreatingSchedule || !isOnline) && styles.disabledControl,
                ]}
              >
                {isCreatingSchedule ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="add-circle-outline" size={17} color="#FFFFFF" />
                )}
                <Text style={styles.addScheduleButtonText}>Tạo lịch</Text>
              </Pressable>
            </View>
          ) : (
            <View>
              <View style={styles.pillRow}>
                {QUICK_DELAY_PRESETS.map((mins) => (
                  <Pressable
                    key={mins}
                    onPress={() => setDelayInput(String(mins))}
                    style={[
                      styles.pillButton,
                      delayInput === String(mins) && styles.pillButtonActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        delayInput === String(mins) && styles.pillTextActive,
                      ]}
                    >
                      {mins} phút
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.scheduleInputRow}>
                <TextInput
                  value={delayInput}
                  onChangeText={setDelayInput}
                  placeholder="Số phút (1-1440)"
                  placeholderTextColor={COLORS.muted}
                  keyboardType="number-pad"
                  style={styles.scheduleInput}
                />
                <Pressable
                  disabled={isCreatingSchedule || !isOnline}
                  onPress={() => void handleCreateSchedule()}
                  style={[
                    styles.addScheduleButton,
                    (isCreatingSchedule || !isOnline) && styles.disabledControl,
                  ]}
                >
                  {isCreatingSchedule ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="timer-outline" size={17} color="#FFFFFF" />
                  )}
                  <Text style={styles.addScheduleButtonText}>Hẹn giờ</Text>
                </Pressable>
              </View>
            </View>
          )}

          <View style={styles.cardDivider} />

          {schedules.length === 0 ? (
            <Text style={styles.emptyScheduleText}>
              Chưa có lịch hẹn giờ nào. Ví dụ: "Bật đèn lúc 18:00" hoặc "Tắt quạt sau 30 phút".
            </Text>
          ) : (
            <View style={styles.scheduleList}>
              {schedules.map((item) => (
                <View key={item.id} style={styles.scheduleItem}>
                  <View style={styles.scheduleItemInfo}>
                    <Text
                      style={[
                        styles.scheduleItemName,
                        !item.enabled && styles.scheduleItemDisabledText,
                      ]}
                    >
                      {item.name}
                    </Text>
                    <Text style={styles.scheduleItemMeta}>
                      {formatScheduleTime(item)}
                      {item.lastExecutionStatus ? ` · Lần cuối: ${item.lastExecutionStatus}` : ''}
                    </Text>
                  </View>
                  <Switch
                    value={item.enabled}
                    onValueChange={(val) => void handleToggleSchedule(item, val)}
                    trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                    thumbColor={item.enabled ? COLORS.primary : '#F8FAFC'}
                  />
                  <Pressable
                    accessibilityLabel={`Xóa lịch ${item.name}`}
                    onPress={() => handleDeleteSchedule(item)}
                    style={styles.deleteScheduleButton}
                  >
                    <Ionicons name="trash-outline" size={17} color={COLORS.danger} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </View>

        <Text style={styles.acknowledgementNote}>
          Thay đổi chỉ được áp dụng sau khi hệ thống xác nhận lệnh.
        </Text>
      </ScrollView>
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
  offlineBanner: {
    alignItems: 'center',
    backgroundColor: COLORS.dangerLight,
    borderRadius: 13,
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  offlineText: {
    color: COLORS.danger,
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  deviceCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 22,
    padding: 18,
  },
  offlineCard: {
    opacity: 0.72,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  deviceIcon: {
    alignItems: 'center',
    borderRadius: 15,
    height: 54,
    justifyContent: 'center',
    marginRight: 13,
    width: 54,
  },
  lightOnIcon: {
    backgroundColor: '#FEF3C7',
  },
  fanOnIcon: {
    backgroundColor: '#DBEAFE',
  },
  inactiveIcon: {
    backgroundColor: COLORS.background,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
  },
  deviceDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 5,
  },
  cardDivider: {
    backgroundColor: COLORS.border,
    height: 1,
    marginTop: 17,
  },
  cardFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 35,
    paddingTop: 10,
  },
  stateDot: {
    backgroundColor: COLORS.muted,
    borderRadius: 4,
    height: 8,
    marginRight: 8,
    width: 8,
  },
  activeDot: {
    backgroundColor: COLORS.success,
  },
  stateText: {
    color: COLORS.textSecondary,
    flex: 1,
    fontSize: 12,
  },
  pendingText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  availBadge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  availOnlineBadge: {
    backgroundColor: COLORS.successLight,
  },
  availOfflineBadge: {
    backgroundColor: COLORS.dangerLight,
  },
  availBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  availOnlineText: {
    color: COLORS.success,
  },
  availOfflineText: {
    color: COLORS.danger,
  },
  speedSection: {
    marginTop: 19,
  },
  speedLabel: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 11,
  },
  speedOptions: {
    flexDirection: 'row',
    gap: 9,
  },
  speedButton: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderRadius: 11,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 4,
    paddingVertical: 11,
    alignItems: 'center',
  },
  speedLabelText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  selectedSpeedText: {
    color: COLORS.primary,
  },
  selectedSpeed: {
    backgroundColor: '#DBEAFE',
    borderColor: COLORS.primary,
  },
  disabledControl: {
    opacity: 0.45,
  },
  offlineControl: {
    opacity: 0.7,
  },
  acknowledgementNote: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginHorizontal: 8,
    marginTop: 22,
    textAlign: 'center',
  },
  scheduleHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  scheduleTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  scheduleCountBadge: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  scheduleSubLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 7,
    marginTop: 8,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  pillButton: {
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderRadius: 10,
    borderWidth: 1,
    flex: 1,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  pillButtonActive: {
    backgroundColor: '#DBEAFE',
    borderColor: COLORS.primary,
  },
  pillText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  pillTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  scheduleInputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  scheduleInput: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderRadius: 11,
    borderWidth: 1,
    color: COLORS.text,
    flex: 1,
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  addScheduleButton: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 11,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  addScheduleButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyScheduleText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
    textAlign: 'center',
  },
  scheduleList: {
    gap: 10,
    marginTop: 12,
  },
  scheduleItem: {
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  scheduleItemInfo: {
    flex: 1,
  },
  scheduleItemName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  scheduleItemDisabledText: {
    color: COLORS.muted,
    textDecorationLine: 'line-through',
  },
  scheduleItemMeta: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  deleteScheduleButton: {
    padding: 6,
  },
});
