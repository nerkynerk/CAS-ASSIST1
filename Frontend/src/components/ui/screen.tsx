import type { ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBackdrop } from '@/components/ui/academic-ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/** The surface every signed-in screen sits on, and the page's main landmark. */
export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useAppTheme();
  return (
    <SafeAreaView role="main" style={[screenStyles.screen, { backgroundColor: colors.screenVeil }, style]}>
      <AppBackdrop />
      {children}
    </SafeAreaView>
  );
}

export const screenStyles = StyleSheet.create({
  screen: { flex: 1 },
  /** Scroll content: every page starts at the same height and keeps the same rhythm between sections. */
  scroll: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: 128,
    gap: Spacing.four,
  },
  /** A heading and what belongs to it. */
  section: { gap: 12 },
});
