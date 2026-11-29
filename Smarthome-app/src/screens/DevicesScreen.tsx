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
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useIoT } from '../context/IoTContext';
import { COLORS } from '../constants/theme';

const FAN_SPEEDS = [1, 2, 3] as const;

export default function DevicesScreen() {
  const {
    connectionStatus,
    devices,
    availability,
    refreshData,
    setLightOn,
    setFanOn,
    setFanSpeed,
  } = useIoT();
  const [refreshing, setRefreshing] = useState(false);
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
});
