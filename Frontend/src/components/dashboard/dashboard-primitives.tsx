import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import {
  AcademicIcon,
  material,
  type AcademicIconName,
  type StatusTone,
} from '@/components/ui/academic-ui';
import { Fonts, Layout, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

type DashboardActionTone = Extract<StatusTone, 'blue' | 'success' | 'warning' | 'error'>;

function getToneColors(tone: DashboardActionTone, colors: ReturnType<typeof useAppTheme>['colors']) {
  switch (tone) {
    case 'success':
      return { background: colors.successBg, foreground: colors.success };
    case 'warning':
      return { background: colors.warningBg, foreground: colors.warning };
    case 'error':
      return { background: colors.errorBg, foreground: colors.error };
    case 'blue':
    default:
      return { background: colors.softBlue, foreground: colors.primary };
  }
}

/**
 * Shortcut tile: icon, title, one line of help and an arrow. The tile itself is the
 * single bordered surface; hover changes its fill and the arrow, and keyboard focus is
 * drawn by the global focus-visible ring, so no second outline can appear on click.
 */
export function DashboardActionCard({
  label,
  caption,
  icon,
  onPress,
  tone = 'blue',
  size = 'compact',
}: {
  label: string;
  caption?: string;
  icon: AcademicIconName;
  onPress: () => void;
  tone?: DashboardActionTone;
  size?: 'wide' | 'compact';
}) {
  const { colors } = useAppTheme();
  const toneColors = getToneColors(tone, colors);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={caption}
      onPress={onPress}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.actionTile,
        size === 'wide' && styles.actionWide,
        material(colors, 'pane'),
        state.hovered && { backgroundColor: colors.surfaceMuted, borderColor: colors.borderStrong },
        state.pressed && styles.actionPressed,
      ]}>
      {(state: PressableStateCallbackType & { hovered?: boolean }) => (
        <>
          <View style={styles.actionTop}>
            <View style={[styles.actionIcon, { backgroundColor: toneColors.background }]}>
              <AcademicIcon name={icon} color={toneColors.foreground} size={20} />
            </View>
            <View style={[styles.actionArrow, { backgroundColor: state.hovered ? colors.primary : 'transparent', borderColor: state.hovered ? colors.primary : colors.border }]}>
              <AcademicIcon
                name={{ ios: 'arrow.up.right', android: 'arrow_outward', web: 'arrow_outward' }}
                color={state.hovered ? colors.onPrimary : colors.navy}
                size={16}
              />
            </View>
          </View>
          <View style={styles.actionCopy}>
            <Text style={[styles.actionLabel, { color: colors.navy }]} numberOfLines={2}>{label}</Text>
            {caption ? <Text style={[styles.actionCaption, { color: colors.textSecondary }]} numberOfLines={2}>{caption}</Text> : null}
          </View>
        </>
      )}
    </Pressable>
  );
}

export const dashboardActionGridStyles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});

export type BentoSize = 'wide' | 'medium' | 'compact';

/**
 * A platform-safe bento layout. It uses flex-basis instead of web-only grid
 * properties so the same information hierarchy reflows on native screens.
 */
export function BentoGrid({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.bentoGrid, style]}>{children}</View>;
}

export function BentoPanel({
  children,
  size = 'medium',
  style,
}: {
  children: ReactNode;
  size?: BentoSize;
  style?: object;
}) {
  const { width } = useWindowDimensions();
  const isMobile = width < Layout.compactBreakpoint;
  const isDesktop = width >= Layout.wideBreakpoint;
  const basis = isMobile
    ? '100%'
    : size === 'wide'
      ? isDesktop ? '64%' : '100%'
      : size === 'compact'
        ? isDesktop ? '31%' : '48%'
        : isDesktop ? '47%' : '48%';

  return <View style={[styles.bentoPanel, { flexBasis: basis }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  bentoGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: Spacing.three,
    minWidth: 0,
  },
  bentoPanel: {
    minWidth: 0,
    flexGrow: 1,
  },
  actionTile: {
    flexGrow: 1,
    flexBasis: 200,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 150,
    borderRadius: Radius.card,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 18,
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  actionWide: { flexBasis: 280 },
  actionPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  actionTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  actionIcon: {
    width: 42,
    height: 42,
    borderRadius: Radius.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCopy: {
    minWidth: 0,
    gap: Spacing.one,
  },
  actionLabel: {
    fontFamily: Fonts.display,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  actionCaption: {
    fontFamily: Fonts.sans,
    fontSize: TypeScale.small,
    lineHeight: 18,
  },
  actionArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
