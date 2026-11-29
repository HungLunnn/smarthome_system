import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { COLORS } from '../constants/theme';
import type { SensorSummaryData } from '../types/iot';

type MetricTab = 'temperature' | 'humidity';

type SensorTrendChartProps = {
  summary: SensorSummaryData | null;
};

const CHART_WIDTH = 310;
const CHART_HEIGHT = 135;
const PAD_LEFT = 34;
const PAD_RIGHT = 12;
const PAD_TOP = 14;
const PAD_BOTTOM = 22;

function formatShortTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SensorTrendChart({ summary }: SensorTrendChartProps) {
  const [metric, setMetric] = useState<MetricTab>('temperature');

  const isTemp = metric === 'temperature';
  const metricData = isTemp ? summary?.temperature : summary?.humidity;
  const unit = isTemp ? '°C' : '%';
  const lineColor = isTemp ? '#EA580C' : '#0284C7';

  // Backend returns newest-first; reverse for chronological left-to-right plot
  const samples = [...(metricData?.samples ?? [])].reverse().slice(-16);

  const values = samples.map((s) => s.value);
  const rawMin = values.length > 0 ? Math.min(...values) : 0;
  const rawMax = values.length > 0 ? Math.max(...values) : 100;
  const padding = Math.max(1, (rawMax - rawMin) * 0.2);
  const minVal = Math.floor(rawMin - padding);
  const maxVal = Math.ceil(rawMax + padding);
  const range = Math.max(1, maxVal - minVal);

  const plotWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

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

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Biểu đồ cảm biến</Text>
        <View style={styles.tabGroup}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setMetric('temperature')}
            style={[styles.tab, isTemp && styles.activeTab]}
          >
            <Text style={[styles.tabText, isTemp && styles.activeTabText]}>
              Nhiệt độ
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setMetric('humidity')}
            style={[styles.tab, !isTemp && styles.activeTab]}
          >
            <Text style={[styles.tabText, !isTemp && styles.activeTabText]}>
              Độ ẩm
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statPill}>
          <Text style={styles.statLabel}>Thấp nhất</Text>
          <Text style={styles.statValue}>
            {metricData?.min != null ? `${metricData.min}${unit}` : '—'}
          </Text>
        </View>
        <View style={styles.statPill}>
          <Text style={styles.statLabel}>Trung bình</Text>
          <Text style={[styles.statValue, { color: lineColor }]}>
            {metricData?.avg != null ? `${metricData.avg}${unit}` : '—'}
          </Text>
        </View>
        <View style={styles.statPill}>
          <Text style={styles.statLabel}>Cao nhất</Text>
          <Text style={styles.statValue}>
            {metricData?.max != null ? `${metricData.max}${unit}` : '—'}
          </Text>
        </View>
      </View>

      {samples.length === 0 ? (
        <View style={styles.emptyChart}>
          <Text style={styles.emptyText}>
            Chưa có mẫu cảm biến. Hãy gửi dữ liệu từ ESP32 hoặc nút Test API trong Cài đặt.
          </Text>
        </View>
      ) : (
        <View style={styles.svgContainer}>
          <Svg width="100%" height={CHART_HEIGHT} viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}>
            {[0, 0.5, 1].map((ratio) => {
              const y = PAD_TOP + plotHeight * ratio;
              const labelVal = Math.round(maxVal - range * ratio);
              return (
                <Line
                  key={`grid-${ratio}`}
                  x1={PAD_LEFT}
                  y1={y}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke={COLORS.border}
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
                  x={PAD_LEFT - 6}
                  y={y}
                  fill={COLORS.textSecondary}
                  fontSize="9"
                  textAnchor="end"
                >
                  {labelVal}
                </SvgText>
              );
            })}

            {points.length > 1 && (
              <Polyline
                points={polylinePoints}
                fill="none"
                stroke={lineColor}
                strokeWidth={2.4}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {points.map((pt, idx) => (
              <Circle
                key={`pt-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r={idx === points.length - 1 ? 4 : 2.5}
                fill={lineColor}
              />
            ))}

            {points.length > 0 && (
              <>
                <SvgText
                  x={PAD_LEFT}
                  y={CHART_HEIGHT - 5}
                  fill={COLORS.textSecondary}
                  fontSize="9"
                  textAnchor="start"
                >
                  {formatShortTime(points[0].sample.timestamp)}
                </SvgText>
                <SvgText
                  x={CHART_WIDTH - PAD_RIGHT}
                  y={CHART_HEIGHT - 5}
                  fill={COLORS.textSecondary}
                  fontSize="9"
                  textAnchor="end"
                >
                  {formatShortTime(points[points.length - 1].sample.timestamp)}
                </SvgText>
              </>
            )}
          </Svg>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 18,
    padding: 15,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  tabGroup: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    padding: 2,
  },
  tab: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  activeTab: {
    backgroundColor: COLORS.surface,
  },
  tabText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  activeTabText: {
    color: COLORS.primary,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  statPill: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: 11,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  statLabel: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  statValue: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 3,
  },
  svgContainer: {
    marginTop: 10,
  },
  emptyChart: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    paddingHorizontal: 12,
  },
  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
});
