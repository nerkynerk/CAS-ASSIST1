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
import { Layout, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { fetchStaffQueue, type QueueAssignment, type QueueItem, type QueuePage, type QueueSort } from '@/lib/staff-queue';
import { supabase } from '@/lib/supabase';
import { formatOfficeWait, useTicketAging } from '@/lib/ticket-aging';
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
  const wide = width >= Layout.wideBreakpoint;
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
          placeholder={wide ? 'Search REQ number, student name, email, student number or details' : 'Search the queue'}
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
            {page.items.map(ticket => {
              const age = aging.get(ticket.id);
              const overdue = age && age.level !== 'ok' ? age : null;
              const canClaim = canUpdate && !ticket.assigned_to && ticket.status !== 'resolved';
              const canStart = canUpdate && ticket.status === 'submitted';
              return (
                <View key={ticket.id} style={wide ? styles.rowWide : null}>
                  <Pressable
                    onPress={() => router.push(`/ticket/${ticket.id}` as Href)}
                    accessibilityRole="link"
                    style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.rowMain, wide && styles.rowMainWide, rowFeedback(colors, state)]}>
                    <View style={styles.rowHead}>
                      <Text {...heading(3)} style={[panelStyles.title, { color: colors.navy }]}>{labelOf(ticket.category)}</Text>
                      <TicketStatusBadge status={ticket.status} />
                      {ticket.flagged ? <StatusBadge label="Flagged" tone="warning" /> : null}
                      {overdue ? (
                        <StatusBadge label={`Waiting ${formatOfficeWait(overdue.officeMinutes)}`} tone={overdue.level === 'red' ? 'error' : 'warning'} />
                      ) : null}
                    </View>
                    <Text style={[panelStyles.meta, { color: colors.textSecondary }]} numberOfLines={2}>
                      <Text style={[styles.strong, { color: colors.navy }]}>{ticket.student_name}</Text>
                      {`, ${requestReference(ticket)}, ${ticket.student_email}`}{ticket.student_number ? `, ${ticket.student_number}` : ''}
                    </Text>
                    <Text style={[panelStyles.body, { color: colors.text }]} numberOfLines={2}>{ticket.description}</Text>
                    <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                      Submitted {formatRelative(ticket.created_at)}
                      {`, ${ticket.assigned_to === profile?.id ? 'assigned to you' : ticket.assignee_name ? `assigned to ${ticket.assignee_name}` : 'unassigned'}`}
                      {ticket.message_count ? `, ${ticket.message_count} message${ticket.message_count === 1 ? '' : 's'}` : ''}
                      {ticket.awaiting === 'staff' && ticket.last_message_role === 'student' ? ', student replied' : ''}
                    </Text>
                  </Pressable>
                  {canClaim || canStart ? (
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

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  search: { flexGrow: 1, flexShrink: 1, flexBasis: 220 },
  rowWide: { flexDirection: 'row', alignItems: 'stretch' },
  rowMain: { minWidth: 0, gap: 4, paddingHorizontal: 20, paddingVertical: 16 },
  rowMainWide: { flex: 1 },
  rowHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 6 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingHorizontal: 20, paddingBottom: 16 },
  rowActionsWide: { flexDirection: 'column', justifyContent: 'center', alignItems: 'stretch', flexWrap: 'nowrap', paddingLeft: 4, paddingBottom: 0 },
  strong: { fontWeight: '600' },
});
