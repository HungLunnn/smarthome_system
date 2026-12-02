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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import AppLogo from '../components/AppLogo';
import { GlassCard, LiquidBackground } from '../components/LiquidGlass';
import { useIoT } from '../context/IoTContext';
import { useTheme } from '../context/ThemeContext';
import { showAlert } from '../utils/dialog';
import {
  isSoundEnabled,
  playTapFeedback,
  playToggleFeedback,
  setSoundEnabled,
} from '../utils/sound';

export default function SettingsScreen() {
  const { theme, mode, setMode } = useTheme();
  const insets = useSafeAreaInsets();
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
  const [showApiKey, setShowApiKey] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [isTesting, setIsTesting] = useState(false);
  const [isPushingTelemetry, setIsPushingTelemetry] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const [autoCooling, setAutoCooling] = useState(
    systemConfig.autoCoolingEnabled,
  );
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
    <LiquidBackground>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 98 },
        ]}
      >
        <View style={styles.responsiveColumn}>
          <View style={styles.pageHeader}>
            <Text style={[styles.eyebrow, { color: theme.primary }]}>
              HỆ THỐNG & BẢO MẬT
            </Text>
            <Text style={[styles.title, { color: theme.text }]}>Cài đặt</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Giao diện Liquid Glass, kết nối máy chủ và tự động hóa
            </Text>
          </View>

          {/* Theme Appearance & Tactile Sound Card */}
          <GlassCard style={styles.sectionCard} strong radius={24}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons
                  name="color-palette-outline"
                  size={19}
                  color={theme.primary}
                />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Giao diện & Phản hồi
                </Text>
              </View>
            </View>
            <View style={styles.themeGrid}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: mode === 'dark' }}
                onPress={() => {
                  playTapFeedback();
                  setMode('dark');
                }}
                style={({ pressed }) => [
                  styles.themeOption,
                  {
                    backgroundColor:
                      mode === 'dark' ? theme.primarySoft : theme.glassSurface,
                    borderColor:
                      mode === 'dark' ? theme.primaryBorder : theme.glassBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.themeSwatch,
                    { backgroundColor: '#0B1224', borderColor: '#38BDF8' },
                  ]}
                >
                  <Ionicons name="moon" size={16} color="#38BDF8" />
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.themeOptionTitle,
                    { color: mode === 'dark' ? theme.primary : theme.text },
                  ]}
                >
                  Midnight Aurora
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.themeOptionDesc,
                    { color: theme.textSecondary },
                  ]}
                >
                  Kính tối cực quang
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: mode === 'light' }}
                onPress={() => {
                  playTapFeedback();
                  setMode('light');
                }}
                style={({ pressed }) => [
                  styles.themeOption,
                  {
                    backgroundColor:
                      mode === 'light' ? theme.primarySoft : theme.glassSurface,
                    borderColor:
                      mode === 'light'
                        ? theme.primaryBorder
                        : theme.glassBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.themeSwatch,
                    { backgroundColor: '#EDF3FC', borderColor: '#2563EB' },
                  ]}
                >
                  <Ionicons name="sunny" size={16} color="#2563EB" />
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.themeOptionTitle,
                    { color: mode === 'light' ? theme.primary : theme.text },
                  ]}
                >
                  Glacial Pearl
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.themeOptionDesc,
                    { color: theme.textSecondary },
                  ]}
                >
                  Kính sáng tinh khiết
                </Text>
              </Pressable>
            </View>

            <View
              style={[styles.divider, { backgroundColor: theme.divider }]}
            />
            <View style={[styles.switchRow, { marginBottom: 0, marginTop: 14 }]}>
              <View style={styles.switchCopy}>
                <Text style={[styles.switchTitle, { color: theme.text }]}>
                  Âm thanh & Rung tương tác
                </Text>
                <Text
                  style={[styles.switchDesc, { color: theme.textSecondary }]}
                >
                  Phát tiếng chạm kính và rung nhẹ khi bấm nút, đổi tab
                </Text>
              </View>
              <Switch
                accessibilityLabel="Bật hoặc tắt âm thanh tương tác"
                value={soundOn}
                onValueChange={(val) => {
                  setSoundOn(val);
                  void setSoundEnabled(val);
                }}
                trackColor={{
                  false: theme.trackBg,
                  true: theme.primaryBorder,
                }}
                thumbColor={soundOn ? theme.primary : '#E2E8F0'}
              />
            </View>
          </GlassCard>

          {/* Backend API & Security Card */}
          <GlassCard style={styles.sectionCard} strong radius={24}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons
                  name="server-outline"
                  size={19}
                  color={theme.primary}
                />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Kết nối Backend & Bảo mật
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: isOnline
                      ? theme.successLight
                      : theme.dangerLight,
                    borderColor: isOnline
                      ? theme.successBorder
                      : theme.dangerBorder,
                  },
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
                  style={[
                    styles.statusText,
                    { color: isOnline ? theme.success : theme.danger },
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

            <Text style={[styles.fieldLabel, { color: theme.text }]}>
              Địa chỉ máy chủ (Spring Boot)
            </Text>
            <TextInput
              value={urlInput}
              onChangeText={setUrlInput}
              placeholder="http://localhost:8090"
              placeholderTextColor={theme.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[
                styles.urlInput,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.glassBorder,
                  color: theme.text,
                },
              ]}
            />
            <Text style={[styles.helperText, { color: theme.textSecondary }]}>
              Web/iOS: http://localhost:8090 · Android: http://10.0.2.2:8090 ·
              Điện thoại thật: http://&lt;IP-LAN&gt;:8090
            </Text>

            <Text
              style={[
                styles.fieldLabel,
                { color: theme.text, marginTop: 14 },
              ]}
            >
              Mã bảo mật API Key (X-API-Key, tùy chọn)
            </Text>
            <View style={styles.secretRow}>
              <TextInput
                value={apiKeyInput}
                onChangeText={setApiKeyInput}
                placeholder="Để trống nếu backend chưa bật APP_API_KEY"
                placeholderTextColor={theme.muted}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry={!showApiKey}
                style={[
                  styles.urlInput,
                  styles.secretInput,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                    color: theme.text,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showApiKey ? 'Ẩn mã API Key' : 'Hiện mã API Key'
                }
                onPress={() => setShowApiKey((prev) => !prev)}
                style={({ pressed }) => [
                  styles.eyeBtn,
                  {
                    backgroundColor: theme.glassSurface,
                    borderColor: theme.glassBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={showApiKey ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={theme.textSecondary}
                />
              </Pressable>
            </View>
            <Text style={[styles.helperText, { color: theme.textSecondary }]}>
              Điền khớp biến APP_API_KEY trên Backend/Docker để bảo vệ API.
            </Text>

            <View style={styles.buttonRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isTesting}
                onPress={() => void handleSaveUrl()}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: theme.primary },
                  pressed && styles.pressed,
                  isTesting && styles.disabledButton,
                ]}
              >
                {isTesting ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : (
                  <Ionicons
                    name="checkmark-outline"
                    size={17}
                    color={theme.onPrimary}
                  />
                )}
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: theme.onPrimary },
                  ]}
                >
                  Lưu & kết nối
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={isTesting}
                onPress={() => void handleTestConnection()}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  {
                    backgroundColor: theme.primarySoft,
                    borderColor: theme.primaryBorder,
                  },
                  pressed && styles.pressed,
                  isTesting && styles.disabledButton,
                ]}
              >
                <Ionicons
                  name="pulse-outline"
                  size={17}
                  color={theme.primary}
                />
                <Text
                  style={[styles.secondaryButtonText, { color: theme.primary }]}
                >
                  Kiểm tra
                </Text>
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
              <Text
                style={[styles.linkButtonText, { color: theme.textSecondary }]}
              >
                Khôi phục địa chỉ mặc định
              </Text>
            </Pressable>

            <View
              style={[styles.divider, { backgroundColor: theme.divider }]}
            />

            <View style={styles.diagnosticList}>
              <View style={styles.diagnosticRow}>
                <Text
                  style={[
                    styles.diagnosticLabel,
                    { color: theme.textSecondary },
                  ]}
                >
                  Dịch vụ
                </Text>
                <Text style={[styles.diagnosticValue, { color: theme.text }]}>
                  {healthInfo?.services ?? 'smart-home-backend'}
                </Text>
              </View>
              <View style={styles.diagnosticRow}>
                <Text
                  style={[
                    styles.diagnosticLabel,
                    { color: theme.textSecondary },
                  ]}
                >
                  Độ trễ phản hồi
                </Text>
                <Text style={[styles.diagnosticValue, { color: theme.text }]}>
                  {healthInfo ? `${healthInfo.latencyMs} ms` : '—'}
                </Text>
              </View>
              <View style={styles.diagnosticRow}>
                <Text
                  style={[
                    styles.diagnosticLabel,
                    { color: theme.textSecondary },
                  ]}
                >
                  MQTT Broker
                </Text>
                <Text
                  style={[
                    styles.diagnosticValue,
                    {
                      color: healthInfo?.mqttConnected
                        ? theme.success
                        : theme.warning,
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
                <Text
                  style={[
                    styles.diagnosticLabel,
                    { color: theme.textSecondary },
                  ]}
                >
                  Thiết bị đã đồng bộ
                </Text>
                <Text style={[styles.diagnosticValue, { color: theme.text }]}>
                  {healthInfo ? `${healthInfo.deviceCount} thiết bị` : '—'}
                </Text>
              </View>
            </View>

            {lastSyncError && (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: theme.dangerLight,
                    borderColor: theme.dangerBorder,
                  },
                ]}
              >
                <Ionicons
                  name="warning-outline"
                  size={16}
                  color={theme.danger}
                />
                <Text style={[styles.errorBoxText, { color: theme.danger }]}>
                  {lastSyncError}
                </Text>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              disabled={isPushingTelemetry || !isOnline}
              onPress={() => void handleSimulateTelemetry()}
              style={({ pressed }) => [
                styles.telemetryButton,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.primaryBorder,
                },
                pressed && styles.pressed,
                (isPushingTelemetry || !isOnline) && styles.disabledButton,
              ]}
            >
              {isPushingTelemetry ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <Ionicons
                  name="thermometer-outline"
                  size={17}
                  color={theme.primary}
                />
              )}
              <Text
                style={[styles.secondaryButtonText, { color: theme.primary }]}
              >
                Gửi mẫu dữ liệu cảm biến (Test API)
              </Text>
            </Pressable>
          </GlassCard>

          {/* Automation & Alerts Card */}
          <GlassCard style={styles.sectionCard} strong radius={24}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons
                  name="flash-outline"
                  size={19}
                  color={theme.primary}
                />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Tự động hóa & Cảnh báo
                </Text>
              </View>
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchCopy}>
                <Text style={[styles.switchTitle, { color: theme.text }]}>
                  Làm mát tự động (Auto-Cooling)
                </Text>
                <Text
                  style={[styles.switchDesc, { color: theme.textSecondary }]}
                >
                  Tự bật quạt khi nhiệt độ đạt ngưỡng và tự tắt khi hạ xuống 1°C
                </Text>
              </View>
              <Switch
                value={autoCooling}
                onValueChange={(val) => {
                  playToggleFeedback(val);
                  setAutoCooling(val);
                }}
                trackColor={{
                  false: theme.trackBg,
                  true: theme.primaryBorder,
                }}
                thumbColor={autoCooling ? theme.primary : '#E2E8F0'}
              />
            </View>

            <View style={styles.thresholdGrid}>
              <View style={styles.thresholdItem}>
                <Text
                  numberOfLines={1}
                  style={[styles.fieldLabel, { color: theme.text }]}
                >
                  Bật quạt (°C)
                </Text>
                <TextInput
                  value={fanTempInput}
                  onChangeText={setFanTempInput}
                  keyboardType="decimal-pad"
                  style={[
                    styles.urlInput,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                      color: theme.text,
                    },
                  ]}
                />
              </View>
              <View style={styles.thresholdItem}>
                <Text
                  numberOfLines={1}
                  style={[styles.fieldLabel, { color: theme.text }]}
                >
                  Báo nhiệt (°C)
                </Text>
                <TextInput
                  value={alertTempInput}
                  onChangeText={setAlertTempInput}
                  keyboardType="decimal-pad"
                  style={[
                    styles.urlInput,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                      color: theme.text,
                    },
                  ]}
                />
              </View>
              <View style={styles.thresholdItem}>
                <Text
                  numberOfLines={1}
                  style={[styles.fieldLabel, { color: theme.text }]}
                >
                  Báo ẩm (%)
                </Text>
                <TextInput
                  value={alertHumInput}
                  onChangeText={setAlertHumInput}
                  keyboardType="number-pad"
                  style={[
                    styles.urlInput,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                      color: theme.text,
                    },
                  ]}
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
                { backgroundColor: theme.primary },
                pressed && styles.pressed,
                (isSavingConfig || !isOnline) && styles.disabledButton,
              ]}
            >
              {isSavingConfig ? (
                <ActivityIndicator size="small" color={theme.onPrimary} />
              ) : (
                <Ionicons
                  name="save-outline"
                  size={17}
                  color={theme.onPrimary}
                />
              )}
              <Text
                style={[styles.primaryButtonText, { color: theme.onPrimary }]}
              >
                Lưu cấu hình tự động
              </Text>
            </Pressable>
          </GlassCard>

          {/* About Project Card */}
          <GlassCard style={styles.infoCard} radius={24}>
            <View style={styles.logoSection}>
              <AppLogo size="large" />
              <Text style={[styles.appName, { color: theme.text }]}>
                SmartHome IoT
              </Text>
              <Text style={[styles.version, { color: theme.textSecondary }]}>
                Liquid Glass UI · v2.0.0
              </Text>
            </View>

            <View
              style={[styles.divider, { backgroundColor: theme.divider }]}
            />

            <View style={styles.projectRow}>
              <View
                style={[
                  styles.projectIcon,
                  { backgroundColor: theme.primarySoft },
                ]}
              >
                <Ionicons
                  name="school-outline"
                  size={21}
                  color={theme.primary}
                />
              </View>
              <View style={styles.projectCopy}>
                <Text style={[styles.projectTitle, { color: theme.text }]}>
                  Đồ án tốt nghiệp
                </Text>
                <Text
                  style={[
                    styles.projectDescription,
                    { color: theme.textSecondary },
                  ]}
                >
                  Hệ thống quản lý và điều khiển nhà thông minh IoT + AI
                </Text>
              </View>
            </View>
          </GlassCard>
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
    marginBottom: 4,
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
  sectionCard: {
    marginTop: 16,
    padding: 18,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 8,
  },
  sectionTitle: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '700',
  },
  themeGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  themeOption: {
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    gap: 6,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 14,
  },
  themeSwatch: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  themeOptionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
  },
  themeOptionDesc: {
    fontSize: 10.5,
    textAlign: 'center',
  },
  statusBadge: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 7,
  },
  urlInput: {
    borderRadius: 13,
    borderWidth: 1,
    fontSize: 13,
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  secretRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secretInput: {
    flex: 1,
  },
  eyeBtn: {
    alignItems: 'center',
    borderRadius: 13,
    borderWidth: 1,
    justifyContent: 'center',
    width: 44,
  },
  helperText: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 6,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    paddingVertical: 11,
  },
  saveConfigButton: {
    marginTop: 16,
  },
  primaryButtonText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  secondaryButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  secondaryButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  linkButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 4,
  },
  linkButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  diagnosticList: {
    gap: 10,
    marginTop: 14,
  },
  diagnosticRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  diagnosticLabel: {
    fontSize: 12.5,
  },
  diagnosticValue: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  errorBox: {
    alignItems: 'center',
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBoxText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  telemetryButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 14,
    minHeight: 46,
    paddingVertical: 11,
  },
  switchRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  switchCopy: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  switchDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
  thresholdGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  thresholdItem: {
    flex: 1,
  },
  infoCard: {
    marginTop: 16,
    paddingHorizontal: 20,
  },
  logoSection: {
    alignItems: 'center',
    paddingBottom: 22,
    paddingTop: 26,
  },
  appName: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 12,
  },
  version: {
    fontSize: 12.5,
    marginTop: 5,
  },
  divider: {
    height: 1,
    marginTop: 14,
  },
  projectRow: {
    alignItems: 'center',
    flexDirection: 'row',
    paddingVertical: 16,
  },
  projectIcon: {
    alignItems: 'center',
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
    fontSize: 14,
    fontWeight: '700',
  },
  projectDescription: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  disabledButton: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.78,
  },
});
