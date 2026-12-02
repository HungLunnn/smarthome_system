import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioPlayer,
} from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassCard, LiquidBackground } from '../components/LiquidGlass';
import { useIoT } from '../context/IoTContext';
import { useTheme } from '../context/ThemeContext';
import {
  cancelAiAction,
  confirmAiAction,
  getAiTtsUrl,
  sendAiChat,
  sendAiVoiceFile,
} from '../services/api';
import type {
  AIChatMessage,
  AiPendingAction,
  AiPendingActionStatus,
} from '../types/iot';
import { playTapFeedback, playToggleFeedback } from '../utils/sound';

const CHAT_STORAGE_KEY = 'smarthome_ai_chat_history';
const MAX_PERSISTED_MESSAGES = 40;

const QUICK_PROMPTS = [
  'Bật đèn phòng',
  'Bật quạt mức 2',
  'Hẹn tắt quạt sau 30 phút',
  'Tình trạng ngôi nhà hiện tại?',
  'Gợi ý tiết kiệm điện',
];

type WebSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: WebSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type WebSpeechRecognitionEvent = {
  results: ArrayLike<{
    isFinal?: boolean;
    0?: { transcript?: string };
  }>;
};

function formatNowTime() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function createWelcomeMessage(): AIChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    text: 'Xin chào! Tôi là trợ lý AI SmartHome. Bạn có thể gõ hoặc bấm micro để hỏi trạng thái nhà, bật/tắt đèn quạt, hẹn giờ hoặc chỉnh tự động làm mát. Mọi lệnh thực thi sẽ luôn cần bạn xác nhận trước khi chạy.',
    timestamp: formatNowTime(),
    source: 'local',
  };
}

function formatSourceLabel(source?: AIChatMessage['source']): string {
  if (source === 'gemini') return 'Gemini AI';
  if (source === 'groq') return 'Groq AI';
  if (source === 'openai') return 'AI Cloud';
  return 'AI Cục bộ';
}

function getActionIcon(
  action: AiPendingAction,
): keyof typeof Ionicons.glyphMap {
  if (action.actionType === 'CREATE_SCHEDULE') return 'alarm-outline';
  if (action.actionType === 'UPDATE_CONFIG') return 'options-outline';
  const deviceId = String(action.params?.deviceId ?? '').toLowerCase();
  if (deviceId.includes('fan')) return 'sync-outline';
  return 'bulb-outline';
}

function sanitizeForSpeech(text: string): string {
  return text
    .replace(/[*_`#•·]+/g, ' ')
    .replace(/°C/gi, ' độ C')
    .replace(/%/g, ' phần trăm')
    .replace(/\blamp1\b/gi, 'đèn phòng khách')
    .replace(/\bfan1\b/gi, 'quạt gió')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function AIAssistantScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { connectionStatus, refreshData } = useIoT();
  const isOnline = connectionStatus === 'ONLINE';

  const [messages, setMessages] = useState<AIChatMessage[]>([
    createWelcomeMessage(),
  ]);
  const [hydrated, setHydrated] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(
    null,
  );

  // Voice output (TTS)
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null,
  );
  const viVoiceIdRef = useRef<string | undefined>(undefined);
  const ttsPlayerRef = useRef<AudioPlayer | null>(null);
  const webAudioRef = useRef<{ pause: () => void; src: string } | null>(null);

  // Voice input (STT)
  const [isRecording, setIsRecording] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState<string | null>(null);
  const webRecognitionRef = useRef<WebSpeechRecognition | null>(null);
  const webTranscriptRef = useRef<string>('');
  const recordingStartedAtRef = useRef<number>(0);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  // Per-action loading map
  const [busyActionIds, setBusyActionIds] = useState<Record<string, boolean>>(
    {},
  );

  const listRef = useRef<FlatList<AIChatMessage>>(null);

  // Load persisted chat history (F-9) and resolve Vietnamese TTS voice
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const voices = await Speech.getAvailableVoicesAsync();
        if (active && Array.isArray(voices) && voices.length > 0) {
          const viVoices = voices.filter((v) =>
            (v.language ?? '').toLowerCase().replace('_', '-').startsWith('vi'),
          );
          const preferred =
            viVoices.find((v) =>
              (v.identifier ?? '').toLowerCase().includes('local'),
            ) ??
            viVoices.find(
              (v) =>
                (v.language ?? '').toLowerCase().replace('_', '-') === 'vi-vn',
            ) ??
            viVoices[0];
          if (preferred?.identifier) {
            viVoiceIdRef.current = preferred.identifier;
          }
        }
      } catch {
        // ignore TTS voice discovery errors
      }
    })();
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(CHAT_STORAGE_KEY);
        if (active && raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMessages(parsed);
          }
        }
      } catch {
        // ignore storage errors
      } finally {
        if (active) setHydrated(true);
      }
    })();
    return () => {
      active = false;
      void Speech.stop();
      if (ttsPlayerRef.current) {
        try {
          ttsPlayerRef.current.pause();
          ttsPlayerRef.current.remove();
        } catch {
          // ignore
        }
        ttsPlayerRef.current = null;
      }
      if (webAudioRef.current) {
        try {
          webAudioRef.current.pause();
        } catch {
          // ignore
        }
        webAudioRef.current = null;
      }
      if (webRecognitionRef.current) {
        try {
          webRecognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Persist chat history whenever messages change
  useEffect(() => {
    if (!hydrated) return;
    const trimmed = messages.slice(-MAX_PERSISTED_MESSAGES);
    void AsyncStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(trimmed)).catch(
      () => {},
    );
  }, [hydrated, messages]);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
  }, []);

  const stopSpeaking = useCallback(() => {
    void Speech.stop();
    if (ttsPlayerRef.current) {
      try {
        ttsPlayerRef.current.pause();
        ttsPlayerRef.current.remove();
      } catch {
        // ignore
      }
      ttsPlayerRef.current = null;
    }
    if (webAudioRef.current) {
      try {
        webAudioRef.current.pause();
      } catch {
        // ignore
      }
      webAudioRef.current = null;
    }
    setSpeakingMessageId(null);
  }, []);

  const fallbackLocalSpeech = useCallback((clean: string) => {
    Speech.speak(clean, {
      language: 'vi-VN',
      ...(viVoiceIdRef.current ? { voice: viVoiceIdRef.current } : {}),
      rate: 0.98,
      pitch: 1.0,
      onDone: () => setSpeakingMessageId(null),
      onStopped: () => setSpeakingMessageId(null),
      onError: () => setSpeakingMessageId(null),
    });
  }, []);

  const speakText = useCallback(
    (text: string, messageId?: string) => {
      const clean = sanitizeForSpeech(text);
      if (!clean) return;
      stopSpeaking();
      const targetId = messageId ?? '__adhoc__';
      setSpeakingMessageId(targetId);

      // Prefer natural Vietnamese MP3 from backend (/api/ai/tts) so EVERY phone speaks Vietnamese
      // even when Android/iOS has no local Vietnamese TTS voice pack installed.
      if (isOnline) {
        const ttsUrl = getAiTtsUrl(clean);
        if (Platform.OS === 'web') {
          try {
            const WebAudioCtor = (globalThis as unknown as {
              Audio?: new (src: string) => {
                play: () => Promise<void>;
                pause: () => void;
                src: string;
                onended: (() => void) | null;
                onerror: (() => void) | null;
              };
            }).Audio;
            if (WebAudioCtor) {
              const audio = new WebAudioCtor(ttsUrl);
              webAudioRef.current = audio;
              audio.onended = () => {
                if (webAudioRef.current === audio) {
                  webAudioRef.current = null;
                  setSpeakingMessageId(null);
                }
              };
              audio.onerror = () => {
                if (webAudioRef.current === audio) {
                  webAudioRef.current = null;
                  fallbackLocalSpeech(clean);
                }
              };
              void audio.play().catch(() => {
                if (webAudioRef.current === audio) {
                  webAudioRef.current = null;
                  fallbackLocalSpeech(clean);
                }
              });
              return;
            }
          } catch {
            // fall through to local speech
          }
        } else {
          try {
            void setAudioModeAsync({
              allowsRecording: false,
              playsInSilentMode: true,
            });
            const player = createAudioPlayer({ uri: ttsUrl });
            ttsPlayerRef.current = player;
            const sub = player.addListener('playbackStatusUpdate', (status) => {
              if (status.didJustFinish) {
                sub.remove();
                if (ttsPlayerRef.current === player) {
                  ttsPlayerRef.current = null;
                  setSpeakingMessageId(null);
                }
                try {
                  player.remove();
                } catch {
                  // ignore
                }
              }
            });
            player.play();
            return;
          } catch {
            // fall through to local speech
          }
        }
      }

      fallbackLocalSpeech(clean);
    },
    [fallbackLocalSpeech, isOnline, stopSpeaking],
  );

  const toggleAutoSpeak = useCallback(() => {
    playTapFeedback();
    setAutoSpeak((prev) => {
      if (prev) {
        stopSpeaking();
      }
      return !prev;
    });
  }, [stopSpeaking]);

  const handleClearChat = useCallback(() => {
    playTapFeedback();
    stopSpeaking();
    const welcome = createWelcomeMessage();
    setMessages([welcome]);
    setLastFailedQuestion(null);
    void AsyncStorage.removeItem(CHAT_STORAGE_KEY).catch(() => {});
  }, [stopSpeaking]);

  const updateActionStatus = useCallback(
    (actionId: string, newStatus: AiPendingActionStatus) => {
      setMessages((prev) =>
        prev.map((msg) => {
          if (!msg.pendingActions?.length) return msg;
          const hasTarget = msg.pendingActions.some(
            (a) => a.actionId === actionId,
          );
          if (!hasTarget) return msg;
          return {
            ...msg,
            pendingActions: msg.pendingActions.map((a) =>
              a.actionId === actionId ? { ...a, status: newStatus } : a,
            ),
          };
        }),
      );
    },
    [],
  );

  const askAssistant = useCallback(
    async (rawQuestion: string, fromVoice = false) => {
      const question = rawQuestion.trim();
      if (!question || isSending) {
        return;
      }
      playTapFeedback();
      stopSpeaking();

      const userMessage: AIChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text: question,
        timestamp: formatNowTime(),
        isVoice: fromVoice,
      };

      setMessages((prev) => [...prev, userMessage]);
      setInputText('');
      setLastFailedQuestion(null);
      setIsSending(true);
      scrollToBottom();

      try {
        const res = await sendAiChat(question);
        const aiId = `ai-${Date.now()}`;
        const assistantMessage: AIChatMessage = {
          id: aiId,
          role: 'assistant',
          text: res.answer,
          timestamp: formatNowTime(),
          source: res.source ?? 'local',
          pendingActions: res.pendingActions ?? [],
        };
        setMessages((prev) => [...prev, assistantMessage]);
        if (autoSpeak) {
          speakText(res.answer, aiId);
        }
      } catch (error) {
        const errorText =
          error instanceof Error
            ? error.message
            : 'Không thể nhận phản hồi từ trợ lý AI. Vui lòng thử lại.';
        setLastFailedQuestion(question);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: errorText,
            timestamp: formatNowTime(),
            isError: true,
          },
        ]);
      } finally {
        setIsSending(false);
        scrollToBottom();
      }
    },
    [autoSpeak, isSending, scrollToBottom, speakText, stopSpeaking],
  );

  const handleConfirmAction = useCallback(
    async (action: AiPendingAction) => {
      if (busyActionIds[action.actionId]) return;
      playToggleFeedback(true);
      setBusyActionIds((prev) => ({ ...prev, [action.actionId]: true }));

      try {
        const res = await confirmAiAction(action.actionId);
        updateActionStatus(action.actionId, 'EXECUTED');
        const msgText =
          res.message || `Đã thực thi: ${action.summary}`;
        const feedbackId = `exec-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: feedbackId,
            role: 'assistant',
            text: msgText,
            timestamp: formatNowTime(),
            source: 'local',
          },
        ]);
        if (autoSpeak) {
          speakText(msgText, feedbackId);
        }
        void refreshData();
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Không thể thực thi lệnh. Lệnh có thể đã hết hạn.';
        if (msg.toLowerCase().includes('hết hạn')) {
          updateActionStatus(action.actionId, 'EXPIRED');
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `err-act-${Date.now()}`,
            role: 'assistant',
            text: msg,
            timestamp: formatNowTime(),
            isError: true,
          },
        ]);
      } finally {
        setBusyActionIds((prev) => {
          const next = { ...prev };
          delete next[action.actionId];
          return next;
        });
        scrollToBottom();
      }
    },
    [
      autoSpeak,
      busyActionIds,
      refreshData,
      scrollToBottom,
      speakText,
      updateActionStatus,
    ],
  );

  const handleCancelAction = useCallback(
    async (action: AiPendingAction) => {
      if (busyActionIds[action.actionId]) return;
      playToggleFeedback(false);
      setBusyActionIds((prev) => ({ ...prev, [action.actionId]: true }));

      try {
        await cancelAiAction(action.actionId);
        updateActionStatus(action.actionId, 'CANCELLED');
      } catch {
        updateActionStatus(action.actionId, 'CANCELLED');
      } finally {
        setBusyActionIds((prev) => {
          const next = { ...prev };
          delete next[action.actionId];
          return next;
        });
      }
    },
    [busyActionIds, updateActionStatus],
  );

  // Voice input handler (Web Speech API on Web, expo-audio -> /api/ai/voice on Native)
  const handleToggleVoice = useCallback(async () => {
    if (isSending) return;
    playTapFeedback();
    stopSpeaking();

    if (Platform.OS === 'web') {
      if (isRecording) {
        try {
          webRecognitionRef.current?.stop();
        } catch {
          // ignore
        }
        setIsRecording(false);
        setVoiceBanner(null);
        return;
      }

      const win = globalThis as unknown as {
        SpeechRecognition?: new () => WebSpeechRecognition;
        webkitSpeechRecognition?: new () => WebSpeechRecognition;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechRec) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-stt-${Date.now()}`,
            role: 'assistant',
            text: 'Trình duyệt hiện tại chưa hỗ trợ Web Speech API. Bạn hãy dùng Chrome/Edge hoặc nhập lệnh bằng bàn phím.',
            timestamp: formatNowTime(),
            isError: true,
          },
        ]);
        scrollToBottom();
        return;
      }

      const recognition = new SpeechRec();
      recognition.lang = 'vi-VN';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      webTranscriptRef.current = '';

      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i]?.[0]?.transcript ?? '';
        }
        webTranscriptRef.current = combined.trim();
        if (combined.trim()) {
          setVoiceBanner(`Đang nghe: "${combined.trim()}"`);
        }
      };

      recognition.onerror = (event) => {
        setIsRecording(false);
        setVoiceBanner(null);
        if (event.error && event.error !== 'no-speech' && event.error !== 'aborted') {
          setMessages((prev) => [
            ...prev,
            {
              id: `err-stt-${Date.now()}`,
              role: 'assistant',
              text: `Không thể ghi nhận giọng nói (${event.error}). Hãy kiểm tra quyền micro trình duyệt.`,
              timestamp: formatNowTime(),
              isError: true,
            },
          ]);
          scrollToBottom();
        }
      };

      recognition.onend = () => {
        setIsRecording(false);
        setVoiceBanner(null);
        const finalTranscript = webTranscriptRef.current.trim();
        webTranscriptRef.current = '';
        if (finalTranscript) {
          void askAssistant(finalTranscript, true);
        }
      };

      webRecognitionRef.current = recognition;
      setIsRecording(true);
      setVoiceBanner('Đang nghe giọng nói (Tiếng Việt)... Bấm lại để dừng');
      recognition.start();
      return;
    }

    // Native (Android / iOS) using expo-audio -> multipart FormData POST /api/ai/voice-file
    if (isRecording) {
      const elapsedMs = Date.now() - recordingStartedAtRef.current;
      setIsRecording(false);
      setVoiceBanner('Đang gửi giọng nói để nhận diện...');
      setIsSending(true);

      try {
        await recorder.stop();
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });

        if (elapsedMs < 450) {
          throw new Error(
            'Đoạn ghi âm quá ngắn. Hãy bấm Micro, nói rõ câu lệnh (1–2 giây) rồi mới bấm Dừng.',
          );
        }

        const uri = recorder.uri;
        if (!uri) {
          throw new Error('Không tìm thấy tệp ghi âm. Vui lòng thử lại.');
        }

        const res = await sendAiVoiceFile(uri, 'audio/mp4');
        const transcript = res.transcript?.trim() || '(Lệnh giọng nói)';
        const aiId = `ai-${Date.now()}`;

        setMessages((prev) => [
          ...prev,
          {
            id: `user-${Date.now()}`,
            role: 'user',
            text: transcript,
            timestamp: formatNowTime(),
            isVoice: true,
          },
          {
            id: aiId,
            role: 'assistant',
            text: res.answer,
            timestamp: formatNowTime(),
            source: res.source ?? 'gemini',
            pendingActions: res.pendingActions ?? [],
          },
        ]);

        if (autoSpeak) {
          speakText(res.answer, aiId);
        }
      } catch (error) {
        const errorText =
          error instanceof Error
            ? error.message
            : 'Không thể nhận diện giọng nói. Hãy cấu hình AI_API_KEY (Gemini) ở backend để bật nhận diện giọng nói trên điện thoại.';
        setMessages((prev) => [
          ...prev,
          {
            id: `err-voice-${Date.now()}`,
            role: 'assistant',
            text: errorText,
            timestamp: formatNowTime(),
            isError: true,
          },
        ]);
      } finally {
        setVoiceBanner(null);
        setIsSending(false);
        scrollToBottom();
      }
      return;
    }

    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-perm-${Date.now()}`,
            role: 'assistant',
            text: 'Ứng dụng chưa được cấp quyền sử dụng Micro. Vui lòng cấp quyền trong cài đặt điện thoại.',
            timestamp: formatNowTime(),
            isError: true,
          },
        ]);
        scrollToBottom();
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recordingStartedAtRef.current = Date.now();
      recorder.record();
      setIsRecording(true);
      setVoiceBanner('Đang ghi âm... Nói lệnh rồi bấm nút dừng');
    } catch (error) {
      setIsRecording(false);
      setVoiceBanner(null);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-rec-${Date.now()}`,
          role: 'assistant',
          text:
            error instanceof Error
              ? error.message
              : 'Không thể khởi động micro.',
          timestamp: formatNowTime(),
          isError: true,
        },
      ]);
      scrollToBottom();
    }
  }, [
    askAssistant,
    autoSpeak,
    isRecording,
    isSending,
    recorder,
    scrollToBottom,
    speakText,
    stopSpeaking,
  ]);

  const renderPendingActions = (actions: AiPendingAction[]) => {
    return (
      <View
        style={[
          styles.actionsContainer,
          {
            borderTopColor: theme.glassBorder,
          },
        ]}
      >
        <View style={styles.actionsHeader}>
          <Ionicons
            name="shield-checkmark-outline"
            size={14}
            color={theme.primary}
          />
          <Text style={[styles.actionsHeaderText, { color: theme.primary }]}>
            Yêu cầu xác nhận thực thi
          </Text>
        </View>

        {actions.map((action) => {
          const isPending = action.status === 'PENDING_CONFIRMATION';
          const isBusy = Boolean(busyActionIds[action.actionId]);

          return (
            <View
              key={action.actionId}
              style={[
                styles.actionCard,
                {
                  backgroundColor: theme.glassSurface,
                  borderColor: isPending
                    ? theme.primaryBorder
                    : theme.glassBorder,
                },
              ]}
            >
              <View style={styles.actionSummaryRow}>
                <View
                  style={[
                    styles.actionIconWrap,
                    {
                      backgroundColor: theme.primarySoft,
                      borderColor: theme.primaryBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={getActionIcon(action)}
                    size={15}
                    color={theme.primary}
                  />
                </View>
                <Text
                  style={[styles.actionSummaryText, { color: theme.text }]}
                >
                  {action.summary}
                </Text>
              </View>

              {isPending ? (
                <View style={styles.actionButtonsRow}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isBusy}
                    onPress={() => void handleConfirmAction(action)}
                    style={({ pressed }) => [
                      styles.confirmBtn,
                      { backgroundColor: theme.primary },
                      pressed && styles.pressed,
                      isBusy && styles.disabled,
                    ]}
                  >
                    {isBusy ? (
                      <ActivityIndicator size="small" color={theme.onPrimary} />
                    ) : (
                      <>
                        <Ionicons
                          name="checkmark-circle-outline"
                          size={15}
                          color={theme.onPrimary}
                        />
                        <Text
                          style={[
                            styles.confirmBtnText,
                            { color: theme.onPrimary },
                          ]}
                        >
                          Xác nhận
                        </Text>
                      </>
                    )}
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    disabled={isBusy}
                    onPress={() => void handleCancelAction(action)}
                    style={({ pressed }) => [
                      styles.cancelBtn,
                      {
                        backgroundColor: theme.glassSurfaceStrong,
                        borderColor: theme.glassBorder,
                      },
                      pressed && styles.pressed,
                      isBusy && styles.disabled,
                    ]}
                  >
                    <Ionicons
                      name="close-circle-outline"
                      size={15}
                      color={theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.cancelBtnText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Hủy
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View
                  style={[
                    styles.actionStatusPill,
                    action.status === 'EXECUTED'
                      ? {
                          backgroundColor: theme.successLight,
                          borderColor: theme.successBorder,
                        }
                      : action.status === 'EXPIRED'
                        ? {
                            backgroundColor: theme.amberSoft,
                            borderColor: theme.amberBorder,
                          }
                        : {
                            backgroundColor: theme.glassSurfaceStrong,
                            borderColor: theme.glassBorder,
                          },
                  ]}
                >
                  <Ionicons
                    name={
                      action.status === 'EXECUTED'
                        ? 'checkmark-circle'
                        : action.status === 'EXPIRED'
                          ? 'time-outline'
                          : 'close-circle'
                    }
                    size={13}
                    color={
                      action.status === 'EXECUTED'
                        ? theme.success
                        : action.status === 'EXPIRED'
                          ? theme.warning
                          : theme.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.actionStatusText,
                      {
                        color:
                          action.status === 'EXECUTED'
                            ? theme.success
                            : action.status === 'EXPIRED'
                              ? theme.warning
                              : theme.textSecondary,
                      },
                    ]}
                  >
                    {action.status === 'EXECUTED'
                      ? 'Đã thực thi'
                      : action.status === 'EXPIRED'
                        ? 'Đã hết hạn'
                        : 'Đã hủy'}
                  </Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
    );
  };

  const renderMessage = ({ item }: { item: AIChatMessage }) => {
    const isUser = item.role === 'user';
    const isThisSpeaking = speakingMessageId === item.id;

    return (
      <View
        style={[
          styles.messageRow,
          isUser ? styles.userRow : styles.assistantRow,
        ]}
      >
        {!isUser && (
          <View
            style={[
              styles.avatar,
              {
                backgroundColor: item.isError
                  ? theme.dangerLight
                  : theme.primarySoft,
                borderColor: item.isError
                  ? theme.dangerBorder
                  : theme.primaryBorder,
              },
            ]}
          >
            <Ionicons
              name={item.isError ? 'alert-circle-outline' : 'sparkles'}
              size={16}
              color={item.isError ? theme.danger : theme.primary}
            />
          </View>
        )}

        <View
          style={[
            styles.bubble,
            isUser
              ? {
                  backgroundColor: theme.primary,
                  borderColor: theme.primary,
                  borderBottomRightRadius: 6,
                }
              : item.isError
                ? {
                    backgroundColor: theme.dangerLight,
                    borderColor: theme.dangerBorder,
                    borderBottomLeftRadius: 6,
                  }
                : {
                    backgroundColor: theme.glassSurfaceStrong,
                    borderColor: theme.glassBorder,
                    borderBottomLeftRadius: 6,
                  },
          ]}
        >
          {isUser && item.isVoice && (
            <View style={styles.voiceTagRow}>
              <Ionicons name="mic" size={11} color={theme.onPrimary} />
              <Text style={[styles.voiceTagText, { color: theme.onPrimary }]}>
                Giọng nói
              </Text>
            </View>
          )}

          <Text
            style={[
              styles.bubbleText,
              {
                color: isUser
                  ? theme.onPrimary
                  : item.isError
                    ? theme.danger
                    : theme.text,
              },
            ]}
          >
            {item.text}
          </Text>

          {!isUser &&
            item.pendingActions &&
            item.pendingActions.length > 0 &&
            renderPendingActions(item.pendingActions)}

          <View style={styles.bubbleFooter}>
            <Text
              style={[
                styles.timestamp,
                {
                  color: isUser ? theme.onPrimary : theme.textSecondary,
                  opacity: isUser ? 0.78 : 1,
                },
              ]}
            >
              {item.timestamp}
            </Text>
            {!isUser && !item.isError && item.source && (
              <Text style={[styles.sourceTag, { color: theme.primary }]}>
                {formatSourceLabel(item.source)}
              </Text>
            )}
            {!isUser && !item.isError && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isThisSpeaking ? 'Dừng đọc' : 'Đọc câu trả lời'
                }
                onPress={() => {
                  playTapFeedback();
                  if (isThisSpeaking) {
                    stopSpeaking();
                  } else {
                    speakText(item.text, item.id);
                  }
                }}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.speakBubbleBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={
                    isThisSpeaking
                      ? 'stop-circle-outline'
                      : 'volume-medium-outline'
                  }
                  size={15}
                  color={isThisSpeaking ? theme.danger : theme.textSecondary}
                />
              </Pressable>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <LiquidBackground>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
      >
        <View style={styles.container}>
          <View style={styles.responsiveColumn}>
            <View style={styles.header}>
              <View style={styles.headerTitleWrap}>
                <Text style={[styles.eyebrow, { color: theme.primary }]}>
                  TRỢ LÝ NGỮ CẢNH IOT
                </Text>
                <Text style={[styles.title, { color: theme.text }]}>
                  Trợ lý AI
                </Text>
              </View>

              <View style={styles.headerActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    autoSpeak ? 'Tắt tự động đọc phản hồi' : 'Bật tự động đọc phản hồi'
                  }
                  onPress={toggleAutoSpeak}
                  style={({ pressed }) => [
                    styles.headerIconBtn,
                    {
                      backgroundColor: autoSpeak
                        ? theme.primarySoft
                        : theme.glassSurfaceStrong,
                      borderColor: autoSpeak
                        ? theme.primaryBorder
                        : theme.glassBorder,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name={autoSpeak ? 'volume-high-outline' : 'volume-mute-outline'}
                    size={17}
                    color={autoSpeak ? theme.primary : theme.textSecondary}
                  />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Xóa lịch sử trò chuyện"
                  onPress={handleClearChat}
                  style={({ pressed }) => [
                    styles.headerIconBtn,
                    {
                      backgroundColor: theme.glassSurfaceStrong,
                      borderColor: theme.glassBorder,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="trash-outline"
                    size={16}
                    color={theme.textSecondary}
                  />
                </Pressable>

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
                        backgroundColor: isOnline
                          ? theme.success
                          : theme.danger,
                      },
                    ]}
                  />
                  <Text
                    style={[
                      styles.statusText,
                      { color: isOnline ? theme.success : theme.danger },
                    ]}
                  >
                    {isOnline ? 'Sẵn sàng' : 'Ngoại tuyến'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <View style={styles.responsiveColumn}>
                {renderMessage({ item })}
              </View>
            )}
            contentContainerStyle={styles.listContent}
            onContentSizeChange={scrollToBottom}
            ListFooterComponent={
              isSending ? (
                <View style={styles.responsiveColumn}>
                  <GlassCard style={styles.typingCard} radius={16}>
                    <ActivityIndicator size="small" color={theme.primary} />
                    <Text
                      style={[
                        styles.typingText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Đang phân tích dữ liệu ngôi nhà...
                    </Text>
                  </GlassCard>
                </View>
              ) : lastFailedQuestion ? (
                <View style={styles.responsiveColumn}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void askAssistant(lastFailedQuestion)}
                    style={({ pressed }) => [
                      styles.retryButton,
                      {
                        backgroundColor: theme.primarySoft,
                        borderColor: theme.primaryBorder,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={15}
                      color={theme.primary}
                    />
                    <Text style={[styles.retryText, { color: theme.primary }]}>
                      Thử gửi lại câu hỏi trước
                    </Text>
                  </Pressable>
                </View>
              ) : undefined
            }
          />

          <View
            style={[
              styles.bottomComposerWrap,
              { paddingBottom: Math.max(insets.bottom, 12) + 78 },
            ]}
          >
            <View style={styles.responsiveColumn}>
              {voiceBanner && (
                <View
                  style={[
                    styles.voiceBanner,
                    {
                      backgroundColor: isRecording
                        ? theme.dangerLight
                        : theme.primarySoft,
                      borderColor: isRecording
                        ? theme.dangerBorder
                        : theme.primaryBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={isRecording ? 'radio-button-on' : 'mic-outline'}
                    size={14}
                    color={isRecording ? theme.danger : theme.primary}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.voiceBannerText,
                      { color: isRecording ? theme.danger : theme.primary },
                    ]}
                  >
                    {voiceBanner}
                  </Text>
                </View>
              )}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.promptRow}
              >
                {QUICK_PROMPTS.map((prompt) => (
                  <Pressable
                    key={prompt}
                    disabled={isSending || isRecording}
                    onPress={() => void askAssistant(prompt)}
                    style={({ pressed }) => [
                      styles.promptChip,
                      {
                        backgroundColor: theme.glassSurfaceStrong,
                        borderColor: theme.glassBorder,
                      },
                      pressed && styles.pressed,
                      (isSending || isRecording) && styles.disabled,
                    ]}
                  >
                    <Text
                      style={[styles.promptChipText, { color: theme.text }]}
                    >
                      {prompt}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <GlassCard style={styles.composerCard} strong radius={22}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isRecording ? 'Dừng ghi âm' : 'Nói lệnh bằng giọng nói'
                  }
                  disabled={isSending}
                  onPress={() => void handleToggleVoice()}
                  style={({ pressed }) => [
                    styles.micButton,
                    {
                      backgroundColor: isRecording
                        ? theme.danger
                        : theme.primarySoft,
                      borderColor: isRecording
                        ? theme.danger
                        : theme.primaryBorder,
                    },
                    isSending && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name={isRecording ? 'stop' : 'mic'}
                    size={18}
                    color={isRecording ? theme.onPrimary : theme.primary}
                  />
                </Pressable>

                <TextInput
                  value={inputText}
                  onChangeText={setInputText}
                  placeholder={
                    isRecording
                      ? 'Đang lắng nghe giọng nói...'
                      : 'Hỏi hoặc ra lệnh: bật đèn, quạt mức 2...'
                  }
                  placeholderTextColor={theme.muted}
                  editable={!isSending && !isRecording}
                  returnKeyType="send"
                  onSubmitEditing={() => void askAssistant(inputText)}
                  style={[styles.input, { color: theme.text }]}
                />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Gửi câu hỏi cho trợ lý AI"
                  disabled={isSending || isRecording || !inputText.trim()}
                  onPress={() => void askAssistant(inputText)}
                  style={({ pressed }) => [
                    styles.sendButton,
                    { backgroundColor: theme.primary },
                    (isSending || isRecording || !inputText.trim()) &&
                      styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="send" size={17} color={theme.onPrimary} />
                </Pressable>
              </GlassCard>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </LiquidBackground>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  responsiveColumn: {
    alignSelf: 'center',
    maxWidth: 720,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  headerTitleWrap: {
    flexShrink: 1,
  },
  headerActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  headerIconBtn: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 2,
  },
  statusBadge: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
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
  listContent: {
    gap: 12,
    paddingBottom: 16,
    paddingTop: 4,
  },
  messageRow: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 8,
  },
  userRow: {
    justifyContent: 'flex-end',
  },
  assistantRow: {
    justifyContent: 'flex-start',
  },
  avatar: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  bubble: {
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: '84%',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  voiceTagRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    marginBottom: 4,
    opacity: 0.85,
  },
  voiceTagText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  bubbleText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  bubbleFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'flex-end',
    marginTop: 6,
  },
  timestamp: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  sourceTag: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  speakBubbleBtn: {
    padding: 2,
  },
  actionsContainer: {
    borderTopWidth: 1,
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
  },
  actionsHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  actionsHeaderText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  actionCard: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 10,
  },
  actionSummaryRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  actionIconWrap: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  actionSummaryText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  confirmBtn: {
    alignItems: 'center',
    borderRadius: 11,
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  confirmBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  cancelBtn: {
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  cancelBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  actionStatusPill: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  actionStatusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  typingCard: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: 10,
    marginLeft: 40,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  typingText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  retryButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    marginLeft: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bottomComposerWrap: {
    paddingTop: 6,
  },
  voiceBanner: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  voiceBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  promptRow: {
    gap: 8,
    paddingBottom: 10,
  },
  promptChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  promptChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  composerCard: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  micButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  input: {
    flex: 1,
    fontSize: 13.5,
    minHeight: 40,
    paddingHorizontal: 6,
  },
  sendButton: {
    alignItems: 'center',
    borderRadius: 14,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.45,
  },
});
