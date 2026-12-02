import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { IoTProvider } from './src/context/IoTContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import AppNavigator from './src/navigation/AppNavigator';
import SplashScreen from './src/screens/SplashScreen';
import { hydrateSoundPreference } from './src/utils/sound';

function AppRoot() {
  const { theme, isDark } = useTheme();
  const [isAppReady, setIsAppReady] = useState(false);
  const [shouldFadeHeaderGreeting, setShouldFadeHeaderGreeting] =
    useState(false);
  const [isHeaderGreetingHidden, setIsHeaderGreetingHidden] = useState(false);

  useEffect(() => {
    void hydrateSoundPreference();
    const timerId = setTimeout(() => {
      setIsAppReady(true);
    }, 1400);

    return () => clearTimeout(timerId);
  }, []);

  useEffect(() => {
    const fadeTimerId = setTimeout(() => {
      setShouldFadeHeaderGreeting(true);
    }, 8500);
    const hideTimerId = setTimeout(() => {
      setIsHeaderGreetingHidden(true);
    }, 10000);

    return () => {
      clearTimeout(fadeTimerId);
      clearTimeout(hideTimerId);
    };
  }, []);

  const navigationTheme = useMemo(
    () => ({
      ...DefaultTheme,
      dark: isDark,
      colors: {
        ...DefaultTheme.colors,
        primary: theme.primary,
        background: theme.bgBase,
        card: theme.glassHeaderBg,
        text: theme.text,
        border: theme.glassBorder,
        notification: theme.danger,
      },
    }),
    [isDark, theme],
  );

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {isAppReady ? (
        <IoTProvider>
          <NavigationContainer theme={navigationTheme}>
            <AppNavigator
              shouldFadeHeaderGreeting={shouldFadeHeaderGreeting}
              isHeaderGreetingHidden={isHeaderGreetingHidden}
            />
          </NavigationContainer>
        </IoTProvider>
      ) : (
        <SplashScreen />
      )}
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppRoot />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
