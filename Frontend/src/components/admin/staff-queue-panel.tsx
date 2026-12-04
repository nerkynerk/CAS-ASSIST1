import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import { useTicketCategories } from '@/components/tickets/ticket-category-picker';
import { QueueComposition, type QueueStage } from '@/components/tickets/queue-composition';
import {
  ActionButton,
  EmptyState,
  FilterChips,
  ListCard,
  Notice,
  SearchField,
  StatusBadge,
  SurfaceCard,
  TicketStatusBadge,
  formatRelative,
  heading,
  rowFeedback,
} from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { DeskCallPanel } from '@/components/visits/desk-call-panel';
import { NextStepLine } from '@/components/tickets/next-step';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { fetchStaffQueue, type QueueAssignment, type QueueItem, type QueuePage, type QueueSort } from '@/lib/staff-queue';
import { supabase } from '@/lib/supabase';
import { formatOfficeWait, useTicketAging } from '@/lib/ticket-aging';
import { showToast } from '@/lib/toast';
import { TICKET_STATUSES, requestReference, type TicketStatus } from '@/lib/tickets';

import { Pager, PanelLoading, PanelScroll, panelStyles } from './panel';

const PAGE_SIZE = 25;

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [delay, value]);
  return debounced;
}

/**
 * The advising queue for CAS staff (review M7). Filtering, sorting and paging
 * happen in the database, oldest first by default, so every waiting student is
 * reachable however long the queue gets.
 */
export function StaffQueuePanel({ initialAssignment = 'all' }: { initialAssignment?: QueueAssignment }) {
  const router = useRouter();
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const { categories, labelOf } = useTicketCategories();
  const { width } = useWindowDimensions();
  const wide = width >= TABLE_WIDTH;
  const canUpdate = profile?.hasActiveCasAccess === true;
  const [status, setStatus] = useState<QueueStage>('open');
  const [assignment, setAssignment] = useState<QueueAssignment>(initialAssignment);
  const [category, setCategory] = useState<string>('all');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [sort, setSort] = useState<QueueSort>('oldest');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState<QueuePage | null>(null);
  const [stageCounts, setStageCounts] = useState<Partial<Record<TicketStatus, number>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const query = useDebounced(search, 300);
  // Paging belongs to one set of filters; changing any filter starts at the first page.
  const filterKey = JSON.stringify([status, assignment, category, flaggedOnly, sort, query]);
  const [paging, setPaging] = useState({ key: filterKey, offset: 0 });
  const offset = paging.key === filterKey ? paging.offset : 0;
  const latestRequest = useRef(0);
  const { aging, failed: agingFailed, reload: reloadAging } = useTicketAging();

  const loadCounts = useCallback(async () => {
    const results = await Promise.all(TICKET_STATUSES.map(stage => supabase
      .from('advising_ticket_pipeline').select('id', { count: 'exact', head: true }).eq('state', 'active').eq('status', stage)));
    const next: Partial<Record<TicketStatus, number>> = {};
    TICKET_STATUSES.forEach((stage, index) => { next[stage] = results[index]?.count ?? 0; });
    setStageCounts(next);
  }, []);

  const loadPage = useCallback(async () => {
    const requestId = ++latestRequest.current;
    try {
      const result = await fetchStaffQueue({
        status: status === 'all' ? null : status,
        category: category === 'all' ? null : category,
        assignment,
        flaggedOnly,
        query,
        sort,
        limit: PAGE_SIZE,
        offset,
      });
      if (requestId !== latestRequest.current) return;
      setPage(result);
      setError(null);
    } catch (cause) {
      if (requestId === latestRequest.current) setError(describeError(cause, 'The advising queue could not be loaded. Try again.'));
    }
  }, [assignment, category, flaggedOnly, offset, query, sort, status]);

  const refresh = useCallback(() => Promise.all([loadPage(), loadCounts(), reloadAging()]), [loadCounts, loadPage, reloadAging]);

  useEffect(() => { void loadPage(); }, [loadPage]);
  useEffect(() => { void loadCounts(); }, [loadCounts]);

  async function runAction(ticket: QueueItem, action: 'start' | 'claim') {
    setPending(`${ticket.id}:${action}`);
    setActionError(null);
    const { error: rpcError } = action === 'start'
      ? await supabase.rpc('start_ticket_evaluation', { p_ticket_id: ticket.id })
      : await supabase.rpc('assign_advising_ticket', { p_ticket_id: ticket.id, p_assignee: profile?.id ?? null, p_reason: null });
    setPending(null);
    if (rpcError) {
      setActionError(describeError(rpcError, 'That change was not saved. Refresh and try again.'));
      return;
    }
    if (action === 'start') requestPushDelivery();
    const reference = requestReference(ticket);
    showToast(action === 'start' ? `${reference} is now Under Evaluation` : `${reference} is assigned to you`, { id: `ticket-${ticket.id}` });
    await refresh();
  }

  const filterCount = [assignment !== 'all', category !== 'all', flaggedOnly, sort !== 'oldest'].filter(Boolean).length;
  const hasFilters = status !== 'open' || filterCount > 0 || Boolean(search);

  return (
    <PanelScroll onRefresh={refresh}>
      <QueueComposition stageCounts={stageCounts} selected={status} onSelect={setStatus} />
      <DeskCallPanel canUpdate={canUpdate} />

      {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void refresh(); } }} /> : null}
      {actionError ? <Notice tone="error" message={actionError} /> : null}
      {agingFailed && !error ? <Notice tone="warning" message="Overdue flags are unavailable right now. The queue itself is up to date." /> : null}

      <View style={styles.toolbar}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder={width >= Layout.wideBreakpoint ? 'Search REQ number, student name, email, student number or details' : 'Search the queue'}
          label="Search the advising queue by REQ number, student or details"
          style={styles.search}
        />
        <ActionButton
          label={filterCount ? `Filters (${filterCount})` : 'Filters'}
          variant="secondary"
          icon={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }}
          aria-expanded={showFilters}
          onPress={() => setShowFilters(value => !value)}
        />
        {hasFilters ? (
          <ActionButton
            label="Reset"
            variant="ghost"
            onPress={() => { setStatus('open'); setAssignment('all'); setCategory('all'); setFlaggedOnly(false); setSort('oldest'); setSearch(''); }}
          />
        ) : null}
      </View>

      <Disclosure open={showFilters} gap={Spacing.three}>
        <SurfaceCard style={panelStyles.filters}>
          <Text style={[panelStyles.filterLabel, { color: colors.textSecondary }]}>Assigned</Text>
          <FilterChips
            label="Assigned"
            value={assignment}
            onChange={setAssignment}
            options={[{ value: 'all', label: 'Anyone' }, { value: 'mine', label: 'To me' }, { value: 'unassigned', label: 'Unassigned' }]}
          />
          <Text style={[panelStyles.filterLabel, { color: colors.textSecondary }]}>Request type</Text>
          <FilterChips
            label="Request type"
            value={category}
            onChange={setCategory}
            options={[{ value: 'all', label: 'All types' }, ...categories.map(item => ({ value: item.code, label: item.label }))]}
          />
          <Text style={[panelStyles.filterLabel, { color: colors.textSecondary }]}>Order</Text>
          <FilterChips
            label="Order"
            value={sort}
            onChange={setSort}
            options={[{ value: 'oldest', label: 'Oldest first' }, { value: 'newest', label: 'Newest first' }, { value: 'updated', label: 'Recently updated' }]}
          />
          <Text style={[panelStyles.filterLabel, { color: colors.textSecondary }]}>Flag</Text>
          <FilterChips
            label="Flag"
            value={flaggedOnly ? 'flagged' : 'any'}
            onChange={value => setFlaggedOnly(value === 'flagged')}
            options={[{ value: 'any', label: 'Flagged or not' }, { value: 'flagged', label: 'Flagged only' }]}
          />
        </SurfaceCard>
      </Disclosure>

      {page === null ? error ? null : <PanelLoading label="Loading the advising queue" /> : page.items.length === 0 ? (
        <EmptyState
          title={hasFilters ? 'No requests match' : 'No open requests'}
          message={hasFilters ? 'Change or reset the filters to see more of the queue.' : 'New advising requests appear here as students submit them.'}
          icon={{ ios: 'tray', android: 'inbox', web: 'inbox' }}
        />
      ) : (
        <>
          <ListCard>
            {wide ? (
              // Column names for the desktop rows; each row also reads in full on its own.
              <View aria-hidden style={[styles.columnHead, { borderBottomColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.columnLabel, styles.colRequest, { color: colors.textSecondary }]}>Request</Text>
                <Text style={[styles.columnLabel, styles.colWhat, { color: colors.textSecondary }]}>Type and student</Text>
                <Text style={[styles.columnLabel, styles.colStage, { color: colors.textSecondary }]}>Stage</Text>
                <Text style={[styles.columnLabel, styles.colNext, { color: colors.textSecondary }]}>Next step</Text>
                <View style={styles.colActions} />
              </View>
            ) : null}
            {page.items.map(ticket => {
              const age = aging.get(ticket.id);
              const overdue = age && age.level !== 'ok' ? age : null;
              const canClaim = canUpdate && !ticket.assigned_to && ticket.status !== 'resolved';
              const canStart = canUpdate && ticket.status === 'submitted';
              const reference = requestReference(ticket);
              const assignee = ticket.assigned_to === profile?.id ? 'Assigned to you' : ticket.assignee_name ? `Assigned to ${ticket.assignee_name}` : 'Unassigned';
              const badges = (
                <>
                  <TicketStatusBadge status={ticket.status} />
                  {ticket.flagged ? <StatusBadge label="Flagged" tone="warning" /> : null}
                  {overdue ? (
                    <StatusBadge label={`Waiting ${formatOfficeWait(overdue.officeMinutes)}`} tone={overdue.level === 'red' ? 'error' : 'warning'} />
                  ) : null}
                </>
              );
              const student = `${ticket.student_name}${ticket.student_number ? `, ${ticket.student_number}` : ''}`;
              return (
                <View key={ticket.id} style={wide ? styles.rowWide : null}>
                  <Pressable
                    onPress={() => router.push(`/ticket/${ticket.id}` as Href)}
                    accessibilityRole="link"
                    style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.rowMain, wide && styles.rowMainWide, rowFeedback(colors, state)]}>
                    {wide ? (
                      <>
                        <View style={styles.colRequest}>
                          <Text style={[styles.reference, { color: colors.navy }]}>{reference}</Text>
                          <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{formatRelative(ticket.created_at)}</Text>
                        </View>
                        <View style={styles.colWhat}>
                          <Text {...heading(3)} style={[panelStyles.title, { color: colors.navy }]} numberOfLines={1}>{labelOf(ticket.category)}</Text>
                          <Text style={[panelStyles.meta, { color: colors.textSecondary }]} numberOfLines={1}>{student}</Text>
                          <Text style={[panelStyles.meta, { color: colors.textSecondary }]} numberOfLines={1}>{ticket.description}</Text>
                        </View>
                        <View style={[styles.colStage, styles.badges]}>{badges}</View>
                        <View style={styles.colNext}>
                          <NextStepLine status={ticket.status} viewer="staff" lastMessageRole={ticket.last_message_role} />
                          <Text style={[panelStyles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
                            {assignee}{ticket.message_count ? `, ${ticket.message_count} message${ticket.message_count === 1 ? '' : 's'}` : ''}
                          </Text>
                        </View>
                      </>
                    ) : (
                      <>
                        <View style={styles.rowHead}>
                          <Text style={[styles.reference, { color: colors.navy }]}>{reference}</Text>
                          {badges}
                        </View>
                        <Text {...heading(3)} style={[panelStyles.title, { color: colors.navy }]} numberOfLines={1}>{labelOf(ticket.category)}</Text>
                        <Text style={[panelStyles.meta, { color: colors.textSecondary }]} numberOfLines={1}>{student}</Text>
                        <NextStepLine status={ticket.status} viewer="staff" lastMessageRole={ticket.last_message_role} />
                        <Text style={[panelStyles.meta, { color: colors.textTertiary }]}>
                          Submitted {formatRelative(ticket.created_at)}, {assignee.charAt(0).toLowerCase() + assignee.slice(1)}
                          {ticket.message_count ? `, ${ticket.message_count} message${ticket.message_count === 1 ? '' : 's'}` : ''}
                        </Text>
                      </>
                    )}
                  </Pressable>
                  {wide || canClaim || canStart ? (
                    <View style={[styles.rowActions, wide && styles.rowActionsWide]}>
                      {canStart ? (
                        <ActionButton
                          label="Start evaluation"
                          variant="secondary"
                          size="sm"
                          accessibilityLabel={`Start evaluation of ${requestReference(ticket)}`}
                          onPress={() => { void runAction(ticket, 'start'); }}
                          loading={pending === `${ticket.id}:start`}
                          disabled={Boolean(pending)}
                        />
                      ) : null}
                      {canClaim ? (
                        <ActionButton
                          label="Assign to me"
                          variant="ghost"
                          size="sm"
                          flush={!wide && !canStart}
                          accessibilityLabel={`Assign to me: ${requestReference(ticket)}`}
                          onPress={() => { void runAction(ticket, 'claim'); }}
                          loading={pending === `${ticket.id}:claim`}
                          disabled={Boolean(pending)}
                        />
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ListCard>
          <Pager offset={page.offset} limit={page.limit} total={page.total} onChange={next => setPaging({ key: filterKey, offset: next })} noun="request" />
        </>
      )}
    </PanelScroll>
  );
}

/** Window width where the queue becomes a table of columns; narrower screens stack each request. */
const TABLE_WIDTH = 1200;
const ACTIONS_WIDTH = 176;

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  search: { flexGrow: 1, flexShrink: 1, flexBasis: 220 },
  columnHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingLeft: 20, paddingVertical: 10, borderBottomWidth: 1 },
  columnLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
  colRequest: { width: 112, gap: 2 },
  colWhat: { flex: 1, minWidth: 0, gap: 2 },
  colStage: { width: 196 },
  colNext: { width: 244, gap: 4 },
  colActions: { width: ACTIONS_WIDTH },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 6 },
  reference: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '700', letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
  rowWide: { flexDirection: 'row', alignItems: 'stretch' },
  rowMain: { minWidth: 0, gap: 4, paddingHorizontal: 20, paddingVertical: 16 },
  rowMainWide: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, paddingRight: 0 },
  rowHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 6 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingHorizontal: 20, paddingBottom: 16 },
  rowActionsWide: { width: ACTIONS_WIDTH, flexDirection: 'column', justifyContent: 'center', alignItems: 'stretch', flexWrap: 'nowrap', paddingHorizontal: 16, paddingBottom: 0, gap: 4 },
});
