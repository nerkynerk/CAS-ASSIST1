import { Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, INTERACTIVE_TRANSITION, type AcademicIconName } from '@/components/ui/academic-ui';
import { Fonts, Layout, Radius, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

export type StatPillItem = {
  icon: AcademicIconName;
  value: string | number;
  label: string;
  onPress?: () => void;
};

/** A dashboard's headline figures on one line: icon, number, what it counts. Phones share the width equally. */
export function StatPill({ items }: { items: readonly StatPillItem[] }) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  // Five figures need a wide page to stay on one line.
  const inline = !compact && (items.length <= 3 || width >= 1200);

  return (
    <View style={[styles.strip, inline ? styles.stripInline : styles.stripGrid, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
      {items.map((item, index) => {
        const content = (
          <>
            <AcademicIcon name={item.icon} size={18} color={colors.navy} />
            <Text style={[styles.value, { color: colors.navy }]}>{item.value}</Text>
            <Text style={[styles.label, !inline && styles.labelGrid, { color: colors.textSecondary }]} numberOfLines={2}>{item.label}</Text>
          </>
        );
        const cell = [
          styles.cell,
          inline ? styles.cellInline : [styles.cellGrid, compact && styles.cellPhone],
          inline && index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border },
        ];
        return item.onPress ? (
          <Pressable
            key={item.label}
            onPress={item.onPress}
            accessibilityRole="link"
            accessibilityLabel={`${item.value} ${item.label}`}
            style={(state: PressableStateCallbackType & { hovered?: boolean }) => [cell, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: colors.muted }, state.pressed && styles.pressed]}>
            {content}
          </Pressable>
        ) : <View key={item.label} accessible accessibilityLabel={`${item.value} ${item.label}`} style={cell}>{content}</View>;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', borderWidth: 1, overflow: 'hidden' },
  stripInline: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: Radius.pill, paddingHorizontal: 8 },
  stripGrid: { flexWrap: 'wrap', borderRadius: Radius.card, padding: 6 },
  cell: { flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  cellInline: { minHeight: 50, gap: 9, paddingHorizontal: 18 },
  cellGrid: { flexGrow: 1, flexBasis: '30%', minHeight: 50, gap: 9, paddingHorizontal: 12, borderRadius: Radius.control },
  cellPhone: { flexBasis: '46%', gap: 8, paddingHorizontal: 10 },
  pressed: { opacity: 0.75 },
  value: { fontFamily: Fonts.display, fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3, fontVariant: ['lining-nums', 'tabular-nums'] },
  label: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  labelGrid: { fontSize: TypeScale.caption, lineHeight: 17 },
});
