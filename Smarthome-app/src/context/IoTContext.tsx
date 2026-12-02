import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';

import {
  acknowledgeAlert,
  checkHealth,
  clearDeviceHistory,
  createSchedule,
  deleteSchedule,
  fetchAlerts,
  fetchCommandStatus,
  fetchDeviceAvailability,
  fetchDeviceHistory,
  fetchDeviceStatuses,
  fetchSchedules,
  fetchSensorSummary,
  fetchSystemConfig,
  getApiBaseUrl,
  getApiKey,
  hydrateApiBaseUrl,
  resetApiBaseUrl,
  sendDeviceCommand,
  sendSensorTelemetry,
  setApiBaseUrl,
  setApiKey,
  toggleSchedule,
  updateSystemConfig,
  type BackendCommandResponse,
  type BackendDeviceStatus,
} from '../services/api';
import type {
  BackendHealthInfo,
  ConnectionStatus,
  CreateSchedulePayload,
  DeviceAlertItem,
  DeviceAvailabilityInfo,
  DeviceHistoryLog,
  DeviceScheduleItem,
  DeviceState,
  SensorData,
  SensorSummaryData,
  SystemConfigState,
} from '../types/iot';
import { showAlert } from '../utils/dialog';

const DEFAULT_ROOM_ID = 'room1';
const LIGHT_DEVICE_ID = 'lamp1';
const FAN_DEVICE_ID = 'fan1';
const POLL_INTERVAL_MS = 4000;
const ACK_POLL_INTERVAL_MS = 350;
const ACK_MAX_WAIT_MS = 6000;

type ConnectionTestResult = {
  ok: boolean;
  health?: BackendHealthInfo;
  error?: string;
};

type IoTContextValue = {
  connectionStatus: ConnectionStatus;
  sensorData: SensorData;
  sensorSummary: SensorSummaryData | null;
  devices: DeviceState;
  availability: Record<string, DeviceAvailabilityInfo>;
  alerts: DeviceAlertItem[];
  schedules: DeviceScheduleItem[];
  systemConfig: SystemConfigState;
  historyLogs: DeviceHistoryLog[];
  targetHumidity: number;
  apiBaseUrl: string;
  apiKey: string;
  healthInfo: BackendHealthInfo | null;
  lastSyncError: string | null;
  refreshData: () => Promise<void>;
  clearHistory: () => Promise<void>;
  toggleConnectionStatus: () => void;
  setTargetHumidity: (humidity: number) => void;
  saveSystemConfig: (partial: Partial<SystemConfigState>) => Promise<SystemConfigState>;
  dismissAlert: (id: number) => Promise<void>;
  addSchedule: (payload: CreateSchedulePayload) => Promise<DeviceScheduleItem>;
  toggleScheduleEnabled: (id: number, enabled: boolean) => Promise<void>;
  removeSchedule: (id: number) => Promise<void>;
  setLightOn: (isOn: boolean) => Promise<void>;
  setFanOn: (isOn: boolean) => Promise<void>;
  setFanSpeed: (speed: 1 | 2 | 3) => Promise<void>;
  updateApiBaseUrl: (url: string, apiKey?: string) => Promise<ConnectionTestResult>;
  resetToDefaultApiUrl: () => Promise<ConnectionTestResult>;
  testConnection: () => Promise<ConnectionTestResult>;
  pushSimulatedTelemetry: () => Promise<void>;
};

const DEFAULT_CONFIG: SystemConfigState = {
  roomName: 'Phòng khách (room1)',
  targetHumidity: 55,
  autoCoolingEnabled: false,
  autoFanTempThreshold: 29,
  alertHighTempThreshold: 35,
  alertHighHumidityThreshold: 75,
};

const IoTContext = createContext<IoTContextValue | undefined>(undefined);

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function formatHistoryTimestamp(dateInput: Date | string | null | undefined) {
  const parsed =
    dateInput instanceof Date
      ? dateInput
      : dateInput
        ? new Date(dateInput)
        : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} - ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function classifyDeviceKind(
  dto: BackendDeviceStatus,
): 'LIGHT' | 'FAN' | 'TEMPERATURE' | 'HUMIDITY' | 'OTHER' {
  const type = (dto.type ?? '').toLowerCase();
  const id = (dto.deviceId ?? '').toLowerCase();

  if (type === 'light' || id.includes('lamp') || id.includes('light')) {
    return 'LIGHT';
  }
  if (type === 'fan' || id.includes('fan')) {
    return 'FAN';
  }
  if (type === 'temperature' || id.includes('temp')) {
    return 'TEMPERATURE';
  }
  if (type === 'humidity' || id.includes('hum')) {
    return 'HUMIDITY';
  }
  return 'OTHER';
}

function parseFanSpeed(
  value: number | null | undefined,
  isOn: boolean,
): 0 | 1 | 2 | 3 {
  if (!isOn) {
    return 0;
  }
  if (typeof value === 'number' && !Number.isNaN(value)) {
    const rounded = Math.round(value);
    if (rounded >= 1 && rounded <= 3) {
      return rounded as 1 | 2 | 3;
    }
  }
  return 1;
}

function mapBackendHistoryToLogs(
  entries: BackendDeviceStatus[],
): DeviceHistoryLog[] {
  const logs: DeviceHistoryLog[] = [];

  entries.forEach((entry, index) => {
    const kind = classifyDeviceKind(entry);
    if (kind !== 'LIGHT' && kind !== 'FAN') {
      return;
    }

    const isOn = (entry.status ?? '').toUpperCase() === 'ON';
    const speed = parseFanSpeed(entry.value, isOn);
    const defaultAction =
      kind === 'LIGHT'
        ? isOn
          ? 'Bật đèn'
          : 'Tắt đèn'
        : isOn
          ? entry.command?.toUpperCase() === 'SET_SPEED'
            ? `Đổi tốc độ quạt • Mức ${speed}`
            : `Bật quạt • Mức ${speed}`
          : 'Tắt quạt';

    logs.push({
      id: `${entry.deviceId}-${entry.timestamp ?? 'no-ts'}-${index}`,
      deviceId: entry.deviceId,
      roomId: entry.roomId ?? DEFAULT_ROOM_ID,
      deviceType: kind,
      deviceName: kind === 'LIGHT' ? 'Đèn' : 'Quạt',
      action: entry.message?.trim() || defaultAction,
      isOn,
      timestamp: formatHistoryTimestamp(entry.timestamp),
    });
  });

  return logs;
}

async function waitForCommandConfirmation(
  response: BackendCommandResponse,
): Promise<{
  confirmed: boolean;
  reportedStatus?: string | null;
  reportedValue?: number | null;
  timedOut?: boolean;
}> {
  if (response.deliveryState !== 'PENDING' || !response.requestId) {
    return {
      confirmed: true,
      reportedStatus: response.device?.status,
      reportedValue: response.device?.value,
    };
  }

  const deadline = Date.now() + ACK_MAX_WAIT_MS;
  while (Date.now() < deadline) {
    await sleep(ACK_POLL_INTERVAL_MS);
    try {
      const status = await fetchCommandStatus(response.requestId);
      if (status.deliveryState === 'ACKED') {
        return {
          confirmed: true,
          reportedStatus: status.reportedStatus ?? status.desiredStatus,
          reportedValue: status.reportedValue ?? status.desiredSpeed,
        };
      }
      if (status.deliveryState === 'TIMEOUT') {
        return { confirmed: false, timedOut: true };
      }
    } catch {
      // keep polling until deadline
    }
  }
  return { confirmed: false, timedOut: true };
}

export function IoTProvider({ children }: PropsWithChildren) {
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('CONNECTING');
  const connectionStatusRef = useRef<ConnectionStatus>('CONNECTING');
  const pendingCommands = useRef(new Set<'light' | 'fan'>());
  const isSyncingRef = useRef(false);
  const isAppActiveRef = useRef(true);

  const [apiBaseUrl, setApiBaseUrlState] = useState<string>(() =>
    getApiBaseUrl(),
  );
  const [apiKey, setApiKeyState] = useState<string>(() => getApiKey());
  const [healthInfo, setHealthInfo] = useState<BackendHealthInfo | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const [sensorData, setSensorData] = useState<SensorData>({
    temperature: 27.0,
    humidity: 60,
    updatedAt: new Date().toISOString(),
    hasLiveData: false,
  });
  const [sensorSummary, setSensorSummary] = useState<SensorSummaryData | null>(
    null,
  );
  const [devices, setDevices] = useState<DeviceState>({
    light: { isOn: false, isPending: false },
    fan: { isOn: false, speed: 0, isPending: false },
  });
  const [availability, setAvailability] = useState<
    Record<string, DeviceAvailabilityInfo>
  >({});
  const [alerts, setAlerts] = useState<DeviceAlertItem[]>([]);
  const [schedules, setSchedules] = useState<DeviceScheduleItem[]>([]);
  const [systemConfig, setSystemConfig] =
    useState<SystemConfigState>(DEFAULT_CONFIG);
  const [historyLogs, setHistoryLogs] = useState<DeviceHistoryLog[]>([]);

  const updateConnectionStatus = useCallback((next: ConnectionStatus) => {
    connectionStatusRef.current = next;
    setConnectionStatus(next);
  }, []);

  const applyStatusesSnapshot = useCallback(
    (statuses: Record<string, BackendDeviceStatus>) => {
      const list = Object.values(statuses);

      const tempDevice = list.find(
        (d) =>
          classifyDeviceKind(d) === 'TEMPERATURE' && typeof d.value === 'number',
      );
      const humDevice = list.find(
        (d) =>
          classifyDeviceKind(d) === 'HUMIDITY' && typeof d.value === 'number',
      );
      const lightDevice = list.find((d) => classifyDeviceKind(d) === 'LIGHT');
      const fanDevice = list.find((d) => classifyDeviceKind(d) === 'FAN');

      if (tempDevice || humDevice) {
        const latestSensorTimestamp =
          tempDevice?.timestamp ??
          humDevice?.timestamp ??
          new Date().toISOString();
        setSensorData((current) => ({
          temperature:
            typeof tempDevice?.value === 'number'
              ? Number(tempDevice.value.toFixed(1))
              : current.temperature,
          humidity:
            typeof humDevice?.value === 'number'
              ? Math.round(humDevice.value)
              : current.humidity,
          updatedAt: latestSensorTimestamp,
          hasLiveData: true,
        }));
      }

      setDevices((current) => {
        const nextLight =
          lightDevice && !pendingCommands.current.has('light')
            ? {
                ...current.light,
                isOn: (lightDevice.status ?? '').toUpperCase() === 'ON',
              }
            : current.light;

        let nextFan = current.fan;
        if (fanDevice && !pendingCommands.current.has('fan')) {
          const fanIsOn = (fanDevice.status ?? '').toUpperCase() === 'ON';
          nextFan = {
            ...current.fan,
            isOn: fanIsOn,
            speed: parseFanSpeed(fanDevice.value, fanIsOn),
          };
        }

        return {
          light: nextLight,
          fan: nextFan,
        };
      });
    },
    [],
  );

  const syncWithBackend = useCallback(
    async (options?: { force?: boolean }) => {
      if (!isAppActiveRef.current && !options?.force) {
        return;
      }
      if (isSyncingRef.current && !options?.force) {
        return;
      }
      isSyncingRef.current = true;

      try {
        const [
          healthRes,
          statuses,
          history,
          config,
          avail,
          summary,
          activeAlerts,
          scheduleList,
        ] = await Promise.all([
          checkHealth(),
          fetchDeviceStatuses(),
          // B-3 fix: query only light & fan history on SQL level so telemetry never hides device logs
          fetchDeviceHistory(100, ['light', 'fan']),
          fetchSystemConfig().catch(() => null),
          fetchDeviceAvailability().catch(() => null),
          fetchSensorSummary(24).catch(() => null),
          fetchAlerts(true, 10).catch(() => null),
          fetchSchedules().catch(() => null),
        ]);

        const nextHealth: BackendHealthInfo = {
          status: healthRes.data.status,
          services: healthRes.data.services,
          mqttConnected: Boolean(healthRes.data.mqttConnected),
          mqttBrokerUrl: healthRes.data.mqttBrokerUrl ?? 'tcp://localhost:1883',
          mqttError: healthRes.data.mqttError,
          deviceCount:
            healthRes.data.deviceCount ?? Object.keys(statuses).length,
          timestamp: healthRes.data.timestamp ?? new Date().toISOString(),
          latencyMs: healthRes.latencyMs,
        };

        setHealthInfo(nextHealth);
        setLastSyncError(null);
        updateConnectionStatus('ONLINE');
        applyStatusesSnapshot(statuses);
        setHistoryLogs(mapBackendHistoryToLogs(history));
        if (config) {
          setSystemConfig(config);
        }
        if (avail) {
          setAvailability(avail);
        }
        if (summary) {
          setSensorSummary(summary);
        }
        if (activeAlerts) {
          setAlerts(activeAlerts);
        }
        if (scheduleList) {
          setSchedules(scheduleList);
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Không thể đồng bộ dữ liệu từ backend.';
        setLastSyncError(message);
        updateConnectionStatus('OFFLINE');
      } finally {
        isSyncingRef.current = false;
      }
    },
    [applyStatusesSnapshot, updateConnectionStatus],
  );

  // Hydrate persisted API URL & API Key (F-1) + manage AppState background pause (F-7)
  useEffect(() => {
    let mounted = true;
    void hydrateApiBaseUrl().then((resolvedUrl) => {
      if (!mounted) {
        return;
      }
      setApiBaseUrlState(resolvedUrl);
      setApiKeyState(getApiKey());
      void syncWithBackend({ force: true });
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      const active = nextState === 'active';
      isAppActiveRef.current = active;
      if (active) {
        void syncWithBackend({ force: true });
      }
    });

    const intervalId = setInterval(() => {
      if (isAppActiveRef.current) {
        void syncWithBackend();
      }
    }, POLL_INTERVAL_MS);

    return () => {
      mounted = false;
      appStateSub.remove();
      clearInterval(intervalId);
    };
  }, [syncWithBackend]);

  const refreshData = useCallback(async () => {
    updateConnectionStatus(
      connectionStatusRef.current === 'OFFLINE' ? 'CONNECTING' : connectionStatusRef.current,
    );
    await syncWithBackend({ force: true });
  }, [syncWithBackend, updateConnectionStatus]);

  const testConnection = useCallback(async (): Promise<ConnectionTestResult> => {
    try {
      const { data, latencyMs } = await checkHealth();
      const info: BackendHealthInfo = {
        status: data.status,
        services: data.services,
        mqttConnected: Boolean(data.mqttConnected),
        mqttBrokerUrl: data.mqttBrokerUrl ?? 'tcp://localhost:1883',
        mqttError: data.mqttError,
        deviceCount: data.deviceCount ?? 0,
        timestamp: data.timestamp ?? new Date().toISOString(),
        latencyMs,
      };
      setHealthInfo(info);
      setLastSyncError(null);
      updateConnectionStatus('ONLINE');
      return { ok: true, health: info };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Không thể kết nối tới backend.';
      setLastSyncError(message);
      updateConnectionStatus('OFFLINE');
      return { ok: false, error: message };
    }
  }, [updateConnectionStatus]);

  const updateApiBaseUrl = useCallback(
    async (url: string, nextApiKey?: string): Promise<ConnectionTestResult> => {
      const normalized = await setApiBaseUrl(url);
      setApiBaseUrlState(normalized);
      if (nextApiKey !== undefined) {
        const savedKey = await setApiKey(nextApiKey);
        setApiKeyState(savedKey);
      }
      updateConnectionStatus('CONNECTING');
      const result = await testConnection();
      if (result.ok) {
        await syncWithBackend({ force: true });
      }
      return result;
    },
    [syncWithBackend, testConnection, updateConnectionStatus],
  );

  const resetToDefaultApiUrl = useCallback(async (): Promise<ConnectionTestResult> => {
    const normalized = await resetApiBaseUrl();
    setApiBaseUrlState(normalized);
    updateConnectionStatus('CONNECTING');
    const result = await testConnection();
    if (result.ok) {
      await syncWithBackend({ force: true });
    }
    return result;
  }, [syncWithBackend, testConnection, updateConnectionStatus]);

  // F-8: tapping badge now performs a real live reconnect / sync check
  const toggleConnectionStatus = useCallback(() => {
    updateConnectionStatus('CONNECTING');
    void syncWithBackend({ force: true });
  }, [syncWithBackend, updateConnectionStatus]);

  const saveSystemConfig = useCallback(
    async (partial: Partial<SystemConfigState>): Promise<SystemConfigState> => {
      const updated = await updateSystemConfig(partial);
      setSystemConfig(updated);
      return updated;
    },
    [],
  );

  const setTargetHumidity = useCallback(
    (humidity: number) => {
      const clamped = Math.max(30, Math.min(80, Math.round(humidity)));
      setSystemConfig((prev) => ({ ...prev, targetHumidity: clamped }));
      if (connectionStatusRef.current === 'ONLINE') {
        void updateSystemConfig({ targetHumidity: clamped })
          .then((saved) => setSystemConfig(saved))
          .catch(() => {
            // keep optimistic value if temporarily offline
          });
      }
    },
    [],
  );

  const dismissAlert = useCallback(async (id: number) => {
    setAlerts((prev) => prev.filter((item) => item.id !== id));
    try {
      await acknowledgeAlert(id);
    } catch {
      // ignore
    }
  }, []);

  const addSchedule = useCallback(
    async (payload: CreateSchedulePayload): Promise<DeviceScheduleItem> => {
      const created = await createSchedule({
        roomId: DEFAULT_ROOM_ID,
        ...payload,
      });
      setSchedules((prev) => [created, ...prev]);
      return created;
    },
    [],
  );

  const toggleScheduleEnabled = useCallback(
    async (id: number, enabled: boolean) => {
      setSchedules((prev) =>
        prev.map((item) => (item.id === id ? { ...item, enabled } : item)),
      );
      try {
        const updated = await toggleSchedule(id, enabled);
        setSchedules((prev) =>
          prev.map((item) => (item.id === id ? updated : item)),
        );
      } catch (error) {
        await syncWithBackend({ force: true });
        throw error;
      }
    },
    [syncWithBackend],
  );

  const removeSchedule = useCallback(
    async (id: number) => {
      setSchedules((prev) => prev.filter((item) => item.id !== id));
      try {
        await deleteSchedule(id);
      } catch (error) {
        await syncWithBackend({ force: true });
        throw error;
      }
    },
    [syncWithBackend],
  );

  const clearHistory = useCallback(async () => {
    if (connectionStatusRef.current !== 'ONLINE') {
      setHistoryLogs([]);
      return;
    }
    try {
      await clearDeviceHistory();
      setHistoryLogs([]);
      await syncWithBackend({ force: true });
    } catch (error) {
      showAlert(
        'Không thể xóa lịch sử',
        error instanceof Error
          ? error.message
          : 'Đã xảy ra lỗi khi xóa lịch sử trên backend.',
      );
    }
  }, [syncWithBackend]);

  const pushSimulatedTelemetry = useCallback(async () => {
    const nextTemp = Number((25 + Math.random() * 8).toFixed(1));
    const nextHum = Math.round(48 + Math.random() * 28);
    await sendSensorTelemetry({
      roomId: DEFAULT_ROOM_ID,
      temperature: nextTemp,
      humidity: nextHum,
    });
    await syncWithBackend({ force: true });
  }, [syncWithBackend]);

  const executeDeviceCommand = useCallback(
    async (device: 'light' | 'fan', requestFn: () => Promise<void>) => {
      if (pendingCommands.current.has(device)) {
        return;
      }

      if (connectionStatusRef.current !== 'ONLINE') {
        showAlert(
          'Không thể điều khiển thiết bị',
          'Mất kết nối với backend. Trạng thái thiết bị vẫn được giữ nguyên.',
        );
        return;
      }

      pendingCommands.current.add(device);
      setDevices((current) => ({
        ...current,
        [device]: { ...current[device], isPending: true },
      }));

      try {
        await requestFn();
        const history = await fetchDeviceHistory(100, ['light', 'fan']);
        setHistoryLogs(mapBackendHistoryToLogs(history));
        setSensorData((current) => ({
          ...current,
          updatedAt: new Date().toISOString(),
        }));
      } catch (error) {
        showAlert(
          'Không thể điều khiển thiết bị',
          error instanceof Error
            ? error.message
            : 'Đã xảy ra lỗi khi gửi lệnh tới backend. Vui lòng thử lại.',
        );
      } finally {
        pendingCommands.current.delete(device);
        setDevices((current) => ({
          ...current,
          [device]: { ...current[device], isPending: false },
        }));
      }
    },
    [],
  );

  const setLightOn = useCallback(
    (isOn: boolean) =>
      executeDeviceCommand('light', async () => {
        const res = await sendDeviceCommand(LIGHT_DEVICE_ID, {
          roomId: DEFAULT_ROOM_ID,
          command: isOn ? 'ON' : 'OFF',
          type: 'light',
        });
        const ack = await waitForCommandConfirmation(res);
        if (!ack.confirmed) {
          throw new Error(
            'Thiết bị đèn không phản hồi xác nhận trong 5 giây. Hãy kiểm tra nguồn và kết nối MQTT của ESP32.',
          );
        }
        const confirmedOn =
          ack.reportedStatus != null
            ? ack.reportedStatus.toUpperCase() === 'ON'
            : isOn;
        setDevices((current) => ({
          ...current,
          light: { ...current.light, isOn: confirmedOn },
        }));
      }),
    [executeDeviceCommand],
  );

  const setFanOn = useCallback(
    (isOn: boolean) =>
      executeDeviceCommand('fan', async () => {
        const targetSpeed: 0 | 1 | 2 | 3 = isOn ? devices.fan.speed || 1 : 0;
        const res = await sendDeviceCommand(FAN_DEVICE_ID, {
          roomId: DEFAULT_ROOM_ID,
          command: isOn ? 'ON' : 'OFF',
          speed: targetSpeed,
          type: 'fan',
        });
        const ack = await waitForCommandConfirmation(res);
        if (!ack.confirmed) {
          throw new Error(
            'Thiết bị quạt không phản hồi xác nhận trong 5 giây. Hãy kiểm tra nguồn và kết nối MQTT của ESP32.',
          );
        }
        const confirmedOn =
          ack.reportedStatus != null
            ? ack.reportedStatus.toUpperCase() === 'ON'
            : isOn;
        const confirmedSpeed = parseFanSpeed(
          ack.reportedValue ?? targetSpeed,
          confirmedOn,
        );
        setDevices((current) => ({
          ...current,
          fan: { ...current.fan, isOn: confirmedOn, speed: confirmedSpeed },
        }));
      }),
    [devices.fan.speed, executeDeviceCommand],
  );

  const setFanSpeed = useCallback(
    (speed: 1 | 2 | 3) =>
      executeDeviceCommand('fan', async () => {
        const wasOn = devices.fan.isOn;
        const res = await sendDeviceCommand(FAN_DEVICE_ID, {
          roomId: DEFAULT_ROOM_ID,
          command: 'SET_SPEED',
          speed,
          type: 'fan',
          message: wasOn
            ? `Đổi tốc độ quạt • Mức ${speed}`
            : `Bật quạt • Mức ${speed}`,
        });
        const ack = await waitForCommandConfirmation(res);
        if (!ack.confirmed) {
          throw new Error(
            'Thiết bị quạt không phản hồi xác nhận trong 5 giây. Hãy kiểm tra nguồn và kết nối MQTT của ESP32.',
          );
        }
        const confirmedOn =
          ack.reportedStatus != null
            ? ack.reportedStatus.toUpperCase() === 'ON'
            : true;
        const confirmedSpeed = parseFanSpeed(
          ack.reportedValue ?? speed,
          confirmedOn,
        );
        setDevices((current) => ({
          ...current,
          fan: { ...current.fan, isOn: confirmedOn, speed: confirmedSpeed },
        }));
      }),
    [devices.fan.isOn, executeDeviceCommand],
  );

  const value = useMemo(
    () => ({
      connectionStatus,
      sensorData,
      sensorSummary,
      devices,
      availability,
      alerts,
      schedules,
      systemConfig,
      historyLogs,
      targetHumidity: systemConfig.targetHumidity,
      apiBaseUrl,
      apiKey,
      healthInfo,
      lastSyncError,
      refreshData,
      clearHistory,
      toggleConnectionStatus,
      setTargetHumidity,
      saveSystemConfig,
      dismissAlert,
      addSchedule,
      toggleScheduleEnabled,
      removeSchedule,
      setLightOn,
      setFanOn,
      setFanSpeed,
      updateApiBaseUrl,
      resetToDefaultApiUrl,
      testConnection,
      pushSimulatedTelemetry,
    }),
    [
      connectionStatus,
      sensorData,
      sensorSummary,
      devices,
      availability,
      alerts,
      schedules,
      systemConfig,
      historyLogs,
      apiBaseUrl,
      apiKey,
      healthInfo,
      lastSyncError,
      refreshData,
      clearHistory,
      toggleConnectionStatus,
      setTargetHumidity,
      saveSystemConfig,
      dismissAlert,
      addSchedule,
      toggleScheduleEnabled,
      removeSchedule,
      setLightOn,
      setFanOn,
      setFanSpeed,
      updateApiBaseUrl,
      resetToDefaultApiUrl,
      testConnection,
      pushSimulatedTelemetry,
    ],
  );

  return <IoTContext.Provider value={value}>{children}</IoTContext.Provider>;
}

export function useIoT() {
  const context = useContext(IoTContext);
  if (!context) {
    throw new Error('useIoT must be used within an IoTProvider');
  }
  return context;
}
