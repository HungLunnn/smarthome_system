import { Ionicons } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';

import { COLORS } from '../constants/theme';
import { useIoT } from '../context/IoTContext';
import { sendAiChat } from '../services/api';
import type { AIChatMessage } from '../types/iot';

const QUICK_PROMPTS = [
  'Tình trạng ngôi nhà hiện tại thế nào?',
  'Nhiệt độ và độ ẩm có lý tưởng không?',
  'Đèn và quạt đang bật hay tắt?',
  'Gợi ý tiết kiệm điện cho nhà tôi',
];

function formatNowTime() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export default function AIAssistantScreen() {
  const { connectionStatus } = useIoT();
  const isOnline = connectionStatus === 'ONLINE';

  const [messages, setMessages] = useState<AIChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Xin chào! Tôi là trợ lý AI SmartHome. Hãy hỏi tôi về nhiệt độ, độ ẩm, trạng thái đèn/quạt hoặc gợi ý tiết kiệm điện dựa trên dữ liệu thực tế từ ngôi nhà của bạn.',
      timestamp: formatNowTime(),
      source: 'local',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(
    null,
  );
  const listRef = useRef<FlatList<AIChatMessage>>(null);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
  }, []);

  const askAssistant = useCallback(
    async (rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question || isSending) {
        return;
      }

      const userMessage: AIChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text: question,
        timestamp: formatNowTime(),
      };

      setMessages((prev) => [...prev, userMessage]);
      setInputText('');
      setLastFailedQuestion(null);
      setIsSending(true);
      scrollToBottom();

      try {
        const res = await sendAiChat(question);
        const assistantMessage: AIChatMessage = {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          timestamp: formatNowTime(),
          source: res.source ?? 'local',
        };
        setMessages((prev) => [...prev, assistantMessage]);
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
    [isSending, scrollToBottom],
  );

  const renderMessage = ({ item }: { item: AIChatMessage }) => {
    const isUser = item.role === 'user';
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
              item.isError ? styles.errorAvatar : styles.aiAvatar,
            ]}
          >
            <Ionicons
              name={item.isError ? 'alert-circle-outline' : 'sparkles'}
              size={16}
              color={item.isError ? COLORS.danger : COLORS.primary}
            />
          </View>
        )}

        <View
          style={[
            styles.bubble,
            isUser
              ? styles.userBubble
              : item.isError
                ? styles.errorBubble
                : styles.assistantBubble,
          ]}
        >
          <Text
            style={[
              styles.messageText,
              isUser
                ? styles.userText
                : item.isError
                  ? styles.errorText
                  : styles.assistantText,
            ]}
          >
            {item.text}
          </Text>
          <View style={styles.metaRow}>
            <Text
              style={[
                styles.timestamp,
                isUser ? styles.userTimestamp : styles.assistantTimestamp,
              ]}
            >
              {item.timestamp}
            </Text>
            {!isUser && !item.isError && item.source && (
              <Text style={styles.sourceTag}>
                {item.source === 'openai' ? 'AI Cloud' : 'Ngữ cảnh thiết bị'}
              </Text>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={[]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <View style={styles.headerContainer}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.eyebrow}>SMART HOME</Text>
              <Text style={styles.title}>Trợ lý AI</Text>
            </View>
            <View
              style={[
                styles.statusPill,
                isOnline ? styles.onlinePill : styles.offlinePill,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: isOnline ? COLORS.success : COLORS.danger,
                  },
                ]}
              />
              <Text
                style={[
                  styles.statusLabel,
                  { color: isOnline ? COLORS.success : COLORS.danger },
                ]}
              >
                {isOnline ? 'Sẵn sàng' : 'Ngoại tuyến'}
              </Text>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.promptsRow}
          >
            {QUICK_PROMPTS.map((prompt) => (
              <Pressable
                key={prompt}
                accessibilityRole="button"
                disabled={isSending}
                onPress={() => void askAssistant(prompt)}
                style={({ pressed }) => [
                  styles.promptChip,
                  pressed && styles.pressed,
                  isSending && styles.disabledChip,
                ]}
              >
                <Ionicons
                  name="flash-outline"
                  size={13}
                  color={COLORS.primary}
                />
                <Text style={styles.promptChipText}>{prompt}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={styles.messagesList}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={scrollToBottom}
          ListFooterComponent={
            isSending ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.loadingText}>
                  Đang phân tích dữ liệu ngôi nhà...
                </Text>
              </View>
            ) : lastFailedQuestion ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void askAssistant(lastFailedQuestion)}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="refresh-outline"
                  size={16}
                  color={COLORS.primary}
                />
                <Text style={styles.retryText}>Thử gửi lại câu hỏi trước</Text>
              </Pressable>
            ) : undefined
          }
        />

        <View style={styles.inputBar}>
          <TextInput
            value={inputText}
            onChangeText={setInputText}
            placeholder="Hỏi về nhiệt độ, độ ẩm, đèn, quạt..."
            placeholderTextColor={COLORS.muted}
            editable={!isSending}
            returnKeyType="send"
            onSubmitEditing={() => void askAssistant(inputText)}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gửi câu hỏi cho trợ lý AI"
            disabled={isSending || !inputText.trim()}
            onPress={() => void askAssistant(inputText)}
            style={({ pressed }) => [
              styles.sendButton,
              (isSending || !inputText.trim()) && styles.sendButtonDisabled,
              pressed && styles.pressed,
            ]}
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={18} color="#FFFFFF" />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  headerContainer: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
  },
  onlinePill: {
    backgroundColor: COLORS.successLight,
  },
  offlinePill: {
    backgroundColor: COLORS.dangerLight,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  promptsRow: {
    gap: 8,
    paddingTop: 14,
    paddingBottom: 6,
  },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  promptChipText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  disabledChip: {
    opacity: 0.5,
  },
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
    flexGrow: 1,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  userRow: {
    justifyContent: 'flex-end',
  },
  assistantRow: {
    justifyContent: 'flex-start',
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiAvatar: {
    backgroundColor: '#DBEAFE',
  },
  errorAvatar: {
    backgroundColor: COLORS.dangerLight,
  },
  bubble: {
    maxWidth: '80%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  userBubble: {
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  errorBubble: {
    backgroundColor: COLORS.dangerLight,
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 21,
  },
  userText: {
    color: '#FFFFFF',
  },
  assistantText: {
    color: COLORS.text,
  },
  errorText: {
    color: COLORS.danger,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
  },
  timestamp: {
    fontSize: 10,
  },
  userTimestamp: {
    color: '#DBEAFE',
  },
  assistantTimestamp: {
    color: COLORS.textSecondary,
  },
  sourceTag: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.primary,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginLeft: 38,
  },
  retryText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 22,
    color: COLORS.text,
    fontSize: 14,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: COLORS.muted,
  },
  pressed: {
    opacity: 0.78,
  },
});
