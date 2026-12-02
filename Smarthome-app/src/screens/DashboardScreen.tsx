import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AnimatedFanIcon,
  GlassCard,
  LiquidBackground,
} from '../components/LiquidGlass';
import type { AppTheme } from '../constants/theme';
import { useIoT } from '../context/IoTContext';
import { useTheme } from '../context/ThemeContext';
import { playTapFeedback, playToggleFeedback } from '../utils/sound';

type DetailType = 'temperature' | 'humidity' | 'light' | 'fan';

const FAN_SPEEDS = [
  { speed: 1, title: 'Mức 1', short: '1', description: 'Nhẹ' },
  { speed: 2, title: 'Mức 2', short: '2', description: 'Vừa' },
  { speed: 3, title: 'Mức 3', short: '3', description: 'Mạnh' },
] as const;

function getTemperatureLabel(temperature: number) {
  if (temperature < 20) {
    return 'Lạnh';
  }
  if (temperature >= 24 && temperature <= 27) {
    return 'Lý tưởng';
  }
  if (temperature > 29) {
    return 'Nóng';
  }
  return 'Ổn định';
}

function getHumidityLabel(humidity: number) {
  if (humidity < 40) {
    return 'Khô';
  }
  if (humidity <= 65) {
    return 'Lý tưởng';
  }
  return 'Ẩm cao';
}

function getRoomComfortSummary(temperature: number, humidity: number) {
  if (temperature > 29) {
    return 'Phòng hơi nóng · Nên bật quạt';
  }
  if (humidity > 70) {
    return 'Độ ẩm cao · Nên lưu thông gió';
  }
  if (temperature >= 24 && temperature <= 27 && humidity >= 40 && humidity <= 65) {
    return 'Môi trường đang ở ngưỡng lý tưởng';
  }
  return 'Không gian ổn định và dễ chịu';
}

type StepperProps = {
  label: string;
  value: number;
  unit: string;
  minimum: number;
  maximum: number;
  theme: AppTheme;
  onChange: (value: number) => void;
};

function Stepper({
  label,
  value,
  unit,
  minimum,
  maximum,
  theme,
  onChange,
}: StepperProps) {
  return (
    <GlassCard style={styles.stepperCard} radius={20}>
      <Text style={[styles.stepperLabel, { color: theme.text }]}>{label}</Text>
      <View style={styles.stepperControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Giảm ${label}`}
          disabled={value <= minimum}
          onPress={() => {
            playTapFeedback();
            onChange(Math.max(minimum, value - 1));
          }}
          style={({ pressed }) => [
            styles.stepButton,
            {
              backgroundColor: theme.primarySoft,
              borderColor: theme.primaryBorder,
            },
            value <= minimum && styles.disabledControl,
            pressed && value > minimum && styles.pressed,
          ]}
        >
          <Ionicons name="remove" size={22} color={theme.primary} />
        </Pressable>
        <Text style={[styles.stepValue, { color: theme.text }]}>
          {value}
          {unit}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tăng ${label}`}
          disabled={value >= maximum}
          onPress={() => {
            playTapFeedback();
            onChange(Math.min(maximum, value + 1));
          }}
          style={({ pressed }) => [
            styles.stepButton,
            {
              backgroundColor: theme.primarySoft,
              borderColor: theme.primaryBorder,
            },
            value >= maximum && styles.disabledControl,
            pressed && value < maximum && styles.pressed,
          ]}
        >
          <Ionicons name="add" size={22} color={theme.primary} />
        </Pressable>
      </View>
      <Text style={[styles.rangeHint, { color: theme.textSecondary }]}>
        Điều chỉnh từ {minimum}
        {unit} đến {maximum}
        {unit}
      </Text>
    </GlassCard>
  );
}

type AdviceRowProps = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description: string;
  color: string;
  backgroundColor: string;
  theme: AppTheme;
};

function AdviceRow({
  icon,
  title,
  description,
  color,
  backgroundColor,
  theme,
}: AdviceRowProps) {
  return (
    <View style={styles.adviceRow}>
      <View style={[styles.adviceIcon, { backgroundColor }]}>
        <Ionicons name={icon} size={19} color={color} />
      </View>
      <View style={styles.adviceCopy}>
        <Text style={[styles.adviceTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.adviceDescription, { color: theme.textSecondary }]}>
          {description}
        </Text>
      </View>
    </View>
  );
}

export default function DashboardScreen() {
  const { theme } = useTheme();
  const {
    connectionStatus,
    sensorData,
    devices,
    availability,
    alerts,
    healthInfo,
    systemConfig,
    historyLogs,
    targetHumidity,
    refreshData,
    toggleConnectionStatus,
    setTargetHumidity,
    dismissAlert,
    setLightOn,
    setFanOn,
    setFanSpeed,
  } = useIoT();

  const [refreshing, setRefreshing] = useState(false);
  const [activeDetail, setActiveDetail] = useState<DetailType | null>(null);
  const insets = useSafeAreaInsets();
  const isOnline = connectionStatus === 'ONLINE';
  const isConnecting = connectionStatus === 'CONNECTING';

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  }, [refreshData]);

  const updatedDate = new Date(sensorData.updatedAt);
  const padTimePart = (value: number) => String(value).padStart(2, '0');
  const sensorUpdatedTime = `${padTimePart(updatedDate.getHours())}:${padTimePart(
    updatedDate.getMinutes(),
  )}`;
  const updatedTime = historyLogs[0]?.timestamp ?? sensorUpdatedTime;

  const temperatureIsHot = sensorData.temperature > 29;
  const tempPercent = Math.min(
    100,
    Math.max(6, ((sensorData.temperature - 16) / 20) * 100),
  );
  const humPercent = Math.min(100, Math.max(6, sensorData.humidity));
  const lightAvail = availability.lamp1;
  const fanAvail = availability.fan1;

  const openDetail = (type: DetailType) => {
    playTapFeedback();
    setActiveDetail(type);
  };
  const closeDetail = () => {
    playTapFeedback();
    setActiveDetail(null);
  };

  const handleToggleLight = (nextOn: boolean) => {
    playToggleFeedback(nextOn);
    void setLightOn(nextOn);
  };

  const handleToggleFan = (nextOn: boolean) => {
    playToggleFeedback(nextOn);
    void setFanOn(nextOn);
  };

  const handlePickFanSpeed = (speed: 1 | 2 | 3) => {
    playTapFeedback();
    void setFanSpeed(speed);
  };

  const webModalBlur: ViewStyle | Record<string, unknown> =
    Platform.OS === 'web'
      ? {
          backdropFilter: 'blur(32px) saturate(190%)',
          WebkitBackdropFilter: 'blur(32px) saturate(190%)',
        }
      : {};

  return (
    <LiquidBackground>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 104 },
        ]}
        contentInsetAdjustmentBehavior="never"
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
          {/* Compact Page Header */}
          <View style={styles.topHeaderRow}>
            <View style={styles.topHeaderCopy}>
              <Text
                numberOfLines={1}
                style={[styles.eyebrow, { color: theme.primary }]}
              >
                {systemConfig.roomName.toUpperCase()}
              </Text>
              <Text style={[styles.heroTitle, { color: theme.text }]}>
                Tổng quan
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.heroSubtitle, { color: theme.textSecondary }]}
              >
                {getRoomComfortSummary(
                  sensorData.temperature,
                  sensorData.humidity,
                )}
              </Text>
            </View>

            <Pressable
              accessibilityLabel="Đồng bộ lại kết nối Backend"
              accessibilityRole="button"
              onPress={() => {
                playTapFeedback();
                toggleConnectionStatus();
              }}
              style={({ pressed }) => [
                styles.statusPill,
                {
                  backgroundColor: isOnline
                    ? theme.successLight
                    : theme.dangerLight,
                  borderColor: isOnline
                    ? theme.successBorder
                    : theme.dangerBorder,
                },
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: isOnline ? theme.success : theme.danger,
                  },
                ]}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.statusPillText,
                  { color: isOnline ? theme.success : theme.danger },
                ]}
              >
                {isOnline
                  ? 'Trực tuyến'
                  : isConnecting
                    ? 'Đang kết nối'
                    : 'Ngoại tuyến'}
              </Text>
            </Pressable>
          </View>

          {/* Slim Translucent System Telemetry Strip */}
          <GlassCard style={styles.statusRibbon} radius={18}>
            <View style={styles.ribbonRow}>
              <View style={styles.ribbonItem}>
                <Ionicons
                  name="radio-outline"
                  size={14}
                  color={
                    healthInfo?.mqttConnected ? theme.success : theme.warning
                  }
                />
                <Text
                  numberOfLines={1}
                  style={[styles.ribbonText, { color: theme.textSecondary }]}
                >
                  {healthInfo?.mqttConnected ? 'MQTT Live' : 'Local'}
                </Text>
              </View>
              <View
                style={[styles.ribbonSep, { backgroundColor: theme.divider }]}
              />
              <View style={styles.ribbonItem}>
                <Ionicons
                  name="flash-outline"
                  size={14}
                  color={
                    systemConfig.autoCoolingEnabled ? theme.cyan : theme.muted
                  }
                />
                <Text
                  numberOfLines={1}
                  style={[styles.ribbonText, { color: theme.textSecondary }]}
                >
                  {systemConfig.autoCoolingEnabled
                    ? `Auto ≥ ${systemConfig.autoFanTempThreshold}°C`
                    : 'Thủ công'}
                </Text>
              </View>
              <View
                style={[styles.ribbonSep, { backgroundColor: theme.divider }]}
              />
              <View style={styles.ribbonItem}>
                <Ionicons
                  name="time-outline"
                  size={14}
                  color={theme.textSecondary}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.ribbonText, { color: theme.textSecondary }]}
                >
                  {sensorUpdatedTime}
                </Text>
              </View>
            </View>
          </GlassCard>

          {/* Alert Banner */}
          {alerts.length > 0 && (
            <GlassCard
              style={styles.alertCard}
              borderColor={theme.dangerBorder}
              glowColor={theme.dangerLight}
              radius={20}
            >
              <View style={styles.alertRow}>
                <View
                  style={[
                    styles.alertIconWrap,
                    { backgroundColor: theme.dangerLight },
                  ]}
                >
                  <Ionicons
                    name="warning-outline"
                    size={18}
                    color={theme.danger}
                  />
                </View>
                <Text style={[styles.alertText, { color: theme.text }]}>
                  {alerts[0].message}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Đóng cảnh báo"
                  hitSlop={10}
                  onPress={() => {
                    playTapFeedback();
                    void dismissAlert(alerts[0].id);
                  }}
                  style={({ pressed }) => [
                    styles.alertCloseBtn,
                    { backgroundColor: theme.dangerLight },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="close" size={16} color={theme.danger} />
                </Pressable>
              </View>
            </GlassCard>
          )}

          {/* 2x2 Perfect Square Apple HomeKit Liquid Glass Grid */}
          <View style={styles.squareGrid}>
            {/* Row 1: Temperature & Humidity Square Tiles */}
            <View style={styles.squareRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mở chi tiết nhiệt độ"
                onPress={() => openDetail('temperature')}
                style={({ pressed }) => [
                  styles.squareTileWrap,
                  pressed && styles.pressedScale,
                ]}
              >
                <GlassCard
                  style={styles.squareCard}
                  glowColor={temperatureIsHot ? theme.orangeSoft : undefined}
                  radius={26}
                >
                  <View style={styles.tileTopRow}>
                    <View
                      style={[
                        styles.tileIconOrb,
                        { backgroundColor: theme.orangeSoft },
                      ]}
                    >
                      <Ionicons
                        name="thermometer-outline"
                        size={20}
                        color={theme.orange}
                      />
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={theme.muted}
                    />
                  </View>

                  <View style={styles.tileCenter}>
                    <Text
                      numberOfLines={1}
                      style={[styles.tileLabel, { color: theme.textSecondary }]}
                    >
                      Nhiệt độ
                    </Text>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.tileMetric, { color: theme.text }]}
                    >
                      {sensorData.temperature}
                      <Text
                        style={[
                          styles.tileUnit,
                          { color: theme.textSecondary },
                        ]}
                      >
                        °C
                      </Text>
                    </Text>
                    <View
                      style={[
                        styles.inlinePill,
                        {
                          backgroundColor: temperatureIsHot
                            ? theme.orangeSoft
                            : theme.successLight,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.inlinePillText,
                          {
                            color: temperatureIsHot
                              ? theme.orange
                              : theme.success,
                          },
                        ]}
                      >
                        {getTemperatureLabel(sensorData.temperature)}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: theme.trackBg },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${tempPercent}%`,
                          backgroundColor: theme.orange,
                        },
                      ]}
                    />
                  </View>
                </GlassCard>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mở chi tiết độ ẩm"
                onPress={() => openDetail('humidity')}
                style={({ pressed }) => [
                  styles.squareTileWrap,
                  pressed && styles.pressedScale,
                ]}
              >
                <GlassCard style={styles.squareCard} radius={26}>
                  <View style={styles.tileTopRow}>
                    <View
                      style={[
                        styles.tileIconOrb,
                        { backgroundColor: theme.cyanSoft },
                      ]}
                    >
                      <Ionicons
                        name="water-outline"
                        size={20}
                        color={theme.cyan}
                      />
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={theme.muted}
                    />
                  </View>

                  <View style={styles.tileCenter}>
                    <Text
                      numberOfLines={1}
                      style={[styles.tileLabel, { color: theme.textSecondary }]}
                    >
                      Độ ẩm
                    </Text>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.tileMetric, { color: theme.text }]}
                    >
                      {sensorData.humidity}
                      <Text
                        style={[
                          styles.tileUnit,
                          { color: theme.textSecondary },
                        ]}
                      >
                        %
                      </Text>
                    </Text>
                    <View
                      style={[
                        styles.inlinePill,
                        { backgroundColor: theme.cyanSoft },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[styles.inlinePillText, { color: theme.cyan }]}
                      >
                        {getHumidityLabel(sensorData.humidity)} · {targetHumidity}%
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: theme.trackBg },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${humPercent}%`,
                          backgroundColor: theme.cyan,
                        },
                      ]}
                    />
                  </View>
                </GlassCard>
              </Pressable>
            </View>

            {/* Row 2: Light & Fan Square Control Tiles */}
            <View style={styles.squareRow}>
              {/* Square Light Tile */}
              <View style={styles.squareTileWrap}>
                <GlassCard
                  style={styles.squareCard}
                  borderColor={
                    devices.light.isOn ? theme.amberBorder : theme.glassBorder
                  }
                  glowColor={devices.light.isOn ? theme.amberSoft : undefined}
                  radius={26}
                >
                  <View style={styles.tileTopRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Chi tiết đèn phòng"
                      onPress={() => openDetail('light')}
                      style={({ pressed }) => [
                        styles.tileIconOrb,
                        {
                          backgroundColor: devices.light.isOn
                            ? theme.amberSoft
                            : theme.trackBg,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name={devices.light.isOn ? 'bulb' : 'bulb-outline'}
                        size={21}
                        color={devices.light.isOn ? theme.amber : theme.muted}
                      />
                    </Pressable>

                    <Pressable
                      accessibilityRole="switch"
                      accessibilityState={{ checked: devices.light.isOn }}
                      accessibilityLabel="Bật hoặc tắt đèn phòng"
                      disabled={devices.light.isPending}
                      hitSlop={6}
                      onPress={() => handleToggleLight(!devices.light.isOn)}
                      style={({ pressed }) => [
                        styles.powerOrbBtn,
                        {
                          backgroundColor: devices.light.isOn
                            ? theme.amber
                            : theme.trackBg,
                          borderColor: devices.light.isOn
                            ? theme.amber
                            : theme.glassBorder,
                        },
                        pressed && styles.pressedScale,
                      ]}
                    >
                      {devices.light.isPending ? (
                        <ActivityIndicator
                          size="small"
                          color={devices.light.isOn ? '#0F172A' : theme.amber}
                        />
                      ) : (
                        <Ionicons
                          name="power"
                          size={18}
                          color={
                            devices.light.isOn ? '#0F172A' : theme.textSecondary
                          }
                        />
                      )}
                    </Pressable>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Mở chi tiết đèn phòng"
                    onPress={() => openDetail('light')}
                    style={({ pressed }) => [
                      styles.tileBottomTap,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.tileDeviceName, { color: theme.text }]}
                    >
                      Đèn phòng
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.tileDeviceState,
                        {
                          color: devices.light.isOn
                            ? theme.amber
                            : theme.textSecondary,
                        },
                      ]}
                    >
                      {devices.light.isPending
                        ? 'Đang xác nhận...'
                        : devices.light.isOn
                          ? 'Đang bật sáng'
                          : 'Đang tắt'}
                    </Text>
                    <View style={styles.tileAvailRow}>
                      <View
                        style={[
                          styles.smallDot,
                          {
                            backgroundColor:
                              lightAvail?.state === 'ONLINE'
                                ? theme.success
                                : theme.muted,
                          },
                        ]}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.tileAvailText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {lightAvail?.state === 'ONLINE'
                          ? 'ESP32 Online'
                          : 'lamp1'}
                      </Text>
                    </View>
                  </Pressable>
                </GlassCard>
              </View>

              {/* Square Fan Tile */}
              <View style={styles.squareTileWrap}>
                <GlassCard
                  style={styles.squareCard}
                  borderColor={
                    devices.fan.isOn ? theme.primaryBorder : theme.glassBorder
                  }
                  glowColor={devices.fan.isOn ? theme.primarySoft : undefined}
                  radius={26}
                >
                  <View style={styles.tileTopRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Chi tiết quạt gió"
                      onPress={() => openDetail('fan')}
                      style={({ pressed }) => [
                        styles.tileIconOrb,
                        {
                          backgroundColor: devices.fan.isOn
                            ? theme.primarySoft
                            : theme.trackBg,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <AnimatedFanIcon
                        isOn={devices.fan.isOn}
                        speed={devices.fan.speed}
                        size={21}
                        color={devices.fan.isOn ? theme.primary : theme.muted}
                      />
                    </Pressable>

                    <Pressable
                      accessibilityRole="switch"
                      accessibilityState={{ checked: devices.fan.isOn }}
                      accessibilityLabel="Bật hoặc tắt quạt gió"
                      disabled={devices.fan.isPending}
                      hitSlop={6}
                      onPress={() => handleToggleFan(!devices.fan.isOn)}
                      style={({ pressed }) => [
                        styles.powerOrbBtn,
                        {
                          backgroundColor: devices.fan.isOn
                            ? theme.primary
                            : theme.trackBg,
                          borderColor: devices.fan.isOn
                            ? theme.primary
                            : theme.glassBorder,
                        },
                        pressed && styles.pressedScale,
                      ]}
                    >
                      {devices.fan.isPending ? (
                        <ActivityIndicator
                          size="small"
                          color={
                            devices.fan.isOn ? theme.onPrimary : theme.primary
                          }
                        />
                      ) : (
                        <Ionicons
                          name="power"
                          size={18}
                          color={
                            devices.fan.isOn
                              ? theme.onPrimary
                              : theme.textSecondary
                          }
                        />
                      )}
                    </Pressable>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Mở chi tiết quạt gió"
                    onPress={() => openDetail('fan')}
                    style={({ pressed }) => [pressed && styles.pressed]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.tileDeviceName, { color: theme.text }]}
                    >
                      Quạt gió
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.tileDeviceState,
                        {
                          color: devices.fan.isOn
                            ? theme.primary
                            : theme.textSecondary,
                        },
                      ]}
                    >
                      {devices.fan.isPending
                        ? 'Đang xác nhận...'
                        : devices.fan.isOn
                          ? `Đang chạy · Mức ${devices.fan.speed}`
                          : fanAvail?.state === 'ONLINE'
                            ? 'Sẵn sàng · Tắt'
                            : 'Đang tắt'}
                    </Text>
                  </Pressable>

                  <View
                    style={[
                      styles.compactSpeedBar,
                      {
                        backgroundColor: theme.trackBg,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    {FAN_SPEEDS.map(({ speed, short }) => {
                      const selected =
                        devices.fan.isOn && devices.fan.speed === speed;
                      return (
                        <Pressable
                          key={speed}
                          accessibilityRole="button"
                          accessibilityLabel={`Quạt mức ${speed}`}
                          disabled={devices.fan.isPending}
                          onPress={() => handlePickFanSpeed(speed)}
                          style={({ pressed }) => [
                            styles.compactSpeedBtn,
                            selected && {
                              backgroundColor: theme.primary,
                            },
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.compactSpeedText,
                              {
                                color: selected
                                  ? theme.onPrimary
                                  : theme.textSecondary,
                              },
                            ]}
                          >
                            {short}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </GlassCard>
              </View>
            </View>
          </View>

          {/* Footer Live Sync Note */}
          <View style={styles.footerBar}>
            <Ionicons
              name="sync-outline"
              size={13}
              color={theme.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[styles.footerText, { color: theme.textSecondary }]}
            >
              Cập nhật {updatedTime} · Kéo xuống làm mới
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Liquid Glass Detail Modal */}
      <Modal
        visible={activeDetail !== null}
        transparent
        animationType="slide"
        onRequestClose={closeDetail}
      >
        <View style={styles.modalRoot}>
          <Pressable
            accessibilityLabel="Đóng chi tiết"
            accessibilityRole="button"
            onPress={closeDetail}
            style={[styles.modalBackdrop, { backgroundColor: theme.scrim }]}
          />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.modalSurface,
                borderColor: theme.glassBorderStrong,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
              webModalBlur as ViewStyle,
            ]}
          >
            <View
              style={[styles.modalHandle, { backgroundColor: theme.muted }]}
            />
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                {activeDetail === 'temperature' && 'Chi tiết nhiệt độ'}
                {activeDetail === 'humidity' && 'Chi tiết độ ẩm'}
                {activeDetail === 'light' && 'Đèn thông minh'}
                {activeDetail === 'fan' && 'Quạt thông minh'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng"
                onPress={closeDetail}
                style={({ pressed }) => [
                  styles.closeButton,
                  {
                    backgroundColor: theme.glassSurface,
                    borderColor: theme.glassBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="close" size={20} color={theme.text} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalContent}
            >
              {activeDetail === 'temperature' && (
                <>
                  <GlassCard style={styles.readingHero} radius={22}>
                    <View
                      style={[
                        styles.largeMetricIcon,
                        { backgroundColor: theme.orangeSoft },
                      ]}
                    >
                      <Ionicons
                        name="thermometer"
                        size={28}
                        color={theme.orange}
                      />
                    </View>
                    <Text
                      style={[
                        styles.readingLabel,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Nhiệt độ hiện tại
                    </Text>
                    <Text style={[styles.readingValue, { color: theme.text }]}>
                      {sensorData.temperature}
                      <Text
                        style={[
                          styles.readingUnit,
                          { color: theme.textSecondary },
                        ]}
                      >
                        °C
                      </Text>
                    </Text>
                    <Text
                      style={[styles.readingTag, { color: theme.orange }]}
                    >
                      {getTemperatureLabel(sensorData.temperature)}
                    </Text>
                  </GlassCard>

                  <Text
                    style={[styles.modalSectionTitle, { color: theme.text }]}
                  >
                    Gợi ý theo nhiệt độ
                  </Text>
                  <GlassCard style={styles.adviceGlassCard} radius={20}>
                    <AdviceRow
                      icon="snow-outline"
                      title="< 20°C · Lạnh"
                      description="Nên tắt quạt, đóng cửa sổ giữ ấm."
                      color={theme.primary}
                      backgroundColor={theme.primarySoft}
                      theme={theme}
                    />
                    <View
                      style={[
                        styles.adviceDivider,
                        { backgroundColor: theme.divider },
                      ]}
                    />
                    <AdviceRow
                      icon="checkmark-circle-outline"
                      title="24°C–27°C · Lý tưởng"
                      description="Mức nhiệt độ tốt cho sức khỏe và tiết kiệm điện."
                      color={theme.success}
                      backgroundColor={theme.successLight}
                      theme={theme}
                    />
                    <View
                      style={[
                        styles.adviceDivider,
                        { backgroundColor: theme.divider },
                      ]}
                    />
                    <AdviceRow
                      icon="sunny-outline"
                      title="> 29°C · Nóng"
                      description="Bật quạt mức 2 hoặc 3, hoặc bật làm mát tự động."
                      color={theme.orange}
                      backgroundColor={theme.orangeSoft}
                      theme={theme}
                    />
                  </GlassCard>

                  {temperatureIsHot && !devices.fan.isOn && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={devices.fan.isPending}
                      onPress={() => handlePickFanSpeed(2)}
                      style={({ pressed }) => [
                        styles.primaryCta,
                        { backgroundColor: theme.primary },
                        pressed && styles.pressed,
                        devices.fan.isPending && styles.disabledControl,
                      ]}
                    >
                      {devices.fan.isPending ? (
                        <ActivityIndicator color={theme.onPrimary} />
                      ) : (
                        <MaterialCommunityIcons
                          name="fan"
                          size={19}
                          color={theme.onPrimary}
                        />
                      )}
                      <Text
                        style={[
                          styles.primaryCtaText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        Bật quạt làm mát ngay
                      </Text>
                    </Pressable>
                  )}
                </>
              )}

              {activeDetail === 'humidity' && (
                <>
                  <GlassCard style={styles.readingHero} radius={22}>
                    <View
                      style={[
                        styles.largeMetricIcon,
                        { backgroundColor: theme.cyanSoft },
                      ]}
                    >
                      <Ionicons name="water" size={28} color={theme.cyan} />
                    </View>
                    <Text
                      style={[
                        styles.readingLabel,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Độ ẩm hiện tại
                    </Text>
                    <Text style={[styles.readingValue, { color: theme.text }]}>
                      {sensorData.humidity}
                      <Text
                        style={[
                          styles.readingUnit,
                          { color: theme.textSecondary },
                        ]}
                      >
                        %
                      </Text>
                    </Text>
                    <Text style={[styles.readingTag, { color: theme.cyan }]}>
                      {getHumidityLabel(sensorData.humidity)}
                    </Text>
                  </GlassCard>

                  <Stepper
                    label="Ngưỡng độ ẩm mong muốn"
                    value={targetHumidity}
                    unit="%"
                    minimum={30}
                    maximum={80}
                    theme={theme}
                    onChange={setTargetHumidity}
                  />

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      playTapFeedback();
                      setTargetHumidity(55);
                    }}
                    style={({ pressed }) => [
                      styles.primaryCta,
                      { backgroundColor: theme.primary },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.primaryCtaText,
                        { color: theme.onPrimary },
                      ]}
                    >
                      Đặt về mức chuẩn (55%)
                    </Text>
                  </Pressable>
                </>
              )}

              {activeDetail === 'light' && (
                <View style={styles.controlModalBody}>
                  <View
                    style={[
                      styles.heroDeviceOrb,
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
                      size={54}
                      color={devices.light.isOn ? theme.amber : theme.muted}
                    />
                  </View>
                  <Text
                    style={[
                      styles.modalDeviceState,
                      {
                        color: devices.light.isOn ? theme.amber : theme.text,
                      },
                    ]}
                  >
                    {devices.light.isOn ? 'Đèn đang bật' : 'Đèn đang tắt'}
                  </Text>
                  <GlassCard style={styles.modalSwitchRow} radius={18}>
                    <Text style={[styles.switchLabel, { color: theme.text }]}>
                      Công tắc đèn (lamp1)
                    </Text>
                    {devices.light.isPending ? (
                      <ActivityIndicator color={theme.amber} />
                    ) : (
                      <Switch
                        accessibilityLabel="Bật hoặc tắt đèn"
                        value={devices.light.isOn}
                        disabled={devices.light.isPending}
                        onValueChange={handleToggleLight}
                        trackColor={{
                          false: theme.trackBg,
                          true: theme.amberBorder,
                        }}
                        thumbColor={
                          devices.light.isOn ? theme.amber : '#E2E8F0'
                        }
                      />
                    )}
                  </GlassCard>
                </View>
              )}

              {activeDetail === 'fan' && (
                <View style={styles.controlModalBody}>
                  <View
                    style={[
                      styles.heroDeviceOrb,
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
                      size={54}
                      color={devices.fan.isOn ? theme.primary : theme.muted}
                    />
                  </View>
                  <Text
                    style={[
                      styles.modalDeviceState,
                      {
                        color: devices.fan.isOn ? theme.primary : theme.text,
                      },
                    ]}
                  >
                    {devices.fan.isOn
                      ? `Quạt đang bật · Mức ${devices.fan.speed}`
                      : 'Quạt đang tắt'}
                  </Text>
                  <GlassCard style={styles.modalSwitchRow} radius={18}>
                    <Text style={[styles.switchLabel, { color: theme.text }]}>
                      Công tắc quạt (fan1)
                    </Text>
                    {devices.fan.isPending ? (
                      <ActivityIndicator color={theme.primary} />
                    ) : (
                      <Switch
                        accessibilityLabel="Bật hoặc tắt quạt"
                        value={devices.fan.isOn}
                        disabled={devices.fan.isPending}
                        onValueChange={handleToggleFan}
                        trackColor={{
                          false: theme.trackBg,
                          true: theme.primaryBorder,
                        }}
                        thumbColor={
                          devices.fan.isOn ? theme.primary : '#E2E8F0'
                        }
                      />
                    )}
                  </GlassCard>

                  <View style={styles.modalSpeedGrid}>
                    {FAN_SPEEDS.map(({ speed, title, description }) => {
                      const selected =
                        devices.fan.isOn && devices.fan.speed === speed;
                      return (
                        <Pressable
                          key={speed}
                          accessibilityRole="button"
                          disabled={devices.fan.isPending}
                          onPress={() => handlePickFanSpeed(speed)}
                          style={({ pressed }) => [
                            styles.modalSpeedBtn,
                            {
                              backgroundColor: selected
                                ? theme.primarySoft
                                : theme.glassSurface,
                              borderColor: selected
                                ? theme.primaryBorder
                                : theme.glassBorder,
                            },
                            pressed && styles.pressed,
                            devices.fan.isPending && styles.disabledControl,
                          ]}
                        >
                          <Text
                            style={[
                              styles.modalSpeedTitle,
                              {
                                color: selected ? theme.primary : theme.text,
                              },
                            ]}
                          >
                            {title}
                          </Text>
                          <Text
                            style={[
                              styles.modalSpeedDesc,
                              {
                                color: selected
                                  ? theme.primary
                                  : theme.textSecondary,
                              },
                            ]}
                          >
                            {description}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </LiquidBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  responsiveColumn: {
    alignSelf: 'center',
    maxWidth: 560,
    width: '100%',
  },
  topHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  topHeaderCopy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 2,
  },
  heroSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  statusPill: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    flexShrink: 0,
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  statusRibbon: {
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  ribbonRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ribbonItem: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    minWidth: 0,
  },
  ribbonText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  ribbonSep: {
    height: 14,
    width: 1,
  },
  alertCard: {
    marginTop: 12,
    padding: 12,
  },
  alertRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  alertIconWrap: {
    alignItems: 'center',
    borderRadius: 11,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  alertText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  alertCloseBtn: {
    alignItems: 'center',
    borderRadius: 10,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  squareGrid: {
    gap: 13,
    marginTop: 16,
  },
  squareRow: {
    flexDirection: 'row',
    gap: 13,
  },
  squareTileWrap: {
    aspectRatio: 0.96,
    flex: 1,
  },
  squareCard: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: 17,
    paddingHorizontal: 16,
    paddingTop: 15,
  },
  tileTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tileIconOrb: {
    alignItems: 'center',
    borderRadius: 12,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  powerOrbBtn: {
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  tileCenter: {
    gap: 4,
    marginBottom: 8,
    marginTop: 6,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: '600',
    includeFontPadding: false,
  },
  tileMetric: {
    fontSize: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    letterSpacing: -0.7,
    lineHeight: 33,
  },
  tileUnit: {
    fontSize: 15,
    fontWeight: '600',
  },
  inlinePill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    marginTop: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  inlinePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
  progressTrack: {
    borderRadius: 999,
    height: 5,
    marginBottom: 2,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    borderRadius: 999,
    height: '100%',
  },
  tileBottomTap: {
    gap: 3,
    marginBottom: 2,
  },
  tileDeviceName: {
    fontSize: 15,
    fontWeight: '700',
    includeFontPadding: false,
  },
  tileDeviceState: {
    fontSize: 12,
    fontWeight: '600',
    includeFontPadding: false,
  },
  tileAvailRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 4,
  },
  smallDot: {
    borderRadius: 3.5,
    height: 6,
    width: 6,
  },
  tileAvailText: {
    fontSize: 11,
    fontWeight: '500',
    includeFontPadding: false,
  },
  compactSpeedBar: {
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    marginTop: 6,
    padding: 3,
  },
  compactSpeedBtn: {
    alignItems: 'center',
    borderRadius: 9,
    flex: 1,
    justifyContent: 'center',
    minHeight: 28,
  },
  compactSpeedText: {
    fontSize: 12,
    fontWeight: '800',
  },
  footerBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 18,
  },
  footerText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  modalSheet: {
    alignSelf: 'center',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderWidth: 1,
    maxHeight: '86%',
    maxWidth: 560,
    paddingHorizontal: 20,
    paddingTop: 12,
    width: '100%',
  },
  modalHandle: {
    alignSelf: 'center',
    borderRadius: 999,
    height: 4,
    marginBottom: 14,
    opacity: 0.55,
    width: 42,
  },
  modalHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  closeButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  modalContent: {
    gap: 14,
    paddingBottom: 12,
  },
  readingHero: {
    alignItems: 'center',
    padding: 22,
  },
  largeMetricIcon: {
    alignItems: 'center',
    borderRadius: 18,
    height: 54,
    justifyContent: 'center',
    marginBottom: 10,
    width: 54,
  },
  readingLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  readingValue: {
    fontSize: 44,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  readingUnit: {
    fontSize: 22,
    fontWeight: '600',
  },
  readingTag: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  modalSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  adviceGlassCard: {
    padding: 14,
  },
  adviceRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 6,
  },
  adviceIcon: {
    alignItems: 'center',
    borderRadius: 12,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  adviceCopy: {
    flex: 1,
  },
  adviceTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  adviceDescription: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  adviceDivider: {
    height: 1,
    marginVertical: 8,
  },
  stepperCard: {
    alignItems: 'center',
    padding: 18,
  },
  stepperLabel: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 12,
  },
  stepperControls: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 24,
  },
  stepButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  stepValue: {
    fontSize: 30,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    minWidth: 74,
    textAlign: 'center',
  },
  rangeHint: {
    fontSize: 12,
    marginTop: 10,
  },
  primaryCta: {
    alignItems: 'center',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  primaryCtaText: {
    fontSize: 14,
    fontWeight: '800',
  },
  controlModalBody: {
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  heroDeviceOrb: {
    alignItems: 'center',
    borderRadius: 34,
    borderWidth: 1.5,
    height: 104,
    justifyContent: 'center',
    width: 104,
  },
  modalDeviceState: {
    fontSize: 20,
    fontWeight: '800',
  },
  modalSwitchRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    width: '100%',
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalSpeedGrid: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  modalSpeedBtn: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 14,
  },
  modalSpeedTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  modalSpeedDesc: {
    fontSize: 11.5,
    marginTop: 3,
  },
  pressed: {
    opacity: 0.78,
  },
  pressedScale: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  disabledControl: {
    opacity: 0.45,
  },
});
