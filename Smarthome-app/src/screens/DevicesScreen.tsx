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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedFanIcon,
  GlassCard,
  LiquidBackground,
} from '../components/LiquidGlass';
import { useIoT } from '../context/IoTContext';
import { useTheme } from '../context/ThemeContext';
import type { DeviceScheduleItem } from '../types/iot';
import { showAlert, showConfirm } from '../utils/dialog';
import { playTapFeedback, playToggleFeedback } from '../utils/sound';

const FAN_SPEEDS = [
  { speed: 1 as const, label: 'Mức 1', sub: 'Nhẹ' },
  { speed: 2 as const, label: 'Mức 2', sub: 'Vừa' },
  { speed: 3 as const, label: 'Mức 3', sub: 'Mạnh' },
];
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
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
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
      showAlert(
        'Chưa kết nối',
        'Vui lòng kết nối backend trước khi tạo lịch hẹn giờ.',
      );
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
          speed:
            type === 'fan'
              ? schedAction === 'ON'
                ? schedSpeed
                : 0
              : undefined,
          scheduleType: 'DAILY',
          timeOfDay: trimmedTime,
        });
        showAlert(
          'Đã tạo lịch hẹn giờ',
          'Lịch bật/tắt hàng ngày đã được lưu trên backend.',
        );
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
        speed:
          type === 'fan' ? (schedAction === 'ON' ? schedSpeed : 0) : undefined,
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

  const handleToggleSchedule = async (
    item: DeviceScheduleItem,
    enabled: boolean,
  ) => {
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
    <LiquidBackground>
      <ScrollView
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
      >
        <View style={styles.responsiveColumn}>
          <View style={styles.pageHeader}>
            <Text style={[styles.eyebrow, { color: theme.primary }]}>
              ĐIỀU KHIỂN & HẸN GIỜ
            </Text>
            <Text style={[styles.title, { color: theme.text }]}>Thiết bị</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Trạng thái đồng bộ trực tiếp với ESP32 qua MQTT
            </Text>
          </View>

          {!isOnline && (
            <GlassCard
              style={styles.offlineBanner}
              borderColor={theme.dangerBorder}
              radius={18}
            >
              <View style={styles.offlineRow}>
                <Ionicons
                  name="cloud-offline-outline"
                  size={19}
                  color={theme.danger}
                />
                <Text style={[styles.offlineText, { color: theme.danger }]}>
                  Mất kết nối backend. Lệnh điều khiển chỉ xác nhận khi kết nối
                  lại.
                </Text>
              </View>
            </GlassCard>
          )}

          {/* Light Device Card */}
          <GlassCard
            style={[styles.deviceCard, !isOnline && styles.offlineCard]}
            borderColor={
              devices.light.isOn ? theme.amberBorder : theme.glassBorder
            }
            glowColor={devices.light.isOn ? theme.amberSoft : undefined}
            radius={26}
          >
            <View style={styles.cardHeader}>
              <View
                style={[
                  styles.deviceIcon,
                  {
                    backgroundColor: devices.light.isOn
                      ? theme.amberSoft
                      : theme.trackBg,
                    borderColor: devices.light.isOn
                      ? theme.amberBorder
                      : theme.glassBorder,
                  },
                ]}
              >
                <Ionicons
                  name={devices.light.isOn ? 'bulb' : 'bulb-outline'}
                  size={27}
                  color={devices.light.isOn ? theme.amber : theme.muted}
                />
              </View>
              <View style={styles.deviceInfo}>
                <Text style={[styles.deviceName, { color: theme.text }]}>
                  Đèn phòng khách
                </Text>
                <Text
                  style={[
                    styles.deviceDescription,
                    {
                      color: devices.light.isOn
                        ? theme.amber
                        : theme.textSecondary,
                    },
                  ]}
                >
                  {devices.light.isOn ? 'Đèn đang bật sáng' : 'Đèn đang tắt'}
                </Text>
              </View>
              {devices.light.isPending ? (
                <ActivityIndicator color={theme.amber} />
              ) : (
                <Switch
                  accessibilityLabel="Bật hoặc tắt đèn"
                  value={devices.light.isOn}
                  onValueChange={(value) => {
                    playToggleFeedback(value);
                    void setLightOn(value);
                  }}
                  disabled={devices.light.isPending}
                  trackColor={{
                    false: theme.trackBg,
                    true: theme.amberBorder,
                  }}
                  thumbColor={devices.light.isOn ? theme.amber : '#E2E8F0'}
                />
              )}
            </View>

            <View
              style={[styles.cardDivider, { backgroundColor: theme.divider }]}
            />
            <View style={styles.cardFooter}>
              <View
                style={[
                  styles.stateDot,
                  {
                    backgroundColor: devices.light.isOn
                      ? theme.amber
                      : theme.muted,
                  },
                ]}
              />
              <Text style={[styles.stateText, { color: theme.textSecondary }]}>
                ID: lamp1 · Trạng thái: {devices.light.isOn ? 'Bật' : 'Tắt'}
              </Text>
              {lightAvail && !devices.light.isPending && (
                <View
                  style={[
                    styles.availBadge,
                    {
                      backgroundColor:
                        lightAvail.state === 'ONLINE'
                          ? theme.successLight
                          : theme.dangerLight,
                      borderColor:
                        lightAvail.state === 'ONLINE'
                          ? theme.successBorder
                          : theme.dangerBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.availBadgeText,
                      {
                        color:
                          lightAvail.state === 'ONLINE'
                            ? theme.success
                            : theme.danger,
                      },
                    ]}
                  >
                    {lightAvail.state === 'ONLINE'
                      ? 'Trực tuyến'
                      : 'Ngoại tuyến'}
                  </Text>
                </View>
              )}
              {devices.light.isPending && (
                <Text style={[styles.pendingText, { color: theme.amber }]}>
                  Đang chờ xác nhận...
                </Text>
              )}
            </View>
          </GlassCard>

          {/* Fan Device Card */}
          <GlassCard
            style={[styles.deviceCard, !isOnline && styles.offlineCard]}
            borderColor={
              devices.fan.isOn ? theme.primaryBorder : theme.glassBorder
            }
            glowColor={devices.fan.isOn ? theme.primarySoft : undefined}
            radius={26}
          >
            <View style={styles.cardHeader}>
              <View
                style={[
                  styles.deviceIcon,
                  {
                    backgroundColor: devices.fan.isOn
                      ? theme.primarySoft
                      : theme.trackBg,
                    borderColor: devices.fan.isOn
                      ? theme.primaryBorder
                      : theme.glassBorder,
                  },
                ]}
              >
                <AnimatedFanIcon
                  isOn={devices.fan.isOn}
                  speed={devices.fan.speed}
                  size={27}
                  color={devices.fan.isOn ? theme.primary : theme.muted}
                />
              </View>
              <View style={styles.deviceInfo}>
                <Text style={[styles.deviceName, { color: theme.text }]}>
                  Quạt gió thông minh
                </Text>
                <Text
                  style={[
                    styles.deviceDescription,
                    {
                      color: devices.fan.isOn
                        ? theme.primary
                        : theme.textSecondary,
                    },
                  ]}
                >
                  {devices.fan.isOn
                    ? `Đang chạy · Mức ${devices.fan.speed}`
                    : 'Quạt đang tắt'}
                </Text>
              </View>
              {devices.fan.isPending ? (
                <ActivityIndicator color={theme.primary} />
              ) : (
                <Switch
                  accessibilityLabel="Bật hoặc tắt quạt"
                  value={devices.fan.isOn}
                  onValueChange={(value) => {
                    playToggleFeedback(value);
                    void setFanOn(value);
                  }}
                  disabled={devices.fan.isPending}
                  trackColor={{
                    false: theme.trackBg,
                    true: theme.primaryBorder,
                  }}
                  thumbColor={devices.fan.isOn ? theme.primary : '#E2E8F0'}
                />
              )}
            </View>

            <View style={styles.speedSection}>
              <Text style={[styles.speedLabel, { color: theme.textSecondary }]}>
                Tốc độ gió PWM
              </Text>
              <View style={styles.speedOptions}>
                {FAN_SPEEDS.map(({ speed, label, sub }) => {
                  const isSelected =
                    devices.fan.isOn && devices.fan.speed === speed;
                  const isDisabled = !devices.fan.isOn || devices.fan.isPending;
                  return (
                    <Pressable
                      key={speed}
                      accessibilityRole="button"
                      accessibilityState={{
                        disabled: isDisabled,
                        selected: isSelected,
                      }}
                      onPress={() => {
                        if (!isDisabled) {
                          playTapFeedback();
                          void setFanSpeed(speed);
                        }
                      }}
                      style={({ pressed }) => [
                        styles.speedButton,
                        {
                          backgroundColor: isSelected
                            ? theme.primarySoft
                            : theme.trackBg,
                          borderColor: isSelected
                            ? theme.primaryBorder
                            : theme.glassBorder,
                        },
                        isDisabled && styles.disabledControl,
                        pressed && !isDisabled && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.speedLabelText,
                          { color: isSelected ? theme.primary : theme.text },
                        ]}
                      >
                        {label}
                      </Text>
                      <Text
                        style={[
                          styles.speedSubText,
                          {
                            color: isSelected
                              ? theme.primary
                              : theme.textSecondary,
                          },
                        ]}
                      >
                        {sub}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[styles.cardDivider, { backgroundColor: theme.divider }]}
            />
            <View style={styles.cardFooter}>
              <View
                style={[
                  styles.stateDot,
                  {
                    backgroundColor: devices.fan.isOn
                      ? theme.primary
                      : theme.muted,
                  },
                ]}
              />
              <Text style={[styles.stateText, { color: theme.textSecondary }]}>
                ID: fan1 · Trạng thái:{' '}
                {devices.fan.isOn ? `Mức ${devices.fan.speed}` : 'Tắt'}
              </Text>
              {fanAvail && !devices.fan.isPending && (
                <View
                  style={[
                    styles.availBadge,
                    {
                      backgroundColor:
                        fanAvail.state === 'ONLINE'
                          ? theme.successLight
                          : theme.dangerLight,
                      borderColor:
                        fanAvail.state === 'ONLINE'
                          ? theme.successBorder
                          : theme.dangerBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.availBadgeText,
                      {
                        color:
                          fanAvail.state === 'ONLINE'
                            ? theme.success
                            : theme.danger,
                      },
                    ]}
                  >
                    {fanAvail.state === 'ONLINE' ? 'Trực tuyến' : 'Ngoại tuyến'}
                  </Text>
                </View>
              )}
              {devices.fan.isPending && (
                <Text style={[styles.pendingText, { color: theme.primary }]}>
                  Đang chờ xác nhận...
                </Text>
              )}
            </View>
          </GlassCard>

          {/* Schedule / Timer Glass Card */}
          <GlassCard
            style={[styles.deviceCard, !isOnline && styles.offlineCard]}
            strong
            radius={26}
          >
            <View style={styles.scheduleHeader}>
              <View style={styles.scheduleTitleRow}>
                <View
                  style={[
                    styles.smallOrb,
                    { backgroundColor: theme.primarySoft },
                  ]}
                >
                  <Ionicons
                    name="alarm-outline"
                    size={18}
                    color={theme.primary}
                  />
                </View>
                <View style={styles.scheduleTitleCopy}>
                  <Text
                    numberOfLines={1}
                    style={[styles.deviceName, { color: theme.text }]}
                  >
                    Hẹn giờ thiết bị
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={[
                      styles.scheduleCaption,
                      { color: theme.textSecondary },
                    ]}
                  >
                    Lịch hàng ngày hoặc đếm ngược
                  </Text>
                </View>
              </View>
              <View
                style={[
                  styles.countChip,
                  {
                    backgroundColor: theme.primarySoft,
                    borderColor: theme.primaryBorder,
                  },
                ]}
              >
                <Text style={[styles.countChipText, { color: theme.primary }]}>
                  {schedules.length} lịch
                </Text>
              </View>
            </View>

            <Text
              style={[styles.scheduleSubLabel, { color: theme.textSecondary }]}
            >
              Chọn thiết bị
            </Text>
            <View style={styles.pillRow}>
              {(
                [
                  { key: 'lamp1', label: 'Đèn phòng' },
                  { key: 'fan1', label: 'Quạt gió' },
                ] as const
              ).map(({ key, label }) => {
                const active = schedDevice === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      playTapFeedback();
                      setSchedDevice(key);
                    }}
                    style={({ pressed }) => [
                      styles.pillButton,
                      {
                        backgroundColor: active
                          ? theme.primarySoft
                          : theme.trackBg,
                        borderColor: active
                          ? theme.primaryBorder
                          : theme.glassBorder,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.pillText,
                        { color: active ? theme.primary : theme.textSecondary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text
              style={[styles.scheduleSubLabel, { color: theme.textSecondary }]}
            >
              Hành động
            </Text>
            <View style={styles.pillRow}>
              {(
                [
                  { key: 'ON', label: 'Bật thiết bị' },
                  { key: 'OFF', label: 'Tắt thiết bị' },
                ] as const
              ).map(({ key, label }) => {
                const active = schedAction === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      playTapFeedback();
                      setSchedAction(key);
                    }}
                    style={({ pressed }) => [
                      styles.pillButton,
                      {
                        backgroundColor: active
                          ? theme.primarySoft
                          : theme.trackBg,
                        borderColor: active
                          ? theme.primaryBorder
                          : theme.glassBorder,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.pillText,
                        { color: active ? theme.primary : theme.textSecondary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {schedDevice === 'fan1' && schedAction === 'ON' && (
              <View style={styles.pillRow}>
                {FAN_SPEEDS.map(({ speed, label }) => {
                  const active = schedSpeed === speed;
                  return (
                    <Pressable
                      key={speed}
                      onPress={() => {
                        playTapFeedback();
                        setSchedSpeed(speed);
                      }}
                      style={({ pressed }) => [
                        styles.pillButton,
                        {
                          backgroundColor: active
                            ? theme.cyanSoft
                            : theme.trackBg,
                          borderColor: active
                            ? theme.cyanBorder
                            : theme.glassBorder,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.pillText,
                          { color: active ? theme.cyan : theme.textSecondary },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Text
              style={[styles.scheduleSubLabel, { color: theme.textSecondary }]}
            >
              Kiểu hẹn giờ
            </Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  playTapFeedback();
                  setSchedMode('DAILY');
                }}
                style={({ pressed }) => [
                  styles.pillButton,
                  {
                    backgroundColor:
                      schedMode === 'DAILY' ? theme.primarySoft : theme.trackBg,
                    borderColor:
                      schedMode === 'DAILY'
                        ? theme.primaryBorder
                        : theme.glassBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.pillText,
                    {
                      color:
                        schedMode === 'DAILY'
                          ? theme.primary
                          : theme.textSecondary,
                    },
                  ]}
                >
                  Hàng ngày
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  playTapFeedback();
                  setSchedMode('ONCE');
                }}
                style={({ pressed }) => [
                  styles.pillButton,
                  {
                    backgroundColor:
                      schedMode === 'ONCE' ? theme.primarySoft : theme.trackBg,
                    borderColor:
                      schedMode === 'ONCE'
                        ? theme.primaryBorder
                        : theme.glassBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.pillText,
                    {
                      color:
                        schedMode === 'ONCE'
                          ? theme.primary
                          : theme.textSecondary,
                    },
                  ]}
                >
                  Đếm ngược
                </Text>
              </Pressable>
            </View>

            {schedMode === 'DAILY' ? (
              <View style={styles.scheduleInputRow}>
                <TextInput
                  value={timeInput}
                  onChangeText={setTimeInput}
                  placeholder="18:00"
                  placeholderTextColor={theme.muted}
                  style={[
                    styles.scheduleInput,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                      color: theme.text,
                    },
                  ]}
                />
                <Pressable
                  disabled={isCreatingSchedule || !isOnline}
                  onPress={() => void handleCreateSchedule()}
                  style={({ pressed }) => [
                    styles.addScheduleButton,
                    { backgroundColor: theme.primary },
                    (isCreatingSchedule || !isOnline) && styles.disabledControl,
                    pressed && styles.pressed,
                  ]}
                >
                  {isCreatingSchedule ? (
                    <ActivityIndicator size="small" color={theme.onPrimary} />
                  ) : (
                    <Ionicons
                      name="add-circle-outline"
                      size={17}
                      color={theme.onPrimary}
                    />
                  )}
                  <Text
                    style={[
                      styles.addScheduleButtonText,
                      { color: theme.onPrimary },
                    ]}
                  >
                    Tạo lịch
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View>
                <View style={styles.pillRow}>
                  {QUICK_DELAY_PRESETS.map((mins) => {
                    const active = delayInput === String(mins);
                    return (
                      <Pressable
                        key={mins}
                        onPress={() => setDelayInput(String(mins))}
                        style={({ pressed }) => [
                          styles.pillButton,
                          {
                            backgroundColor: active
                              ? theme.primarySoft
                              : theme.trackBg,
                            borderColor: active
                              ? theme.primaryBorder
                              : theme.glassBorder,
                          },
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            {
                              color: active
                                ? theme.primary
                                : theme.textSecondary,
                            },
                          ]}
                        >
                          {mins} phút
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={styles.scheduleInputRow}>
                  <TextInput
                    value={delayInput}
                    onChangeText={setDelayInput}
                    placeholder="Số phút (1-1440)"
                    placeholderTextColor={theme.muted}
                    keyboardType="number-pad"
                    style={[
                      styles.scheduleInput,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor: theme.glassBorder,
                        color: theme.text,
                      },
                    ]}
                  />
                  <Pressable
                    disabled={isCreatingSchedule || !isOnline}
                    onPress={() => void handleCreateSchedule()}
                    style={({ pressed }) => [
                      styles.addScheduleButton,
                      { backgroundColor: theme.primary },
                      (isCreatingSchedule || !isOnline) &&
                        styles.disabledControl,
                      pressed && styles.pressed,
                    ]}
                  >
                    {isCreatingSchedule ? (
                      <ActivityIndicator size="small" color={theme.onPrimary} />
                    ) : (
                      <Ionicons
                        name="timer-outline"
                        size={17}
                        color={theme.onPrimary}
                      />
                    )}
                    <Text
                      style={[
                        styles.addScheduleButtonText,
                        { color: theme.onPrimary },
                      ]}
                    >
                      Hẹn giờ
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            <View
              style={[styles.cardDivider, { backgroundColor: theme.divider }]}
            />

            {schedules.length === 0 ? (
              <Text
                style={[
                  styles.emptyScheduleText,
                  { color: theme.textSecondary },
                ]}
              >
                Chưa có lịch hẹn giờ nào. Ví dụ: "Bật đèn lúc 18:00" hoặc "Tắt
                quạt sau 30 phút".
              </Text>
            ) : (
              <View style={styles.scheduleList}>
                {schedules.map((item) => (
                  <View
                    key={item.id}
                    style={[
                      styles.scheduleItem,
                      {
                        backgroundColor: theme.glassSurface,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <View style={styles.scheduleItemInfo}>
                      <Text
                        style={[
                          styles.scheduleItemName,
                          {
                            color: item.enabled ? theme.text : theme.muted,
                            textDecorationLine: item.enabled
                              ? 'none'
                              : 'line-through',
                          },
                        ]}
                      >
                        {item.name}
                      </Text>
                      <Text
                        style={[
                          styles.scheduleItemMeta,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {formatScheduleTime(item)}
                        {item.lastExecutionStatus
                          ? ` · ${item.lastExecutionStatus}`
                          : ''}
                      </Text>
                    </View>
                    <Switch
                      value={item.enabled}
                      onValueChange={(val) => {
                        playToggleFeedback(val);
                        void handleToggleSchedule(item, val);
                      }}
                      trackColor={{
                        false: theme.trackBg,
                        true: theme.primaryBorder,
                      }}
                      thumbColor={item.enabled ? theme.primary : '#E2E8F0'}
                    />
                    <Pressable
                      accessibilityLabel={`Xóa lịch ${item.name}`}
                      hitSlop={8}
                      onPress={() => {
                        playTapFeedback();
                        handleDeleteSchedule(item);
                      }}
                      style={({ pressed }) => [
                        styles.deleteScheduleButton,
                        { backgroundColor: theme.dangerLight },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={theme.danger}
                      />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </GlassCard>

          <Text
            style={[
              styles.acknowledgementNote,
              { color: theme.textSecondary },
            ]}
          >
            Thay đổi chỉ được áp dụng sau khi hệ thống xác nhận lệnh từ thiết bị.
          </Text>
        </View>
      </ScrollView>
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
  pageHeader: {
    marginBottom: 8,
    paddingHorizontal: 2,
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
  offlineBanner: {
    marginTop: 14,
    padding: 14,
  },
  offlineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  offlineText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  deviceCard: {
    marginTop: 16,
    padding: 18,
  },
  offlineCard: {
    opacity: 0.78,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  deviceIcon: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    height: 54,
    justifyContent: 'center',
    marginRight: 14,
    width: 54,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  deviceDescription: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 4,
  },
  cardDivider: {
    height: 1,
    marginTop: 16,
  },
  cardFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 34,
    paddingTop: 10,
  },
  stateDot: {
    borderRadius: 4,
    height: 8,
    marginRight: 8,
    width: 8,
  },
  stateText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  pendingText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  availBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  availBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  speedSection: {
    marginTop: 18,
  },
  speedLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 10,
  },
  speedOptions: {
    flexDirection: 'row',
    gap: 10,
  },
  speedButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    minHeight: 52,
    justifyContent: 'center',
    paddingVertical: 10,
  },
  speedLabelText: {
    fontSize: 13,
    fontWeight: '700',
  },
  speedSubText: {
    fontSize: 11,
    marginTop: 2,
  },
  scheduleHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  scheduleTitleRow: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minWidth: 0,
  },
  scheduleTitleCopy: {
    flex: 1,
    minWidth: 0,
  },
  smallOrb: {
    alignItems: 'center',
    borderRadius: 12,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  scheduleCaption: {
    fontSize: 11.5,
    marginTop: 2,
  },
  countChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  countChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scheduleSubLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    marginTop: 8,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  pillButton: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scheduleInputRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  scheduleInput: {
    borderRadius: 13,
    borderWidth: 1,
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  addScheduleButton: {
    alignItems: 'center',
    borderRadius: 13,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
  },
  addScheduleButtonText: {
    fontSize: 13,
    fontWeight: '800',
  },
  emptyScheduleText: {
    fontSize: 12.5,
    lineHeight: 19,
    marginTop: 14,
    textAlign: 'center',
  },
  scheduleList: {
    gap: 10,
    marginTop: 14,
  },
  scheduleItem: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  scheduleItemInfo: {
    flex: 1,
  },
  scheduleItemName: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  scheduleItemMeta: {
    fontSize: 11.5,
    marginTop: 3,
  },
  deleteScheduleButton: {
    alignItems: 'center',
    borderRadius: 10,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  acknowledgementNote: {
    fontSize: 12,
    lineHeight: 18,
    marginHorizontal: 8,
    marginTop: 18,
    textAlign: 'center',
  },
  disabledControl: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.78,
  },
});
