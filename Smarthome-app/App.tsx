import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { IoTProvider } from './src/context/IoTContext';
import AppNavigator from './src/navigation/AppNavigator';
import SplashScreen from './src/screens/SplashScreen';

export default function App() {
  const [isAppReady, setIsAppReady] = useState(false);
  const [shouldFadeHeaderGreeting, setShouldFadeHeaderGreeting] =
    useState(false);
  const [isHeaderGreetingHidden, setIsHeaderGreetingHidden] = useState(false);

  useEffect(() => {
    const timerId = setTimeout(() => {
      setIsAppReady(true);
    }, 2200);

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

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {isAppReady ? (
        <IoTProvider>
          <NavigationContainer>
            <AppNavigator
              shouldFadeHeaderGreeting={shouldFadeHeaderGreeting}
              isHeaderGreetingHidden={isHeaderGreetingHidden}
            />
          </NavigationContainer>
        </IoTProvider>
      ) : (
        <SplashScreen />
      )}
    </SafeAreaProvider>
  );
}
