import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import {
  AcademicIcon,
  ActionButton,
  EmptyState,
  FilterChips,
  INTERACTIVE_TRANSITION,
  ListCard,
  Notice,
  RoleHeroHeader,
  SectionHeader,
  SurfaceCard,
  TextField,
  heading,
  type AcademicIconName,
} from '@/components/ui/academic-ui';
import { CheckChips } from '@/components/ui/choice';
import { DateBlock } from '@/components/ui/date-block';
import DateTimeField from '@/components/ui/date-time-field';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAuth, type UserProfile } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { fromLocalInputValue, sameDay, startOfDay, toLocalInputValue } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

type Category = 'deadline' | 'add_drop' | 'event' | 'holiday' | 'schedule';
type Role = UserProfile['role'];

interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  category: Category;
  starts_at: string;
  ends_at: string | null;
  audience_roles: Role[];
}

const CATEGORY_LABEL: Record<Category, string> = {
  deadline: 'Deadline',
  add_drop: 'Add/drop period',
  event: 'CAS event',
  holiday: 'No classes',
  schedule: 'Schedule notice',
};

const AUDIENCE: { value: Role; label: string }[] = [
  { value: 'student', label: 'Students' },
  { value: 'faculty', label: 'Faculty' },
  { value: 'staff', label: 'Staff' },
  { value: 'super_admin', label: 'Administrators' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function useCategoryColor() {
  const { colors } = useAppTheme();
  return (category: Category) => ({
    deadline: colors.statusAction,
    add_drop: colors.accent,
    event: colors.primary,
    holiday: colors.textTertiary,
    schedule: colors.success,
  }[category] ?? colors.textTertiary);
}

function monthGrid(anchor: Date) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
}

/** The weekday and time; the date itself is on the date block beside it. */
function formatEventTime(event: CalendarEvent) {
  const start = new Date(event.starts_at);
  const time = start.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  const allDay = start.getHours() === 0 && start.getMinutes() === 0;
  const weekday = start.toLocaleDateString('en-PH', { weekday: 'long' });
  if (!event.ends_at) return allDay ? weekday : `${weekday}, ${time}`;
  const end = new Date(event.ends_at);
  if (sameDay(start, end)) return `${weekday}, ${time} to ${end.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}`;
  return `${weekday} to ${end.toLocaleDateString('en-PH', { weekday: 'long', month: 'short', day: 'numeric' })}`;
}

export default function CalendarScreen() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;
  const compact = width < Layout.compactBreakpoint;
  const canManage = (profile?.role === 'staff' || profile?.role === 'super_admin') && profile.hasActiveCasAccess;
  const categoryColor = useCategoryColor();

  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [selected, setSelected] = useState<Date | null>(null);
  const [filter, setFilter] = useState<'all' | Category>('all');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const grid = useMemo(() => monthGrid(anchor), [anchor]);

  const load = useCallback(async () => {
    const from = grid[0];
    const to = new Date(grid[41]);
    to.setDate(to.getDate() + 1);
    const { data, error: loadError } = await supabase
      .from('academic_calendar_events')
      .select('id, title, description, category, starts_at, ends_at, audience_roles')
      .eq('state', 'published')
      .gte('starts_at', from.toISOString())
      .lt('starts_at', to.toISOString())
      .order('starts_at', { ascending: true });
    setError(loadError ? 'The calendar could not be loaded. Try again.' : null);
    setEvents((data as CalendarEvent[] | null) ?? []);
  }, [grid]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function archive(event: CalendarEvent) {
    const { error: archiveError } = await supabase
      .from('academic_calendar_events')
      .update({ state: 'archived' })
      .eq('id', event.id);
    if (archiveError) {
      setNotice(null);
      setError('That event could not be removed. Your account may not have permission.');
      return;
    }
    setNotice(`"${event.title}" was removed from the calendar.`);
    await load();
  }

  const filtered = events.filter(event => filter === 'all' || event.category === filter);
  const monthEvents = filtered.filter(event => new Date(event.starts_at).getMonth() === anchor.getMonth());
  const agenda = selected ? filtered.filter(event => sameDay(new Date(event.starts_at), selected)) : monthEvents;
  const monthLabel = anchor.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
  const today = startOfDay(new Date());
  // Weeks that belong wholly to the next month are left out.
  const weeks = Math.ceil((new Date(anchor.getFullYear(), anchor.getMonth(), 1).getDay() + new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate()) / 7);
  const days = grid.slice(0, weeks * 7);

  function shiftMonth(delta: number) {
    setSelected(null);
    setAnchor(current => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  // Only the types this month has, and the one being filtered by.
  const counts = (Object.keys(CATEGORY_LABEL) as Category[]).map(category => ({
    value: category,
    label: CATEGORY_LABEL[category],
    count: events.filter(event => event.category === category && new Date(event.starts_at).getMonth() === anchor.getMonth()).length,
  })).filter(option => option.count > 0 || option.value === filter);

  return (
    <Screen>
      <KeyboardScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title="Academic calendar"
          subtitle="Deadlines, add/drop periods, class suspensions and events from the CAS office."
          right={canManage && !composing ? (
            <ActionButton label="Add event" icon={{ ios: 'calendar.badge.plus', android: 'event', web: 'event' }} onPress={() => { setComposing(true); setNotice(null); }} />
          ) : undefined}
        />

        {notice ? <Notice tone="success" message={notice} /> : null}
        {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        {composing && canManage && profile ? (
          <EventComposer
            authorId={profile.id}
            onCancel={() => setComposing(false)}
            onCreated={async (title, startsAt) => {
              setComposing(false);
              setNotice(`"${title}" is now on the calendar.`);
              setAnchor(new Date(startsAt.getFullYear(), startsAt.getMonth(), 1));
              setSelected(startOfDay(startsAt));
              await load();
            }}
          />
        ) : null}

        {counts.length > 1 || filter !== 'all' ? (
          <FilterChips
            label="Event type"
            value={filter}
            onChange={setFilter}
            options={[{ value: 'all', label: 'All types', count: events.filter(event => new Date(event.starts_at).getMonth() === anchor.getMonth()).length }, ...counts]}
          />
        ) : null}

        <View style={[styles.layout, wide && styles.layoutWide]}>
          <SurfaceCard style={[styles.monthCard, wide && styles.monthCardWide]}>
            <View style={styles.monthHeader}>
              <Text {...heading(2)} accessibilityLiveRegion="polite" style={[styles.monthTitle, compact && styles.monthTitleCompact, { color: colors.navy }]}>{monthLabel}</Text>
              <View style={styles.monthNav}>
                <ActionButton label="Today" variant="secondary" size="sm" onPress={() => { setAnchor(today); setSelected(today); }} />
                <MonthButton label="Previous month" icon={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} onPress={() => shiftMonth(-1)} />
                <MonthButton label="Next month" icon={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} onPress={() => shiftMonth(1)} />
              </View>
            </View>
            <View style={styles.weekRow} aria-hidden>
              {WEEKDAYS.map(day => (
                <Text key={day} style={[styles.weekday, compact && styles.weekdayCompact, { color: colors.textSecondary }]}>{compact ? day.charAt(0) : day}</Text>
              ))}
            </View>
            <View style={styles.grid}>
              {days.map(day => {
                const inMonth = day.getMonth() === anchor.getMonth();
                const dayEvents = filtered.filter(event => sameDay(new Date(event.starts_at), day));
                const isToday = sameDay(day, today);
                const isSelected = selected ? sameDay(day, selected) : false;
                return (
                  <Pressable
                    key={day.toISOString()}
                    accessibilityRole="button"
                    accessibilityLabel={[
                      day.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' }),
                      ...dayEvents.map(event => event.title),
                      isToday ? 'today' : null,
                    ].filter(Boolean).join(', ')}
                    {...{ 'aria-pressed': isSelected }}
                    onPress={() => setSelected(current => (current && sameDay(current, day) ? null : day))}
                    style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                      styles.cell,
                      compact ? styles.cellCompact : styles.cellRegular,
                      INTERACTIVE_TRANSITION,
                      { borderColor: colors.border },
                      state.hovered && { backgroundColor: colors.surfaceMuted },
                      isSelected && { backgroundColor: colors.accentSoft },
                    ]}>
                    <View style={[styles.dayNumberWrap, isToday && { backgroundColor: colors.primary }]}>
                      <Text style={[styles.dayNumber, { color: isToday ? colors.onPrimary : inMonth ? colors.navy : colors.textTertiary }, !inMonth && styles.dayNumberOutside]}>{day.getDate()}</Text>
                    </View>
                    {compact ? (
                      <View style={styles.dots}>
                        {dayEvents.slice(0, 3).map(event => <View key={event.id} style={[styles.dot, { backgroundColor: categoryColor(event.category) }]} />)}
                      </View>
                    ) : (
                      <View style={styles.cellEvents}>
                        {dayEvents.slice(0, 2).map(event => (
                          <View key={event.id} style={styles.cellEvent}>
                            <View style={[styles.cellDot, { backgroundColor: categoryColor(event.category) }]} />
                            <Text numberOfLines={2} style={[styles.cellEventText, { color: colors.text }]}>{event.title}</Text>
                          </View>
                        ))}
                        {dayEvents.length > 2 ? <Text style={[styles.more, { color: colors.textSecondary }]}>{dayEvents.length - 2} more</Text> : null}
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </SurfaceCard>

          <View style={[screenStyles.section, wide && styles.agendaWide]}>
            <SectionHeader
              title={selected ? selected.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' }) : `Dates in ${anchor.toLocaleDateString('en-PH', { month: 'long' })}`}
              description={selected ? undefined : 'Select a day to narrow the list.'}
              action={selected ? 'Show whole month' : undefined}
              onAction={selected ? () => setSelected(null) : undefined}
            />
            {loading ? (
              <SurfaceCard style={styles.listCard}><SkeletonRows rows={2} label="Loading official dates" /></SurfaceCard>
            ) : agenda.length > 0 ? (
              <ListCard>
                {agenda.map(event => (
                  <View key={event.id} style={styles.event}>
                    <DateBlock iso={event.starts_at} />
                    <View style={styles.eventBody}>
                      <Text {...heading(3)} style={[styles.eventTitle, { color: colors.navy }]}>{event.title}</Text>
                      <View style={styles.eventMeta}>
                        <View style={[styles.cellDot, styles.eventDot, { backgroundColor: categoryColor(event.category) }]} />
                        <Text style={[styles.eventWhen, { color: colors.textSecondary }]}>{CATEGORY_LABEL[event.category]}, {formatEventTime(event)}</Text>
                      </View>
                      {event.description ? <Text style={[styles.eventDescription, { color: colors.text }]}>{event.description}</Text> : null}
                      {canManage ? (
                        <View style={styles.eventFooter}>
                          <Text style={[styles.eventAudience, { color: colors.textSecondary }]}>
                            For {event.audience_roles.map(role => AUDIENCE.find(item => item.value === role)?.label.toLowerCase() ?? role).join(', ')}
                          </Text>
                          <ConfirmRemove title={event.title} onConfirm={() => archive(event)} />
                        </View>
                      ) : null}
                    </View>
                  </View>
                ))}
              </ListCard>
            ) : error ? (
              <Text style={[styles.quiet, { color: colors.textSecondary }]}>Official dates are unavailable right now.</Text>
            ) : (
              <EmptyState
                title={selected ? 'Nothing scheduled this day' : 'No dates published for this month'}
                message={canManage ? 'Add an official date so students and faculty see it here and in their inbox.' : 'Official CAS dates appear here once the college office publishes them.'}
                icon={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }}
              />
            )}
          </View>
        </View>
      </KeyboardScrollView>
    </Screen>
  );
}

function MonthButton({ label, icon, onPress }: { label: string; icon: AcademicIconName; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.navButton,
        INTERACTIVE_TRANSITION,
        { borderColor: colors.borderStrong, backgroundColor: state.hovered ? colors.surfaceMuted : colors.surface },
        state.pressed && styles.pressed,
      ]}>
      <AcademicIcon name={icon} size={17} color={colors.navy} />
    </Pressable>
  );
}

function ConfirmRemove({ title, onConfirm }: { title: string; onConfirm: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirming) return <ActionButton label="Remove" accessibilityLabel={`Remove ${title}`} variant="ghost" size="sm" flush onPress={() => setConfirming(true)} />;
  return (
    <View style={styles.confirmRow}>
      <ActionButton label="Keep" variant="secondary" size="sm" onPress={() => setConfirming(false)} disabled={busy} />
      <ActionButton label="Remove event" variant="danger" size="sm" loading={busy} onPress={async () => { setBusy(true); await onConfirm(); setBusy(false); setConfirming(false); }} />
    </View>
  );
}

function EventComposer({ authorId, onCancel, onCreated }: {
  authorId: string;
  onCancel: () => void;
  onCreated: (title: string, startsAt: Date) => Promise<void>;
}) {
  const { colors } = useAppTheme();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('deadline');
  const [startsAt, setStartsAt] = useState(() => toLocalInputValue(new Date(new Date().setHours(9, 0, 0, 0))));
  const [endsAt, setEndsAt] = useState('');
  const [description, setDescription] = useState('');
  const [audience, setAudience] = useState<Role[]>(['student', 'faculty']);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAudience(role: Role) {
    setAudience(current => current.includes(role) ? current.filter(item => item !== role) : [...current, role]);
  }

  async function save() {
    setError(null);
    const start = fromLocalInputValue(startsAt);
    const end = endsAt ? fromLocalInputValue(endsAt) : null;
    if (title.trim().length < 3) { setError('Give the event a title of at least 3 characters.'); return; }
    if (!start) { setError('Enter a valid start date and time.'); return; }
    if (endsAt && !end) { setError('Enter a valid end date and time, or leave it empty.'); return; }
    if (end && end < start) { setError('The end must be after the start.'); return; }
    if (audience.length === 0) { setError('Choose at least one audience.'); return; }
    setSaving(true);
    const { error: insertError } = await supabase.from('academic_calendar_events').insert({
      title: title.trim(),
      description: description.trim() || null,
      category,
      starts_at: start.toISOString(),
      ends_at: end ? end.toISOString() : null,
      audience_roles: audience,
      created_by: authorId,
      state: 'published',
    });
    setSaving(false);
    if (insertError) {
      setError('The event was not saved. Check your connection and permissions, then try again.');
      return;
    }
    await onCreated(title.trim(), start);
  }

  return (
    <SurfaceCard style={styles.composer}>
      <SectionHeader title="Add an official date" description="Published immediately to the selected audiences." />
      <TextField label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Last day to file subject overload requests" maxLength={160} />
      <View style={styles.composerGroup}>
        <Text style={[styles.fieldLabel, { color: colors.navy }]}>Type</Text>
        <FilterChips label="Event type" value={category} onChange={setCategory} options={(Object.keys(CATEGORY_LABEL) as Category[]).map(value => ({ value, label: CATEGORY_LABEL[value] }))} />
      </View>
      <View style={styles.composerRow}>
        <DateTimeField label="Starts" value={startsAt} onChange={setStartsAt} />
        <DateTimeField label="Ends (optional)" value={endsAt} onChange={setEndsAt} min={startsAt} />
      </View>
      <TextField label="Details (optional)" value={description} onChangeText={setDescription} multiline maxLength={1000} placeholder="What students or faculty need to do" />
      <View style={styles.composerGroup}>
        <Text style={[styles.fieldLabel, { color: colors.navy }]}>Visible to</Text>
        <CheckChips label="Visible to" options={AUDIENCE} values={audience} onToggle={toggleAudience} disabled={saving} />
      </View>
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.composerActions}>
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} disabled={saving} />
        <ActionButton label="Publish date" onPress={save} loading={saving} />
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.97 }] },
  listCard: { padding: 0 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  layout: { gap: Spacing.four },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  monthCard: { padding: Spacing.three, gap: Spacing.two },
  monthCardWide: { flex: 1.6 },
  monthHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap', marginBottom: Spacing.one },
  monthTitle: { fontFamily: Fonts.display, fontSize: 24, lineHeight: 30, fontWeight: '600', letterSpacing: -0.4 },
  monthTitleCompact: { fontSize: 20, lineHeight: 28 },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navButton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, paddingLeft: 10, fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500', paddingVertical: 4 },
  weekdayCompact: { paddingLeft: 0, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, borderTopWidth: 1, padding: 4, gap: 3 },
  cellRegular: { minHeight: 88 },
  cellCompact: { minHeight: 48, alignItems: 'center' },
  dayNumberWrap: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dayNumber: { fontFamily: Fonts.display, fontSize: TypeScale.body, fontWeight: '600', fontVariant: ['lining-nums', 'tabular-nums'] },
  dayNumberOutside: { fontWeight: '400' },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  cellEvents: { width: '100%', gap: 3 },
  cellEvent: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingLeft: 6 },
  cellDot: { width: 7, height: 7, borderRadius: 4, marginTop: 5 },
  cellEventText: { flex: 1, fontFamily: Fonts.sans, fontSize: 12, lineHeight: 16 },
  more: { fontFamily: Fonts.sans, fontSize: 12, lineHeight: 16, paddingLeft: 19 },
  agendaWide: { flex: 1, minWidth: 300 },
  event: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  eventBody: { flex: 1, minWidth: 0, gap: 2 },
  eventTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600' },
  eventMeta: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  eventDot: { marginTop: 6 },
  eventWhen: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 19 },
  eventDescription: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, marginTop: 2, maxWidth: ReadableWidth },
  eventFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.two, flexWrap: 'wrap' },
  eventAudience: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 19, flexGrow: 1 },
  confirmRow: { flexDirection: 'row', gap: 6 },
  composer: { gap: Spacing.three, padding: Spacing.four, maxWidth: 860 },
  composerGroup: { gap: 8 },
  composerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  composerActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
  fieldLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
});
