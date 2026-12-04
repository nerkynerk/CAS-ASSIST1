import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { RoomSlip } from '@/components/classes/room-slip';
import { ActionButton, StatusBadge, SurfaceCard, heading } from '@/components/ui/academic-ui';
import { RoomPlate } from '@/components/ui/room-plate';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import {
  classLabel,
  formatChangeWindow,
  formatClassTime,
  manilaWeekday,
  meetsOn,
  type ClassSession,
  type RoomChange,
} from '@/lib/classes';

/** A student's classes for today (or the whole term), with the room each one meets in right now. */
export function MyClassesCard({ classes, initialView = 'today', loading = false, failed = false }: {
  classes: ClassSession[];
  initialView?: 'today' | 'all';
  loading?: boolean;
  failed?: boolean;
}) {
  const { colors } = useAppTheme();
  const [showAll, setShowAll] = useState(initialView === 'all');
  const today = manilaWeekday();
  const todays = classes.filter(session => meetsOn(session, today));
  const visible = showAll ? classes : todays;

  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.head}>
        <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>{showAll ? 'All my classes' : 'My classes today'}</Text>
        {classes.length ? (
          <ActionButton label={showAll ? 'Today only' : 'All classes'} variant="ghost" size="sm" onPress={() => setShowAll(value => !value)} style={styles.toggle} />
        ) : null}
      </View>
      {loading ? <SkeletonRows rows={2} label="Loading your classes" /> : failed || visible.length === 0 ? (
        <Text style={[styles.quiet, { color: colors.textSecondary }]}>
          {failed
            ? 'Your classes could not be loaded.'
            : classes.length === 0
              ? 'Your classes appear here once the CAS office records your enrollment in class sections.'
              : 'No classes today.'}
        </Text>
      ) : visible.map((session, index) => {
        const moved = session.active_change !== null;
        return (
          <View key={session.assignment_id} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
            <View style={styles.copy}>
              <Text style={[styles.time, { color: colors.textSecondary }]}>
                {formatClassTime(session)}{showAll && session.day_pattern ? `, ${session.day_pattern}` : ''}
              </Text>
              <Text style={[styles.subject, { color: colors.navy }]} numberOfLines={1}>{classLabel(session)}</Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>
                {session.subject_title}{session.faculty_name ? `, ${session.faculty_name}` : ''}
              </Text>
            </View>
            <View style={styles.room}>
              {session.current_room
                ? <RoomPlate room={session.current_room} tone={moved ? 'moved' : 'plain'} />
                : <Text style={[styles.meta, { color: colors.textSecondary }]}>Room to be announced</Text>}
              {moved ? <Text style={[styles.movedNote, { color: colors.textSecondary }]}>{session.scheduled_room ? `Usually ${session.scheduled_room}` : 'Moved'}</Text> : null}
            </View>
          </View>
        );
      })}
    </SurfaceCard>
  );
}

/** One room change for a student's class, with acknowledgement. */
export function RoomChangeSlip({ session, change, upcoming, acknowledged, acknowledging, canAcknowledge, onAcknowledge }: {
  session: ClassSession;
  change: RoomChange;
  upcoming: boolean;
  acknowledged: boolean;
  acknowledging: boolean;
  canAcknowledge: boolean;
  onAcknowledge: () => void;
}) {
  return (
    <RoomSlip
      title={classLabel(session)}
      badge={<StatusBadge label={upcoming ? 'Upcoming' : change.kind === 'permanent' ? 'New room' : 'Today'} tone="warning" />}
      from={change.original_room ?? session.scheduled_room ?? 'Not recorded'}
      to={change.new_room}
      upcoming={upcoming}
      when={formatChangeWindow(change)}
      note={[change.reason, session.faculty_name ? `Posted by ${session.faculty_name}` : null].filter(Boolean).join('. ')}
      acknowledged={acknowledged}
      acknowledging={acknowledging}
      canAcknowledge={canAcknowledge}
      onAcknowledge={onAcknowledge}
    />
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, paddingVertical: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, paddingHorizontal: 20, paddingVertical: Spacing.two },
  title: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  toggle: { marginRight: -14 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: ReadableWidth, paddingHorizontal: 20, paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: 20, paddingVertical: 12 },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  time: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500', fontVariant: ['tabular-nums'] },
  subject: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600' },
  meta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  room: { alignItems: 'flex-end', gap: 3, flexShrink: 0, maxWidth: '46%' },
  movedNote: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17, fontWeight: '500' },
});
