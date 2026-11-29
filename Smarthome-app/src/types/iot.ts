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

export type AIChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  source?: 'openai' | 'local';
  isError?: boolean;
};
