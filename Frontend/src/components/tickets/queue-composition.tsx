import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, INTERACTIVE_TRANSITION, SurfaceCard, heading, ticketStatusColor } from '@/components/ui/academic-ui';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { ACTIVE_TICKET_STATUSES, STATUS_LABEL, TICKET_STATUSES, type TicketStatus } from '@/lib/tickets';

/** One stage, every open request, or everything. */
export type QueueStage = 'open' | TicketStatus | 'all';

const STAGE_PHRASE: Record<TicketStatus, (count: number) => string> = {
  submitted: count => `${count} waiting to be opened`,
  under_evaluation: count => `${count} under evaluation`,
  action_required: count => `${count} waiting on students`,
  resolved: count => `${count} resolved`,
};

/**
 * Part-to-whole view of the authorized queue across the four lifecycle stages, and the stage filter
 * itself. Each stage is a segment and a labelled option with its count, so the composition never
 * depends on color alone.
 */
export function QueueComposition({
  stageCounts,
  selected,
  onSelect,
}: {
  /** Exact counts per stage, from the database (not from a loaded page of rows). Null until loaded. */
  stageCounts: Partial<Record<TicketStatus, number>> | null;
  selected: QueueStage;
  onSelect: (stage: QueueStage) => void;
}) {
  const { colors } = useAppTheme();
  const [hovered, setHovered] = useState<TicketStatus | null>(null);
  const count = (status: TicketStatus) => stageCounts?.[status] ?? 0;
  const total = TICKET_STATUSES.reduce((sum, status) => sum + count(status), 0);
  const open = ACTIVE_TICKET_STATUSES.reduce((sum, status) => sum + count(status), 0);
  const summary = total === 0
    ? 'No requests are in your authorized queue yet.'
    : `${total} request${total === 1 ? '' : 's'} in your authorized queue: ${TICKET_STATUSES.map(status => STAGE_PHRASE[status](count(status))).join(', ')}.`;

  const included = (status: TicketStatus) => selected === 'all' || (selected === 'open' ? status !== 'resolved' : selected === status);
  const options: { value: QueueStage; label: string; count: number; status?: TicketStatus }[] = [
    { value: 'open', label: 'All open', count: open },
    ...TICKET_STATUSES.map(status => ({ value: status, label: STATUS_LABEL[status], count: count(status), status })),
    { value: 'all', label: 'Everything', count: total },
  ];

  return (
    <SurfaceCard style={styles.card}>
      <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>Queue at a glance</Text>

      <View accessible accessibilityRole="image" accessibilityLabel={summary} style={[styles.track, { backgroundColor: total ? 'transparent' : colors.muted }]}>
        {TICKET_STATUSES.filter(status => count(status) > 0).map(status => (
          <View
            key={status}
            style={[
              styles.segment,
              INTERACTIVE_TRANSITION,
              {
                flexGrow: count(status),
                backgroundColor: ticketStatusColor(status, colors),
                opacity: hovered ? (hovered === status ? 1 : 0.3) : included(status) ? 1 : 0.3,
              },
            ]}
          />
        ))}
      </View>

      <View accessibilityRole="radiogroup" accessibilityLabel="Filter the queue by stage" style={styles.legend}>
        {options.map(option => {
          const active = selected === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onSelect(option.value)}
              onHoverIn={() => setHovered(option.status ?? null)}
              onHoverOut={() => setHovered(null)}
              accessibilityRole="radio"
              aria-checked={active}
              style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                styles.option,
                INTERACTIVE_TRANSITION,
                {
                  backgroundColor: active ? colors.primary : state.hovered ? colors.surfaceMuted : 'transparent',
                  borderColor: active ? colors.primary : colors.border,
                },
                state.pressed && styles.pressed,
              ]}>
              {active
                ? <AcademicIcon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} color={colors.onPrimary} />
                : option.status ? <View style={[styles.swatch, { backgroundColor: ticketStatusColor(option.status, colors) }]} /> : null}
              <Text style={[styles.optionLabel, { color: active ? colors.onPrimary : colors.navy }]} numberOfLines={1}>{option.label}</Text>
              {stageCounts ? <Text style={[styles.optionCount, { color: active ? colors.onPrimary : colors.textSecondary }]}>{option.count}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  track: { flexDirection: 'row', height: 12, gap: 2, borderRadius: 4, overflow: 'hidden' },
  segment: { height: '100%', minWidth: 6 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  option: { minHeight: 38, paddingHorizontal: 13, borderRadius: Radius.pill, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  optionLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  optionCount: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500', fontVariant: ['tabular-nums'] },
  pressed: { transform: [{ scale: 0.97 }] },
});
