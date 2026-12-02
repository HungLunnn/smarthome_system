export type ConnectionStatus = 'ONLINE' | 'OFFLINE' | 'CONNECTING';

export type SensorData = {
  temperature: number;
  humidity: number;
  updatedAt: string;
  hasLiveData: boolean;
};

export type DeviceState = {
  light: {
    isOn: boolean;
    isPending: boolean;
  };
  fan: {
    isOn: boolean;
    speed: 0 | 1 | 2 | 3;
    isPending: boolean;
  };
};

export type DeviceHistoryLog = {
  id: string;
  deviceId: string;
  roomId: string;
  deviceType: 'LIGHT' | 'FAN';
  deviceName: 'Đèn' | 'Quạt';
  action: string;
  isOn: boolean;
  timestamp: string;
};

export type BackendHealthInfo = {
  status: string;
  services: string;
  mqttConnected: boolean;
  mqttBrokerUrl: string;
  mqttError?: string;
  deviceCount: number;
  timestamp: string;
  latencyMs: number;
};

export type DeviceAvailabilityInfo = {
  deviceId: string;
  roomId: string;
  state: 'ONLINE' | 'OFFLINE';
  lastSeenAt: string;
  message?: string;
};

export type SensorSample = {
  deviceId: string;
  value: number;
  timestamp: string;
};

export type SensorMetricSummary = {
  count: number;
  min: number | null;
  max: number | null;
  avg: number | null;
  samples: SensorSample[];
};

export type SensorSummaryData = {
  temperature: SensorMetricSummary;
  humidity: SensorMetricSummary;
  generatedAt: string;
};

export type SystemConfigState = {
  roomName: string;
  targetHumidity: number;
  autoCoolingEnabled: boolean;
  autoFanTempThreshold: number;
  alertHighTempThreshold: number;
  alertHighHumidityThreshold: number;
  updatedAt?: string;
};

export type DeviceAlertItem = {
  id: number;
  deviceId: string;
  roomId: string;
  category: string;
  level: string;
  message: string;
  triggerValue?: number | null;
  acknowledged: boolean;
  createdAt: string;
};

export type AiPendingActionStatus =
  | 'PENDING_CONFIRMATION'
  | 'EXECUTED'
  | 'CANCELLED'
  | 'EXPIRED';

export type AiPendingAction = {
  actionId: string;
  actionType: 'DEVICE_COMMAND' | 'CREATE_SCHEDULE' | 'UPDATE_CONFIG' | string;
  summary: string;
  params?: Record<string, unknown>;
  status: AiPendingActionStatus;
  createdAt?: string;
  expiresAt?: string;
};

export type AIChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  source?: 'openai' | 'gemini' | 'groq' | 'local';
  isError?: boolean;
  isVoice?: boolean;
  pendingActions?: AiPendingAction[];
};

export type DeviceScheduleItem = {
  id: number;
  name: string;
  deviceId: string;
  roomId: string;
  type: 'light' | 'fan' | string;
  command: 'ON' | 'OFF' | 'SET_SPEED' | string;
  speed?: number | null;
  scheduleType: 'DAILY' | 'ONCE';
  timeOfDay?: string | null;
  daysOfWeek?: string | null;
  executeAt?: string | null;
  enabled: boolean;
  timezone?: string;
  lastExecutedAt?: string | null;
  lastExecutionStatus?: string | null;
  createdAt?: string | null;
};

export type CreateSchedulePayload = {
  name?: string;
  deviceId: 'lamp1' | 'fan1' | string;
  roomId?: string;
  type?: 'light' | 'fan';
  command: 'ON' | 'OFF' | 'SET_SPEED';
  speed?: 0 | 1 | 2 | 3;
  scheduleType: 'DAILY' | 'ONCE';
  timeOfDay?: string;
  daysOfWeek?: string;
  delayMinutes?: number;
  executeAt?: string;
};
