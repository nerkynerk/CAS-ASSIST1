import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/** A placeholder bar in the shape of what is loading, so the page does not jump when it arrives. */
export function Skeleton({ width = '100%', height = 14, radius = Radius.chip, style }: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  return <View style={[{ width, height, borderRadius: radius, backgroundColor: colors.muted }, style]} />;
}

/** Placeholder list rows. `label` is what assistive technology announces while waiting. */
export function SkeletonRows({ rows = 3, label, avatar = false }: { rows?: number; label: string; avatar?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View role="status" aria-label={label} style={styles.pulse}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
          {avatar ? <Skeleton width={38} height={38} radius={19} /> : null}
          <View style={styles.copy}>
            <Skeleton width={index % 2 ? '44%' : '58%'} height={15} />
            <Skeleton width={index % 2 ? '72%' : '64%'} height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Placeholder for a figure and a few lines of text inside a card. */
export function SkeletonBlock({ label, lines = 3, tint }: { label: string; lines?: number; tint?: string }) {
  const bar = tint ? { backgroundColor: tint } : undefined;
  return (
    <View role="status" aria-label={label} style={[styles.pulse, styles.block]}>
      <Skeleton width="46%" height={26} style={bar} />
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={index === lines - 1 ? '62%' : '100%'} height={12} style={bar} />
      ))}
    </View>
  );
}

const pulse: ViewStyle = process.env.EXPO_OS === 'web'
  ? ({
      animationKeyframes: 'cas-pulse',
      animationDuration: '1.6s',
      animationTimingFunction: 'ease-in-out',
      animationIterationCount: 'infinite',
    } as ViewStyle)
  : {};

const styles = StyleSheet.create({
  pulse,
  block: { gap: 12, paddingVertical: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 16 },
  copy: { flex: 1, minWidth: 0, gap: 8 },
});
