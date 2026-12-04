import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar, EmptyState, FilterChips, ListCard, Notice, SearchField, StatusBadge, SurfaceCard, heading, type StatusTone } from '@/components/ui/academic-ui';
import { Fonts, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { formatShortDate } from '@/lib/tickets';
import { showToast } from '@/lib/toast';

import { AccountActions, type AccountListItem } from './account-actions';
import { Pager, PanelLoading, PanelScroll, panelStyles } from './panel';

type StatusFilter = 'all' | 'pending' | 'active' | 'read_only' | 'revoked' | 'declined' | 'deleted';
type RoleFilter = 'all' | 'student' | 'faculty' | 'staff' | 'super_admin';

interface AccountPage { total: number; pending: number; limit: number; offset: number; items: AccountListItem[] }

const PAGE_SIZE = 25;

const STATUS_BADGE: Record<AccountListItem['account_status'], { label: string; tone: StatusTone }> = {
  pending: { label: 'Waiting for approval', tone: 'warning' },
  active: { label: 'Active', tone: 'success' },
  read_only: { label: 'Read-only', tone: 'muted' },
  revoked: { label: 'Access revoked', tone: 'error' },
  declined: { label: 'Declined', tone: 'error' },
  deleted: { label: 'Deleted', tone: 'muted' },
};

const ROLE_LABEL: Record<string, string> = { student: 'Student', faculty: 'Faculty', staff: 'CAS staff', super_admin: 'Super administrator' };

/**
 * Account administration (review H3): approve registrations with a CAS
 * program, decline them with a reason, change roles, manage access and delete
 * accounts. Filtering and paging run in the database.
 */
export function AccountsPanel() {
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [role, setRole] = useState<RoleFilter>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const filterKey = JSON.stringify([status, role, query]);
  const [paging, setPaging] = useState({ key: filterKey, offset: 0 });
  const offset = paging.key === filterKey ? paging.offset : 0;
  const [page, setPage] = useState<AccountPage | null>(null);
  const [viewerIsPrimary, setViewerIsPrimary] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // The viewer's own authority decides which actions are offered (Admin1 or Admin2).
  useEffect(() => {
    if (!profile?.email) return;
    void supabase.rpc('admin_list_accounts', { p_status: 'all', p_role: 'super_admin', p_query: profile.email, p_limit: 5, p_offset: 0 })
      .then(({ data }) => {
        const self = ((data as AccountPage | null)?.items ?? []).find(item => item.id === profile.id);
        setViewerIsPrimary(self?.authority_level === 'primary');
      });
  }, [profile?.email, profile?.id]);

  const load = useCallback(async () => {
    const requestId = ++latest.current;
    const { data, error: loadError } = await supabase.rpc('admin_list_accounts', {
      p_status: status,
      p_role: role === 'all' ? null : role,
      p_query: query || null,
      p_limit: PAGE_SIZE,
      p_offset: offset,
    });
    if (requestId !== latest.current) return;
    setError(loadError ? describeError(loadError, 'Accounts could not be loaded. Try again.') : null);
    if (!loadError) setPage(data as AccountPage);
  }, [offset, query, role, status]);

  useEffect(() => { void load(); }, [load]);

  /** A saved change is confirmed with a toast; a warning about it stays on the page until dismissed. */
  async function changed(message?: string, tone: 'success' | 'warning' = 'success') {
    if (message && tone === 'success') showToast(message);
    setWarning(message && tone === 'warning' ? message : null);
    await load();
  }

  return (
    <PanelScroll onRefresh={load}>
      {!viewerIsPrimary ? (
        <Notice tone="info" polite={false} message="You are a delegated administrator. Approving registrations, changing roles and deleting accounts are reserved for the primary administrator; you can decline registrations and limit access." />
      ) : null}
      {warning ? <Notice tone="warning" message={warning} action={{ label: 'Dismiss', onPress: () => setWarning(null) }} /> : null}
      {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void load(); } }} /> : null}

      <SurfaceCard style={panelStyles.filters}>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search name, email or student number" label="Search accounts" />
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Status</Text>
        <FilterChips label="Account status" value={status} onChange={setStatus} options={[
          { value: 'pending', label: 'Waiting for approval', count: page?.pending },
          { value: 'active', label: 'Active' },
          { value: 'read_only', label: 'Read-only' },
          { value: 'revoked', label: 'Revoked' },
          { value: 'declined', label: 'Declined' },
          { value: 'deleted', label: 'Deleted' },
          { value: 'all', label: 'All current' },
        ]} />
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Role</Text>
        <FilterChips label="Role" value={role} onChange={setRole} options={[
          { value: 'all', label: 'Any role' }, { value: 'student', label: 'Students' }, { value: 'faculty', label: 'Faculty' },
          { value: 'staff', label: 'CAS staff' }, { value: 'super_admin', label: 'Administrators' },
        ]} />
      </SurfaceCard>

      {page === null ? error ? null : <PanelLoading label="Loading accounts" /> : page.items.length === 0 ? (
        <EmptyState
          title={status === 'pending' ? 'No registrations are waiting' : 'No accounts match'}
          message={status === 'pending' ? 'New student registrations appear here for approval.' : 'Change the filters or search to find an account.'}
          icon={{ ios: 'person.2', android: 'groups', web: 'groups' }}
        />
      ) : (
        <>
          <ListCard>
            {page.items.map(account => {
              const badge = STATUS_BADGE[account.account_status] ?? { label: account.account_status, tone: 'muted' as StatusTone };
              // "Primary administrator" already says what the role is.
              const role = account.authority_level
                ? account.authority_level === 'primary' ? 'Primary administrator' : 'Delegated administrator'
                : ROLE_LABEL[account.role] ?? account.role;
              return (
                <View key={account.id} style={styles.row}>
                  <Avatar name={account.display_name} size={42} />
                  <View style={styles.copy}>
                    <View style={styles.head}>
                      <Text {...heading(2)} style={[styles.name, { color: colors.navy }]}>
                        {account.display_name}{account.id === profile?.id ? ' (you)' : ''}
                      </Text>
                      <View style={panelStyles.badges}>
                        <Text style={[styles.role, { color: colors.textSecondary }]}>{role}</Text>
                        <StatusBadge label={badge.label} tone={badge.tone} />
                      </View>
                    </View>
                    <Text style={[panelStyles.meta, { color: colors.textSecondary }]} selectable>{account.email}</Text>
                    <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                      {[
                        account.student_number ? `Student no. ${account.student_number}` : null,
                        account.membership ? `${account.membership.program_code}${account.membership.year_level ? `, year ${account.membership.year_level}` : ''}${account.membership.block_code ? `, block ${account.membership.block_code}` : ''}` : null,
                        `registered ${formatShortDate(account.created_at)}`,
                      ].filter(Boolean).join(', ')}
                    </Text>
                    {account.account_status === 'declined' && account.rejection_reason ? (
                      <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>Declined: {account.rejection_reason}</Text>
                    ) : null}
                    {profile?.hasActiveCasAccess ? (
                      <AccountActions account={account} viewerId={profile.id} viewerIsPrimary={viewerIsPrimary} onChanged={changed} />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </ListCard>
          <Pager offset={page.offset} limit={page.limit} total={page.total} onChange={next => setPaging({ key: filterKey, offset: next })} noun="account" />
        </>
      )}
    </PanelScroll>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingHorizontal: 20, paddingVertical: 14 },
  copy: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 4 },
  name: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 24, fontWeight: '600' },
  role: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, marginRight: 4 },
});
