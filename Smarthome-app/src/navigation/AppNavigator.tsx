import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../constants/theme';
import AppLogo from '../components/AppLogo';
import AIAssistantScreen from '../screens/AIAssistantScreen';
import DashboardScreen from '../screens/DashboardScreen';
import DevicesScreen from '../screens/DevicesScreen';
import HistoryScreen from '../screens/HistoryScreen';
import SettingsScreen from '../screens/SettingsScreen';
import type { RootTabParamList } from '../types/navigation';

const Tab = createBottomTabNavigator<RootTabParamList>();

const TAB_ICONS = {
  Dashboard: 'grid-outline',
  Devices: 'hardware-chip-outline',
  History: 'time-outline',
  AIAssistant: 'sparkles-outline',
  Settings: 'settings-outline',
} as const satisfies Record<
  keyof RootTabParamList,
  React.ComponentProps<typeof Ionicons>['name']
>;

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
      {isGreetingVisible && (
        <Animated.Text
          numberOfLines={1}
          style={[styles.greeting, { opacity: greetingOpacity }]}
        >
          Xin chào!
        </Animated.Text>
      )}
    </View>
  );
}

export default function AppNavigator({
  shouldFadeHeaderGreeting,
  isHeaderGreetingHidden,
}: AppNavigatorProps) {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: true,
        headerTitle: () => (
          <HeaderTitle
            shouldFadeGreeting={shouldFadeHeaderGreeting}
            isGreetingHidden={isHeaderGreetingHidden}
          />
        ),
        headerStyle: {
          backgroundColor: COLORS.surface,
        },
        headerShadowVisible: false,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textSecondary,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.border,
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarIcon: ({ color, size }) => (
          <Ionicons name={TAB_ICONS[route.name]} size={size} color={color} />
        ),
      })}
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
    gap: 10,
    maxWidth: '100%',
  },
  greeting: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
});
