import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  ActionButton, EmptyState, FilterChips, ListCard, Notice, SearchField, StatusBadge, SurfaceCard, TextField, heading,
} from '@/components/ui/academic-ui';
import { CheckField, CheckRow } from '@/components/ui/choice';
import { Disclosure } from '@/components/ui/disclosure';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import {
  approveStudents,
  fetchApprovals,
  fetchInvitations,
  fullName,
  INVITATION_STATUS,
  processInvitations,
  READINESS,
  READINESS_ORDER,
  resendInvitation,
  revokeInvitation,
  type ApprovalItem,
  type CountedPage,
  type Invitation,
  type InvitationStatus,
  type Readiness,
} from '@/lib/registry';
import { formatDateTime, formatShortDate } from '@/lib/tickets';

import { Pager, PanelLoading, SelectionBar, panelStyles } from './panel';

const PAGE_SIZE = 25;
const STATUS_ORDER: InvitationStatus[] = ['queued', 'sent', 'failed', 'accepted', 'expired', 'revoked'];
/** Upper bound for one "send" press; the queue keeps the rest for the next press or the scheduled run. */
const MAX_SEND_ROUNDS = 25;

/**
 * Invitation delivery (section 11): what is waiting, sent, delivered or failed,
 * with resend and revoke. Sending works through the queue a few at a time so
 * the portal stays responsive and an interruption loses nothing.
 */
export function InvitationsView({ canManage, deliveryConfigured, dailyLimit, refreshKey }: {
  canManage: boolean;
  deliveryConfigured: boolean;
  dailyLimit: number | null;
  refreshKey: number;
}) {
  const { colors } = useAppTheme();
  const [status, setStatus] = useState<InvitationStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const filterKey = `${status}|${query}`;
  const [paging, setPaging] = useState({ key: filterKey, offset: 0 });
  const offset = paging.key === filterKey ? paging.offset : 0;
  const [page, setPage] = useState<CountedPage<Invitation, InvitationStatus> | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ sent: number; failed: number; running: boolean } | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const request = ++latest.current;
    fetchInvitations({ status: status === 'all' ? undefined : status, query, limit: PAGE_SIZE, offset })
      .then(data => { if (request === latest.current) { setPage(data); setError(null); } })
      .catch(cause => { if (request === latest.current) setError(describeError(cause, 'Invitations could not be loaded.')); });
  }, [status, query, offset, refreshKey, reload]);

  async function sendQueued() {
    setProgress({ sent: 0, failed: 0, running: true });
    setError(null);
    let sent = 0;
    let failed = 0;
    try {
      for (let round = 0; round < MAX_SEND_ROUNDS; round += 1) {
        const result = await processInvitations();
        sent += result.sent;
        failed += result.failed;
        setProgress({ sent, failed, running: true });
        if (result.claimed === 0) break;
      }
    } catch (cause) {
      setError(describeError(cause, 'Sending stopped. Invitations that were not sent are still queued.'));
    } finally {
      setProgress({ sent, failed, running: false });
      setReload(value => value + 1);
    }
  }

  const counts = page?.counts ?? {};
  const waiting = (counts.queued ?? 0) + (counts.failed ?? 0);

  return (
    <>
      <SurfaceCard style={panelStyles.card}>
        <Text {...heading(2)} style={[panelStyles.title, { color: colors.navy }]}>Invitations</Text>
        {deliveryConfigured ? (
          <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
            Each invitation emails a personal activation link that works once and expires after 7 days.
            {dailyLimit ? ` At most ${dailyLimit.toLocaleString('en-US')} are sent per day to stay within the email provider's limit; the rest wait in the queue.` : ''}
          </Text>
        ) : (
          <Notice tone="warning" message="Invitation email is not set up on the server yet. You can queue invitations now; they are sent once email is configured." />
        )}
        {progress ? (
          <Notice
            tone={progress.failed ? 'warning' : 'success'}
            message={`${progress.running ? 'Sending… ' : ''}${progress.sent} sent${progress.failed ? `, ${progress.failed} not delivered (they are retried automatically)` : ''}.`}
          />
        ) : null}
        {error ? <Notice tone="error" message={error} /> : null}
        {canManage ? (
          <ActionButton
            label={waiting ? `Send waiting invitations (${waiting})` : 'Nothing waiting to send'}
            onPress={() => { void sendQueued(); }}
            loading={progress?.running}
            disabled={!deliveryConfigured || !waiting}
            style={styles.start}
          />
        ) : null}
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
          Sent means the email provider accepted the message; it does not confirm the student opened it.
        </Text>
      </SurfaceCard>

      <View style={panelStyles.toolbar}>
        <SearchField value={search} onChangeText={setSearch} placeholder="Name, student number or email" label="Find an invitation" style={panelStyles.search} />
        <FilterChips
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all' as const, label: 'All' },
            ...STATUS_ORDER.filter(key => counts[key]).map(key => ({ value: key, label: INVITATION_STATUS[key].label, count: counts[key] })),
          ]}
        />
      </View>
      {!page && !error ? <PanelLoading label="Loading the list" /> : null}
      {page && !page.items.length ? (
        <EmptyState title="No invitations" message={query || status !== 'all' ? 'Try another word or status.' : 'Confirm a roster, then invite its students from the import.'} icon={{ ios: 'envelope', android: 'mail', web: 'mail' }} />
      ) : null}
      {page?.items.length ? (
        <ListCard>
          {page.items.map(invitation => (
            <InvitationRow key={invitation.id} invitation={invitation} canManage={canManage} onChanged={() => setReload(value => value + 1)} />
          ))}
        </ListCard>
      ) : null}
      {page ? <Pager offset={offset} limit={PAGE_SIZE} total={page.total} onChange={next => setPaging({ key: filterKey, offset: next })} noun="invitation" /> : null}
    </>
  );
}

function InvitationRow({ invitation, canManage, onChanged }: { invitation: Invitation; canManage: boolean; onChanged: () => void }) {
  const { colors } = useAppTheme();
  const [revoking, setRevoking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = INVITATION_STATUS[invitation.status];
  const open = ['queued', 'sent', 'failed'].includes(invitation.status);

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setRevoking(false);
      onChanged();
    } catch (cause) {
      setError(describeError(cause, fallback));
    } finally {
      setBusy(false);
    }
  }

  const when = invitation.status === 'accepted' ? `Activated ${formatDateTime(invitation.accepted_at)}`
    : invitation.status === 'sent' ? `Sent ${formatDateTime(invitation.sent_at)}, expires ${formatShortDate(invitation.expires_at)}`
    : invitation.status === 'expired' ? `Expired ${formatShortDate(invitation.expires_at)}`
    : `Created ${formatDateTime(invitation.created_at)}`;

  return (
    <View style={panelStyles.row}>
      <View style={panelStyles.cardTop}>
        <Text {...heading(3)} style={[panelStyles.name, { color: colors.navy }]}>{fullName(invitation)}</Text>
        <StatusBadge label={meta.label} tone={meta.tone} />
      </View>
      <View>
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{invitation.student_number}, {invitation.email}</Text>
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{when}</Text>
      </View>
      {invitation.status === 'failed' && invitation.last_error ? (
        <Text style={[panelStyles.body, { color: colors.error }]}>
          {invitation.last_error}. Attempt {invitation.attempts} of 5; it is retried automatically.
        </Text>
      ) : null}
      {error ? <Notice tone="error" message={error} /> : null}
      {canManage && open ? (
        <>
          {revoking ? null : (
            <View style={panelStyles.actionRow}>
              {invitation.status !== 'queued' ? (
                <ActionButton label="Send a new link" accessibilityLabel={`Send a new link to ${fullName(invitation)}`} variant="secondary" size="sm" loading={busy}
                  onPress={() => { void run(() => resendInvitation(invitation.id), 'The invitation could not be resent.'); }} />
              ) : null}
              <ActionButton label="Withdraw" accessibilityLabel={`Withdraw the invitation to ${fullName(invitation)}`} variant="ghost" size="sm" flush={invitation.status === 'queued'} onPress={() => setRevoking(true)} disabled={busy} />
            </View>
          )}
          <Disclosure open={revoking} gap={6}>
            <View style={styles.inline}>
              <TextField label="Why withdraw this invitation?" value={reason} onChangeText={setReason} editable={!busy} hint="Kept in the audit log." />
              <View style={panelStyles.actionRow}>
                <ActionButton label="Withdraw invitation" variant="danger" size="sm" loading={busy} disabled={reason.trim().length < 5}
                  onPress={() => { void run(() => revokeInvitation(invitation.id, reason.trim()), 'The invitation could not be withdrawn.'); }} />
                <ActionButton label="Keep it" variant="ghost" size="sm" onPress={() => setRevoking(false)} disabled={busy} />
              </View>
            </View>
          </Disclosure>
        </>
      ) : null}
    </View>
  );
}

/**
 * Cross-check and approval (section 13). Readiness comes from deterministic
 * checks against the registry; only "Ready for approval" rows can be selected,
 * and the server checks each one again before granting access.
 */
export function ApprovalsView({ canManage, refreshKey }: { canManage: boolean; refreshKey: number }) {
  const { colors } = useAppTheme();
  const [readiness, setReadiness] = useState<Readiness>('ready');
  const [paging, setPaging] = useState({ key: 'ready' as Readiness, offset: 0 });
  const offset = paging.key === readiness ? paging.offset : 0;
  const [page, setPage] = useState<CountedPage<ApprovalItem, Readiness> | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('Matches the registrar roster');
  const [approving, setApproving] = useState(false);
  const [result, setResult] = useState<{ approved: number; skipped: { registry_id: string; reason: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    fetchApprovals({ readiness, limit: PAGE_SIZE, offset })
      .then(data => { if (request === latest.current) { setPage(data); setError(null); } })
      .catch(cause => { if (request === latest.current) setError(describeError(cause, 'The approval list could not be loaded.')); });
  }, [readiness, offset, refreshKey, reload]);

  const choose = useCallback((value: Readiness) => {
    setReadiness(value);
    setSelected(new Set());
  }, []);

  function toggle(id: string) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function approve() {
    setApproving(true);
    setError(null);
    try {
      setResult(await approveStudents([...selected], reason.trim()));
      setSelected(new Set());
      setReload(value => value + 1);
    } catch (cause) {
      setError(describeError(cause, 'The students could not be approved.'));
    } finally {
      setApproving(false);
    }
  }

  const counts = page?.counts ?? {};
  const selectable = readiness === 'ready' && canManage;
  const pageIds = page?.items.map(item => item.registry_id) ?? [];
  const allOnPage = pageIds.length > 0 && pageIds.every(id => selected.has(id));

  return (
    <>
      <View style={styles.intro}>
        <Text {...heading(2)} style={[panelStyles.title, { color: colors.navy }]}>Approve students</Text>
        <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
          Students who activated are checked against the current roster: same email and student number, enrolled this term, active program.
          Approving gives them student access with the program, year and block from the roster.
          {canManage ? '' : ' Only the primary administrator can approve students.'}
        </Text>
      </View>
      {result ? (
        <Notice
          tone={result.skipped.length ? 'warning' : 'success'}
          message={`${result.approved} approved.${result.skipped.length ? ` ${result.skipped.length} skipped because they were no longer ready: ${[...new Set(result.skipped.map(item => item.reason))].join('; ')}.` : ''}`}
        />
      ) : null}
      {error ? <Notice tone="error" message={error} /> : null}

      <FilterChips
        label="Readiness"
        value={readiness}
        onChange={choose}
        options={READINESS_ORDER.filter(key => key === 'ready' || counts[key]).map(key => ({ value: key, label: READINESS[key].label, count: counts[key] ?? 0 }))}
      />
      {!page && !error ? <PanelLoading label="Loading the list" /> : null}
      {page && !page.items.length ? (
        <EmptyState
          title={readiness === 'ready' ? 'No one is waiting for approval' : 'Nothing here'}
          message={readiness === 'ready' ? 'Students appear here after they activate their invitation.' : 'No students are in this group.'}
          icon={{ ios: 'checkmark.circle', android: 'task_alt', web: 'task_alt' }}
        />
      ) : null}
      {selectable && pageIds.length ? (
        <CheckField
          label="Select everyone on this page"
          checked={allOnPage}
          onChange={() => setSelected(current => {
            const next = new Set(current);
            for (const id of pageIds) { if (allOnPage) next.delete(id); else next.add(id); }
            return next;
          })}
        />
      ) : null}
      {page?.items.length ? (
        <ListCard>
          {page.items.map(item => {
            // Every row in this list has the chosen readiness, so the filter above already names it.
            const body = (
              <>
                <Text style={[panelStyles.name, { color: colors.navy }]}>{fullName(item)}</Text>
                <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{item.student_number}, {item.email}</Text>
                {item.reason ? <Text style={[panelStyles.body, { color: colors.text }]}>{item.reason}</Text> : null}
              </>
            );
            return selectable
              ? <CheckRow key={item.registry_id} checked={selected.has(item.registry_id)} onToggle={() => toggle(item.registry_id)}>{body}</CheckRow>
              : <View key={item.registry_id} style={[panelStyles.row, styles.plainRow]}>{body}</View>;
          })}
        </ListCard>
      ) : null}
      {selectable && selected.size ? (
        <SelectionBar>
          <TextField label="Reason for the audit log" value={reason} onChangeText={setReason} editable={!approving} containerStyle={panelStyles.selectionField} />
          <ActionButton label={`Approve ${selected.size} ${selected.size === 1 ? 'student' : 'students'}`} onPress={() => { void approve(); }}
            loading={approving} disabled={reason.trim().length < 5} />
        </SelectionBar>
      ) : null}
      {page ? <Pager offset={offset} limit={PAGE_SIZE} total={page.total} onChange={next => setPaging({ key: readiness, offset: next })} noun="student" /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  intro: { gap: 4 },
  inline: { gap: 12, paddingTop: 4 },
  plainRow: { gap: 1, paddingVertical: 12 },
});
