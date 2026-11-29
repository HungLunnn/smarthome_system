import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { COLORS } from '../constants/theme';

export default function SplashScreen() {
  const scale = useRef(new Animated.Value(0.92)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const fadeIn = Animated.timing(opacity, {
      toValue: 1,
      duration: 500,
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
    <View style={styles.container}>
      <View style={styles.center}>
        <Animated.View style={{ opacity, transform: [{ scale }] }}>
          <Image
            source={require('../../assets/logo.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Logo SmartHome IoT"
          />
        </Animated.View>
        <Text style={styles.title}>SmartHome IoT</Text>
        <ActivityIndicator
          color={COLORS.primary}
          size="large"
          style={styles.indicator}
        />
        <Text style={styles.status}>
          Đang khởi tạo hệ thống và kết nối thiết bị...
        </Text>
      </View>
      <Text style={styles.footer}>
        Hệ thống Nhà thông minh
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    borderRadius: 22,
    height: 140,
    overflow: 'hidden',
    width: 140,
  },
  title: {
    color: COLORS.primary,
    fontSize: 25,
    fontWeight: '700',
    marginTop: 22,
  },
  indicator: {
    marginTop: 28,
  },
  status: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 14,
    textAlign: 'center',
  },
  footer: {
    bottom: 32,
    color: COLORS.textSecondary,
    fontSize: 12,
    position: 'absolute',
    textAlign: 'center',
  },
});
