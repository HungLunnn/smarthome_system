import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { GlassCard, LiquidBackground } from '../components/LiquidGlass';
import { useTheme } from '../context/ThemeContext';

export default function SplashScreen() {
  const { theme } = useTheme();
  const scale = useRef(new Animated.Value(0.92)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const fadeIn = Animated.timing(opacity, {
      toValue: 1,
      duration: 450,
      useNativeDriver: true,
    });
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.04,
          duration: 850,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.96,
          duration: 850,
          useNativeDriver: true,
        }),
      ]),
    );

    fadeIn.start();
    pulse.start();

    return () => {
      fadeIn.stop();
      pulse.stop();
    };
  }, [opacity, scale]);

  return (
    <LiquidBackground>
      <View style={styles.container}>
        <GlassCard style={styles.splashCard} strong radius={32}>
          <Animated.View style={{ opacity, transform: [{ scale }] }}>
            <View
              style={[
                styles.logoRing,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.primaryBorder,
                },
              ]}
            >
              <Image
                source={require('../../assets/logo.png')}
                style={styles.logo}
                resizeMode="contain"
                accessibilityLabel="Logo SmartHome IoT"
              />
            </View>
          </Animated.View>
          <Text style={[styles.eyebrow, { color: theme.primary }]}>
            SMART HOME IOT
          </Text>
          <Text style={[styles.title, { color: theme.text }]}>
            SmartHome Control
          </Text>
          <ActivityIndicator
            color={theme.primary}
            size="large"
            style={styles.indicator}
          />
          <Text style={[styles.status, { color: theme.textSecondary }]}>
            Đang khởi tạo hệ thống và đồng bộ thiết bị...
          </Text>
        </GlassCard>

        <Text style={[styles.footer, { color: theme.textSecondary }]}>
          Hệ thống Nhà thông minh · MQTT & AI
        </Text>
      </View>
    </LiquidBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  splashCard: {
    alignItems: 'center',
    maxWidth: 360,
    paddingHorizontal: 28,
    paddingVertical: 36,
    width: '100%',
  },
  logoRing: {
    alignItems: 'center',
    borderRadius: 34,
    borderWidth: 1.5,
    height: 126,
    justifyContent: 'center',
    width: 126,
  },
  logo: {
    borderRadius: 24,
    height: 98,
    overflow: 'hidden',
    width: 98,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 22,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 6,
  },
  indicator: {
    marginTop: 24,
  },
  status: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 14,
    textAlign: 'center',
  },
  footer: {
    bottom: 30,
    fontSize: 12,
    fontWeight: '600',
    position: 'absolute',
    textAlign: 'center',
  },
});
