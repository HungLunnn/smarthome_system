import { Image, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../context/ThemeContext';

type AppLogoProps = {
  size?: 'small' | 'medium' | 'large';
  showTitle?: boolean;
};

const LOGO_SIZES = {
  small: 30,
  medium: 56,
  large: 100,
} as const;

export default function AppLogo({
  size = 'medium',
  showTitle = false,
}: AppLogoProps) {
  const { theme } = useTheme();
  const imageSize = LOGO_SIZES[size];

  return (
    <View style={styles.container}>
      <Image
        source={require('../../assets/logo.png')}
        style={[
          styles.image,
          {
            width: imageSize,
            height: imageSize,
            borderRadius: imageSize * 0.22,
          },
        ]}
        resizeMode="contain"
        accessibilityLabel="Logo SmartHome IoT"
      />
      {showTitle && (
        <Text style={[styles.title, { color: theme.text }]}>SmartHome</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  image: {
    overflow: 'hidden',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
});
