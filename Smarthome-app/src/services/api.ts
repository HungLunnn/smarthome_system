import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import type {
  AiPendingAction,
  CreateSchedulePayload,
  DeviceAlertItem,
  DeviceAvailabilityInfo,
  DeviceScheduleItem,
  SensorSummaryData,
  SystemConfigState,
} from '../types/iot';

export type BackendDeviceStatus = {
  deviceId: string;
  roomId: string | null;
  type: string | null;
  status: string | null;
  command: string | null;
  value: number | null;
  unit: string | null;
  level: string | null;
  message: string | null;
  timestamp: string | null;
};

export type BackendHealthResponse = {
  status: string;
  services: string;
  mqttConnected?: boolean;
  mqttBrokerUrl?: string;
  mqttError?: string;
  deviceCount?: number;
  timestamp?: string;
};

export type BackendCommandRequest = {
  roomId?: string;
  command: 'ON' | 'OFF' | 'SET_SPEED';
  speed?: 0 | 1 | 2 | 3;
  type?: 'light' | 'fan';
  message?: string;
  requestId?: string;
};

export type CommandDeliveryState =
  | 'PENDING'
  | 'ACKED'
  | 'TIMEOUT'
  | 'LOCAL_APPLIED'
  | 'DUPLICATE_IGNORED';

export type BackendCommandResponse = {
  status: string;
  requestId?: string;
  deliveryState?: CommandDeliveryState;
  deviceId: string;
  roomId: string;
  type?: string;
  command: string;
  speed?: number | null;
  desiredStatus?: string;
  topic: string;
  mqttDelivered?: boolean;
  deduplicated?: boolean;
  warning?: string;
  device?: BackendDeviceStatus;
};

export type BackendCommandStatusResponse = {
  requestId: string;
  deviceId: string;
  roomId: string;
  type?: string;
  command: string;
  desiredSpeed?: number | null;
  desiredStatus: string;
  reportedStatus?: string | null;
  reportedValue?: number | null;
  deliveryState: CommandDeliveryState;
  mqttDelivered: boolean;
  sentAt: string;
  ackAt?: string | null;
  message?: string | null;
};

export type BackendAiChatResponse = {
  transcript?: string;
  answer: string;
  source?: 'openai' | 'gemini' | 'groq' | 'local';
  fallbackReason?: string | null;
  pendingActions?: AiPendingAction[];
  requiresConfirmation?: boolean;
  timestamp?: string;
};

export type BackendAiActionResult = {
  status: string;
  actionId: string;
  actionType?: string;
  summary?: string;
  message?: string;
  result?: Record<string, unknown>;
  timestamp?: string;
};

export type BackendTelemetryRequest = {
  roomId?: string;
  temperature?: number;
  humidity?: number;
  deviceId?: string;
  type?: string;
  value?: number;
  unit?: string;
};

export type BackendTelemetryResponse = {
  status: string;
  recorded: BackendDeviceStatus[];
  devices: Record<string, BackendDeviceStatus>;
};

export type BackendSystemConfig = SystemConfigState;

export class ApiError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
  }
}

const STORAGE_KEY = 'smarthome_api_base_url';
const STORAGE_API_KEY = 'smarthome_api_key';

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return getEnvDefaultBaseUrl();
  }
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

export function getEnvDefaultBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:8090';
  }
  return 'http://localhost:8090';
}

function getEnvDefaultApiKey(): string {
  return process.env.EXPO_PUBLIC_API_KEY?.trim() ?? '';
}

let currentApiBaseUrl = getEnvDefaultBaseUrl();
let currentApiKey = getEnvDefaultApiKey();

function getOptionalApiKey(): string | undefined {
  const key = currentApiKey.trim();
  return key || undefined;
}

export async function hydrateApiBaseUrl(): Promise<string> {
  try {
    const [storedUrl, storedKey] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEY),
      AsyncStorage.getItem(STORAGE_API_KEY),
    ]);
    if (storedUrl && storedUrl.trim()) {
      currentApiBaseUrl = normalizeBaseUrl(storedUrl);
    }
    if (storedKey !== null) {
      currentApiKey = storedKey.trim();
    }
  } catch {
    // ignore storage read errors
  }
  return currentApiBaseUrl;
}

export function getApiKey(): string {
  return currentApiKey;
}

export async function setApiKey(apiKey: string): Promise<string> {
  currentApiKey = apiKey.trim();
  try {
    if (currentApiKey) {
      await AsyncStorage.setItem(STORAGE_API_KEY, currentApiKey);
    } else {
      await AsyncStorage.removeItem(STORAGE_API_KEY);
    }
  } catch {
    // ignore storage write errors
  }
  return currentApiKey;
}

export function getApiBaseUrl(): string {
  return currentApiBaseUrl;
}

export async function setApiBaseUrl(url: string): Promise<string> {
  currentApiBaseUrl = normalizeBaseUrl(url);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, currentApiBaseUrl);
  } catch {
    // ignore storage write errors
  }
  return currentApiBaseUrl;
}

export async function resetApiBaseUrl(): Promise<string> {
  currentApiBaseUrl = getEnvDefaultBaseUrl();
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage delete errors
  }
  return currentApiBaseUrl;
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${currentApiBaseUrl}${path}`;
  const apiKey = getOptionalApiKey();

  try {
    const response = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(apiKey ? { 'X-API-Key': apiKey } : {}),
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    if (!response.ok) {
      const serverMessage =
        typeof parsed === 'object' &&
        parsed !== null &&
        'message' in parsed &&
        typeof (parsed as { message?: unknown }).message === 'string'
          ? (parsed as { message: string }).message
          : `Backend trả về lỗi HTTP ${response.status}`;
      throw new ApiError(serverMessage, response.status);
    }

    return parsed as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError(
        `Quá thời gian phản hồi từ backend (${currentApiBaseUrl}). Hãy kiểm tra server đang chạy.`,
      );
    }
    throw new ApiError(
      `Không thể kết nối tới backend (${currentApiBaseUrl}). Hãy kiểm tra mạng và địa chỉ server.`,
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function checkHealth(): Promise<{
  data: BackendHealthResponse;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  const data = await requestJson<BackendHealthResponse>(
    '/api/health',
    { method: 'GET' },
    5000,
  );
  return {
    data,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}

export function fetchDeviceStatuses(): Promise<
  Record<string, BackendDeviceStatus>
> {
  return requestJson<Record<string, BackendDeviceStatus>>(
    '/api/devices/status',
    { method: 'GET' },
    6000,
  );
}

export function fetchDeviceAvailability(): Promise<
  Record<string, DeviceAvailabilityInfo>
> {
  return requestJson<Record<string, DeviceAvailabilityInfo>>(
    '/api/devices/availability',
    { method: 'GET' },
    6000,
  );
}

export function fetchSensorSummary(limit = 24): Promise<SensorSummaryData> {
  return requestJson<SensorSummaryData>(
    `/api/devices/sensors/summary?limit=${encodeURIComponent(String(limit))}`,
    { method: 'GET' },
    6000,
  );
}

export function sendDeviceCommand(
  deviceId: string,
  payload: BackendCommandRequest,
): Promise<BackendCommandResponse> {
  const idempotencyKey =
    payload.requestId ??
    `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return requestJson<BackendCommandResponse>(
    `/api/devices/${encodeURIComponent(deviceId)}/command`,
    {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ ...payload, requestId: idempotencyKey }),
    },
    8000,
  );
}

export function fetchCommandStatus(
  requestId: string,
): Promise<BackendCommandStatusResponse> {
  return requestJson<BackendCommandStatusResponse>(
    `/api/commands/${encodeURIComponent(requestId)}`,
    { method: 'GET' },
    5000,
  );
}

export function fetchDeviceHistory(
  limit = 100,
  types?: string[],
): Promise<BackendDeviceStatus[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (types && types.length > 0) {
    params.set('types', types.join(','));
  }
  return requestJson<BackendDeviceStatus[]>(
    `/api/devices/history?${params.toString()}`,
    { method: 'GET' },
    6000,
  );
}

export function clearDeviceHistory(): Promise<{
  status: string;
  timestamp: string;
}> {
  return requestJson<{ status: string; timestamp: string }>(
    '/api/devices/history',
    { method: 'DELETE' },
    6000,
  );
}

export function sendAiChat(question: string): Promise<BackendAiChatResponse> {
  return requestJson<BackendAiChatResponse>(
    '/api/ai/chat',
    {
      method: 'POST',
      body: JSON.stringify({ question }),
    },
    25000,
  );
}

export function sendAiVoice(
  audioBase64: string,
  mimeType = 'audio/mp4',
): Promise<BackendAiChatResponse> {
  return requestJson<BackendAiChatResponse>(
    '/api/ai/voice',
    {
      method: 'POST',
      body: JSON.stringify({ audioBase64, mimeType }),
    },
    35000,
  );
}

export async function sendAiVoiceFile(
  fileUri: string,
  mimeType = 'audio/mp4',
): Promise<BackendAiChatResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);
  const url = `${currentApiBaseUrl}/api/ai/voice-file`;
  const apiKey = getOptionalApiKey();

  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: 'voice.m4a',
    type: mimeType,
  } as unknown as Blob);
  formData.append('mimeType', mimeType);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        ...(apiKey ? { 'X-API-Key': apiKey } : {}),
      },
      body: formData,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    if (!response.ok) {
      const serverMessage =
        typeof parsed === 'object' &&
        parsed !== null &&
        'message' in parsed &&
        typeof (parsed as { message?: unknown }).message === 'string'
          ? (parsed as { message: string }).message
          : `Backend trả về lỗi HTTP ${response.status}`;
      throw new ApiError(serverMessage, response.status);
    }

    return parsed as BackendAiChatResponse;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError(
        `Quá thời gian nhận diện giọng nói từ backend (${currentApiBaseUrl}).`,
      );
    }
    throw new ApiError(
      `Không thể gửi ghi âm tới backend (${currentApiBaseUrl}). Hãy kiểm tra kết nối mạng.`,
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export function getAiTtsUrl(text: string): string {
  const params = new URLSearchParams({ text });
  const apiKey = getOptionalApiKey();
  if (apiKey) {
    params.set('apiKey', apiKey);
  }
  return `${currentApiBaseUrl}/api/ai/tts?${params.toString()}`;
}

export function confirmAiAction(actionId: string): Promise<BackendAiActionResult> {
  return requestJson<BackendAiActionResult>(
    `/api/ai/actions/${encodeURIComponent(actionId)}/confirm`,
    { method: 'POST' },
    10000,
  );
}

export function cancelAiAction(actionId: string): Promise<BackendAiActionResult> {
  return requestJson<BackendAiActionResult>(
    `/api/ai/actions/${encodeURIComponent(actionId)}/cancel`,
    { method: 'POST' },
    8000,
  );
}

export function sendSensorTelemetry(
  payload: BackendTelemetryRequest,
): Promise<BackendTelemetryResponse> {
  return requestJson<BackendTelemetryResponse>(
    '/api/devices/telemetry',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    6000,
  );
}

export function fetchSystemConfig(): Promise<BackendSystemConfig> {
  return requestJson<BackendSystemConfig>(
    '/api/config',
    { method: 'GET' },
    6000,
  );
}

export function updateSystemConfig(
  payload: Partial<BackendSystemConfig>,
): Promise<BackendSystemConfig> {
  return requestJson<BackendSystemConfig>(
    '/api/config',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    6000,
  );
}

export function fetchAlerts(
  unreadOnly = false,
  limit = 20,
): Promise<DeviceAlertItem[]> {
  return requestJson<DeviceAlertItem[]>(
    `/api/alerts?unreadOnly=${String(unreadOnly)}&limit=${encodeURIComponent(String(limit))}`,
    { method: 'GET' },
    6000,
  );
}

export function acknowledgeAlert(id: number): Promise<DeviceAlertItem> {
  return requestJson<DeviceAlertItem>(
    `/api/alerts/${encodeURIComponent(String(id))}/ack`,
    { method: 'POST' },
    5000,
  );
}

export function fetchSchedules(): Promise<DeviceScheduleItem[]> {
  return requestJson<DeviceScheduleItem[]>(
    '/api/schedules',
    { method: 'GET' },
    6000,
  );
}

export function createSchedule(
  payload: CreateSchedulePayload,
): Promise<DeviceScheduleItem> {
  return requestJson<DeviceScheduleItem>(
    '/api/schedules',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    6000,
  );
}

export function toggleSchedule(
  id: number,
  enabled: boolean,
): Promise<DeviceScheduleItem> {
  return requestJson<DeviceScheduleItem>(
    `/api/schedules/${encodeURIComponent(String(id))}/toggle`,
    {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    },
    6000,
  );
}

export function deleteSchedule(
  id: number,
): Promise<{ status: string; id: number; timestamp: string }> {
  return requestJson<{ status: string; id: number; timestamp: string }>(
    `/api/schedules/${encodeURIComponent(String(id))}`,
    { method: 'DELETE' },
    6000,
  );
}
