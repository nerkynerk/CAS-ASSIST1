import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import DateTimeField from '@/components/ui/date-time-field';
import { ActionButton, FilterChips, INTERACTIVE_TRANSITION, Notice, SearchField, SectionHeader, SurfaceCard, TextField } from '@/components/ui/academic-ui';
import { ChoiceCards } from '@/components/ui/choice';
import { Disclosure } from '@/components/ui/disclosure';
import { RoomMove } from '@/components/ui/room-plate';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Layout, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { classLabel, formatChangeWindow, isUpcoming, type ClassSession } from '@/lib/classes';
import { fromLocalInputValue, toLocalInputValue } from '@/lib/dates';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

interface CampusRoom { code: string; name: string; building: string | null }

type ChangeKind = 'temporary' | 'permanent';

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59);
}

/**
 * Faculty room change (paper §3.8.2): pick one of your classes, pick the new
 * room from the verified list, and say whether the change is for a period or
 * from now on. Only the actively enrolled students of that class are notified.
 */
export function RoomChangeForm({ classes, initialClassId, onPublished, onCancel }: {
  classes: ClassSession[];
  initialClassId: string | null;
  /** `notified` is false when no enrolled student received it; that outcome must stay on screen. */
  onPublished: (message: string, notified: boolean) => void;
  onCancel: () => void;
}) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  const [rooms, setRooms] = useState<CampusRoom[] | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [classId, setClassId] = useState<string | null>(initialClassId);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<ChangeKind>('temporary');
  const [effectiveAt, setEffectiveAt] = useState(() => toLocalInputValue(new Date()));
  const [expiresAt, setExpiresAt] = useState(() => toLocalInputValue(endOfDay(new Date())));
  const [reason, setReason] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.from('campus_rooms').select('code, name, building').eq('is_active', true).order('code').then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) setRoomError(describeError(loadError, 'The room list could not be loaded. Refresh and try again.'));
      setRooms((data as CampusRoom[] | null) ?? []);
    });
    return () => { active = false; };
  }, []);

  const selected = classes.find(session => session.assignment_id === classId) ?? null;
  const visibleRooms = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (rooms ?? [])
      .filter(room => room.code !== selected?.current_room)
      .filter(room => !needle || `${room.code} ${room.name} ${room.building ?? ''}`.toLowerCase().includes(needle))
      .slice(0, 40);
  }, [rooms, search, selected?.current_room]);

  const startsAt = fromLocalInputValue(effectiveAt);
  const endsAt = kind === 'temporary' ? fromLocalInputValue(expiresAt) : null;

  function changeEffective(value: string) {
    setEffectiveAt(value);
    const start = fromLocalInputValue(value);
    if (start) setExpiresAt(toLocalInputValue(endOfDay(start)));
  }

  async function publish() {
    if (posting) return;
    setError(null);
    if (!selected) { setError('Choose one of your classes.'); return; }
    if (!roomCode) { setError('Choose the new room from the verified room list.'); return; }
    const effective = fromLocalInputValue(effectiveAt);
    if (!effective) { setError('Enter when the change takes effect.'); return; }
    const expires = kind === 'temporary' ? fromLocalInputValue(expiresAt) : null;
    if (kind === 'temporary' && (!expires || expires <= effective)) { setError('A temporary change must end after it starts.'); return; }

    setPosting(true);
    const { data, error: rpcError } = await supabase.rpc('publish_room_change', {
      p_assignment_id: selected.assignment_id,
      p_room_code: roomCode,
      p_kind: kind,
      p_effective_at: effective.toISOString(),
      p_expires_at: expires ? expires.toISOString() : null,
      p_reason: reason.trim() || null,
    });
    setPosting(false);
    if (rpcError || !data) {
      setError(describeError(rpcError, 'The room change was not published. Try again.'));
      return;
    }
    requestPushDelivery();
    const recipients = (data as { recipients: number }).recipients;
    onPublished(recipients
      ? `Room change for ${classLabel(selected)} published. ${recipients} enrolled student${recipients === 1 ? ' was' : 's were'} notified.`
      : `Room change for ${classLabel(selected)} published. No students are enrolled in this class in CAS Assist yet, so nobody was notified.`, recipients > 0);
  }

  return (
    <SurfaceCard style={[styles.form, compact && styles.formCompact]}>
      <SectionHeader title="1. Class" />
      {classes.length === 0 ? (
        <Text style={[styles.text, { color: colors.textSecondary }]}>The CAS office assigns your classes. Once assigned, you can post room changes for them.</Text>
      ) : (
        <ChoiceCards
          label="Class"
          options={classes.map(session => ({
            value: session.assignment_id,
            label: `${classLabel(session)}, ${session.subject_title}`,
            description: `Meets in ${session.current_room ?? 'no room yet'}${session.enrolled_count !== null ? `, ${session.enrolled_count} enrolled` : ''}`,
          }))}
          value={classId ?? ''}
          onChange={value => { setClassId(value); setRoomCode(null); }}
          disabled={posting}
        />
      )}

      <SectionHeader title="2. New room" description="Only rooms on the verified CAS list can be chosen." />
      {roomError ? <Notice tone="error" message={roomError} /> : null}
      {rooms === null ? <SkeletonBlock label="Loading the room list" lines={2} /> : rooms.length === 0 ? (
        roomError ? null : <Notice tone="warning" message="The verified room list is empty. Ask the CAS office to add rooms under Management, Rooms." />
      ) : (
        <>
          <SearchField value={search} onChangeText={setSearch} placeholder="Search room code, name or building" label="Search rooms" style={compact ? undefined : styles.search} />
          <View style={styles.roomGrid} accessibilityRole="radiogroup" accessibilityLabel="New room">
            {visibleRooms.map(room => {
              const active = room.code === roomCode;
              return (
                <Pressable
                  key={room.code}
                  accessibilityRole="radio"
                  aria-checked={active}
                  accessibilityLabel={`${room.code}, ${room.name}`}
                  onPress={() => setRoomCode(room.code)}
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                    styles.room,
                    INTERACTIVE_TRANSITION,
                    { backgroundColor: active ? colors.mint : state.hovered ? colors.surfaceMuted : colors.surface, borderColor: active ? colors.accent : colors.borderStrong },
                    state.pressed && styles.pressed,
                  ]}>
                  <Text style={[styles.roomCode, { color: colors.navy }]}>{room.code}</Text>
                  {room.name !== room.code || room.building ? (
                    <Text style={[styles.roomName, { color: colors.textSecondary }]} numberOfLines={1}>
                      {[room.name !== room.code ? room.name : null, room.building].filter(Boolean).join(', ')}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          {visibleRooms.length === 0 ? <Text style={[styles.text, { color: colors.textSecondary }]}>No room matches. Ask the CAS office to add it to the list.</Text> : null}
        </>
      )}

      <SectionHeader title="3. When" />
      <FilterChips
        label="Kind of change"
        value={kind}
        onChange={setKind}
        options={[{ value: 'temporary', label: 'For a period' }, { value: 'permanent', label: 'From now on' }]}
      />
      <View style={styles.dates}>
        <DateTimeField label="Takes effect" value={effectiveAt} onChange={changeEffective} />
        {kind === 'temporary' ? (
          <DateTimeField label="Until" value={expiresAt} onChange={setExpiresAt} hint="Defaults to the end of that day. At most 14 days." />
        ) : null}
      </View>
      <Text style={[styles.text, { color: colors.textSecondary }]}>
        {kind === 'temporary'
          ? 'After the end time the class goes back to its usual room automatically.'
          : 'The class meets in the new room from this time on, until another change.'}
      </Text>

      <TextField label="Reason (optional)" placeholder="For example, aircon repair in the usual room" value={reason} onChangeText={setReason} maxLength={300} />

      {/* What is about to be published, so a wrong class or room is caught before students are notified. */}
      <Disclosure open={Boolean(selected && roomCode)} gap={Spacing.three}>
        {selected && roomCode ? (
          <View style={[styles.preview, { backgroundColor: colors.surfaceMuted }]}>
            <Text style={[styles.previewTitle, { color: colors.navy }]}>{classLabel(selected)}</Text>
            <View style={styles.previewBody}>
              <RoomMove from={selected.current_room ?? 'No room yet'} fromLabel="Now" to={roomCode} upcoming={Boolean(startsAt && isUpcoming(startsAt.toISOString()))} />
              {startsAt && (kind === 'permanent' || endsAt) ? (
                <Text style={[styles.previewWhen, { color: colors.navy }]}>
                  {formatChangeWindow({ id: '', kind, new_room: roomCode, effective_at: startsAt.toISOString(), expires_at: endsAt ? endsAt.toISOString() : null, reason: null })}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </Disclosure>

      {error ? <Notice tone="error" message={error} /> : null}
      <View style={[styles.actions, compact && styles.actionsCompact]}>
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} disabled={posting} />
        <ActionButton label="Publish room change" onPress={publish} loading={posting} disabled={classes.length === 0} />
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  form: { maxWidth: 960, gap: Spacing.three, padding: Spacing.four },
  formCompact: { padding: Spacing.three },
  text: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, maxWidth: ReadableWidth },
  pressed: { transform: [{ scale: 0.97 }] },
  search: { maxWidth: 420 },
  roomGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  room: { minWidth: 110, maxWidth: 240, minHeight: 52, justifyContent: 'center', borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, gap: 1 },
  roomCode: { fontFamily: Fonts.display, fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['lining-nums', 'tabular-nums'] },
  roomName: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  preview: { gap: 10, borderRadius: Radius.tile, paddingHorizontal: 18, paddingVertical: 16 },
  previewTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  previewBody: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: Spacing.four, rowGap: 10 },
  previewWhen: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500', minHeight: 44, paddingTop: 12 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two, flexWrap: 'wrap' },
  actionsCompact: { flexDirection: 'column-reverse', alignItems: 'stretch', flexWrap: 'nowrap' },
});
