import { Image, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../constants/theme';

type AppLogoProps = {
  size?: 'small' | 'medium' | 'large';
  showTitle?: boolean;
};

const LOGO_SIZES = {
  small: 32,
  medium: 56,
  large: 112,
} as const;

export default function AppLogo({
  size = 'medium',
  showTitle = false,
}: AppLogoProps) {
  const imageSize = LOGO_SIZES[size];

  return (
    <View style={styles.container}>
      <Image
        source={require('../../assets/logo.png')}
        style={[
          styles.image,
          { width: imageSize, height: imageSize, borderRadius: imageSize * 0.16 },
        ]}
        resizeMode="contain"
        accessibilityLabel="Logo SmartHome IoT"
      />
      {showTitle && <Text style={styles.title}>SmartHome</Text>}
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
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
  },
});
