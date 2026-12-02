import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import AppLogo from '../components/AppLogo';
import { useTheme } from '../context/ThemeContext';
import AIAssistantScreen from '../screens/AIAssistantScreen';
import DashboardScreen from '../screens/DashboardScreen';
import DevicesScreen from '../screens/DevicesScreen';
import HistoryScreen from '../screens/HistoryScreen';
import SettingsScreen from '../screens/SettingsScreen';
import type { RootTabParamList } from '../types/navigation';
import { playTabFeedback, playTapFeedback } from '../utils/sound';

const Tab = createBottomTabNavigator<RootTabParamList>();

const TAB_ICONS = {
  Dashboard: { active: 'grid', inactive: 'grid-outline' },
  Devices: { active: 'hardware-chip', inactive: 'hardware-chip-outline' },
  History: { active: 'time', inactive: 'time-outline' },
  AIAssistant: { active: 'sparkles', inactive: 'sparkles-outline' },
  Settings: { active: 'settings', inactive: 'settings-outline' },
} as const satisfies Record<
  keyof RootTabParamList,
  {
    active: React.ComponentProps<typeof Ionicons>['name'];
    inactive: React.ComponentProps<typeof Ionicons>['name'];
  }
>;

const TAB_LABELS: Record<keyof RootTabParamList, string> = {
  Dashboard: 'Tổng quan',
  Devices: 'Thiết bị',
  History: 'Lịch sử',
  AIAssistant: 'Trợ lý AI',
  Settings: 'Cài đặt',
};

const TAB_BAR_PADDING = 6;

type AppNavigatorProps = {
  shouldFadeHeaderGreeting: boolean;
  isHeaderGreetingHidden: boolean;
};

function HeaderTitle({
  shouldFadeGreeting,
  isGreetingHidden,
}: {
  shouldFadeGreeting: boolean;
  isGreetingHidden: boolean;
}) {
  const { theme } = useTheme();
  const greetingOpacity = useRef(new Animated.Value(1)).current;
  const [isGreetingVisible, setIsGreetingVisible] =
    useState(!isGreetingHidden);

  useEffect(() => {
    if (isGreetingHidden) {
      setIsGreetingVisible(false);
      return;
    }

    if (!shouldFadeGreeting || !isGreetingVisible) {
      return;
    }

    const animation = Animated.timing(greetingOpacity, {
      toValue: 0,
      duration: 1500,
      useNativeDriver: true,
    });

    animation.start(({ finished }) => {
      if (finished) {
        setIsGreetingVisible(false);
      }
    });

    return () => animation.stop();
  }, [
    greetingOpacity,
    isGreetingHidden,
    isGreetingVisible,
    shouldFadeGreeting,
  ]);

  return (
    <View style={styles.headerTitle}>
      <AppLogo size="small" />
      <Text style={[styles.brandName, { color: theme.text }]}>SmartHome</Text>
      {isGreetingVisible && (
        <Animated.Text
          numberOfLines={1}
          style={[
            styles.greeting,
            { opacity: greetingOpacity, color: theme.textSecondary },
          ]}
        >
          · Xin chào!
        </Animated.Text>
      )}
    </View>
  );
}

function ThemeToggleButton() {
  const { theme, isDark, toggleTheme } = useTheme();
  const iconSpin = useRef(new Animated.Value(0)).current;

  const handlePress = () => {
    playTapFeedback();
    iconSpin.setValue(0);
    Animated.timing(iconSpin, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.back(1.4)),
      useNativeDriver: true,
    }).start();
    toggleTheme();
  };

  const rotate = iconSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  const webBlur: ViewStyle | Record<string, unknown> =
    Platform.OS === 'web'
      ? {
          backdropFilter: 'blur(16px) saturate(180%)',
          WebkitBackdropFilter: 'blur(16px) saturate(180%)',
          cursor: 'pointer',
          transition:
            'background-color 220ms ease, border-color 220ms ease, transform 140ms ease',
        }
      : {};

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'
      }
      hitSlop={8}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.themeToggle,
        {
          backgroundColor: theme.glassSurface,
          borderColor: theme.glassBorder,
        },
        webBlur as ViewStyle,
        pressed && styles.pressedScale,
      ]}
    >
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Ionicons
          name={isDark ? 'sunny-outline' : 'moon-outline'}
          size={16}
          color={isDark ? theme.amber : theme.primary}
        />
      </Animated.View>
      <Text style={[styles.themeToggleText, { color: theme.text }]}>
        {isDark ? 'Sáng' : 'Tối'}
      </Text>
    </Pressable>
  );
}

function TabIconAnimated({
  name,
  color,
  isFocused,
}: {
  name: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  isFocused: boolean;
}) {
  const scale = useRef(new Animated.Value(isFocused ? 1.12 : 1)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: isFocused ? 1.12 : 1,
      tension: 160,
      friction: 11,
      useNativeDriver: true,
    }).start();
  }, [isFocused, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={name} size={20} color={color} />
    </Animated.View>
  );
}

function LiquidGlassTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [innerWidth, setInnerWidth] = useState(0);

  const tabCount = state.routes.length;
  const tabWidth = innerWidth > 0 ? innerWidth / tabCount : 0;

  const pillTranslateX = useRef(new Animated.Value(0)).current;
  const pillScaleX = useRef(new Animated.Value(1)).current;
  const pillScaleY = useRef(new Animated.Value(1)).current;
  const initializedRef = useRef(false);

  useEffect(() => {
    if (tabWidth <= 0) {
      return;
    }

    const targetX = state.index * tabWidth;

    if (!initializedRef.current) {
      initializedRef.current = true;
      pillTranslateX.setValue(targetX);
      return;
    }

    // Apple Liquid Glass spring slide + subtle fluid stretch/morph during travel
    Animated.parallel([
      Animated.spring(pillTranslateX, {
        toValue: targetX,
        tension: 125,
        friction: 15,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.parallel([
          Animated.timing(pillScaleX, {
            toValue: 1.14,
            duration: 110,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(pillScaleY, {
            toValue: 0.92,
            duration: 110,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.spring(pillScaleX, {
            toValue: 1,
            tension: 180,
            friction: 12,
            useNativeDriver: true,
          }),
          Animated.spring(pillScaleY, {
            toValue: 1,
            tension: 180,
            friction: 12,
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]).start();
  }, [pillScaleX, pillScaleY, pillTranslateX, state.index, tabWidth]);

  const handleRowLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - innerWidth) > 0.5) {
      setInnerWidth(nextWidth);
      if (initializedRef.current) {
        pillTranslateX.setValue(state.index * (nextWidth / tabCount));
      }
    }
  };

  const webTabGlass: ViewStyle | Record<string, unknown> =
    Platform.OS === 'web'
      ? {
          backdropFilter: 'blur(26px) saturate(195%)',
          WebkitBackdropFilter: 'blur(26px) saturate(195%)',
          boxShadow: `0 14px 36px -8px ${theme.glassShadow}, inset 0 1px 0 ${theme.glassSpecularTop}`,
          transition: 'background-color 260ms ease, border-color 260ms ease',
        }
      : Platform.OS === 'ios'
        ? {
            shadowColor: isDark ? '#000000' : '#0F172A',
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: isDark ? 0.42 : 0.14,
            shadowRadius: 20,
          }
        : {
            elevation: 0,
          };

  const tabBarBg =
    Platform.OS === 'android'
      ? isDark
        ? 'rgba(12, 20, 38, 0.92)'
        : 'rgba(255, 255, 255, 0.92)'
      : theme.glassTabBarBg;

  const webPillGlow: ViewStyle | Record<string, unknown> =
    Platform.OS === 'web'
      ? {
          boxShadow: `0 4px 18px -4px ${theme.primarySoft}, inset 0 1px 0 ${theme.glassSpecularTop}`,
        }
      : {};

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.floatingTabWrap,
        { paddingBottom: Math.max(insets.bottom, 12) },
      ]}
    >
      <View
        style={[
          styles.floatingTabBar,
          {
            backgroundColor: tabBarBg,
            borderColor: theme.glassBorderStrong,
          },
          webTabGlass as ViewStyle,
        ]}
      >
        {Platform.OS === 'ios' && (
          <BlurView
            pointerEvents="none"
            intensity={46}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View
          pointerEvents="none"
          style={[
            styles.tabTopSpecular,
            { backgroundColor: theme.glassSpecularTop },
          ]}
        />

        <View onLayout={handleRowLayout} style={styles.tabRowInner}>
          {tabWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.slidingGlassPill,
                {
                  width: tabWidth,
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.primaryBorder,
                  transform: [
                    { translateX: pillTranslateX },
                    { scaleX: pillScaleX },
                    { scaleY: pillScaleY },
                  ],
                },
                webPillGlow as ViewStyle,
              ]}
            />
          )}

          {state.routes.map((route, index) => {
            const isFocused = state.index === index;
            const routeName = route.name as keyof RootTabParamList;
            const icons = TAB_ICONS[routeName];
            const label =
              descriptors[route.key]?.options.title ?? TAB_LABELS[routeName];

            const onPress = () => {
              playTabFeedback();
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            };

            const webItemCursor: ViewStyle | Record<string, unknown> =
              Platform.OS === 'web' ? { cursor: 'pointer' } : {};

            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={label}
                onPress={onPress}
                style={({ pressed }) => [
                  styles.tabItem,
                  webItemCursor as ViewStyle,
                  pressed && styles.pressed,
                ]}
              >
                <TabIconAnimated
                  name={isFocused ? icons.active : icons.inactive}
                  color={isFocused ? theme.primary : theme.textSecondary}
                  isFocused={isFocused}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={[
                    styles.tabLabel,
                    {
                      color: isFocused ? theme.primary : theme.textSecondary,
                      fontWeight: isFocused ? '700' : '600',
                    },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default function AppNavigator({
  shouldFadeHeaderGreeting,
  isHeaderGreetingHidden,
}: AppNavigatorProps) {
  const { theme } = useTheme();

  return (
    <Tab.Navigator
      tabBar={(props) => <LiquidGlassTabBar {...props} />}
      screenOptions={{
        animation: 'fade',
        headerShown: true,
        headerTitle: () => (
          <HeaderTitle
            shouldFadeGreeting={shouldFadeHeaderGreeting}
            isGreetingHidden={isHeaderGreetingHidden}
          />
        ),
        headerRight: () => <ThemeToggleButton />,
        headerRightContainerStyle: { paddingRight: 16 },
        headerStyle: {
          backgroundColor: theme.glassHeaderBg,
          borderBottomWidth: 1,
          borderBottomColor: theme.divider,
        },
        headerShadowVisible: false,
      }}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        options={{ title: 'Tổng quan' }}
      />
      <Tab.Screen
        name="Devices"
        component={DevicesScreen}
        options={{ title: 'Thiết bị' }}
      />
      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{ title: 'Lịch sử' }}
      />
      <Tab.Screen
        name="AIAssistant"
        component={AIAssistantScreen}
        options={{ title: 'Trợ lý AI' }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'Cài đặt' }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  headerTitle: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    maxWidth: '100%',
  },
  brandName: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  greeting: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  themeToggle: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  themeToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  floatingTabWrap: {
    alignItems: 'center',
    bottom: 0,
    left: 0,
    paddingHorizontal: 10,
    position: 'absolute',
    right: 0,
  },
  floatingTabBar: {
    borderRadius: 28,
    borderWidth: 1,
    maxWidth: 540,
    overflow: 'hidden',
    padding: TAB_BAR_PADDING,
    position: 'relative',
    width: '100%',
  },
  tabTopSpecular: {
    height: 1,
    left: 24,
    opacity: 0.65,
    position: 'absolute',
    right: 24,
    top: 0,
  },
  tabRowInner: {
    alignItems: 'center',
    flexDirection: 'row',
    position: 'relative',
    width: '100%',
  },
  slidingGlassPill: {
    borderRadius: 22,
    borderWidth: 1,
    bottom: 0,
    left: 0,
    position: 'absolute',
    top: 0,
  },
  tabItem: {
    alignItems: 'center',
    flex: 1,
    gap: 2,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 2,
    paddingVertical: 6,
    zIndex: 1,
  },
  tabLabel: {
    fontSize: 9.5,
    letterSpacing: -0.2,
  },
  pressed: {
    opacity: 0.8,
  },
  pressedScale: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
});
