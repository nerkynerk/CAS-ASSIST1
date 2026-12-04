import { createContext, useContext, useState, type ReactNode } from 'react';
import { Platform, RefreshControl, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { ARRIVES, ActionButton, SurfaceCard } from '@/components/ui/academic-ui';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, MaxContentWidth, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/** The page header, given by the management screen so it scrolls with whichever panel is showing. */
export const PanelHeader = createContext<ReactNode>(null);

/** Scrolling body shared by every management panel, with pull to refresh. */
export function PanelScroll({ children, onRefresh }: { children: ReactNode; onRefresh: () => Promise<unknown> }) {
  const { colors } = useAppTheme();
  const header = useContext(PanelHeader);
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <KeyboardScrollView
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scroll}>
      {header}
      {children}
    </KeyboardScrollView>
  );
}

/** Placeholder rows while a management list loads. */
export function PanelLoading({ label }: { label: string }) {
  return <SurfaceCard style={panelStyles.listCard}><SkeletonRows rows={4} label={label} /></SurfaceCard>;
}

/**
 * What will be done with the rows selected above it. In a browser it stays in view at the foot of the
 * list while more rows are chosen; in the app it follows the list.
 */
export function SelectionBar({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  const sticky = Platform.OS === 'web' ? ({ position: 'sticky', bottom: 12, zIndex: 5, boxShadow: colors.elevation2 } as unknown as ViewStyle) : null;
  return <SurfaceCard style={[styles.selection, sticky, styles.arrives]}>{children}</SurfaceCard>;
}

/** "26 to 50 of 132" with previous and next page controls. */
export function Pager({ offset, limit, total, onChange, noun }: {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
  noun: string;
}) {
  const { colors } = useAppTheme();
  if (total === 0) return null;
  const first = offset + 1;
  const last = Math.min(offset + limit, total);
  return (
    <View style={styles.pager}>
      <Text style={[styles.pagerText, { color: colors.textSecondary }]}>
        {total <= limit ? `${total} ${noun}${total === 1 ? '' : 's'}` : `${first} to ${last} of ${total} ${noun}s`}
      </Text>
      {total > limit ? (
        <View style={styles.pagerButtons}>
          <ActionButton label="Previous" variant="secondary" size="sm" onPress={() => onChange(Math.max(0, offset - limit))} disabled={offset === 0} />
          <ActionButton label="Next" variant="secondary" size="sm" onPress={() => onChange(offset + limit)} disabled={last >= total} />
        </View>
      ) : null}
    </View>
  );
}

export const panelStyles = StyleSheet.create({
  card: { gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
  cardTitleGroup: { flex: 1, minWidth: 200, gap: 3 },
  title: { fontFamily: Fonts.display, fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  meta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 19 },
  body: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: ReadableWidth + 80 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  badges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
  /** One record inside a ListCard. */
  row: { paddingHorizontal: 20, paddingVertical: 16, gap: 6 },
  name: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 23, fontWeight: '600' },
  /** The field in a SelectionBar. */
  selectionField: { flexGrow: 1, flexShrink: 1, flexBasis: 240 },
  /** Search and filters above a list. */
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  search: { flexGrow: 1, flexShrink: 1, flexBasis: 260 },
  filters: { gap: 10, padding: 20 },
  filterLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600', marginTop: 2 },
  listCard: { padding: 0 },
});

const styles = StyleSheet.create({
  arrives: ARRIVES,
  // The reason and its button share a line where there is room, so the bar covers as little as possible.
  selection: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12, paddingVertical: 16 },
  scroll: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: 128,
    gap: Spacing.three,
  },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
  pagerText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontVariant: ['tabular-nums'] },
  pagerButtons: { flexDirection: 'row', gap: Spacing.two },
});
