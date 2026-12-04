import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';

import { AcademicIcon, INTERACTIVE_TRANSITION, StatusBadge, SurfaceCard, heading, type AcademicIconName } from '@/components/ui/academic-ui';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/**
 * A card that names what it holds: icon and title, then an optional control, and one link to the rest.
 * Content runs edge to edge below the heading, so rows and tables line up with the card.
 */
export function SectionCard({ title, icon, badge, controls, action, onAction, footer, style, children }: {
  title: string;
  icon: AcademicIconName;
  /** A count that needs attention, such as "2 to acknowledge". */
  badge?: string;
  /** A filter or button that belongs to this card. */
  controls?: ReactNode;
  action?: string;
  onAction?: () => void;
  footer?: ReactNode;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();
  return (
    <SurfaceCard style={[styles.card, style]}>
      <View style={[styles.head, { borderBottomColor: colors.border }]}>
        <View style={styles.titleRow}>
          <AcademicIcon name={icon} size={20} color={colors.navy} />
          <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>{title}</Text>
          {badge ? <StatusBadge label={badge} tone="warning" /> : null}
        </View>
        {controls}
        {action && onAction ? (
          <Pressable
            onPress={onAction}
            accessibilityRole="link"
            accessibilityLabel={`${action}, ${title}`}
            hitSlop={4}
            style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
              styles.more,
              INTERACTIVE_TRANSITION,
              { backgroundColor: state.hovered ? colors.muted : colors.surfaceMuted },
              state.pressed && styles.pressed,
            ]}>
            <Text style={[styles.moreText, { color: colors.navy }]}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.body}>{children}</View>
      {footer}
    </SurfaceCard>
  );
}

/** A quiet sentence in place of rows: nothing here yet, or it did not load. */
export function SectionNote({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  return <Text style={[styles.note, { color: colors.textSecondary }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  card: { padding: 0 },
  head: { minHeight: 64, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: Spacing.two, paddingLeft: 20, paddingRight: 16, paddingVertical: 12, borderBottomWidth: 1 },
  titleRow: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4, minWidth: 0 },
  title: { flexShrink: 1, fontFamily: Fonts.display, fontSize: 19, lineHeight: 26, fontWeight: '500', letterSpacing: -0.3 },
  more: { minHeight: 34, paddingHorizontal: 16, borderRadius: Radius.pill, justifyContent: 'center' },
  moreText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
  pressed: { transform: [{ scale: 0.97 }] },
  body: { flexGrow: 1 },
  note: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, paddingHorizontal: 20, paddingVertical: 20 },
});
