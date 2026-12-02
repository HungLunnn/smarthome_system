import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Polygon,
  Polyline,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

import { GlassCard } from './LiquidGlass';
import { useTheme } from '../context/ThemeContext';
import type { SensorSummaryData } from '../types/iot';
import { playTapFeedback } from '../utils/sound';

type MetricTab = 'temperature' | 'humidity';

type SensorTrendChartProps = {
  summary: SensorSummaryData | null;
};

const CHART_WIDTH = 330;
const CHART_HEIGHT = 152;
const PAD_LEFT = 36;
const PAD_RIGHT = 14;
const PAD_TOP = 16;
const PAD_BOTTOM = 24;

function formatShortTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SensorTrendChart({ summary }: SensorTrendChartProps) {
  const { theme } = useTheme();
  const [metric, setMetric] = useState<MetricTab>('temperature');

  const isTemp = metric === 'temperature';
  const metricData = isTemp ? summary?.temperature : summary?.humidity;
  const unit = isTemp ? '°C' : '%';
  const lineColor = isTemp ? theme.orange : theme.cyan;
  const softAccent = isTemp ? theme.orangeSoft : theme.cyanSoft;

  const samples = [...(metricData?.samples ?? [])].reverse().slice(-16);

  const values = samples.map((s) => s.value);
  const rawMin = values.length > 0 ? Math.min(...values) : 0;
  const rawMax = values.length > 0 ? Math.max(...values) : 100;
  const padding = Math.max(1, (rawMax - rawMin) * 0.22);
  const minVal = Math.floor(rawMin - padding);
  const maxVal = Math.ceil(rawMax + padding);
  const range = Math.max(1, maxVal - minVal);

  const plotWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const baselineY = PAD_TOP + plotHeight;

  const points = samples.map((sample, idx) => {
    const x =
      samples.length === 1
        ? PAD_LEFT + plotWidth / 2
        : PAD_LEFT + (idx / (samples.length - 1)) * plotWidth;
    const y =
      PAD_TOP + plotHeight - ((sample.value - minVal) / range) * plotHeight;
    return { x, y, sample };
  });

  const polylinePoints = points
    .map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPoints =
    points.length > 1
      ? `${points[0].x.toFixed(1)},${baselineY.toFixed(1)} ${polylinePoints} ${points[points.length - 1].x.toFixed(1)},${baselineY.toFixed(1)}`
      : '';

  return (
    <GlassCard style={styles.card} strong radius={24}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: theme.text }]}>
            Biểu đồ cảm biến
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {samples.length > 0
              ? `${samples.length} mẫu gần nhất`
              : 'Chưa có dữ liệu đo'}
          </Text>
        </View>
        <View
          style={[
            styles.tabGroup,
            {
              backgroundColor: theme.trackBg,
              borderColor: theme.glassBorder,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              playTapFeedback();
              setMetric('temperature');
            }}
            style={({ pressed }) => [
              styles.tab,
              isTemp && {
                backgroundColor: theme.orangeSoft,
                borderColor: theme.orange,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: isTemp ? theme.orange : theme.textSecondary },
              ]}
            >
              Nhiệt độ
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              playTapFeedback();
              setMetric('humidity');
            }}
            style={({ pressed }) => [
              styles.tab,
              !isTemp && {
                backgroundColor: theme.cyanSoft,
                borderColor: theme.cyan,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: !isTemp ? theme.cyan : theme.textSecondary },
              ]}
            >
              Độ ẩm
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View
          style={[
            styles.statPill,
            {
              backgroundColor: theme.glassSurface,
              borderColor: theme.glassBorder,
            },
          ]}
        >
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
            Thấp nhất
          </Text>
          <Text style={[styles.statValue, { color: theme.text }]}>
            {metricData?.min != null ? `${metricData.min}${unit}` : '—'}
          </Text>
        </View>
        <View
          style={[
            styles.statPill,
            {
              backgroundColor: softAccent,
              borderColor: lineColor,
            },
          ]}
        >
          <Text style={[styles.statLabel, { color: lineColor }]}>
            Trung bình
          </Text>
          <Text style={[styles.statValue, { color: lineColor }]}>
            {metricData?.avg != null ? `${metricData.avg}${unit}` : '—'}
          </Text>
        </View>
        <View
          style={[
            styles.statPill,
            {
              backgroundColor: theme.glassSurface,
              borderColor: theme.glassBorder,
            },
          ]}
        >
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
            Cao nhất
          </Text>
          <Text style={[styles.statValue, { color: theme.text }]}>
            {metricData?.max != null ? `${metricData.max}${unit}` : '—'}
          </Text>
        </View>
      </View>

      {samples.length === 0 ? (
        <View
          style={[
            styles.emptyChart,
            { backgroundColor: theme.glassSurface, borderColor: theme.divider },
          ]}
        >
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Chưa có mẫu cảm biến. Hãy gửi dữ liệu từ ESP32 hoặc dùng nút Test API
            trong Cài đặt.
          </Text>
        </View>
      ) : (
        <View style={styles.svgContainer}>
          <Svg
            width="100%"
            height={CHART_HEIGHT}
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          >
            <Defs>
              <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={lineColor} stopOpacity="0.34" />
                <Stop offset="100%" stopColor={lineColor} stopOpacity="0.0" />
              </LinearGradient>
            </Defs>

            {[0, 0.5, 1].map((ratio) => {
              const y = PAD_TOP + plotHeight * ratio;
              return (
                <Line
                  key={`grid-${ratio}`}
                  x1={PAD_LEFT}
                  y1={y}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke={theme.divider}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              );
            })}

            {[0, 0.5, 1].map((ratio) => {
              const y = PAD_TOP + plotHeight * ratio + 3;
              const labelVal = Math.round(maxVal - range * ratio);
              return (
                <SvgText
                  key={`ylabel-${ratio}`}
                  x={PAD_LEFT - 7}
                  y={y}
                  fill={theme.textSecondary}
                  fontSize="9.5"
                  textAnchor="end"
                >
                  {labelVal}
                </SvgText>
              );
            })}

            {areaPoints ? (
              <Polygon points={areaPoints} fill="url(#areaGrad)" />
            ) : null}

            {points.length > 1 && (
              <Polyline
                points={polylinePoints}
                fill="none"
                stroke={lineColor}
                strokeWidth={2.6}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {points.map((pt, idx) => {
              const isLast = idx === points.length - 1;
              return (
                <Circle
                  key={`pt-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isLast ? 4.5 : 2.6}
                  fill={lineColor}
                  stroke={isLast ? theme.text : 'none'}
                  strokeWidth={isLast ? 1.5 : 0}
                />
              );
            })}

            {points.length > 0 && (
              <>
                <SvgText
                  x={PAD_LEFT}
                  y={CHART_HEIGHT - 6}
                  fill={theme.textSecondary}
                  fontSize="9.5"
                  textAnchor="start"
                >
                  {formatShortTime(points[0].sample.timestamp)}
                </SvgText>
                <SvgText
                  x={CHART_WIDTH - PAD_RIGHT}
                  y={CHART_HEIGHT - 6}
                  fill={theme.textSecondary}
                  fontSize="9.5"
                  textAnchor="end"
                >
                  {formatShortTime(points[points.length - 1].sample.timestamp)}
                </SvgText>
              </>
            )}
          </Svg>
        </View>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 18,
    padding: 18,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 11.5,
    marginTop: 2,
  },
  tabGroup: {
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 3,
  },
  tab: {
    borderColor: 'transparent',
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  tabText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  statPill: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  statLabel: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  statValue: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 3,
  },
  svgContainer: {
    marginTop: 12,
  },
  emptyChart: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 22,
  },
  emptyText: {
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
