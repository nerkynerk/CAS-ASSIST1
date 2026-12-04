import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/context/theme';

// New Era University main building (4096 px wide), supplied by the project owner.
const CAMPUS_PHOTO = require('@/assets/images/neu_header.webp');

/**
 * The campus photo behind every screen. Drawn once at the app root; screens lay their own
 * translucent `screenVeil` or `pageVeil` surface over it, so text keeps full contrast in both themes.
 */
export function CampusBackdrop() {
  const { colors } = useAppTheme();
  return (
    <View pointerEvents="none" aria-hidden accessible={false} style={styles.fill}>
      <Image alt="" source={CAMPUS_PHOTO} contentFit="cover" contentPosition="center" style={styles.fill} />
      <View style={[styles.fill, { backgroundColor: colors.backdropVeil }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
