import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, rowFeedback, type AcademicIconName } from '@/components/ui/academic-ui';
import { Fonts, Layout, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

export type DataColumn<T> = {
  key: string;
  label: string;
  icon: AcademicIconName;
  /** Share of the row's width. */
  flex: number;
  render: (row: T) => ReactNode;
};

/**
 * Rows under column headings on a wide screen. On a phone there is no room for columns: the first cell
 * leads and the others follow on one line below it. Give `onOpen` when a whole row opens something; a row
 * with its own button must not be a link as well.
 */
export function DataTable<T>({ columns, rows, rowKey, onOpen }: {
  columns: readonly DataColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  onOpen?: (row: T) => void;
}) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const stacked = width < Layout.compactBreakpoint;
  const [lead, ...rest] = columns;

  const cells = (row: T) => stacked ? (
    <>
      <View style={styles.stackedLead}>{lead?.render(row)}</View>
      <View style={styles.stackedRest}>{rest.map(column => <View key={column.key} style={styles.stackedCell}>{column.render(row)}</View>)}</View>
    </>
  ) : columns.map((column, index) => (
    <View key={column.key} style={[styles.cell, { flex: column.flex }, index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border }]}>
      {column.render(row)}
    </View>
  ));

  return (
    <View>
      {stacked ? null : (
        // The rows read on their own, so the visual headings are not announced again.
        <View aria-hidden style={[styles.head, { backgroundColor: colors.surfaceMuted, borderBottomColor: colors.border }]}>
          {columns.map((column, index) => (
            <View key={column.key} style={[styles.headCell, { flex: column.flex }, index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border }]}>
              <AcademicIcon name={column.icon} size={17} color={colors.navy} />
              <Text style={[styles.headText, { color: colors.navy }]} numberOfLines={1}>{column.label}</Text>
            </View>
          ))}
        </View>
      )}
      <View role="list">
        {rows.map((row, index) => {
          const rule = index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : null;
          return (
            <View key={rowKey(row)} role="listitem" style={rule}>
              {onOpen ? (
                <Pressable
                  onPress={() => onOpen(row)}
                  accessibilityRole="link"
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [stacked ? styles.stacked : styles.row, rowFeedback(colors, state)]}>
                  {cells(row)}
                </Pressable>
              ) : <View style={stacked ? styles.stacked : styles.row}>{cells(row)}</View>}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** A row's first cell: an icon or face, what it is, and one line about it. */
export function CellTitle({ leading, title, detail, detailTone = 'quiet' }: {
  leading?: ReactNode;
  title: string;
  detail?: string;
  detailTone?: 'quiet' | 'warning';
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.titleCell}>
      {leading}
      <View style={styles.titleCopy}>
        <Text style={[styles.title, { color: colors.navy }]} numberOfLines={1}>{title}</Text>
        {detail ? (
          <Text style={[styles.detail, { color: detailTone === 'warning' ? colors.warning : colors.textSecondary }, detailTone === 'warning' && styles.detailStrong]} numberOfLines={2}>{detail}</Text>
        ) : null}
      </View>
    </View>
  );
}

export function CellText({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  const { colors } = useAppTheme();
  return <Text style={[styles.text, { color: strong ? colors.navy : colors.textSecondary }, strong && styles.textStrong]} numberOfLines={2}>{children}</Text>;
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1 },
  headCell: { minHeight: 46, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 },
  headText: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 20, fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  cell: { minHeight: 62, minWidth: 0, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 9 },
  stacked: { paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  stackedLead: { minWidth: 0 },
  stackedRest: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 8 },
  stackedCell: { flexShrink: 1, minWidth: 0 },
  titleCell: { flexDirection: 'row', alignItems: 'center', gap: 14, minWidth: 0 },
  titleCopy: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  detail: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  detailStrong: { fontWeight: '600' },
  text: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  textStrong: { fontWeight: '500' },
});
