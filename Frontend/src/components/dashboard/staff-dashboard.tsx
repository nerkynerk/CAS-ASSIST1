import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type PressableStateCallbackType,
} from 'react-native';

import { ServiceQualityCard } from '@/components/dashboard/service-quality';
import { useTicketCategories } from '@/components/tickets/ticket-category-picker';
import {
  AcademicIcon,
  ActionButton,
  ListCard,
  Notice,
  RoleHeroHeader,
  SectionHeader,
  StatStrip,
  SurfaceCard,
  formatRelative,
  heading,
  rowFeedback,
} from '@/components/ui/academic-ui';
import { LinkRow } from '@/components/ui/link-row';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonBlock, SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { apiConfigured } from '@/lib/api';
import { dayGreeting } from '@/lib/dates';
import { describeError } from '@/lib/errors';
import { fetchOfficeSummary, formatOfficeDuration, type OfficeSummary } from '@/lib/queue';
import { fetchStaffQueue, type QueueItem } from '@/lib/staff-queue';
import { supabase } from '@/lib/supabase';
import { STATUS_LABEL, requestReference, type TicketStatus } from '@/lib/tickets';

const STATUSES: TicketStatus[] = ['submitted', 'under_evaluation', 'action_required', 'resolved'];

const DOCUMENT_STAGES = [
  ['submitted', 'Submitted'],
  ['under_evaluation', 'Under evaluation'],
  ['processing', 'Processing'],
  ['ready_for_pickup', 'Ready for pickup'],
  ['completed', 'Completed'],
] as const;

export default function StaffDashboard() {
  const router = useRouter();
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const { labelOf } = useTicketCategories();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;
  const [counts, setCounts] = useState<Partial<Record<TicketStatus, number>>>({});
  const [mine, setMine] = useState<number | null>(null);
  const [documentCounts, setDocumentCounts] = useState<Record<string, number>>({});
  const [waiting, setWaiting] = useState<QueueItem[]>([]);
  const [summary, setSummary] = useState<OfficeSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failed, setFailed] = useState({ statuses: false, documents: false, oldest: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchData = useCallback(async () => {
    const statusCounts = STATUSES.map(status => supabase
      .from('advising_ticket_pipeline').select('id', { count: 'exact', head: true }).eq('state', 'active').eq('status', status));
    const documentCountsQuery = DOCUMENT_STAGES.map(([status]) => supabase
      .from('document_requests').select('id', { count: 'exact', head: true }).eq('state', 'active').eq('status', status));
    const [statusResults, documentResults, oldest, assigned] = await Promise.all([
      Promise.all(statusCounts),
      Promise.all(documentCountsQuery),
      fetchStaffQueue({ status: 'submitted', sort: 'oldest', limit: 5 }).then(page => ({ page, error: null as unknown }), (error: unknown) => ({ page: null, error })),
      fetchStaffQueue({ status: 'open', assignment: 'mine', limit: 1 }).then(page => page.total, () => null),
    ]);
    const nextCounts: Partial<Record<TicketStatus, number>> = {};
    STATUSES.forEach((status, index) => { nextCounts[status] = statusResults[index]?.count ?? 0; });
    setCounts(nextCounts);
    const nextDocuments: Record<string, number> = {};
    DOCUMENT_STAGES.forEach(([status], index) => { nextDocuments[status] = documentResults[index]?.count ?? 0; });
    setDocumentCounts(nextDocuments);
    setWaiting(oldest.page?.items ?? []);
    setMine(assigned);
    const statusError = statusResults.find(result => result.error)?.error;
    const documentError = documentResults.find(result => result.error)?.error;
    setFailed({ statuses: Boolean(statusError), documents: Boolean(documentError), oldest: Boolean(oldest.error) });
    const firstError = statusError ?? documentError ?? oldest.error;
    setLoadError(firstError ? describeError(firstError, 'Some operational records could not be loaded. Try again.') : null);
  }, []);

  const fetchSummary = useCallback(async () => {
    if (!apiConfigured) { setSummaryError('Queue analytics need the CAS Assist API, which is not configured for this build.'); return; }
    try {
      setSummary(await fetchOfficeSummary(30));
      setSummaryError(null);
    } catch (cause) {
      setSummary(null);
      setSummaryError(describeError(cause, 'Queue analytics could not be loaded right now.'));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void Promise.all([fetchData(), fetchSummary()]).finally(() => setLoading(false));
  }, [fetchData, fetchSummary]);

  async function onRefresh() {
    setRefreshing(true);
    setRefreshKey(key => key + 1);
    await Promise.all([fetchData(), fetchSummary()]);
    setRefreshing(false);
  }

  const firstName = profile?.display_name?.split(' ')[0] ?? 'there';
  const documentsInProgress = ['submitted', 'under_evaluation', 'processing'].reduce((sum, status) => sum + (documentCounts[status] ?? 0), 0);
  // First in, first served: the oldest submitted request is the one to open; the rest wait behind it.
  const [next, ...behind] = waiting;
  const known = (failedPart: boolean, value: number) => (loading || failedPart ? '–' : value);
  const openTab = (tab: string) => router.navigate({ pathname: '/admin', params: { tab } });
  const openQueue = () => openTab('tickets');

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title={`${dayGreeting()}, ${firstName}`}
          subtitle="The advising queue, document requests and how the office is keeping up."
          right={(
            <>
              <ActionButton label="Open advising queue" icon={{ ios: 'list.bullet', android: 'format_list_bulleted', web: 'format_list_bulleted' }} onPress={openQueue} />
              <ActionButton label="Post announcement" variant="secondary" icon={{ ios: 'megaphone', android: 'campaign', web: 'campaign' }} onPress={() => openTab('announce')} />
            </>
          )}
        />

        {loadError ? <Notice tone="error" message={loadError} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        <StatStrip
          items={[
            { label: STATUS_LABEL.submitted, value: known(failed.statuses, counts.submitted ?? 0), detail: 'Waiting to be opened', color: colors.statusSubmitted, onPress: openQueue },
            { label: STATUS_LABEL.under_evaluation, value: known(failed.statuses, counts.under_evaluation ?? 0), detail: 'Being reviewed', color: colors.statusEvaluation, onPress: openQueue },
            { label: STATUS_LABEL.action_required, value: known(failed.statuses, counts.action_required ?? 0), detail: 'Waiting on students', color: colors.statusAction, onPress: openQueue },
            { label: 'Assigned to you', value: loading ? '–' : mine ?? '–', detail: 'Open requests', onPress: () => router.navigate({ pathname: '/admin', params: { tab: 'tickets', assignment: 'mine' } }) },
            { label: 'Documents in progress', value: known(failed.documents, documentsInProgress), onPress: () => openTab('documents') },
          ]}
        />

        {loading ? (
          <SurfaceCard style={styles.listCard}><SkeletonRows rows={3} avatar label="Loading the advising queue" /></SurfaceCard>
        ) : failed.oldest ? null : !next ? (
          <SurfaceCard style={styles.clear}>
            <AcademicIcon name={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }} color={colors.success} size={22} />
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: colors.navy }]}>Nothing is waiting to be opened</Text>
              <Text style={[styles.rowMeta, { color: colors.textSecondary }]}>New submissions appear here first.</Text>
            </View>
          </SurfaceCard>
        ) : (
          <View style={[styles.line, wide && styles.lineWide]}>
            <SurfaceCard tone="sun" style={[styles.next, wide && styles.nextWide]}>
              <Text {...heading(2)} style={[styles.nextLabel, { color: colors.onSun }]}>Next in line</Text>
              <View style={styles.nextCopy}>
                <Text style={[styles.nextTitle, { color: colors.onSun }]}>{labelOf(next.category)}</Text>
                <Text style={[styles.nextMeta, { color: colors.onSun }]}>{next.student_name}</Text>
                <Text style={[styles.nextMeta, { color: colors.onSunMuted }]}>{requestReference(next)}, submitted {formatRelative(next.created_at).toLowerCase()}</Text>
              </View>
              <Pressable
                onPress={() => router.push(`/ticket/${next.id}` as Href)}
                accessibilityRole="link"
                accessibilityLabel={`Open request ${requestReference(next)}, ${labelOf(next.category)}, from ${next.student_name}`}
                style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.nextButton, { backgroundColor: colors.onSun, opacity: state.hovered ? 0.88 : 1 }, state.pressed && styles.pressed]}>
                <Text style={[styles.nextButtonText, { color: colors.sun }]}>Open request</Text>
              </Pressable>
            </SurfaceCard>
            <View style={[screenStyles.section, wide && styles.behind]}>
              <SectionHeader title="Also waiting" description="Submitted requests, oldest first. First in, first served." />
              {behind.length === 0 ? (
                <Text style={[styles.quiet, { color: colors.textSecondary }]}>No other request is waiting to be opened.</Text>
              ) : (
                <ListCard>
                  {behind.map((ticket, index) => (
                    <Pressable
                      key={ticket.id}
                      onPress={() => router.push(`/ticket/${ticket.id}` as Href)}
                      accessibilityRole="link"
                      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.row, rowFeedback(colors, state)]}>
                      <View style={[styles.place, { borderColor: colors.borderStrong }]}>
                        <Text style={[styles.placeText, { color: colors.navy }]}>{index + 2}</Text>
                      </View>
                      <View style={styles.rowCopy}>
                        <Text style={[styles.rowTitle, { color: colors.navy }]} numberOfLines={1}>{labelOf(ticket.category)}</Text>
                        <Text style={[styles.rowMeta, { color: colors.textSecondary }]} numberOfLines={2}>
                          {ticket.student_name}, {requestReference(ticket)}, {formatRelative(ticket.created_at).toLowerCase()}
                        </Text>
                      </View>
                      <AcademicIcon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} color={colors.textTertiary} />
                    </Pressable>
                  ))}
                </ListCard>
              )}
            </View>
          </View>
        )}

        <View style={[styles.panels, wide && styles.panelsWide]}>
          <SurfaceCard style={[styles.panel, wide && styles.panelWide]}>
            <Text {...heading(2)} style={[styles.panelTitle, { color: colors.navy }]}>Queue monitor</Text>
            {summaryError ? (
              <Text style={[styles.panelNote, { color: colors.textSecondary }]}>{summaryError}</Text>
            ) : summary ? (
              <>
                <View>
                  <Fact label="New requests per office day" value={summary.arrivalsPerOfficeDay === null ? '–' : String(summary.arrivalsPerOfficeDay)} first />
                  <Fact label="Typical wait to be opened" value={summary.waitToStart ? formatOfficeDuration(summary.waitToStart.median, summary.officeHours) : '–'} />
                  <Fact label="Typical review time" value={summary.service ? formatOfficeDuration(summary.service.expected, summary.officeHours) : '–'} />
                </View>
                <Text style={[styles.panelNote, { color: colors.textSecondary }]}>
                  {summary.littleLaw
                    ? `By Little's Law, a request currently spends ${formatOfficeDuration(summary.littleLaw.averageOfficeMinutes, summary.officeHours).toLowerCase()} in the queue on average (${summary.littleLaw.openRequests} open, ${summary.littleLaw.arrivalsPerOfficeHour} arriving per office hour).`
                    : 'Too few requests in this period for a Little\'s Law estimate.'}
                  {' '}Last 30 days, office hours only. Estimates, not guarantees.
                </Text>
              </>
            ) : <SkeletonBlock label="Loading the queue monitor" lines={3} />}
          </SurfaceCard>
          <ServiceQualityCard onOpenQueue={openQueue} refreshKey={refreshKey} style={wide ? styles.panelWide : undefined} />
          <SurfaceCard style={[styles.panel, wide && styles.panelWide]}>
            <Text {...heading(2)} style={[styles.panelTitle, { color: colors.navy }]}>Document requests</Text>
            <View>
              {DOCUMENT_STAGES.map(([status, label], index) => (
                <Fact key={status} label={label} value={String(known(failed.documents, documentCounts[status] ?? 0))} first={index === 0} />
              ))}
            </View>
          </SurfaceCard>
        </View>

        {/* The rail already lists these on desktop; the phone dock does not. */}
        {wide ? null : (
          <View style={screenStyles.section}>
            <SectionHeader title="Also in the office" />
            <ListCard>
              <LinkRow label="Document requests" caption="Move student document requests along." icon={{ ios: 'doc', android: 'description', web: 'description' }} onPress={() => openTab('documents')} />
              <LinkRow label="Rooms" caption="Keep the verified room list current." icon={{ ios: 'building.2', android: 'domain', web: 'domain' }} onPress={() => openTab('rooms')} />
              <LinkRow label="Academic calendar" caption="Official dates students and faculty see." icon={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }} onPress={() => router.navigate('/calendar' as Href)} />
              <LinkRow label="FAQ" caption="CAS procedures and requirements." icon={{ ios: 'book', android: 'menu_book', web: 'menu_book' }} onPress={() => router.navigate('/faq' as Href)} />
            </ListCard>
          </View>
        )}
      </ScrollView>
    </Screen>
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

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.97 }] },
  listCard: { padding: 0 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  line: { gap: Spacing.four },
  lineWide: { flexDirection: 'row', alignItems: 'flex-start' },
  next: { gap: Spacing.three, padding: 24, minWidth: 0 },
  nextWide: { width: 372, flexShrink: 0 },
  nextLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  nextCopy: { gap: 2 },
  nextTitle: { fontFamily: Fonts.display, fontSize: 32, lineHeight: 38, fontWeight: '500', letterSpacing: -0.8, marginBottom: 4 },
  nextMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '500' },
  nextButton: { minHeight: 44, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  nextButtonText: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  behind: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 12 },
  place: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  placeText: { fontFamily: Fonts.display, fontSize: 16, lineHeight: 20, fontWeight: '600', fontVariant: ['lining-nums', 'tabular-nums'] },
  rowCopy: { flex: 1, minWidth: 0, gap: 1 },
  rowTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600' },
  rowMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  panels: { gap: Spacing.three },
  panelsWide: { flexDirection: 'row', alignItems: 'stretch' },
  panel: { minWidth: 0, gap: 12 },
  // Panels share a row only side by side; a stacked panel keeps its own height, or its last lines are cut off.
  panelWide: { flex: 1 },
  panelTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  panelNote: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  fact: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three, paddingVertical: 8 },
  factLabel: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  factValue: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] },
});
