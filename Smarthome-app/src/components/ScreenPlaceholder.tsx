import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../constants/theme';

type ScreenPlaceholderProps = {
  title: string;
  task: string;
};

export default function ScreenPlaceholder({
  title,
  task,
}: ScreenPlaceholderProps) {
  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <Text style={styles.eyebrow}>SMART HOME</Text>
      <Text style={styles.title}>{title}</Text>

      <View style={styles.card}>
        <View style={styles.indicator} />
        <Text style={styles.cardTitle}>Màn hình đang được phát triển</Text>
        <Text style={styles.task}>{task}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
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
    marginBottom: 18,
  },
  card: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 0,
    paddingHorizontal: 24,
    paddingVertical: 36,
  },
  indicator: {
    backgroundColor: COLORS.accent,
    borderRadius: 4,
    height: 8,
    marginBottom: 18,
    width: 40,
  },
  cardTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  task: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
    textAlign: 'center',
  },
});
