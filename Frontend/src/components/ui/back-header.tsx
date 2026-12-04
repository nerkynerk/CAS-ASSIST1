import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { IconButton, heading } from '@/components/ui/academic-ui';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/** Header for full-screen pages, which hide the phone header and dock and so carry their own way back. */
export function BackHeader({ title, subtitle, right }: { title: string; subtitle: string; right?: ReactNode }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  return (
    <View style={[styles.header, compact && styles.headerCompact]}>
      <IconButton
        icon={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        label="Go back"
      />
      <View style={[styles.copy, compact && styles.copyCompact]}>
        <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { width: '100%', maxWidth: 880, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 10, paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: 12 },
  // The title wraps on phones, so the buttons sit with its first line instead of halfway down.
  headerCompact: { alignItems: 'flex-start' },
  copy: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: 1 },
  copyCompact: { paddingTop: 5 },
  right: { minHeight: Layout.minTouchTarget, justifyContent: 'center' },
  title: { fontFamily: Fonts.display, fontSize: TypeScale.title, lineHeight: 33, fontWeight: '500', letterSpacing: -0.6 },
  subtitle: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
});
