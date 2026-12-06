import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import RoleGuard from '@/components/role-guard';
import {
  ActionButton,
  FilterChips,
  Notice,
  RoleHeroHeader,
  SectionHeader,
  StatStrip,
  StatusBadge,
  SurfaceCard,
  heading,
  ticketStatusColor,
  type StatusTone,
} from '@/components/ui/academic-ui';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonBlock, SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { fetchOfficeSummary, formatOfficeDuration, weekdayName, type OfficeSummary } from '@/lib/queue';
import { supabase } from '@/lib/supabase';
import { STATUS_LABEL, TICKET_STATUSES, type TicketStatus } from '@/lib/tickets';

/**
 * The fields `get_system_analytics` returns (migration 202611280006). Naming each field means a
 * screen that reads a field the database does not return fails type checking instead of showing 0.
 */
type Counts<K extends string> = Record<K, number>;

interface AnalyticsSnapshot {
  generatedAt: string;
  windowDays: number;
  users: Counts<'total' | 'active' | 'archived' | 'deleted' | 'newInWindow' | 'pendingVerification' | 'student' | 'faculty' | 'staff' | 'superAdmin'>;
  advising: Counts<'total' | 'newInWindow' | 'submitted' | 'underEvaluation' | 'actionRequired' | 'resolved' | 'unassignedOpen' | 'resolutionRate' | 'averageResolutionMinutes'>;
  documents: Counts<'total' | 'newInWindow' | 'pending' | 'ready' | 'completed' | 'rejected' | 'completionRate'>;
  announcements: Counts<'total' | 'newInWindow' | 'published' | 'draft' | 'archived' | 'pinned'>;
  roomChanges: Counts<'total' | 'newInWindow' | 'activeNow' | 'cancelled' | 'acknowledgements'>;
  aiHelpdesk: Counts<'total' | 'newInWindow' | 'answered' | 'confirmedHelpful' | 'notHelpful' | 'abstained' | 'escalated' | 'lowConfidence'
    | 'fromProvisionalSources' | 'generated' | 'extractive' | 'resolutionRate' | 'answerRate' | 'feedbackRate'>;
  notifications: Counts<'inbox' | 'newInWindow' | 'deliveries' | 'successful' | 'failed' | 'enabledDevices' | 'successRate'>;
  academics: Counts<'programs' | 'facultyAssignments' | 'studentEnrollments' | 'rooms' | 'calendarEvents'>;
  knowledge: Counts<'documents' | 'approved' | 'provisional' | 'drafts' | 'guides'>;
}

/** `get_queue_estimate_accuracy` (migration 202612040002): start estimates compared with when requests were opened. */
interface EstimateAccuracy {
  windowDays: number;
  estimates: number;
  measured: number;
  stillWaiting: number;
  closedWithoutReview: number;
  meanAbsoluteErrorMinutes: number | null;
  medianAbsoluteErrorMinutes: number | null;
  meanSignedErrorMinutes: number | null;
}

interface ServiceHealth {
  state: 'operational' | 'unavailable' | 'not_configured';
  latencyMs: number | null;
}

interface UsageItem {
  label: string;
  description: string;
  total: number;
  recent: number;
  status: string;
  tone: StatusTone;
}

const WINDOWS = ['7', '30', '90'] as const;
type WindowDays = (typeof WINDOWS)[number];
const API_BASE = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');

/** Where each lifecycle stage is in the snapshot. */
const STAGE_KEY: Record<TicketStatus, keyof AnalyticsSnapshot['advising']> = {
  submitted: 'submitted',
  under_evaluation: 'underEvaluation',
  action_required: 'actionRequired',
  resolved: 'resolved',
};

const ACCOUNT_ROLES = [
  ['student', 'Students'],
  ['faculty', 'Faculty'],
  ['staff', 'CAS staff'],
  ['superAdmin', 'Administrators'],
] as const;

const SERVICE_STATUS: Record<ServiceHealth['state'], { label: string; tone: StatusTone }> = {
  operational: { label: 'Operational', tone: 'success' },
  unavailable: { label: 'Unavailable', tone: 'error' },
  not_configured: { label: 'Not configured', tone: 'muted' },
};

function number(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function compact(value: number): string {
  return new Intl.NumberFormat('en-PH', {
    notation: value >= 1000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(value);
}

function percentage(value: number): string {
  return `${Math.round(value * 10) / 10}%`;
}

async function checkApi(): Promise<ServiceHealth> {
  if (!API_BASE || API_BASE === 'disabled') return { state: 'not_configured', latencyMs: null };
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${API_BASE}/api/health`, { signal: controller.signal });
    return {
      state: response.ok ? 'operational' : 'unavailable',
      latencyMs: Date.now() - started,
    };
  } catch {
    return { state: 'unavailable', latencyMs: null };
  } finally {
    clearTimeout(timeout);
  }
}

/** One labelled bar. The value is always written out, so the bar only adds the comparison. */
function Bar({ value, maximum, color }: { value: number; maximum: number; color: string }) {
  const { colors } = useAppTheme();
  const width = maximum > 0 && value > 0 ? Math.max(1, Math.min(100, (value / maximum) * 100)) : 0;
  return (
    <View aria-hidden style={[styles.track, { backgroundColor: colors.muted }]}>
      <View style={[styles.bar, { backgroundColor: color, width: `${width}%` }]} />
    </View>
  );
}

function DistributionRow({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.distribution}>
      <View style={styles.distributionHead}>
        <Text style={[styles.distributionLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.distributionValue, { color: colors.navy }]}>
          {compact(value)}
          {total > 0 ? <Text style={[styles.distributionShare, { color: colors.textSecondary }]}>{`  ${percentage((value / total) * 100)}`}</Text> : null}
        </Text>
      </View>
      <Bar value={value} maximum={total} color={color} />
    </View>
  );
}

function ActivityRow({ item, maximum, stacked }: { item: UsageItem; maximum: number; stacked: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.activity, !stacked && styles.activityWide, { borderTopColor: colors.border }]}>
      <View style={stacked ? null : styles.activityName}>
        <Text style={[styles.activityLabel, { color: colors.navy }]}>{item.label}</Text>
        <Text style={[styles.activityNote, { color: colors.textSecondary }]}>{item.description}</Text>
      </View>
      <View style={[styles.activityBar, !stacked && styles.activityBarWide]}>
        <View style={styles.activityTrack}><Bar value={item.recent} maximum={maximum} color={colors.accent} /></View>
        <Text style={[styles.activityValue, { color: colors.navy }]}>{compact(item.recent)}</Text>
      </View>
      <View style={stacked ? styles.activityFoot : styles.activityEnd}>
        <Text style={[styles.activityTotal, { color: colors.text }]}>
          {stacked ? `${compact(item.total)} in all` : compact(item.total)}
        </Text>
        <View style={stacked ? null : styles.activityStatus}><StatusBadge label={item.status} tone={item.tone} /></View>
      </View>
    </View>
  );
}

function Fact({ label, value, first = false }: { label: string; value: string; first?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.fact, !first && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      <Text style={[styles.factLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.factValue, { color: colors.navy }]}>{value}</Text>
    </View>
  );
}

/** "9 AM to 10 AM" for an hour of the day in Manila time. */
function hourRange(hour: number): string {
  const label = (value: number) => `${((value + 11) % 12) + 1} ${value % 24 < 12 ? 'AM' : 'PM'}`;
  return `${label(hour)} to ${label(hour + 1)}`;
}

/**
 * Advising queue performance for the chosen period, from the Operations API's queue model. Everything is
 * counted in office hours (lunch excluded), the same basis as the staff dashboard, so the two screens agree.
 */
function QueuePanel({ queue, error, accuracy, windowDays, wide }: {
  queue: OfficeSummary | null;
  error: string | null;
  accuracy: EstimateAccuracy | null;
  windowDays: number;
  wide: boolean;
}) {
  const { colors } = useAppTheme();
  const hours = queue?.officeHours;
  const office = (minutes: number | undefined) => (minutes === undefined || !hours ? 'Not enough history' : formatOfficeDuration(minutes, hours));
  const officeError = (minutes: number) => (hours ? formatOfficeDuration(minutes, hours) : `${Math.round(minutes)} office minutes`).replace(/^About /, '');
  const busiest = (queue?.busiestTimes ?? []).slice(0, 3);
  return (
    <SurfaceCard style={styles.panel}>
      <View style={styles.panelHead}>
        <Text {...heading(2)} style={[styles.panelTitle, { color: colors.navy }]}>Advising queue, last {windowDays} days</Text>
        <StatusBadge label="Office hours" tone="muted" />
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Times count office hours only, with lunch excluded, as on the staff dashboard. They are typical values from past requests, not promises.
      </Text>
      {error || !queue ? (
        <Notice tone="info" message={error ?? 'Queue figures are loading.'} />
      ) : (
        <View style={[styles.pair, wide && styles.pairWide]}>
          <View style={[styles.factColumn, wide && styles.panelWide]}>
            <Fact label="Requests received" value={compact(queue.arrivals)} first />
            <Fact label="Opened by staff" value={compact(queue.starts)} />
            <Fact label="Resolved" value={compact(queue.resolved)} />
          </View>
          <View style={[styles.factColumn, wide && styles.panelWide]}>
            <Fact label="Typical wait to be opened" value={office(queue.waitToStart?.median)} first />
            <Fact label="Typical review time" value={office(queue.service?.expected)} />
            <Fact label="Typical time from submission to resolution" value={office(queue.timeInSystem?.median)} />
          </View>
        </View>
      )}
      {queue ? (
        <View style={styles.busiest}>
          <Text style={[styles.factLabel, { color: colors.textSecondary }]}>Busiest times for new requests</Text>
          {busiest.length ? busiest.map(slot => (
            <Text key={`${slot.weekday}-${slot.hour}`} style={[styles.busiestItem, { color: colors.text }]}>
              {weekdayName(slot.weekday)}, {hourRange(slot.hour)}: {slot.count} {slot.count === 1 ? 'request' : 'requests'}
            </Text>
          )) : <Text style={[styles.busiestItem, { color: colors.textSecondary }]}>No new requests in this period.</Text>}
        </View>
      ) : null}
      <View style={styles.busiest}>
        <Text style={[styles.factLabel, { color: colors.textSecondary }]}>How accurate the start estimates were</Text>
        {!accuracy ? (
          <Text style={[styles.busiestItem, { color: colors.textSecondary }]}>Estimate accuracy is unavailable.</Text>
        ) : accuracy.measured === 0 || accuracy.meanAbsoluteErrorMinutes === null ? (
          <Text style={[styles.busiestItem, { color: colors.text }]}>
            No estimate can be checked yet. {compact(accuracy.estimates)} kept, {compact(accuracy.stillWaiting)} still waiting to be opened.
          </Text>
        ) : (
          <>
            <Text style={[styles.busiestItem, { color: colors.text }]}>
              Average error {officeError(accuracy.meanAbsoluteErrorMinutes)}, typical error {officeError(accuracy.medianAbsoluteErrorMinutes ?? 0)}, over {compact(accuracy.measured)} {accuracy.measured === 1 ? 'request' : 'requests'}.
            </Text>
            {accuracy.meanSignedErrorMinutes !== null && Math.abs(accuracy.meanSignedErrorMinutes) >= 1 ? (
              <Text style={[styles.busiestItem, { color: colors.textSecondary }]}>
                Requests were opened {officeError(Math.abs(accuracy.meanSignedErrorMinutes))} {accuracy.meanSignedErrorMinutes > 0 ? 'later' : 'earlier'} than estimated, on average.
              </Text>
            ) : null}
            <Text style={[styles.busiestItem, { color: colors.textSecondary }]}>
              Not yet counted: {compact(accuracy.stillWaiting)} still waiting, {compact(accuracy.closedWithoutReview)} closed without review.
            </Text>
          </>
        )}
      </View>
    </SurfaceCard>
  );
}

function SystemAnalyticsContent() {
  const { width } = useWindowDimensions();
  const { colors } = useAppTheme();
  const [windowDays, setWindowDays] = useState<WindowDays>('30');
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [service, setService] = useState<ServiceHealth>({ state: 'not_configured', latencyMs: null });
  const [queue, setQueue] = useState<OfficeSummary | null>(null);
  const [accuracy, setAccuracy] = useState<EstimateAccuracy | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queryLatency, setQueryLatency] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wide = width >= Layout.wideBreakpoint;
  const stacked = width < 860;

  const fetchAnalytics = useCallback(async () => {
    setError(null);
    const started = Date.now();
    const queueResult = fetchOfficeSummary(Number(windowDays))
      .then(summary => ({ summary: summary as OfficeSummary | null, error: null as string | null }))
      .catch(() => ({ summary: null, error: 'Queue figures are unavailable from the Operations API.' }));
    const [analyticsResult, healthResult, resolvedQueue, accuracyResult] = await Promise.all([
      supabase.rpc('get_system_analytics', { p_window_days: Number(windowDays) }),
      checkApi(),
      queueResult,
      supabase.rpc('get_queue_estimate_accuracy', { p_window_days: Number(windowDays) }),
    ]);
    setQueryLatency(Date.now() - started);
    setService(healthResult);
    // Optional: a database without migration 202612040002 shows "unavailable" for this one figure.
    setAccuracy(accuracyResult.error ? null : accuracyResult.data as EstimateAccuracy);
    setQueue(resolvedQueue.summary);
    setQueueError(resolvedQueue.error);
    if (analyticsResult.error) {
      setError(describeError(analyticsResult.error, 'System analytics could not be loaded. Try again.'));
      return;
    }
    setSnapshot(analyticsResult.data as AnalyticsSnapshot);
  }, [windowDays]);

  useEffect(() => {
    setLoading(true);
    void fetchAnalytics().finally(() => setLoading(false));
  }, [fetchAnalytics]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchAnalytics();
    setRefreshing(false);
  }

  const featureUsage = useMemo<UsageItem[]>(() => {
    if (!snapshot) return [];
    return [
      {
        label: 'Advising requests',
        description: `${compact(number(snapshot.advising.resolved))} resolved, ${compact(number(snapshot.advising.actionRequired))} waiting on students`,
        total: number(snapshot.advising.total),
        recent: number(snapshot.advising.newInWindow),
        status: number(snapshot.advising.actionRequired) > 0 ? 'Needs attention' : 'Healthy',
        tone: number(snapshot.advising.actionRequired) > 0 ? 'warning' : 'success',
      },
      {
        label: 'Document requests',
        description: `${compact(number(snapshot.documents.pending))} processing, ${compact(number(snapshot.documents.ready))} ready`,
        total: number(snapshot.documents.total),
        recent: number(snapshot.documents.newInWindow),
        status: number(snapshot.documents.pending) > 0 ? 'Active queue' : 'Healthy',
        tone: number(snapshot.documents.pending) > 0 ? 'blue' : 'success',
      },
      {
        label: 'Announcements',
        description: `${compact(number(snapshot.announcements.published))} published, ${compact(number(snapshot.announcements.draft))} drafts`,
        total: number(snapshot.announcements.total),
        recent: number(snapshot.announcements.newInWindow),
        status: 'Available',
        tone: 'success',
      },
      {
        label: 'Room changes',
        description: `${compact(number(snapshot.roomChanges.activeNow))} active, ${compact(number(snapshot.roomChanges.acknowledgements))} acknowledgements`,
        total: number(snapshot.roomChanges.total),
        recent: number(snapshot.roomChanges.newInWindow),
        status: number(snapshot.roomChanges.activeNow) > 0 ? 'Live updates' : 'Healthy',
        tone: 'blue',
      },
      {
        label: 'AI helpdesk',
        description: `${percentage(number(snapshot.aiHelpdesk.resolutionRate))} resolved, ${compact(number(snapshot.aiHelpdesk.escalated))} escalated`,
        total: number(snapshot.aiHelpdesk.total),
        recent: number(snapshot.aiHelpdesk.newInWindow),
        status: number(snapshot.aiHelpdesk.lowConfidence) > 0 ? 'Review suggested' : 'Healthy',
        tone: number(snapshot.aiHelpdesk.lowConfidence) > 0 ? 'warning' : 'success',
      },
      {
        label: 'Push notifications',
        description: `${compact(number(snapshot.notifications.enabledDevices))} enabled devices, ${percentage(number(snapshot.notifications.successRate))} delivered`,
        total: number(snapshot.notifications.deliveries),
        recent: number(snapshot.notifications.newInWindow),
        status: number(snapshot.notifications.failed) > 0 ? 'Delivery issues' : 'Healthy',
        tone: number(snapshot.notifications.failed) > 0 ? 'error' : 'success',
      },
    ];
  }, [snapshot]);

  const largestRecentActivity = featureUsage.reduce((largest, item) => Math.max(largest, item.recent), 0);
  const serviceStatus = SERVICE_STATUS[service.state];

  return (
    <Screen>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title="System analytics"
          subtitle="Service activity, system health and coverage across CAS Assist."
          right={<ActionButton label="Refresh" variant="secondary" icon={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} accessibilityLabel="Refresh analytics" onPress={onRefresh} loading={refreshing} />}
        />

        <View style={styles.toolbar}>
          <FilterChips label="Reporting period" options={WINDOWS.map(value => ({ value, label: `${value} days` }))} value={windowDays} onChange={setWindowDays} />
          {snapshot ? (
            <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.textSecondary }]}>
              Updated {new Date(snapshot.generatedAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}
            </Text>
          ) : null}
        </View>

        {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        {loading && !snapshot ? (
          <>
            <SurfaceCard><SkeletonBlock label="Loading the system snapshot" lines={2} /></SurfaceCard>
            <SurfaceCard style={styles.listCard}><SkeletonRows rows={5} label="Loading service activity" /></SurfaceCard>
          </>
        ) : snapshot ? (
          <>
            <StatStrip
              items={[
                { label: 'Active accounts', value: compact(number(snapshot.users.active)), detail: `${compact(number(snapshot.users.newInWindow))} new in ${snapshot.windowDays} days` },
                { label: 'Advising requests resolved', value: percentage(number(snapshot.advising.resolutionRate)), detail: `${compact(number(snapshot.advising.resolved))} of ${compact(number(snapshot.advising.total))} since the start` },
                { label: 'Document requests completed', value: percentage(number(snapshot.documents.completionRate)), detail: `${compact(number(snapshot.documents.pending))} being processed` },
                { label: 'AI questions resolved', value: percentage(number(snapshot.aiHelpdesk.resolutionRate)), detail: `${percentage(number(snapshot.aiHelpdesk.answerRate))} answered, ${compact(number(snapshot.aiHelpdesk.escalated))} sent to staff` },
              ]}
            />

            <View style={[styles.pair, wide && styles.pairWide]}>
              <SurfaceCard style={[styles.panel, wide && styles.panelWide]}>
                <Text {...heading(2)} style={[styles.panelTitle, { color: colors.navy }]}>Advising requests by stage</Text>
                {TICKET_STATUSES.map(stage => (
                  <DistributionRow
                    key={stage}
                    label={STATUS_LABEL[stage]}
                    value={number(snapshot.advising[STAGE_KEY[stage]])}
                    total={number(snapshot.advising.total)}
                    color={ticketStatusColor(stage, colors)}
                  />
                ))}
              </SurfaceCard>
              <SurfaceCard style={[styles.panel, wide && styles.panelWide]}>
                <Text {...heading(2)} style={[styles.panelTitle, { color: colors.navy }]}>Accounts by role</Text>
                {ACCOUNT_ROLES.map(([key, label]) => (
                  <DistributionRow key={key} label={label} value={number(snapshot.users[key])} total={number(snapshot.users.total)} color={colors.accent} />
                ))}
              </SurfaceCard>
            </View>

            <QueuePanel queue={queue} error={queueError} accuracy={accuracy} windowDays={snapshot.windowDays} wide={wide} />

            <View style={screenStyles.section}>
              <SectionHeader title="Activity by service" description={`New records in the last ${snapshot.windowDays} days, and since the start.`} />
              <SurfaceCard style={styles.listCard}>
                {stacked ? null : (
                  <View style={styles.tableHead}>
                    <Text style={[styles.columnHead, styles.activityName, { color: colors.textSecondary }]}>Service</Text>
                    <Text style={[styles.columnHead, styles.activityBarWide, { color: colors.textSecondary }]}>Last {snapshot.windowDays} days</Text>
                    <View style={styles.activityEnd}>
                      <Text style={[styles.columnHead, styles.activityTotal, { color: colors.textSecondary }]}>In all</Text>
                      <Text style={[styles.columnHead, styles.activityStatus, { color: colors.textSecondary }]}>Status</Text>
                    </View>
                  </View>
                )}
                {featureUsage.map(item => <ActivityRow key={item.label} item={item} maximum={largestRecentActivity} stacked={stacked} />)}
              </SurfaceCard>
            </View>

            <View style={[styles.pair, wide && styles.pairWide]}>
              <SurfaceCard style={[styles.panel, wide && styles.panelWide]}>
                <View style={styles.panelHead}>
                  <Text {...heading(2)} style={[styles.panelTitle, { color: colors.navy }]}>System health</Text>
                  <StatusBadge label={`Operations API: ${serviceStatus.label.toLowerCase()}`} tone={serviceStatus.tone} />
                </View>
                <View>
                  <Fact label="Operations API response" value={service.latencyMs === null ? 'No response' : `${service.latencyMs} ms`} first />
                  <Fact label="Analytics query" value={queryLatency === null ? 'Not measured' : `${queryLatency} ms`} />
                  <Fact label="Open advising requests" value={queue ? compact(queue.counts.submitted + queue.counts.underEvaluation + queue.counts.actionRequired) : 'Unavailable'} />
                  <Fact label="Accounts waiting for verification" value={compact(number(snapshot.users.pendingVerification))} />
                </View>
                {queueError ? <Text style={[styles.note, { color: colors.textSecondary }]}>{queueError} The rest of this report does not depend on it.</Text> : null}
              </SurfaceCard>
              <SurfaceCard style={[styles.panel, wide && styles.panelWide]}>
                <Text {...heading(2)} style={[styles.panelTitle, { color: colors.navy }]}>Academic and knowledge coverage</Text>
                <View>
                  <Fact label="Faculty class assignments" value={compact(number(snapshot.academics.facultyAssignments))} first />
                  <Fact label="Active class enrollments" value={compact(number(snapshot.academics.studentEnrollments))} />
                  <Fact label="Approved CAS sources" value={compact(number(snapshot.knowledge.approved))} />
                  <Fact label="Provisional sources (not yet confirmed by CAS)" value={compact(number(snapshot.knowledge.provisional))} />
                </View>
              </SurfaceCard>
            </View>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

export default function SystemAnalyticsScreen() {
  return (
    <RoleGuard allowed={['super_admin']}>
      <SystemAnalyticsContent />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  note: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  listCard: { padding: 0 },
  pair: { gap: Spacing.three },
  pairWide: { flexDirection: 'row', alignItems: 'stretch' },
  panel: { gap: Spacing.three, minWidth: 0 },
  panelWide: { flex: 1 },
  panelHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  panelTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  // Bars are square at the baseline and rounded at the end that carries the value.
  track: { height: 8, borderRadius: 2, overflow: 'hidden' },
  bar: { height: '100%', borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  distribution: { gap: 6 },
  distributionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.two },
  distributionLabel: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  distributionValue: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
  distributionShare: { fontSize: TypeScale.caption, fontWeight: '400' },
  tableHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four, paddingHorizontal: 20, paddingVertical: 12 },
  columnHead: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500' },
  activity: { gap: 8, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1 },
  activityWide: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four },
  activityName: { flex: 1.1, minWidth: 0 },
  activityLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600' },
  activityNote: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  activityBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  activityBarWide: { flex: 1, minWidth: 0 },
  activityTrack: { flex: 1 },
  activityValue: { minWidth: 40, textAlign: 'right', fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
  activityEnd: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, flexShrink: 0 },
  activityFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  activityTotal: { minWidth: 52, textAlign: 'right', fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontVariant: ['tabular-nums'] },
  activityStatus: { width: 150 },
  factColumn: { minWidth: 0 },
  busiest: { gap: 4 },
  busiestItem: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontVariant: ['tabular-nums'] },
  fact: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three, paddingVertical: 8 },
  factLabel: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  factValue: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] },
});
