import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NavigationContext } from '@react-navigation/native';
import { BlurView } from 'expo-blur';
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../context/ThemeContext';

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(Boolean(enabled));
        }
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(Boolean(enabled));
      },
    );

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  return reduceMotion;
}

type LiquidBackgroundProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  animateOnFocus?: boolean;
}>;

/**
 * Ambient liquid mesh backdrop with slow aurora drift and smooth tab-focus
 * entrance glide, respecting OS reduced-motion preferences.
 */
export function LiquidBackground({
  children,
  style,
  animateOnFocus = true,
}: LiquidBackgroundProps) {
  const { theme, isDark } = useTheme();
  const navigation = useContext(NavigationContext);
  const reduceMotion = useReduceMotion();

  const contentOpacity = useRef(new Animated.Value(1)).current;
  const contentTranslateY = useRef(new Animated.Value(0)).current;
  const orbDrift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      orbDrift.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbDrift, {
          toValue: 1,
          duration: 7000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(orbDrift, {
          toValue: 0,
          duration: 7000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [orbDrift, reduceMotion]);

  useEffect(() => {
    const runEntrance = (initialOpacity: number, initialY: number) => {
      if (!animateOnFocus || reduceMotion) {
        contentOpacity.setValue(1);
        contentTranslateY.setValue(0);
        return;
      }
      contentOpacity.setValue(initialOpacity);
      contentTranslateY.setValue(initialY);
      Animated.parallel([
        Animated.timing(contentOpacity, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(contentTranslateY, {
          toValue: 0,
          tension: 120,
          friction: 16,
          useNativeDriver: true,
        }),
      ]).start();
    };

    runEntrance(0.25, 10);

    if (!navigation || !animateOnFocus) {
      return;
    }

    const unsubscribe = navigation.addListener('focus', () => {
      runEntrance(0.35, 10);
    });
    return unsubscribe;
  }, [animateOnFocus, contentOpacity, contentTranslateY, navigation, reduceMotion]);

  const orbTranslateX = orbDrift.interpolate({
    inputRange: [0, 1],
    outputRange: [-14, 14],
  });
  const orbTranslateY = orbDrift.interpolate({
    inputRange: [0, 1],
    outputRange: [10, -10],
  });

  const webBgTransition: ViewStyle | Record<string, unknown> =
    Platform.OS === 'web'
      ? { transition: 'background-color 280ms ease' }
      : {};

  return (
    <View
      style={[
        styles.bgRoot,
        { backgroundColor: theme.bgBase },
        webBgTransition as ViewStyle,
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.orbCanvas,
          {
            transform: [
              { translateX: orbTranslateX },
              { translateY: orbTranslateY },
              { scale: 1.08 },
            ],
          },
        ]}
      >
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="orbTopLeft" cx="15%" cy="12%" rx="62%" ry="46%">
              <Stop
                offset="0%"
                stopColor={theme.orbPrimary}
                stopOpacity={isDark ? '0.34' : '0.35'}
              />
              <Stop offset="100%" stopColor={theme.orbPrimary} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="orbTopRight" cx="88%" cy="22%" rx="55%" ry="44%">
              <Stop
                offset="0%"
                stopColor={theme.orbSecondary}
                stopOpacity={isDark ? '0.28' : '0.28'}
              />
              <Stop offset="100%" stopColor={theme.orbSecondary} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="orbBottom" cx="48%" cy="88%" rx="68%" ry="44%">
              <Stop
                offset="0%"
                stopColor={theme.orbTertiary}
                stopOpacity={isDark ? '0.22' : '0.28'}
              />
              <Stop offset="100%" stopColor={theme.orbTertiary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={theme.bgBase} />
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#orbTopLeft)" />
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#orbTopRight)" />
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#orbBottom)" />
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.contentMotionWrap,
          {
            opacity: contentOpacity,
            transform: [{ translateY: contentTranslateY }],
          },
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

type GlassCardProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  strong?: boolean;
  borderColor?: string;
  glowColor?: string;
  radius?: number;
}>;

/**
 * Adaptive Apple-style Liquid Glass surface with backdrop blur,
 * specular top highlight edge, and smooth transitions.
 */
export function GlassCard({
  children,
  style,
  strong = false,
  borderColor,
  glowColor,
  radius = 24,
}: GlassCardProps) {
  const { theme, isDark } = useTheme();

  const platformGlassStyle: ViewStyle | Record<string, unknown> =
    Platform.OS === 'web'
      ? {
          backdropFilter: strong
            ? 'blur(28px) saturate(190%)'
            : 'blur(22px) saturate(180%)',
          WebkitBackdropFilter: strong
            ? 'blur(28px) saturate(190%)'
            : 'blur(22px) saturate(180%)',
          boxShadow: glowColor
            ? `0 12px 34px -8px ${glowColor}, inset 0 1px 0 ${theme.glassSpecularTop}`
            : `0 10px 30px -10px ${theme.glassShadow}, inset 0 1px 0 ${theme.glassSpecularTop}`,
          transition:
            'background-color 240ms ease, border-color 240ms ease, box-shadow 260ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : Platform.OS === 'ios'
        ? {
            shadowColor: glowColor ?? (isDark ? '#000000' : '#0F172A'),
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: isDark ? 0.3 : 0.08,
            shadowRadius: 16,
          }
        : {
            // Android: elevation on translucent rgba Views creates a thick grey inner shadow box
            elevation: 0,
          };

  const resolvedSurfaceBg =
    Platform.OS === 'android'
      ? strong
        ? isDark
          ? 'rgba(15, 24, 44, 0.78)'
          : 'rgba(255, 255, 255, 0.86)'
        : isDark
          ? 'rgba(18, 30, 54, 0.56)'
          : 'rgba(255, 255, 255, 0.74)'
      : strong
        ? theme.glassSurfaceStrong
        : theme.glassSurface;

  return (
    <View
      style={[
        styles.glassCardBase,
        {
          backgroundColor: resolvedSurfaceBg,
          borderColor: borderColor ?? theme.glassBorder,
          borderRadius: radius,
        },
        platformGlassStyle as ViewStyle,
        style,
      ]}
    >
      {Platform.OS === 'ios' && (
        <BlurView
          pointerEvents="none"
          intensity={strong ? 42 : 28}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View
        pointerEvents="none"
        style={[
          styles.specularHighlight,
          {
            backgroundColor: theme.glassSpecularTop,
            opacity: isDark ? 0.35 : 0.85,
          },
        ]}
      />
      {children}
    </View>
  );
}

type AnimatedFanIconProps = {
  isOn: boolean;
  speed: 0 | 1 | 2 | 3;
  size: number;
  color: string;
};

/**
 * Smoothly rotating fan icon whose RPM matches PWM levels 1 / 2 / 3.
 */
export function AnimatedFanIcon({
  isOn,
  speed,
  size,
  color,
}: AnimatedFanIconProps) {
  const spin = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (!isOn || reduceMotion) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }

    const durationMs = speed === 3 ? 420 : speed === 2 ? 700 : 1100;
    spin.setValue(0);
    const animation = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: durationMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [isOn, reduceMotion, speed, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <MaterialCommunityIcons name="fan" size={size} color={color} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bgRoot: {
    flex: 1,
    overflow: 'hidden',
  },
  orbCanvas: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  contentMotionWrap: {
    flex: 1,
  },
  glassCardBase: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  specularHighlight: {
    height: 1,
    left: 16,
    position: 'absolute',
    right: 16,
    top: 0,
  },
});
