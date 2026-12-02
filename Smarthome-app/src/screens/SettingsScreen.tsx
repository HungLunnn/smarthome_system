import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import AppLogo from '../components/AppLogo';
import { COLORS } from '../constants/theme';
import { useIoT } from '../context/IoTContext';
import { showAlert } from '../utils/dialog';

export default function SettingsScreen() {
  const {
    connectionStatus,
    apiBaseUrl,
    apiKey,
    healthInfo,
    lastSyncError,
    systemConfig,
    saveSystemConfig,
    updateApiBaseUrl,
    resetToDefaultApiUrl,
    testConnection,
    pushSimulatedTelemetry,
  } = useIoT();

  const [urlInput, setUrlInput] = useState(apiBaseUrl);
  const [apiKeyInput, setApiKeyInput] = useState(apiKey);
  const [isTesting, setIsTesting] = useState(false);
  const [isPushingTelemetry, setIsPushingTelemetry] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const [autoCooling, setAutoCooling] = useState(systemConfig.autoCoolingEnabled);
  const [fanTempInput, setFanTempInput] = useState(
    String(systemConfig.autoFanTempThreshold),
  );
  const [alertTempInput, setAlertTempInput] = useState(
    String(systemConfig.alertHighTempThreshold),
  );
  const [alertHumInput, setAlertHumInput] = useState(
    String(systemConfig.alertHighHumidityThreshold),
  );

  useEffect(() => {
    setUrlInput(apiBaseUrl);
  }, [apiBaseUrl]);

  useEffect(() => {
    setApiKeyInput(apiKey);
  }, [apiKey]);

  useEffect(() => {
    setAutoCooling(systemConfig.autoCoolingEnabled);
    setFanTempInput(String(systemConfig.autoFanTempThreshold));
    setAlertTempInput(String(systemConfig.alertHighTempThreshold));
    setAlertHumInput(String(systemConfig.alertHighHumidityThreshold));
  }, [systemConfig]);

  const isOnline = connectionStatus === 'ONLINE';

  const handleSaveUrl = async () => {
    setIsTesting(true);
    try {
      const result = await updateApiBaseUrl(urlInput, apiKeyInput);
      if (result.ok) {
        showAlert(
          'Kết nối thành công',
          `Đã kết nối tới backend (${result.health?.latencyMs ?? 0} ms).`,
        );
      } else {
        showAlert(
          'Chưa thể kết nối',
          result.error ?? 'Vui lòng kiểm tra lại địa chỉ backend và mạng LAN.',
        );
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleResetUrl = async () => {
    setIsTesting(true);
    try {
      await resetToDefaultApiUrl();
    } finally {
      setIsTesting(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    try {
      const result = await testConnection();
      if (result.ok && result.health) {
        showAlert(
          'Backend hoạt động tốt',
          `Trạng thái: ${result.health.status}\nĐộ trễ: ${result.health.latencyMs} ms\nMQTT Broker: ${result.health.mqttConnected ? 'Đã kết nối' : 'Chưa kết nối (đang lưu local)'}\nThiết bị đã đồng bộ: ${result.health.deviceCount}`,
        );
      } else {
        showAlert(
          'Mất kết nối Backend',
          result.error ?? 'Không nhận được phản hồi từ server.',
        );
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleSimulateTelemetry = async () => {
    setIsPushingTelemetry(true);
    try {
      await pushSimulatedTelemetry();
      showAlert(
        'Đã gửi dữ liệu cảm biến',
        'Nhiệt độ và độ ẩm mới đã được lưu vào backend, đồng bộ về Tổng quan và kiểm tra quy tắc tự động hóa.',
      );
    } catch (error) {
      showAlert(
        'Không thể gửi dữ liệu',
        error instanceof Error
          ? error.message
          : 'Vui lòng kiểm tra kết nối backend trước.',
      );
    } finally {
      setIsPushingTelemetry(false);
    }
  };

  const handleSaveAutomationConfig = async () => {
    const fanTemp = Number(fanTempInput);
    const alertTemp = Number(alertTempInput);
    const alertHum = Number(alertHumInput);

    if (
      Number.isNaN(fanTemp) ||
      fanTemp < 18 ||
      fanTemp > 40 ||
      Number.isNaN(alertTemp) ||
      alertTemp < 25 ||
      alertTemp > 60 ||
      Number.isNaN(alertHum) ||
      alertHum < 50 ||
      alertHum > 95
    ) {
      showAlert(
        'Giá trị không hợp lệ',
        'Ngưỡng bật quạt: 18–40°C · Cảnh báo nhiệt: 25–60°C · Cảnh báo ẩm: 50–95%.',
      );
      return;
    }

    setIsSavingConfig(true);
    try {
      await saveSystemConfig({
        autoCoolingEnabled: autoCooling,
        autoFanTempThreshold: fanTemp,
        alertHighTempThreshold: alertTemp,
        alertHighHumidityThreshold: Math.round(alertHum),
      });
      showAlert(
        'Đã lưu cấu hình',
        'Cấu hình làm mát tự động và ngưỡng cảnh báo đã được đồng bộ với backend.',
      );
    } catch (error) {
      showAlert(
        'Không thể lưu cấu hình',
        error instanceof Error
          ? error.message
          : 'Vui lòng kiểm tra kết nối backend.',
      );
    } finally {
      setIsSavingConfig(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={[]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>SMART HOME</Text>
        <Text style={styles.title}>Cài đặt</Text>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Ionicons
                name="server-outline"
                size={19}
                color={COLORS.primary}
              />
              <Text style={styles.sectionTitle}>Kết nối Backend API</Text>
            </View>
            <View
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
                  ? 'Đã kết nối'
                  : connectionStatus === 'CONNECTING'
                    ? 'Đang kết nối'
                    : 'Mất kết nối'}
              </Text>
            </View>
          </View>

          <Text style={styles.fieldLabel}>Địa chỉ máy chủ (Spring Boot)</Text>
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder="http://localhost:8090"
            placeholderTextColor={COLORS.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.urlInput}
          />
          <Text style={styles.helperText}>
            Web/iOS: http://localhost:8090 · Android Emulator: http://10.0.2.2:8090 · Điện thoại thật: http://&lt;IP-LAN&gt;:8090
          </Text>

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>
            Mã bảo mật API Key (X-API-Key, tùy chọn)
          </Text>
          <TextInput
            value={apiKeyInput}
            onChangeText={setApiKeyInput}
            placeholder="Để trống nếu backend chưa bật APP_API_KEY"
            placeholderTextColor={COLORS.muted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={styles.urlInput}
          />
          <Text style={styles.helperText}>
            Điền khớp biến APP_API_KEY trên Backend để bảo vệ API khi demo qua mạng Wi-Fi.
          </Text>

          <View style={styles.buttonRow}>
            <Pressable
              accessibilityRole="button"
              disabled={isTesting}
              onPress={() => void handleSaveUrl()}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.pressed,
                isTesting && styles.disabledButton,
              ]}
            >
              {isTesting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="checkmark-outline" size={17} color="#FFFFFF" />
              )}
              <Text style={styles.primaryButtonText}>Lưu & kết nối</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={isTesting}
              onPress={() => void handleTestConnection()}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
                isTesting && styles.disabledButton,
              ]}
            >
              <Ionicons name="pulse-outline" size={17} color={COLORS.primary} />
              <Text style={styles.secondaryButtonText}>Kiểm tra</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={isTesting}
            onPress={() => void handleResetUrl()}
            style={({ pressed }) => [
              styles.linkButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.linkButtonText}>Khôi phục địa chỉ mặc định</Text>
          </Pressable>

          <View style={styles.divider} />

          <View style={styles.diagnosticList}>
            <View style={styles.diagnosticRow}>
              <Text style={styles.diagnosticLabel}>Dịch vụ</Text>
              <Text style={styles.diagnosticValue}>
                {healthInfo?.services ?? 'smart-home-backend'}
              </Text>
            </View>
            <View style={styles.diagnosticRow}>
              <Text style={styles.diagnosticLabel}>Độ trễ phản hồi</Text>
              <Text style={styles.diagnosticValue}>
                {healthInfo ? `${healthInfo.latencyMs} ms` : '—'}
              </Text>
            </View>
            <View style={styles.diagnosticRow}>
              <Text style={styles.diagnosticLabel}>MQTT Broker</Text>
              <Text
                style={[
                  styles.diagnosticValue,
                  {
                    color: healthInfo?.mqttConnected
                      ? COLORS.success
                      : COLORS.warning,
                  },
                ]}
              >
                {healthInfo
                  ? healthInfo.mqttConnected
                    ? 'Đã kết nối'
                    : 'Chưa kết nối (chế độ local)'
                  : '—'}
              </Text>
            </View>
            <View style={styles.diagnosticRow}>
              <Text style={styles.diagnosticLabel}>Thiết bị đã đồng bộ</Text>
              <Text style={styles.diagnosticValue}>
                {healthInfo ? `${healthInfo.deviceCount} thiết bị` : '—'}
              </Text>
            </View>
          </View>

          {lastSyncError && (
            <View style={styles.errorBox}>
              <Ionicons
                name="warning-outline"
                size={16}
                color={COLORS.danger}
              />
              <Text style={styles.errorBoxText}>{lastSyncError}</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={isPushingTelemetry || !isOnline}
            onPress={() => void handleSimulateTelemetry()}
            style={({ pressed }) => [
              styles.telemetryButton,
              pressed && styles.pressed,
              (isPushingTelemetry || !isOnline) && styles.disabledButton,
            ]}
          >
            {isPushingTelemetry ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons
                name="thermometer-outline"
                size={17}
                color={COLORS.primary}
              />
            )}
            <Text style={styles.secondaryButtonText}>
              Gửi mẫu dữ liệu cảm biến (Test API)
            </Text>
          </Pressable>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Ionicons
                name="flash-outline"
                size={19}
                color={COLORS.primary}
              />
              <Text style={styles.sectionTitle}>Tự động hóa & Cảnh báo</Text>
            </View>
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchCopy}>
              <Text style={styles.switchTitle}>Làm mát tự động (Auto-Cooling)</Text>
              <Text style={styles.switchDesc}>
                Tự bật quạt khi nhiệt độ đạt ngưỡng và tự tắt khi hạ xuống 1°C
              </Text>
            </View>
            <Switch
              value={autoCooling}
              onValueChange={setAutoCooling}
              trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
              thumbColor={autoCooling ? COLORS.primary : '#F8FAFC'}
            />
          </View>

          <View style={styles.thresholdGrid}>
            <View style={styles.thresholdItem}>
              <Text style={styles.fieldLabel}>Bật quạt (°C)</Text>
              <TextInput
                value={fanTempInput}
                onChangeText={setFanTempInput}
                keyboardType="decimal-pad"
                style={styles.urlInput}
              />
            </View>
            <View style={styles.thresholdItem}>
              <Text style={styles.fieldLabel}>Cảnh báo nhiệt (°C)</Text>
              <TextInput
                value={alertTempInput}
                onChangeText={setAlertTempInput}
                keyboardType="decimal-pad"
                style={styles.urlInput}
              />
            </View>
            <View style={styles.thresholdItem}>
              <Text style={styles.fieldLabel}>Cảnh báo ẩm (%)</Text>
              <TextInput
                value={alertHumInput}
                onChangeText={setAlertHumInput}
                keyboardType="number-pad"
                style={styles.urlInput}
              />
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={isSavingConfig || !isOnline}
            onPress={() => void handleSaveAutomationConfig()}
            style={({ pressed }) => [
              styles.primaryButton,
              styles.saveConfigButton,
              pressed && styles.pressed,
              (isSavingConfig || !isOnline) && styles.disabledButton,
            ]}
          >
            {isSavingConfig ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="save-outline" size={17} color="#FFFFFF" />
            )}
            <Text style={styles.primaryButtonText}>Lưu cấu hình tự động</Text>
          </Pressable>
        </View>

        <View style={styles.infoCard}>
          <View style={styles.logoSection}>
            <AppLogo size="large" />
            <Text style={styles.appName}>SmartHome IoT</Text>
            <Text style={styles.version}>Phiên bản v1.0.0</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.projectRow}>
            <View style={styles.projectIcon}>
              <Ionicons
                name="school-outline"
                size={21}
                color={COLORS.primary}
              />
            </View>
            <View style={styles.projectCopy}>
              <Text style={styles.projectTitle}>Đồ án tốt nghiệp</Text>
              <Text style={styles.projectDescription}>
                Ứng dụng quản lý và điều khiển nhà thông minh
              </Text>
            </View>
          </View>
        </View>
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
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 18,
    padding: 18,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  onlineBadge: {
    backgroundColor: COLORS.successLight,
  },
  offlineBadge: {
    backgroundColor: COLORS.dangerLight,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fieldLabel: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  urlInput: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderRadius: 12,
    borderWidth: 1,
    color: COLORS.text,
    fontSize: 13,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  helperText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  primaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 11,
  },
  saveConfigButton: {
    marginTop: 14,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  secondaryButtonText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  linkButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 4,
  },
  linkButtonText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  diagnosticList: {
    gap: 10,
    marginTop: 14,
  },
  diagnosticRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  diagnosticLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  diagnosticValue: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerLight,
    borderRadius: 12,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBoxText: {
    color: COLORS.danger,
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  telemetryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 12,
    marginTop: 14,
    paddingVertical: 11,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  switchCopy: {
    flex: 1,
  },
  switchTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  switchDesc: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  thresholdGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  thresholdItem: {
    flex: 1,
  },
  infoCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 18,
    paddingHorizontal: 20,
  },
  logoSection: {
    alignItems: 'center',
    paddingBottom: 24,
    paddingTop: 28,
  },
  appName: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 14,
  },
  version: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 6,
  },
  divider: {
    backgroundColor: COLORS.border,
    height: 1,
    marginTop: 14,
  },
  projectRow: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingVertical: 18,
  },
  projectIcon: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    height: 42,
    justifyContent: 'center',
    marginRight: 12,
    width: 42,
  },
  projectCopy: {
    flex: 1,
  },
  projectTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  projectDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  disabledButton: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.78,
  },
});
