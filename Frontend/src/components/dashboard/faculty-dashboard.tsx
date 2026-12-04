import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { RoomChangeForm } from '@/components/classes/room-change-form';
import { DashboardNotices, fetchDashboardNotices, type DashboardNotice } from '@/components/dashboard/dashboard-notices';
import {
  ActionButton,
  EmptyState,
  FilterChips,
  ListCard,
  Notice,
  RoleHeroHeader,
  SectionHeader,
  StatStrip,
  StatusBadge,
  SurfaceCard,
  TextField,
  heading,
} from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { RoomMove, RoomPlate } from '@/components/ui/room-plate';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { classLabel, fetchMyClasses, formatChangeWindow, formatClassTime, manilaWeekday, meetsOn, type ClassSession } from '@/lib/classes';
import { dayGreeting } from '@/lib/dates';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { showToast } from '@/lib/toast';

interface PostedChange {
  id: string;
  subject_code: string | null;
  section_code: string | null;
  original_room: string;
  new_room: string;
  change_kind: 'temporary' | 'permanent';
  effective_at: string;
  expires_at: string | null;
  cancelled_at: string | null;
  ack_count: number;
}

type ScheduleView = 'today' | 'week';

function changeState(change: PostedChange, now = Date.now()): { label: string; tone: 'warning' | 'success' | 'muted' | 'blue'; open: boolean } {
  if (change.cancelled_at) return { label: 'Cancelled', tone: 'muted', open: false };
  if (change.expires_at && new Date(change.expires_at).getTime() <= now) return { label: 'Ended', tone: 'muted', open: false };
  if (new Date(change.effective_at).getTime() > now) return { label: 'Upcoming', tone: 'blue', open: true };
  return { label: change.change_kind === 'permanent' ? 'In effect from now on' : 'In effect', tone: 'warning', open: true };
}

function confirmedText(count: number, open: boolean) {
  if (count === 0) return open ? 'No student has confirmed yet.' : 'No student confirmed.';
  return `${count} ${count === 1 ? 'student' : 'students'} confirmed they saw it.`;
}

/** Sections that did not load, so none of them claims to be empty. */
type Failed = { notices: boolean; classes: boolean; changes: boolean };
const NOTHING_FAILED: Failed = { notices: false, classes: false, changes: false };

export default function FacultyDashboard() {
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;

  const [view, setView] = useState<'main' | 'room-change'>('main');
  const [scheduleView, setScheduleView] = useState<ScheduleView>('today');
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [changes, setChanges] = useState<PostedChange[]>([]);
  const [announcements, setAnnouncements] = useState<DashboardNotice[]>([]);
  const [failed, setFailed] = useState<Failed>(NOTHING_FAILED);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formClassId, setFormClassId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [unsentWarning, setUnsentWarning] = useState<string | null>(null);
  const [cancelPending, setCancelPending] = useState(false);
  const changesRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const profileId = profile?.id;
  const canPost = Boolean(profile?.hasActiveCasAccess);

  const fetchChanges = useCallback(async () => {
    if (!profileId) return;
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const { data: logs, error } = await supabase
      .from('spatial_logs')
      .select('id, subject_code, section_code, original_room, new_room, change_kind, effective_at, expires_at, cancelled_at')
      .eq('faculty_id', profileId)
      .or(`effective_at.gte.${since},expires_at.is.null`)
      .order('effective_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    const rows = (logs as Omit<PostedChange, 'ack_count'>[] | null) ?? [];
    if (!rows.length) { setChanges([]); return; }
    const { data: acks } = await supabase.from('spatial_log_acknowledgments').select('spatial_log_id').in('spatial_log_id', rows.map(row => row.id));
    const counts: Record<string, number> = {};
    for (const ack of (acks ?? []) as { spatial_log_id: string }[]) counts[ack.spatial_log_id] = (counts[ack.spatial_log_id] ?? 0) + 1;
    setChanges(rows.map(row => ({ ...row, ack_count: counts[row.id] ?? 0 })));
  }, [profileId]);

  const fetchData = useCallback(async () => {
    const [schedule, changeResult, annRes] = await Promise.all([
      fetchMyClasses().then(rows => ({ rows, error: null as unknown }), (error: unknown) => ({ rows: [] as ClassSession[], error })),
      fetchChanges().then(() => null, (error: unknown) => error),
      fetchDashboardNotices(),
    ]);
    setClasses(schedule.rows);
    setAnnouncements((annRes.data as DashboardNotice[] | null) ?? []);
    setFailed({ notices: Boolean(annRes.error), classes: Boolean(schedule.error), changes: Boolean(changeResult) });
    const firstError = schedule.error ?? changeResult ?? annRes.error;
    setLoadError(firstError ? describeError(firstError, 'Some of your dashboard could not be loaded. Try again.') : null);
  }, [fetchChanges]);

  useEffect(() => { changesRef.current = fetchChanges; }, [fetchChanges]);

  useEffect(() => {
    setLoading(true);
    void fetchData().finally(() => setLoading(false));
    const channel = supabase
      .channel('faculty-acks-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'spatial_log_acknowledgments' }, payload => {
        const spatialLogId = (payload.new as { spatial_log_id: string }).spatial_log_id;
        setChanges(previous => previous.map(change => (change.id === spatialLogId ? { ...change, ack_count: change.ack_count + 1 } : change)));
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [fetchData]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }

  function openForm(classId: string | null) {
    if (!canPost) return;
    setFormClassId(classId ?? (classes.length === 1 ? classes[0]!.assignment_id : null));
    setView('room-change');
  }

  async function cancelChange(id: string) {
    setCancelPending(true);
    setCancelError(null);
    const { error } = await supabase.rpc('cancel_room_change', { p_spatial_log_id: id, p_reason: cancelReason.trim() || null });
    setCancelPending(false);
    if (error) { setCancelError(describeError(error, 'The room change was not cancelled. Try again.')); return; }
    requestPushDelivery();
    setCancelling(null);
    setCancelReason('');
    showToast('Room change cancelled. Enrolled students were told the class is back in its usual room.');
    await fetchData();
  }

  const today = manilaWeekday();
  const todays = useMemo(() => classes.filter(session => meetsOn(session, today)), [classes, today]);
  const visibleClasses = scheduleView === 'today' ? todays : classes;
  const openChanges = changes.filter(change => changeState(change).open);
  const enrolled = classes.reduce((sum, session) => sum + (session.enrolled_count ?? 0), 0);
  const firstName = profile?.display_name?.split(' ')[0] ?? 'there';

  if (view === 'room-change') {
    return (
      <Screen>
        <KeyboardScrollView key="room-change" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={screenStyles.scroll}>
          <RoleHeroHeader title="Post a room change" subtitle="Students enrolled in the class are notified right away." />
          <RoomChangeForm
            classes={classes}
            initialClassId={formClassId}
            onCancel={() => setView('main')}
            onPublished={(message, notified) => {
              // A change nobody received stays on the dashboard as a warning instead of a passing toast.
              if (notified) showToast(message);
              else setUnsentWarning(message);
              setView('main');
              void fetchData();
            }}
          />
        </KeyboardScrollView>
      </Screen>
    );
  }

  const unknown = (known: boolean, value: number) => (loading || !known ? '–' : value);

  const schedule = (
    <View style={[screenStyles.section, wide && styles.mainColumn]}>
      <View style={styles.scheduleHead}>
        <View style={styles.scheduleTitle}><SectionHeader title={scheduleView === 'today' ? "Today's classes" : 'All my classes'} /></View>
        <FilterChips label="Schedule view" value={scheduleView} onChange={setScheduleView} options={[{ value: 'today', label: 'Today' }, { value: 'week', label: 'All classes' }]} />
      </View>
      {loading ? (
        <SurfaceCard style={styles.listCard}><SkeletonRows rows={2} label="Loading your classes" /></SurfaceCard>
      ) : failed.classes ? (
        <Text style={[styles.quiet, { color: colors.textSecondary }]}>Your classes could not be loaded.</Text>
      ) : visibleClasses.length === 0 ? (
        <EmptyState
          title={classes.length === 0 ? 'No assigned classes' : 'No classes today'}
          message={classes.length === 0 ? 'Your teaching load is assigned by the CAS office.' : 'Switch to All classes to see your full schedule.'}
          icon={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }}
        />
      ) : (
        <ListCard>
          {visibleClasses.map(session => (
            <View key={session.assignment_id} style={styles.classRow}>
              <View style={styles.classCopy}>
                <Text style={[styles.time, { color: colors.textSecondary }]}>
                  {formatClassTime(session)}{scheduleView === 'week' && session.day_pattern ? `, ${session.day_pattern}` : ''}
                </Text>
                <Text {...heading(3)} style={[styles.rowTitle, { color: colors.navy }]}>{classLabel(session)}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>{session.subject_title}, {session.enrolled_count ?? 0} enrolled</Text>
                {session.upcoming_change ? (
                  <Text style={[styles.meta, { color: colors.textSecondary }]}>Upcoming: {session.upcoming_change.new_room}, {formatChangeWindow(session.upcoming_change)}</Text>
                ) : null}
              </View>
              <View style={styles.classRoom}>
                {session.current_room
                  ? <RoomPlate room={session.current_room} tone={session.active_change ? 'moved' : 'plain'} />
                  : <Text style={[styles.meta, { color: colors.textSecondary }]}>No room yet</Text>}
                {session.active_change ? (
                  <Text style={[styles.movedNote, { color: colors.textSecondary }]}>{session.scheduled_room ? `Usually ${session.scheduled_room}` : 'Moved'}</Text>
                ) : null}
              </View>
              {canPost ? (
                <ActionButton label="Change room" accessibilityLabel={`Change room, ${classLabel(session)}`} variant="secondary" size="sm" onPress={() => openForm(session.assignment_id)} />
              ) : null}
            </View>
          ))}
        </ListCard>
      )}
    </View>
  );

  const posted = (
    <View style={[screenStyles.section, wide && styles.sideColumn]}>
      <SectionHeader title="Room changes you posted" description="From the last 7 days, plus permanent changes." />
      {loading ? (
        <SurfaceCard style={styles.listCard}><SkeletonRows rows={2} label="Loading your room changes" /></SurfaceCard>
      ) : changes.length === 0 ? (
        <Text style={[styles.quiet, { color: colors.textSecondary }]}>
          {failed.changes ? 'Your room changes could not be loaded.' : 'No recent room changes.'}
        </Text>
      ) : (
        <ListCard>
          {changes.map(change => {
            const state = changeState(change);
            const label = [change.subject_code, change.section_code].filter(Boolean).join(' ');
            return (
              <View key={change.id} style={styles.changeRow}>
                <View style={styles.changeHead}>
                  <Text {...heading(3)} style={[styles.rowTitle, { color: colors.navy }]}>{label}</Text>
                  <StatusBadge label={state.label} tone={state.tone} />
                </View>
                {state.open
                  ? <RoomMove from={change.original_room} to={change.new_room} upcoming={state.label === 'Upcoming'} size="md" />
                  : <Text style={[styles.meta, { color: colors.textSecondary }]}>{change.original_room} to {change.new_room}</Text>}
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {formatChangeWindow({ id: change.id, kind: change.change_kind, new_room: change.new_room, effective_at: change.effective_at, expires_at: change.expires_at, reason: null })}
                </Text>
                <Text accessibilityLiveRegion="polite" style={[styles.meta, { color: change.ack_count ? colors.success : colors.textSecondary }]}>{confirmedText(change.ack_count, state.open)}</Text>
                {state.open && canPost ? (
                  <View>
                    {cancelling === change.id ? null : (
                      <ActionButton label="Cancel this change" accessibilityLabel={`Cancel this change, ${label}`} variant="ghost" size="sm" flush onPress={() => { setCancelling(change.id); setCancelReason(''); setCancelError(null); }} />
                    )}
                    <Disclosure open={cancelling === change.id}>
                      <View style={styles.cancelBox}>
                        <TextField label="Reason for cancelling (optional, shown to students)" value={cancelReason} onChangeText={setCancelReason} maxLength={300} />
                        {cancelError ? <Notice tone="error" message={cancelError} /> : null}
                        <View style={styles.actions}>
                          <ActionButton label="Keep the change" variant="secondary" size="sm" onPress={() => { setCancelling(null); setCancelError(null); }} disabled={cancelPending} />
                          <ActionButton label="Cancel room change" variant="danger" size="sm" onPress={() => cancelChange(change.id)} loading={cancelPending} />
                        </View>
                      </View>
                    </Disclosure>
                  </View>
                ) : null}
              </View>
            );
          })}
        </ListCard>
      )}
    </View>
  );

  return (
    <Screen>
      <KeyboardScrollView
        key="main"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title={`${dayGreeting()}, ${firstName}`}
          subtitle="Your classes, the rooms they meet in today, and room changes you have posted."
          right={canPost ? <ActionButton label="Post a room change" icon={{ ios: 'mappin', android: 'location_on', web: 'location_on' }} onPress={() => openForm(null)} /> : <StatusBadge label="Read-only account" tone="warning" />}
        />


        {unsentWarning ? <Notice tone="warning" message={unsentWarning} action={{ label: 'Dismiss', onPress: () => setUnsentWarning(null) }} /> : null}
        {/* Official notices come first, so faculty see them as soon as they open the app. */}
        <DashboardNotices notices={announcements} loading={loading} failed={failed.notices} />

        {loadError ? <Notice tone="error" message={loadError} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        <StatStrip
          items={[
            { label: 'Classes today', value: unknown(!failed.classes, todays.length) },
            { label: 'Room changes in effect or upcoming', value: unknown(!failed.changes, openChanges.length) },
            { label: 'Students in your classes', value: unknown(!failed.classes, enrolled), detail: 'Actively enrolled in CAS Assist' },
          ]}
        />

        <View style={[styles.columns, wide && styles.columnsWide]}>
          {schedule}
          {posted}
        </View>
      </KeyboardScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { gap: Spacing.four },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  mainColumn: { flex: 1.35, minWidth: 0 },
  sideColumn: { flex: 1, minWidth: 0 },
  listCard: { padding: 0 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  scheduleHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.three, rowGap: Spacing.two },
  scheduleTitle: { flexGrow: 1 },
  classRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.three, rowGap: 10, paddingHorizontal: 20, paddingVertical: 14 },
  classCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: 1 },
  classRoom: { alignItems: 'flex-end', gap: 3 },
  time: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500', fontVariant: ['tabular-nums'] },
  rowTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600' },
  meta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  movedNote: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17, fontWeight: '500' },
  changeRow: { paddingHorizontal: 20, paddingVertical: 14, gap: 6 },
  changeHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  cancelBox: { gap: 12, paddingTop: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
});
