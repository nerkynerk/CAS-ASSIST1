import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import { MyClassesCard, RoomChangeSlip } from '@/components/classes/my-classes-card';
import { DashboardNotices, fetchDashboardNotices, type DashboardNotice } from '@/components/dashboard/dashboard-notices';
import { OfficeStatus } from '@/components/office-status';
import { VisitCallCard } from '@/components/visits/visit-call-card';
import { QueueEstimateCard } from '@/components/tickets/queue-estimate-card';
import { useTicketCategories } from '@/components/tickets/ticket-category-picker';
import {
  ActionButton,
  EmptyState,
  LifecycleRail,
  ListCard,
  Notice,
  RoleHeroHeader,
  SearchField,
  SectionHeader,
  SurfaceCard,
  formatRelative,
  heading,
  rowFeedback,
} from '@/components/ui/academic-ui';
import { DateBlock } from '@/components/ui/date-block';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { fetchMyClasses, type ClassSession, type RoomChange } from '@/lib/classes';
import { dayGreeting } from '@/lib/dates';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { STATUS_MEANING, isTicketStatus, requestReference } from '@/lib/tickets';

interface ActiveTicket {
  id: string;
  reference_no: number | null;
  category: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

interface CalendarEntry { id: string; title: string; category: string; starts_at: string }

type ChangeEntry = { session: ClassSession; change: RoomChange; upcoming: boolean };

/** Sections that did not load, so none of them claims to be empty. */
type Failed = { notices: boolean; tickets: boolean; calendar: boolean; classes: boolean };
const NOTHING_FAILED: Failed = { notices: false, tickets: false, calendar: false, classes: false };

const CALENDAR_LABEL: Record<string, string> = {
  deadline: 'Deadline',
  add_drop: 'Add/Drop period',
  holiday: 'No Classes',
  event: 'CAS Event',
  schedule: 'Schedule Notice',
};

export default function StudentDashboard() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { profile } = useAuth();
  const { labelOf } = useTicketCategories();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;
  const compact = width < Layout.compactBreakpoint;
  // The four stages sit beside the title only where each label keeps a whole word per line.
  const railBeside = wide ? width >= 1320 : !compact;

  const [announcements, setAnnouncements] = useState<DashboardNotice[]>([]);
  const [tickets, setTickets] = useState<ActiveTicket[]>([]);
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [failed, setFailed] = useState<Failed>(NOTHING_FAILED);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(new Set());
  /** Confirmed during this visit; these stay on screen, marked as seen, until the next refresh. */
  const [justSeenIds, setJustSeenIds] = useState<Set<string>>(new Set());
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const classesRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const profileId = profile?.id;
  const active = Boolean(profile?.hasActiveCasAccess);

  const fetchClasses = useCallback(async () => {
    const schedule = await fetchMyClasses();
    setClasses(schedule);
    const changeIds = schedule.flatMap(session => [session.active_change?.id, session.upcoming_change?.id]).filter((id): id is string => Boolean(id));
    if (profileId && changeIds.length) {
      const { data: acks } = await supabase
        .from('spatial_log_acknowledgments')
        .select('spatial_log_id')
        .in('spatial_log_id', changeIds)
        .eq('student_id', profileId);
      setAcknowledgedIds(new Set((acks ?? []).map((ack: { spatial_log_id: string }) => ack.spatial_log_id)));
    } else {
      setAcknowledgedIds(new Set());
    }
  }, [profileId]);

  const fetchData = useCallback(async () => {
    const now = new Date();
    const [annRes, ticketRes, calendarRes, classResult] = await Promise.all([
      fetchDashboardNotices(),
      profileId
        ? supabase
          .from('advising_ticket_pipeline')
          .select('id, reference_no, category, status, created_at, updated_at')
          .eq('student_id', profileId)
          .eq('state', 'active')
          .neq('status', 'resolved')
          .order('updated_at', { ascending: false })
          .limit(6)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('academic_calendar_events')
        .select('id, title, category, starts_at')
        .eq('state', 'published')
        .gte('starts_at', now.toISOString())
        .lte('starts_at', new Date(now.getTime() + 14 * 86_400_000).toISOString())
        .order('starts_at', { ascending: true })
        .limit(3),
      fetchClasses().then(() => null, (cause: unknown) => cause),
    ]);
    const firstError = annRes.error ?? ticketRes.error ?? calendarRes.error ?? classResult;
    setLoadError(firstError ? describeError(firstError, 'Some of your dashboard could not be loaded. Try again shortly.') : null);
    setFailed({ notices: Boolean(annRes.error), tickets: Boolean(ticketRes.error), calendar: Boolean(calendarRes.error), classes: Boolean(classResult) });
    setAnnouncements((annRes.data as DashboardNotice[] | null) ?? []);
    setTickets((ticketRes.data as ActiveTicket[] | null) ?? []);
    setCalendar((calendarRes.data as CalendarEntry[] | null) ?? []);
  }, [fetchClasses, profileId]);

  useEffect(() => { classesRef.current = fetchClasses; }, [fetchClasses]);

  useEffect(() => {
    setLoading(true);
    void fetchData().finally(() => setLoading(false));
    const channel = supabase
      .channel('my-room-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spatial_logs' }, () => { void classesRef.current?.(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [fetchData]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchData();
    setJustSeenIds(new Set());
    setRefreshing(false);
  }

  async function acknowledge(id: string) {
    if (!active || acknowledgingId) return;
    setAckError(null);
    setAcknowledgingId(id);
    const { error } = await supabase.rpc('acknowledge_room_change', { p_spatial_log_id: id });
    setAcknowledgingId(null);
    if (error) {
      setAckError(describeError(error, 'Your acknowledgement was not recorded. Try again.'));
      return;
    }
    setAcknowledgedIds(prev => new Set([...prev, id]));
    setJustSeenIds(prev => new Set([...prev, id]));
  }

  function searchAnswers() {
    const text = query.trim();
    router.navigate((text ? `/faq?q=${encodeURIComponent(text)}` : '/faq') as Href);
  }

  const firstName = profile?.display_name?.split(' ')[0] ?? 'there';
  const actionRequired = tickets.filter(ticket => ticket.status === 'action_required');
  // Requests waiting on the student come first; the rest keep their newest-first order.
  const openRequests = [...actionRequired, ...tickets.filter(ticket => ticket.status !== 'action_required')].slice(0, 3);
  const changes: ChangeEntry[] = classes.flatMap(session => [
    ...(session.active_change ? [{ session, change: session.active_change, upcoming: false }] : []),
    ...(session.upcoming_change ? [{ session, change: session.upcoming_change, upcoming: true }] : []),
  ]);
  const shownChanges = changes.filter(entry => !acknowledgedIds.has(entry.change.id) || justSeenIds.has(entry.change.id));
  const pendingCount = shownChanges.filter(entry => !acknowledgedIds.has(entry.change.id)).length;
  const readOnly = profile?.state === 'archived_read_only';
  const compose = () => router.navigate('/tickets?compose=1' as Href);

  const mainColumn = (
    <View style={[styles.column, wide && styles.mainColumnWide]}>
      {shownChanges.length > 0 ? (
        <View style={screenStyles.section}>
          <SectionHeader title="Room changes for your classes" badge={pendingCount ? `${pendingCount} to acknowledge` : undefined} />
          {ackError ? <Notice tone="error" message={ackError} /> : null}
          <View style={screenStyles.section}>
            {shownChanges.map(entry => (
              <RoomChangeSlip
                key={entry.change.id}
                session={entry.session}
                change={entry.change}
                upcoming={entry.upcoming}
                acknowledged={acknowledgedIds.has(entry.change.id)}
                acknowledging={acknowledgingId === entry.change.id}
                canAcknowledge={active}
                onAcknowledge={() => acknowledge(entry.change.id)}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={screenStyles.section}>
        <SectionHeader title="Your Open Requests" action="All Requests" onAction={() => router.navigate('/tickets')} />
        {loading ? (
          <SurfaceCard style={styles.listCard}><SkeletonRows rows={2} label="Loading your Requests" /></SurfaceCard>
        ) : failed.tickets ? (
          <Text style={[styles.quiet, { color: colors.textSecondary }]}>Your requests could not be loaded.</Text>
        ) : openRequests.length === 0 ? (
          <EmptyState
            title="No open requests"
            message={active ? 'Submit an advising concern from here instead of lining up at the CAS office.' : 'Your previous requests remain available in My requests.'}
            icon={{ ios: 'tray', android: 'inbox', web: 'inbox' }}
            action={active ? { label: 'Start a Request', onPress: compose } : undefined}
          />
        ) : (
          <ListCard>
            {openRequests.map(ticket => (
              <Pressable
                key={ticket.id}
                onPress={() => router.push(`/ticket/${ticket.id}` as Href)}
                accessibilityRole="link"
                style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.request, rowFeedback(colors, state)]}>
                <View style={[styles.requestTop, railBeside && styles.requestTopWide]}>
                  <View style={[styles.requestTitleBlock, railBeside && styles.requestTitleWide]}>
                    <Text {...heading(3)} style={[styles.requestTitle, { color: colors.navy }]} numberOfLines={2}>{labelOf(ticket.category)}</Text>
                    <Text style={[styles.requestRef, { color: colors.textSecondary }]}>{requestReference(ticket)}, updated {formatRelative(ticket.updated_at)}</Text>
                  </View>
                  <View style={railBeside ? styles.requestRail : null}><LifecycleRail status={ticket.status} /></View>
                </View>
                {isTicketStatus(ticket.status) ? (
                  <Text style={[styles.requestMeaning, { color: ticket.status === 'action_required' ? colors.warning : colors.textSecondary }, ticket.status === 'action_required' && styles.requestMeaningUrgent]}>
                    {ticket.status === 'action_required'
                      ? 'CAS staff asked for more information. Your request stays on hold until you reply.'
                      : STATUS_MEANING[ticket.status]}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </ListCard>
        )}
      </View>
    </View>
  );

  const sideColumn = (
    <View style={[styles.column, wide && styles.sideColumn]}>
      {active ? <QueueEstimateCard highlight /> : null}
      <MyClassesCard classes={classes} loading={loading} failed={failed.classes} />

      <View style={screenStyles.section}>
        <SectionHeader title="Coming up" action="Calendar" onAction={() => router.navigate('/calendar' as Href)} />
        {loading ? (
          <SurfaceCard style={styles.listCard}><SkeletonRows rows={2} label="Loading official dates" /></SurfaceCard>
        ) : calendar.length === 0 ? (
          <Text style={[styles.quiet, { color: colors.textSecondary }]}>
            {failed.calendar ? 'Official dates could not be loaded.' : 'No official dates in the next two weeks.'}
          </Text>
        ) : (
          <ListCard>
            {calendar.map(item => (
              <View key={item.id} style={styles.dateRow}>
                <DateBlock iso={item.starts_at} />
                <View style={styles.dateCopy}>
                  <Text style={[styles.dateTitle, { color: colors.navy }]} numberOfLines={2}>{item.title}</Text>
                  <Text style={[styles.dateBody, { color: colors.textSecondary }]} numberOfLines={1}>
                    {CALENDAR_LABEL[item.category] ?? 'Calendar'}, {new Date(item.starts_at).toLocaleDateString('en-PH', { weekday: 'long' })}
                  </Text>
                </View>
              </View>
            ))}
          </ListCard>
        )}
      </View>

      <View style={screenStyles.section}>
        <SectionHeader title="Find an Answer" action="All Services" onAction={() => router.navigate('/services' as Href)} />
        <SearchField
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={searchAnswers}
          placeholder="Search CAS Procedures"
          label="Search CAS Procedures and Answers"
        />
      </View>
    </View>
  );

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          label={readOnly ? 'Read-only student account' : undefined}
          title={`${dayGreeting()}, ${firstName}`}
          subtitle={readOnly ? 'Your CAS membership has ended. Your previous requests remain available to read.' : undefined}
          meta={<OfficeStatus />}
          right={active ? (
            // The header leads with whatever the student most needs to do next.
            actionRequired.length > 0 ? (
              <>
                <ActionButton
                  label={`Reply on ${requestReference(actionRequired[0]!)}`}
                  icon={{ ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }}
                  accessibilityLabel={`Reply on ${requestReference(actionRequired[0]!)}, which needs information from you`}
                  onPress={() => router.push(`/ticket/${actionRequired[0]!.id}` as Href)}
                />
                <ActionButton label="New request" variant="secondary" icon={{ ios: 'plus', android: 'add', web: 'add' }} onPress={compose} />
              </>
            ) : (
              <ActionButton label="New Request" icon={{ ios: 'plus', android: 'add', web: 'add' }} onPress={compose} />
            )
          ) : undefined}
        />

        {/* A desk call outranks everything else on the page. */}
        <VisitCallCard />

        {/* Official notices come first, so students see them as soon as they open the app. */}
        <DashboardNotices notices={announcements} loading={loading} failed={failed.notices} />

        {loadError ? <Notice tone="error" message={loadError} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        <View style={[styles.columns, wide && styles.columnsWide]}>
          {mainColumn}
          {sideColumn}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { gap: Spacing.four },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  // Columns stretch only side by side; stacked on a phone they take their content height,
  // otherwise a shrunken column lets the next one draw over it.
  column: { gap: Spacing.four, minWidth: 0 },
  mainColumnWide: { flex: 1.5 },
  sideColumn: { flex: 1 },
  listCard: { padding: 0 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  request: { paddingHorizontal: 20, paddingVertical: 18, gap: 12 },
  requestTop: { gap: Spacing.three },
  requestTopWide: { flexDirection: 'row', alignItems: 'flex-start' },
  requestTitleBlock: { gap: 1, minWidth: 0 },
  requestTitleWide: { width: 210 },
  requestRail: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  requestRef: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  requestTitle: { fontFamily: Fonts.display, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.3 },
  requestMeaning: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  requestMeaningUrgent: { fontWeight: '600' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  dateCopy: { flex: 1, minWidth: 0, gap: 1 },
  dateTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  dateBody: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
});
