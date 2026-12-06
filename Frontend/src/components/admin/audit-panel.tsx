import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { EmptyState, FilterChips, ListCard, Notice, SearchField, formatCategory } from '@/components/ui/academic-ui';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { formatDateTime, requestReference, statusLabel } from '@/lib/tickets';

import { PanelLoading, PanelScroll, panelStyles } from './panel';

type Source = 'requests' | 'records' | 'accounts';

interface AuditEntry {
  id: string;
  subject: string;
  action: string;
  detail: string;
  actor: string;
  at: string;
}

const ENTITY_LABEL: Record<string, string> = {
  document_request: 'Document request',
  announcement: 'Announcement',
  calendar_event: 'Calendar event',
  campus_room: 'Room',
  spatial_log: 'Room change',
  knowledge_document: 'Knowledge document',
  class_assignment: 'Class',
};

const ACCOUNT_ACTION: Record<string, string> = {
  make_read_only: 'Made read-only',
  revoke_access: 'Access revoked',
  restore_access: 'Access restored',
  approve_access: 'Registration approved',
  decline_registration: 'Registration declined',
  change_role: 'Role changed',
  delete_account: 'Account deleted',
};

type Actor = { display_name: string } | null;

async function loadEntries(source: Source): Promise<AuditEntry[]> {
  if (source === 'requests') {
    const { data, error } = await supabase
      .from('ticket_audit_logs')
      .select('id, action, old_data, new_data, created_at, actor:actor_id(display_name), ticket:ticket_id(id, reference_no)')
      .order('created_at', { ascending: false })
      .limit(150);
    if (error) throw error;
    return ((data ?? []) as unknown as { id: number; action: string; old_data: { status?: string } | null; new_data: { status?: string; category?: string } | null; created_at: string; actor: Actor; ticket: { id: string; reference_no: number | null } | null }[])
      .map(row => {
        const before = row.old_data?.status;
        const after = row.new_data?.status;
        return {
          id: `t${row.id}`,
          subject: row.ticket ? requestReference(row.ticket) : 'Request',
          action: row.action === 'insert' ? 'Submitted' : before && after && before !== after ? `${statusLabel(before)} to ${statusLabel(after)}` : formatCategory(row.action),
          detail: row.action === 'update' && !(before && after && before !== after) ? 'Record updated' : '',
          actor: row.actor?.display_name ?? 'System',
          at: row.created_at,
        };
      });
  }
  if (source === 'records') {
    const { data, error } = await supabase
      .from('audit_events')
      .select('id, entity_type, entity_id, action, old_data, new_data, created_at, actor:actor_id(display_name)')
      .order('created_at', { ascending: false })
      .limit(150);
    if (error) throw error;
    return ((data ?? []) as unknown as { id: number; entity_type: string; entity_id: string; action: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; created_at: string; actor: Actor }[])
      .map(row => {
        const label = (row.new_data?.title ?? row.old_data?.title ?? row.new_data?.code ?? row.new_data?.subject_code ?? '') as string;
        const changed = row.old_data && row.new_data
          ? Object.keys(row.new_data).filter(key => key !== 'updated_at' && JSON.stringify(row.new_data?.[key]) !== JSON.stringify(row.old_data?.[key]))
          : [];
        return {
          id: `r${row.id}`,
          subject: `${ENTITY_LABEL[row.entity_type] ?? formatCategory(row.entity_type)}${label ? `: ${label}` : ''}`,
          action: row.action === 'insert' ? 'Created' : row.action === 'delete' ? 'Deleted' : 'Changed',
          detail: changed.length ? `Changed ${changed.slice(0, 4).map(key => key.replace(/_/g, ' ')).join(', ')}` : '',
          actor: row.actor?.display_name ?? 'System',
          at: row.created_at,
        };
      });
  }
  const { data, error } = await supabase
    .from('account_audit_events')
    .select('id, action, reason, created_at, actor:actor_id(display_name), target:target_id(display_name, email)')
    .order('created_at', { ascending: false })
    .limit(150);
  if (error) throw error;
  return ((data ?? []) as unknown as { id: number; action: string; reason: string; created_at: string; actor: Actor; target: { display_name: string; email: string } | null }[])
    .map(row => ({
      id: `a${row.id}`,
      subject: row.target ? `${row.target.display_name} (${row.target.email})` : 'Account',
      action: ACCOUNT_ACTION[row.action] ?? formatCategory(row.action),
      detail: `Reason: ${row.reason}`,
      actor: row.actor?.display_name ?? 'An administrator',
      at: row.created_at,
    }));
}

/** Read-only audit trails for super administrators. Rows cannot be edited or deleted by anyone. */
export function AuditPanel() {
  const { colors } = useAppTheme();
  const [source, setSource] = useState<Source>('requests');
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setEntries(null);
    try {
      setEntries(await loadEntries(source));
      setError(null);
    } catch (cause) {
      setEntries([]);
      setError(describeError(cause, 'The audit trail could not be loaded. Try again.'));
    }
  }, [source]);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (entries ?? []).filter(entry => !needle || `${entry.subject} ${entry.action} ${entry.detail} ${entry.actor}`.toLowerCase().includes(needle));
  }, [entries, search]);

  return (
    <PanelScroll onRefresh={load}>
      <View style={panelStyles.toolbar}>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search by record, action or person" label="Search the audit trail" style={panelStyles.search} />
        <FilterChips label="Audit trail" value={source} onChange={setSource} options={[
          { value: 'requests', label: 'Advising requests' }, { value: 'records', label: 'Documents, notices, rooms and classes' }, { value: 'accounts', label: 'Accounts' },
        ]} />
      </View>
      {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void load(); } }} /> : null}
      {entries === null ? <PanelLoading label="Loading the audit trail" /> : error ? null : visible.length === 0 ? (
        <EmptyState
          title={search ? 'No audit records match' : 'No audit records yet'}
          message={search ? 'Try a different word, or clear the search.' : 'Changes appear here as soon as they are made.'}
          icon={{ ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' }}
          action={search ? { label: 'Clear search', onPress: () => setSearch('') } : undefined}
        />
      ) : (
        <ListCard>
          {visible.map(entry => (
            <View key={entry.id} style={styles.row}>
              <View style={styles.what}>
                <Text style={[styles.subject, { color: colors.navy }]}>{entry.subject}</Text>
                <Text style={[styles.action, { color: colors.text }]}>{entry.action}{entry.detail ? `. ${entry.detail}` : ''}</Text>
              </View>
              <View style={styles.who}>
                <Text style={[panelStyles.meta, { color: colors.text }]}>{entry.actor}</Text>
                <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{formatDateTime(entry.at)}</Text>
              </View>
            </View>
          ))}
        </ListCard>
      )}
    </PanelScroll>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: Spacing.four, rowGap: 2, paddingHorizontal: 20, paddingVertical: 12 },
  what: { flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 0 },
  subject: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, fontWeight: '600' },
  action: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  who: { flexBasis: 180 },
});
