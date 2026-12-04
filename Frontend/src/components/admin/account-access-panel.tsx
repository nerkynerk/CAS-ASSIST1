import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, Notice, TextField, heading } from '@/components/ui/academic-ui';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { apiPost } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/tickets';

export type AccessAction = 'make_read_only' | 'revoke_access' | 'restore_access';

export interface AccountSummary {
  id: string;
  display_name: string;
  role: 'student' | 'faculty' | 'staff' | 'super_admin' | string;
  state: 'active' | 'archived_read_only' | string;
  verification_status: 'pending' | 'verified' | 'rejected' | string;
}

interface AuditEvent {
  id: number;
  action: AccessAction;
  reason: string;
  created_at: string;
  actor_id: { display_name: string } | null;
}

const ACTION_COPY: Record<AccessAction, { label: string; confirm: string; effect: string; tone: 'primary' | 'secondary' | 'danger' }> = {
  make_read_only: {
    label: 'Make read-only',
    confirm: 'Make read-only',
    effect: 'They can still sign in and read their past requests, but cannot submit requests, use CAS AI or acknowledge room changes.',
    tone: 'secondary',
  },
  revoke_access: {
    label: 'Revoke access',
    confirm: 'Revoke access',
    effect: 'All CAS data access stops immediately and sign-in is blocked. Their records and history are kept.',
    tone: 'danger',
  },
  restore_access: {
    label: 'Restore access',
    confirm: 'Restore access',
    effect: 'The account becomes active and verified again and sign-in is allowed. Only the primary administrator can do this. Students also need a current CAS program membership.',
    tone: 'primary',
  },
};

const ROLE_LABEL: Record<string, string> = { student: 'Student', faculty: 'Faculty', staff: 'Staff', super_admin: 'Administrator' };

function availableActions(account: AccountSummary): AccessAction[] {
  const revoked = account.verification_status === 'rejected';
  const readOnly = account.state === 'archived_read_only';
  const actions: AccessAction[] = [];
  if (account.role === 'student' && !readOnly && account.verification_status === 'verified') actions.push('make_read_only');
  if (!revoked) actions.push('revoke_access');
  if (revoked || readOnly) actions.push('restore_access');
  return actions;
}

/**
 * Super administrator controls for one account. The backend enforces Admin1/Admin2
 * rules (never the primary administrator, never oneself; Admin2 cannot change
 * administrators or restore access); the UI explains the outcome it returns.
 */
export function AccountAccessPanel({ account, onChanged, onClose }: { account: AccountSummary; onChanged: () => Promise<void>; onClose: () => void }) {
  const { colors } = useAppTheme();
  const [action, setAction] = useState<AccessAction | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ tone: 'success' | 'warning'; message: string } | null>(null);
  const [history, setHistory] = useState<AuditEvent[] | null>(null);
  const [historyNote, setHistoryNote] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    const { data, error: historyError } = await supabase
      .from('account_audit_events')
      .select('id, action, reason, created_at, actor_id(display_name)')
      .eq('target_id', account.id)
      .order('created_at', { ascending: false })
      .limit(10);
    if (historyError) {
      setHistory([]);
      setHistoryNote(historyError.code === 'PGRST205' || historyError.code === '42P01'
        ? 'Access history becomes available after the database update is applied.'
        : 'Access history could not be loaded.');
      return;
    }
    setHistoryNote(null);
    setHistory((data as unknown as AuditEvent[] | null) ?? []);
  }, [account.id]);

  useEffect(() => { void loadHistory(); }, [loadHistory]);

  async function submit() {
    if (!action || saving) return;
    if (reason.trim().length < 5) { setError('Give a reason of at least 5 characters. It is kept in the audit log.'); return; }
    setSaving(true);
    setError(null);
    try {
      const response = await apiPost<{ signIn: 'blocked' | 'allowed' | 'unchanged' | 'update_failed' }>(
        `/api/admin/accounts/${account.id}/access`,
        { action, reason: reason.trim() },
      );
      const done = action === 'make_read_only' ? 'is now read-only' : action === 'revoke_access' ? 'no longer has access' : 'has access again';
      setResult(response.signIn === 'update_failed'
        ? { tone: 'warning', message: `${account.display_name} ${done}, but the sign-in setting could not be updated. Their data access has already changed; try the action again or update the user in Supabase Auth.` }
        : { tone: 'success', message: `${account.display_name} ${done}. The change is recorded in the access history.` });
      setAction(null);
      setReason('');
      await Promise.all([onChanged(), loadHistory()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The change was not saved. Try again.');
    } finally {
      setSaving(false);
    }
  }

  const actions = availableActions(account);

  return (
    <View style={[styles.panel, { backgroundColor: colors.surfaceMuted }]}>
      <Text {...heading(3)} style={[styles.panelTitle, { color: colors.navy }]}>Access for {account.display_name}</Text>
      {result ? <Notice tone={result.tone} message={result.message} action={{ label: 'Dismiss', onPress: () => setResult(null) }} /> : null}
      <Text style={[styles.hint, { color: colors.textSecondary }]}>
        {ROLE_LABEL[account.role] ?? account.role}. {account.role === 'student'
          ? 'Use read-only for students who shifted out of CAS. Revoke access to remove it completely.'
          : 'Former faculty, staff and administrators must be revoked; read-only would still let them read student records.'}
      </Text>

      {action ? (
        <View style={styles.confirm}>
          <Text style={[styles.effect, { color: colors.text }]}>{ACTION_COPY[action].effect}</Text>
          <TextField
            label="Reason (kept in the audit log)"
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={500}
            placeholder={action === 'make_read_only' ? 'e.g. Shifted to the College of Engineering, effective 1st semester' : 'e.g. No longer employed at the CAS office as of December 1'}
          />
          {error ? <Notice tone="error" message={error} /> : null}
          <View style={styles.buttons}>
            <ActionButton label={ACTION_COPY[action].confirm} variant={ACTION_COPY[action].tone} size="sm" onPress={submit} loading={saving} />
            <ActionButton label="Cancel" variant="ghost" size="sm" onPress={() => { setAction(null); setError(null); }} disabled={saving} />
          </View>
        </View>
      ) : (
        <View style={styles.buttons}>
          {actions.map(item => (
            <ActionButton key={item} label={ACTION_COPY[item].label} variant={ACTION_COPY[item].tone} size="sm" onPress={() => { setAction(item); setError(null); }} />
          ))}
          <ActionButton label="Close" variant="ghost" size="sm" onPress={onClose} />
        </View>
      )}

      <View style={[styles.history, { borderTopColor: colors.border }]}>
        <Text style={[styles.historyTitle, { color: colors.navy }]}>Access history</Text>
        {history === null ? <SkeletonBlock label="Loading the access history" lines={1} /> : historyNote ? (
          <Text style={[styles.hint, { color: colors.textSecondary }]}>{historyNote}</Text>
        ) : history.length === 0 ? (
          <Text style={[styles.hint, { color: colors.textSecondary }]}>No access changes recorded.</Text>
        ) : history.map(event => (
          <View key={event.id} style={styles.event}>
            <Text style={[styles.eventTitle, { color: colors.navy }]}>
              {ACTION_COPY[event.action]?.label ?? event.action} by {event.actor_id?.display_name ?? 'an administrator'}
            </Text>
            <Text style={[styles.eventMeta, { color: colors.textSecondary }]}>{formatDateTime(event.created_at)}. {event.reason}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: Radius.tile, padding: Spacing.three, gap: 12 },
  panelTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  hint: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  confirm: { gap: 12 },
  effect: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  history: { borderTopWidth: 1, paddingTop: 12, gap: 8 },
  historyTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  event: { gap: 1 },
  eventTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
  eventMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
});
