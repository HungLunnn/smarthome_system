import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { useIoT } from '../context/IoTContext';
import { COLORS } from '../constants/theme';

type DetailType = 'temperature' | 'humidity' | 'light' | 'fan';

const FAN_SPEEDS = [
  { speed: 1, title: 'Mức 1', description: 'Nhẹ' },
  { speed: 2, title: 'Mức 2', description: 'Vừa' },
  { speed: 3, title: 'Mức 3', description: 'Mạnh' },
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
  return 'Bình thường';
}

function getHumidityLabel(humidity: number) {
  if (humidity < 40) {
    return 'Khô';
  }
  if (humidity <= 65) {
    return 'Lý tưởng';
  }
  return 'Ẩm ướt';
}

type StepperProps = {
  label: string;
  value: number;
  unit: string;
  minimum: number;
  maximum: number;
  onChange: (value: number) => void;
};

function Stepper({
  label,
  value,
  unit,
  minimum,
  maximum,
  onChange,
}: StepperProps) {
  return (
    <View style={styles.stepperCard}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Giảm ${label}`}
          disabled={value <= minimum}
          onPress={() => onChange(Math.max(minimum, value - 1))}
          style={({ pressed }) => [
            styles.stepButton,
            value <= minimum && styles.disabledStepButton,
            pressed && value > minimum && styles.pressed,
          ]}
        >
          <Ionicons name="remove" size={22} color={COLORS.primary} />
        </Pressable>
        <Text style={styles.stepValue}>
          {value}
          {unit}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tăng ${label}`}
          disabled={value >= maximum}
          onPress={() => onChange(Math.min(maximum, value + 1))}
          style={({ pressed }) => [
            styles.stepButton,
            value >= maximum && styles.disabledStepButton,
            pressed && value < maximum && styles.pressed,
          ]}
        >
          <Ionicons name="add" size={22} color={COLORS.primary} />
        </Pressable>
      </View>
      <Text style={styles.rangeHint}>
        Có thể điều chỉnh từ {minimum}{unit} đến {maximum}{unit}
      </Text>
    </View>
  );
}

type AdviceRowProps = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description: string;
  color: string;
  backgroundColor: string;
};

function AdviceRow({
  icon,
  title,
  description,
  color,
  backgroundColor,
}: AdviceRowProps) {
  return (
    <View style={styles.adviceRow}>
      <View style={[styles.adviceIcon, { backgroundColor }]}>
        <Ionicons name={icon} size={19} color={color} />
      </View>
      <View style={styles.adviceCopy}>
        <Text style={styles.adviceTitle}>{title}</Text>
        <Text style={styles.adviceDescription}>{description}</Text>
      </View>
    </View>
  );
}

export default function DashboardScreen() {
  const {
    connectionStatus,
    sensorData,
    devices,
    alerts,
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
  )}:${padTimePart(updatedDate.getSeconds())} - ${padTimePart(
    updatedDate.getDate(),
  )}/${padTimePart(updatedDate.getMonth() + 1)}/${updatedDate.getFullYear()}`;
  const updatedTime = historyLogs[0]?.timestamp ?? sensorUpdatedTime;
  const temperatureIsHot = sensorData.temperature > 29;

  const closeDetail = () => setActiveDetail(null);

  return (
    <SafeAreaView style={styles.safeArea} edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
            colors={[COLORS.primary]}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>SMART HOME</Text>
            <Text style={styles.title}>Tổng quan</Text>
            <Text style={styles.subtitle}>Ngôi nhà của bạn hôm nay</Text>
          </View>
          <Pressable
            accessibilityLabel="Đổi trạng thái kết nối Online hoặc Offline"
            accessibilityRole="button"
            onPress={toggleConnectionStatus}
            style={[
              styles.statusBadge,
              isOnline ? styles.onlineBadge : styles.offlineBadge,
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isOnline ? COLORS.success : COLORS.danger },
              ]}
            />
            <Text
              style={[
                styles.statusText,
                { color: isOnline ? COLORS.success : COLORS.danger },
              ]}
            >
              {isOnline
                ? 'Đang kết nối'
                : isConnecting
                  ? 'Đang đồng bộ'
                  : 'Mất kết nối'}
            </Text>
          </Pressable>
        </View>

        {alerts.length > 0 && (
          <View style={styles.alertBanner}>
            <Ionicons name="warning-outline" size={19} color={COLORS.danger} />
            <Text style={styles.alertBannerText}>{alerts[0].message}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng cảnh báo"
              onPress={() => void dismissAlert(alerts[0].id)}
              style={styles.alertDismissButton}
            >
              <Ionicons name="close" size={16} color={COLORS.danger} />
            </Pressable>
          </View>
        )}

        <Text style={styles.sectionTitle}>Môi trường trong nhà</Text>
        <View style={styles.sensorRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mở chi tiết nhiệt độ"
            onPress={() => setActiveDetail('temperature')}
            style={({ pressed }) => [
              styles.sensorCard,
              pressed && styles.pressedCard,
            ]}
          >
            <View style={styles.sensorCardHeader}>
              <View style={[styles.sensorIcon, styles.temperatureIcon]}>
                <Ionicons
                  name="thermometer-outline"
                  size={23}
                  color="#EA580C"
                />
              </View>
              <Ionicons
                name="chevron-forward"
                size={17}
                color={COLORS.muted}
              />
            </View>
            <Text style={styles.sensorLabel}>Nhiệt độ</Text>
            <Text style={styles.sensorValue}>
              {sensorData.temperature}
              <Text style={styles.sensorUnit}>°C</Text>
            </Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, Math.max(0, ((sensorData.temperature - 16) / 19) * 100))}%`,
                    backgroundColor: '#F97316',
                  },
                ]}
              />
            </View>
            <Text style={styles.sensorAssessment}>
              {getTemperatureLabel(sensorData.temperature)}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mở chi tiết độ ẩm"
            onPress={() => setActiveDetail('humidity')}
            style={({ pressed }) => [
              styles.sensorCard,
              pressed && styles.pressedCard,
            ]}
          >
            <View style={styles.sensorCardHeader}>
              <View style={[styles.sensorIcon, styles.humidityIcon]}>
                <Ionicons name="water-outline" size={23} color="#0284C7" />
              </View>
              <Ionicons
                name="chevron-forward"
                size={17}
                color={COLORS.muted}
              />
            </View>
            <Text style={styles.sensorLabel}>Độ ẩm</Text>
            <Text style={styles.sensorValue}>
              {sensorData.humidity}
              <Text style={styles.sensorUnit}>%</Text>
            </Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${sensorData.humidity}%`,
                    backgroundColor: '#0EA5E9',
                  },
                ]}
              />
            </View>
            <Text style={styles.sensorAssessment}>
              {getHumidityLabel(sensorData.humidity)}
            </Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Thiết bị đang hoạt động</Text>
          <Ionicons name="home-outline" size={20} color={COLORS.textSecondary} />
        </View>
        <View style={styles.deviceSummaryCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mở điều khiển đèn thông minh"
            onPress={() => setActiveDetail('light')}
            style={({ pressed }) => [
              styles.summaryRow,
              pressed && styles.pressedRow,
            ]}
          >
            <View style={styles.summaryIcon}>
              <Ionicons
                name={devices.light.isOn ? 'bulb' : 'bulb-outline'}
                size={21}
                color={devices.light.isOn ? COLORS.warning : COLORS.muted}
              />
            </View>
            <View style={styles.summaryCopy}>
              <Text style={styles.summaryLabel}>Đèn</Text>
              <Text
                style={[
                  styles.summaryDescription,
                  devices.light.isOn && styles.activeValue,
                ]}
              >
                {devices.light.isOn ? 'Đang bật' : 'Đang tắt'}
              </Text>
            </View>
            {devices.light.isPending ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons
                name="chevron-forward"
                size={18}
                color={COLORS.muted}
              />
            )}
          </Pressable>
          <View style={styles.divider} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mở điều khiển quạt thông minh"
            onPress={() => setActiveDetail('fan')}
            style={({ pressed }) => [
              styles.summaryRow,
              pressed && styles.pressedRow,
            ]}
          >
            <View style={styles.summaryIcon}>
              <MaterialCommunityIcons
                name="fan"
                size={21}
                color={devices.fan.isOn ? COLORS.primary : COLORS.muted}
              />
            </View>
            <View style={styles.summaryCopy}>
              <Text style={styles.summaryLabel}>Quạt</Text>
              <Text
                style={[
                  styles.summaryDescription,
                  devices.fan.isOn && styles.activeValue,
                ]}
              >
                {devices.fan.isOn
                  ? `Đang bật • Mức ${devices.fan.speed}`
                  : 'Đang tắt'}
              </Text>
            </View>
            {devices.fan.isPending ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons
                name="chevron-forward"
                size={18}
                color={COLORS.muted}
              />
            )}
          </Pressable>
        </View>

        <View style={styles.footerRow}>
          <View style={styles.footerContent}>
            <View style={styles.updatedAt}>
              <Ionicons
                name="time-outline"
                size={15}
                color={COLORS.textSecondary}
              />
              <Text style={styles.updatedText}>
                Cập nhật lúc {updatedTime}
              </Text>
            </View>
            <View style={styles.refreshHintRow}>
              <Ionicons
                name="arrow-down-outline"
                size={14}
                color={COLORS.textSecondary}
              />
              <Text style={styles.refreshHint}>Kéo xuống để làm mới</Text>
            </View>
          </View>
        </View>

        <Text style={styles.connectionHint}>
          Chạm huy hiệu kết nối phía trên để đồng bộ lại với backend
        </Text>
      </ScrollView>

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
            style={styles.modalBackdrop}
          />
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 12) + 12 },
            ]}
          >
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {activeDetail === 'temperature' && 'Chi tiết nhiệt độ'}
                {activeDetail === 'humidity' && 'Chi tiết độ ẩm'}
                {activeDetail === 'light' && 'Đèn thông minh'}
                {activeDetail === 'fan' && 'Quạt thông minh'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng"
                onPress={closeDetail}
                style={styles.closeButton}
              >
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalContent}
            >
              {activeDetail === 'temperature' && (
                <>
                  <View style={styles.currentReadingCard}>
                    <View style={[styles.largeMetricIcon, styles.temperatureIcon]}>
                      <Ionicons
                        name="thermometer"
                        size={28}
                        color="#EA580C"
                      />
                    </View>
                    <Text style={styles.currentReadingLabel}>
                      Nhiệt độ hiện tại
                    </Text>
                    <Text style={styles.currentReadingValue}>
                      {sensorData.temperature}
                      <Text style={styles.currentReadingUnit}>°C</Text>
                    </Text>
                    <Text style={styles.readingAssessment}>
                      {getTemperatureLabel(sensorData.temperature)}
                    </Text>
                  </View>

                  <Text style={styles.modalSectionTitle}>
                    Gợi ý theo nhiệt độ
                  </Text>
                  <View style={styles.adviceCard}>
                    <AdviceRow
                      icon="snow-outline"
                      title="< 20°C · Lạnh"
                      description="Nên tắt quạt, đóng cửa sổ giữ ấm."
                      color="#2563EB"
                      backgroundColor="#DBEAFE"
                    />
                    <View style={styles.adviceDivider} />
                    <AdviceRow
                      icon="checkmark-circle-outline"
                      title="24°C–27°C · Lý tưởng"
                      description="Mức nhiệt độ tốt cho sức khỏe và tiết kiệm điện."
                      color={COLORS.success}
                      backgroundColor={COLORS.successLight}
                    />
                    <View style={styles.adviceDivider} />
                    <AdviceRow
                      icon="sunny-outline"
                      title="> 29°C · Nóng"
                      description="Bật quạt mức 2 hoặc 3, hoặc bật điều hòa để làm mát."
                      color="#EA580C"
                      backgroundColor="#FFF7ED"
                    />
                  </View>
                  {temperatureIsHot && !devices.fan.isOn && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={devices.fan.isPending}
                      onPress={() => void setFanSpeed(2)}
                      style={({ pressed }) => [
                        styles.secondaryButton,
                        pressed && styles.pressed,
                        devices.fan.isPending && styles.disabledControl,
                      ]}
                    >
                      {devices.fan.isPending ? (
                        <ActivityIndicator color={COLORS.primary} />
                      ) : (
                        <MaterialCommunityIcons
                          name="fan"
                          size={19}
                          color={COLORS.primary}
                        />
                      )}
                      <Text style={styles.secondaryButtonText}>
                        Bật quạt làm mát ngay
                      </Text>
                    </Pressable>
                  )}
                </>
              )}

              {activeDetail === 'humidity' && (
                <>
                  <View style={styles.currentReadingCard}>
                    <View style={[styles.largeMetricIcon, styles.humidityIcon]}>
                      <Ionicons name="water" size={28} color="#0284C7" />
                    </View>
                    <Text style={styles.currentReadingLabel}>
                      Độ ẩm hiện tại
                    </Text>
                    <Text style={styles.currentReadingValue}>
                      {sensorData.humidity}
                      <Text style={styles.currentReadingUnit}>%</Text>
                    </Text>
                    <Text style={styles.readingAssessment}>
                      {getHumidityLabel(sensorData.humidity)}
                    </Text>
                  </View>

                  <Stepper
                    label="Ngưỡng độ ẩm mong muốn"
                    value={targetHumidity}
                    unit="%"
                    minimum={30}
                    maximum={80}
                    onChange={setTargetHumidity}
                  />
                  <Text style={styles.modalSectionTitle}>
                    Gợi ý theo độ ẩm
                  </Text>
                  <View style={styles.adviceCard}>
                    <AdviceRow
                      icon="water-outline"
                      title="< 40% · Khô"
                      description="Có thể gây khô da, kích ứng hô hấp. Bật máy tạo ẩm hoặc đặt chậu nước."
                      color="#0284C7"
                      backgroundColor="#E0F2FE"
                    />
                    <View style={styles.adviceDivider} />
                    <AdviceRow
                      icon="checkmark-circle-outline"
                      title="45%–65% · Lý tưởng"
                      description="Môi trường thoáng đãng, tốt cho sức khỏe và an toàn cho thiết bị điện tử."
                      color={COLORS.success}
                      backgroundColor={COLORS.successLight}
                    />
                    <View style={styles.adviceDivider} />
                    <AdviceRow
                      icon="cloud-outline"
                      title="> 70% · Ẩm ướt"
                      description="Dễ sinh nấm mốc. Bật quạt thông gió để lưu thông không khí."
                      color="#7C3AED"
                      backgroundColor="#F3E8FF"
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setTargetHumidity(55)}
                    style={({ pressed }) => [
                      styles.primaryButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.primaryButtonText}>
                      Đặt về mức chuẩn (55%)
                    </Text>
                  </Pressable>
                </>
              )}

              {activeDetail === 'light' && (
                <View style={styles.controlPanel}>
                  <View
                    style={[
                      styles.deviceHeroIcon,
                      devices.light.isOn
                        ? styles.lightHeroOn
                        : styles.deviceHeroOff,
                    ]}
                  >
                    <Ionicons
                      name={devices.light.isOn ? 'bulb' : 'bulb-outline'}
                      size={58}
                      color={devices.light.isOn ? '#F59E0B' : COLORS.muted}
                    />
                  </View>
                  <Text
                    style={[
                      styles.deviceStateTitle,
                      devices.light.isOn && styles.deviceStateOn,
                    ]}
                  >
                    {devices.light.isOn ? 'Đang bật' : 'Đang tắt'}
                  </Text>
                  <Text style={styles.deviceStateDescription}>
                    Điều khiển đèn thông minh trong nhà
                  </Text>
                  <View style={styles.switchControl}>
                    <Text style={styles.switchLabel}>Đèn</Text>
                    {devices.light.isPending ? (
                      <ActivityIndicator color={COLORS.primary} />
                    ) : (
                      <Switch
                        accessibilityLabel="Bật hoặc tắt đèn"
                        value={devices.light.isOn}
                        disabled={devices.light.isPending}
                        onValueChange={(value) => void setLightOn(value)}
                        trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                        thumbColor={
                          devices.light.isOn ? COLORS.primary : '#F8FAFC'
                        }
                      />
                    )}
                  </View>
                  {devices.light.isPending && (
                    <Text style={styles.pendingMessage}>
                      Đang chờ xác nhận trạng thái...
                    </Text>
                  )}
                </View>
              )}

              {activeDetail === 'fan' && (
                <View style={styles.controlPanel}>
                  <View
                    style={[
                      styles.deviceHeroIcon,
                      devices.fan.isOn
                        ? styles.fanHeroOn
                        : styles.deviceHeroOff,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name="fan"
                      size={58}
                      color={devices.fan.isOn ? COLORS.primary : COLORS.muted}
                    />
                  </View>
                  <Text
                    style={[
                      styles.deviceStateTitle,
                      devices.fan.isOn && styles.deviceStateOn,
                    ]}
                  >
                    {devices.fan.isOn
                      ? `Đang bật • Mức ${devices.fan.speed}`
                      : 'Đang tắt'}
                  </Text>
                  <Text style={styles.deviceStateDescription}>
                    Điều khiển quạt thông minh trong nhà
                  </Text>
                  <View style={styles.switchControl}>
                    <Text style={styles.switchLabel}>Quạt</Text>
                    {devices.fan.isPending ? (
                      <ActivityIndicator color={COLORS.primary} />
                    ) : (
                      <Switch
                        accessibilityLabel="Bật hoặc tắt quạt"
                        value={devices.fan.isOn}
                        disabled={devices.fan.isPending}
                        onValueChange={(value) => void setFanOn(value)}
                        trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                        thumbColor={
                          devices.fan.isOn ? COLORS.primary : '#F8FAFC'
                        }
                      />
                    )}
                  </View>

                  <Text style={styles.speedPickerTitle}>Mức độ gió</Text>
                  <View style={styles.speedOptions}>
                    {FAN_SPEEDS.map(({ speed, title, description }) => {
                      const selected =
                        devices.fan.isOn && devices.fan.speed === speed;
                      return (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{
                            selected,
                            disabled: devices.fan.isPending,
                          }}
                          key={speed}
                          disabled={devices.fan.isPending}
                          onPress={() => void setFanSpeed(speed)}
                          style={({ pressed }) => [
                            styles.speedOption,
                            selected && styles.selectedSpeedOption,
                            pressed && styles.pressed,
                            devices.fan.isPending && styles.disabledControl,
                          ]}
                        >
                          <Text
                            style={[
                              styles.speedOptionTitle,
                              selected && styles.selectedSpeedText,
                            ]}
                          >
                            {title}
                          </Text>
                          <Text
                            style={[
                              styles.speedOptionDescription,
                              selected && styles.selectedSpeedText,
                            ]}
                          >
                            {description}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {devices.fan.isPending && (
                    <Text style={styles.pendingMessage}>
                      Đang chờ xác nhận trạng thái...
                    </Text>
                  )}
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 28,
  },
  eyebrow: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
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
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.dangerLight,
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 16,
  },
  alertBannerText: {
    color: COLORS.danger,
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  alertDismissButton: {
    padding: 4,
  },
  statusBadge: {
    alignItems: 'center',
    borderRadius: 18,
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  onlineBadge: {
    backgroundColor: COLORS.successLight,
  },
  offlineBadge: {
    backgroundColor: COLORS.dangerLight,
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    marginRight: 6,
    width: 7,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 14,
  },
  sensorRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 28,
  },
  sensorCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    flex: 1,
    minHeight: 190,
    padding: 16,
  },
  sensorCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sensorIcon: {
    alignItems: 'center',
    borderRadius: 12,
    height: 42,
    justifyContent: 'center',
    marginBottom: 14,
    width: 42,
  },
  temperatureIcon: {
    backgroundColor: '#FFF7ED',
  },
  humidityIcon: {
    backgroundColor: '#F0F9FF',
  },
  sensorLabel: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  sensorValue: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '700',
    marginTop: 5,
  },
  sensorUnit: {
    fontSize: 16,
    fontWeight: '500',
  },
  progressTrack: {
    backgroundColor: COLORS.border,
    borderRadius: 4,
    height: 6,
    marginTop: 12,
    overflow: 'hidden',
  },
  progressFill: {
    borderRadius: 4,
    height: '100%',
  },
  sensorAssessment: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  sectionHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  deviceSummaryCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  summaryRow: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 66,
  },
  summaryIcon: {
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    height: 38,
    justifyContent: 'center',
    marginRight: 12,
    width: 38,
  },
  summaryCopy: {
    flex: 1,
  },
  summaryLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  summaryDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  activeValue: {
    color: COLORS.success,
  },
  divider: {
    backgroundColor: COLORS.border,
    height: 1,
  },
  footerRow: {
    alignItems: 'flex-start',
    flexDirection: 'column',
    marginTop: 18,
  },
  footerContent: {
    alignItems: 'flex-start',
  },
  updatedAt: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  refreshHintRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 6,
  },
  updatedText: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  refreshHint: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  connectionHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 24,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
  pressedCard: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
  pressedRow: {
    backgroundColor: '#F8FAFC',
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  modalSheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '90%',
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  modalHandle: {
    alignSelf: 'center',
    backgroundColor: '#CBD5E1',
    borderRadius: 3,
    height: 5,
    marginTop: 10,
    width: 42,
  },
  modalHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 12,
    paddingTop: 16,
  },
  modalTitle: {
    color: COLORS.text,
    flex: 1,
    fontSize: 19,
    fontWeight: '700',
  },
  closeButton: {
    alignItems: 'center',
    backgroundColor: '#E8EDF4',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  modalContent: {
    paddingBottom: 18,
  },
  currentReadingCard: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
    padding: 20,
  },
  largeMetricIcon: {
    alignItems: 'center',
    borderRadius: 18,
    height: 56,
    justifyContent: 'center',
    marginBottom: 12,
    width: 56,
  },
  currentReadingLabel: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  currentReadingValue: {
    color: COLORS.text,
    fontSize: 42,
    fontWeight: '700',
    marginTop: 3,
  },
  currentReadingUnit: {
    fontSize: 22,
    fontWeight: '500',
  },
  readingAssessment: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  stepperCard: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  stepperLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  stepperControls: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    width: '100%',
  },
  stepButton: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 13,
    height: 44,
    justifyContent: 'center',
    width: 50,
  },
  disabledStepButton: {
    opacity: 0.35,
  },
  stepValue: {
    color: COLORS.text,
    fontSize: 25,
    fontWeight: '700',
  },
  rangeHint: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 10,
  },
  modalSectionTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
    marginTop: 20,
  },
  adviceCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  adviceRow: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingVertical: 13,
  },
  adviceIcon: {
    alignItems: 'center',
    borderRadius: 11,
    height: 38,
    justifyContent: 'center',
    marginRight: 11,
    width: 38,
  },
  adviceCopy: {
    flex: 1,
  },
  adviceTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  adviceDescription: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  adviceDivider: {
    backgroundColor: COLORS.border,
    height: 1,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: COLORS.surface,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: '#BFDBFE',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  secondaryButtonText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  controlPanel: {
    alignItems: 'center',
    paddingBottom: 8,
  },
  deviceHeroIcon: {
    alignItems: 'center',
    borderRadius: 42,
    height: 112,
    justifyContent: 'center',
    marginTop: 8,
    width: 112,
  },
  lightHeroOn: {
    backgroundColor: '#FEF3C7',
  },
  fanHeroOn: {
    backgroundColor: '#DBEAFE',
  },
  deviceHeroOff: {
    backgroundColor: '#E8EDF4',
  },
  deviceStateTitle: {
    color: COLORS.textSecondary,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 16,
  },
  deviceStateOn: {
    color: COLORS.success,
  },
  deviceStateDescription: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  switchControl: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 22,
    minHeight: 60,
    paddingHorizontal: 16,
    width: '100%',
  },
  switchLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  pendingMessage: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 12,
  },
  speedPickerTitle: {
    alignSelf: 'flex-start',
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
    marginTop: 22,
  },
  speedOptions: {
    flexDirection: 'row',
    gap: 9,
    width: '100%',
  },
  speedOption: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 68,
    paddingHorizontal: 4,
    paddingVertical: 10,
  },
  selectedSpeedOption: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  speedOptionTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  speedOptionDescription: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 5,
  },
  selectedSpeedText: {
    color: COLORS.primary,
  },
  disabledControl: {
    opacity: 0.55,
  },
});
