import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  ActionButton, EmptyState, FilterChips, ListCard, Notice, SectionHeader, StatStrip, StatusBadge, SurfaceCard, TextField, heading,
} from '@/components/ui/academic-ui';
import { CheckRow } from '@/components/ui/choice';
import { Disclosure } from '@/components/ui/disclosure';
import { Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import {
  ACCESS_GAP,
  confirmRosterComplete,
  CORRECTION_FIELD_LABEL,
  endStudentAccess,
  ENROLLMENT_STATUS_LABEL,
  fetchCorrections,
  fetchReconciliation,
  resolveCorrection,
  type AcademicTerm,
  type AccessGap,
  type CorrectionRequest,
  type Page,
  type Reconciliation,
} from '@/lib/registry';
import { formatDateTime } from '@/lib/tickets';

import { Pager, PanelLoading, SelectionBar, panelStyles } from './panel';

const PAGE_SIZE = 25;

/** Students' reports of wrong registrar details (section 12.1). Fixes happen in the registrar's roster. */
export function CorrectionsView({ canManage, refreshKey }: { canManage: boolean; refreshKey: number }) {
  const { colors } = useAppTheme();
  const [status, setStatus] = useState<CorrectionRequest['status']>('open');
  const [paging, setPaging] = useState({ key: 'open', offset: 0 });
  const offset = paging.key === status ? paging.offset : 0;
  const [page, setPage] = useState<(Page<CorrectionRequest> & { open: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    fetchCorrections(status, PAGE_SIZE, offset)
      .then(data => { if (request === latest.current) { setPage(data); setError(null); } })
      .catch(cause => { if (request === latest.current) setError(describeError(cause, 'Reports could not be loaded.')); });
  }, [status, offset, refreshKey, reload]);

  return (
    <>
      <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
        Students report registrar details that look wrong. Ask the Registrar to correct the roster, import it again, then reply here.
      </Text>
      <FilterChips label="Status" value={status} onChange={setStatus}
        options={[{ value: 'open', label: 'Waiting', count: page?.open }, { value: 'resolved', label: 'Resolved' }, { value: 'dismissed', label: 'Dismissed' }]} />
      {error ? <Notice tone="error" message={error} /> : null}
      {!page && !error ? <PanelLoading label="Loading reports" /> : null}
      {page && !page.items.length ? (
        <EmptyState title={status === 'open' ? 'No reports waiting' : 'Nothing here'} message="Reports from students appear here."
          icon={{ ios: 'checkmark.circle', android: 'task_alt', web: 'task_alt' }} />
      ) : null}
      {page?.items.length ? (
        <ListCard>
          {page.items.map(item => (
            <CorrectionRow key={item.id} item={item} canManage={canManage} onChanged={() => setReload(value => value + 1)} />
          ))}
        </ListCard>
      ) : null}
      {page ? <Pager offset={offset} limit={PAGE_SIZE} total={page.total} onChange={next => setPaging({ key: status, offset: next })} noun="report" /> : null}
    </>
  );
}

function CorrectionRow({ item, canManage, onChanged }: { item: CorrectionRequest; canManage: boolean; onChanged: () => void }) {
  const { colors } = useAppTheme();
  const [replying, setReplying] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'resolved' | 'dismissed' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function close(outcome: 'resolved' | 'dismissed') {
    setBusy(outcome);
    setError(null);
    try {
      await resolveCorrection(item.id, outcome, note.trim());
      onChanged();
    } catch (cause) {
      setError(describeError(cause, 'The report could not be closed.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={panelStyles.row}>
      <View style={panelStyles.cardTop}>
        <Text {...heading(2)} style={[panelStyles.name, { color: colors.navy }]}>{item.first_name} {item.last_name}</Text>
        <View style={panelStyles.badges}>
          {item.fields.map(field => <StatusBadge key={field} label={CORRECTION_FIELD_LABEL[field] ?? field} tone="muted" />)}
        </View>
      </View>
      <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{item.student_number}, {item.email}, reported {formatDateTime(item.created_at)}</Text>
      <Text selectable style={[panelStyles.body, { color: colors.text }]}>{item.details}</Text>
      {item.resolution ? <Text style={[panelStyles.body, { color: colors.textSecondary }]}>Reply: {item.resolution}</Text> : null}
      {error ? <Notice tone="error" message={error} /> : null}
      {canManage && item.status === 'open' ? (
        <>
          {replying ? null : <ActionButton label="Reply and close" accessibilityLabel={`Reply and close, ${item.first_name} ${item.last_name}`} variant="secondary" size="sm" onPress={() => setReplying(true)} style={styles.start} />}
          <Disclosure open={replying} gap={6}>
            <View style={styles.inline}>
              <TextField label="Reply to the student" value={note} onChangeText={setNote} multiline editable={busy === null}
                hint="The student reads this in their profile." />
              <View style={panelStyles.actionRow}>
                <ActionButton label="Mark resolved" size="sm" onPress={() => { void close('resolved'); }} loading={busy === 'resolved'} disabled={note.trim().length < 5 || busy !== null} />
                <ActionButton label="Dismiss" variant="secondary" size="sm" onPress={() => { void close('dismissed'); }} loading={busy === 'dismissed'} disabled={note.trim().length < 5 || busy !== null} />
                <ActionButton label="Cancel" variant="ghost" size="sm" onPress={() => setReplying(false)} disabled={busy !== null} />
              </View>
            </View>
          </Disclosure>
        </>
      ) : null}
    </View>
  );
}

/**
 * Semester reconciliation (section 14): who still has student access but is not
 * enrolled on this term's roster. Nothing changes until Admin1 confirms the
 * roster is complete; then access can be ended for chosen students.
 */
export function SemesterView({ canManage, terms, refreshKey, onChanged }: {
  canManage: boolean;
  terms: AcademicTerm[];
  refreshKey: number;
  onChanged: () => void;
}) {
  const { colors } = useAppTheme();
  const [termId, setTermId] = useState(() => terms.find(term => term.is_current)?.id ?? terms[0]?.id ?? '');
  const [data, setData] = useState<Reconciliation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!termId) return;
    let active = true;
    fetchReconciliation(termId)
      .then(result => { if (active) { setData(result); setError(null); } })
      .catch(cause => { if (active) setError(describeError(cause, 'The reconciliation could not be loaded.')); });
    return () => { active = false; };
  }, [termId, refreshKey, reload]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      setMessage(await action());
      setConfirming(false);
      setSelected(new Set());
      setReason('');
      setReload(value => value + 1);
      onChanged();
    } catch (cause) {
      setError(describeError(cause, 'The change could not be made.'));
    } finally {
      setBusy(false);
    }
  }

  if (!terms.length) return <EmptyState title="No terms yet" message="Import a roster to create the first term." icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} />;

  const gapTotal = data ? Object.values(data.gap_counts).reduce((sum, value) => sum + (value ?? 0), 0) : 0;
  const complete = Boolean(data?.term.roster_complete_at);
  const isCurrent = data?.term.is_current === true;

  return (
    <>
      <FilterChips label="Term" value={termId} onChange={value => { setTermId(value); setSelected(new Set()); setMessage(null); }}
        options={terms.map(term => ({ value: term.id, label: term.is_current ? `${term.label} (current)` : term.label }))} />
      {error ? <Notice tone="error" message={error} /> : null}
      {message ? <Notice tone="success" message={message} /> : null}
      {!data && !error ? <PanelLoading label="Loading the term" /> : null}
      {data ? (
        <>
          <SurfaceCard style={panelStyles.card}>
            <View style={panelStyles.cardTop}>
              <View style={panelStyles.cardTitleGroup}>
                <Text {...heading(2)} style={[panelStyles.title, { color: colors.navy }]}>{data.term.label}</Text>
                <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
                  {complete
                    ? `Roster confirmed complete ${formatDateTime(data.term.roster_complete_at)}.${isCurrent ? ' Students not enrolled this term no longer have active access.' : ''}`
                    : 'The roster is not confirmed complete yet, so no one loses access because of it.'}
                </Text>
              </View>
              <StatusBadge label={complete ? 'Roster complete' : 'Roster open'} tone={complete ? 'success' : 'warning'} />
            </View>
            {canManage && !complete ? (
              <>
                {confirming ? null : (
                  <ActionButton label="Confirm roster is complete" variant="secondary" onPress={() => setConfirming(true)}
                    disabled={!data.confirmed_imports || data.pending_imports > 0} style={styles.start} />
                )}
                <Disclosure open={confirming} gap={10}>
                  <View style={[styles.confirmBox, { backgroundColor: colors.surfaceMuted }]}>
                    <Text style={[panelStyles.body, { color: colors.text }]}>
                      Confirm only when the Registrar says this roster lists every CAS student for the term.
                      {isCurrent && gapTotal ? ` ${gapTotal} ${gapTotal === 1 ? 'student' : 'students'} below will lose active access right away.` : ''}
                    </Text>
                    <TextField label="Reason for the audit log" value={reason} onChangeText={setReason} editable={!busy}
                      placeholder="Final enrollment list received from the Registrar" />
                    <View style={panelStyles.actionRow}>
                      <ActionButton label="Confirm roster is complete" onPress={() => { void run(async () => { await confirmRosterComplete(data.term.id, reason.trim()); return 'Roster confirmed complete.'; }); }}
                        loading={busy} disabled={reason.trim().length < 5} />
                      <ActionButton label="Go back" variant="ghost" onPress={() => setConfirming(false)} disabled={busy} />
                    </View>
                  </View>
                </Disclosure>
              </>
            ) : null}
            {canManage && !complete && data.pending_imports > 0 ? (
              <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>Confirm or cancel the imports waiting for this term first.</Text>
            ) : null}
          </SurfaceCard>
          <StatStrip items={[
            { label: 'Enrolled', value: data.enrolled },
            { label: 'Confirmed imports', value: data.confirmed_imports },
            { label: 'Waiting to confirm', value: data.pending_imports },
            { label: 'Access without enrollment', value: gapTotal },
          ]} />
        </>
      ) : null}

      {data && data.gaps.length ? (
        <>
          <SectionHeader title="Students with access who are not enrolled this term" />
          <ListCard>
            {data.gaps.map(gap => {
              const meta = ACCESS_GAP[gap.gap as AccessGap];
              const body = (
                <>
                  <View style={panelStyles.cardTop}>
                    <Text style={[panelStyles.name, { color: colors.navy }]}>{gap.name}</Text>
                    <StatusBadge label={meta.label} tone={gap.gap === 'not_in_registry' ? 'warning' : 'muted'} />
                  </View>
                  <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{[gap.student_number, gap.email].filter(Boolean).join(', ')}</Text>
                  <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                    {meta.help}{gap.enrollment_status ? ` Status: ${ENROLLMENT_STATUS_LABEL[gap.enrollment_status] ?? gap.enrollment_status}.` : ''}
                  </Text>
                </>
              );
              return canManage && complete ? (
                <CheckRow
                  key={gap.account_id}
                  checked={selected.has(gap.account_id)}
                  onToggle={() => setSelected(current => { const next = new Set(current); if (next.has(gap.account_id)) next.delete(gap.account_id); else next.add(gap.account_id); return next; })}>
                  {body}
                </CheckRow>
              ) : <View key={gap.account_id} style={[panelStyles.row, styles.plainRow]}>{body}</View>;
            })}
          </ListCard>
          {canManage && complete && selected.size ? (
            <SelectionBar>
              <Text style={[panelStyles.meta, styles.consequence, { color: colors.textSecondary }]}>
                Their membership ends and the account becomes read-only; requests and history are kept. They are notified.
              </Text>
              <TextField label="Reason for the audit log" value={reason} onChangeText={setReason} editable={!busy} containerStyle={panelStyles.selectionField} />
              <ActionButton label={`End access for ${selected.size}`} variant="danger" loading={busy} disabled={reason.trim().length < 5}
                onPress={() => { void run(async () => { const result = await endStudentAccess(data.term.id, [...selected], reason.trim()); return `${result.ended} ended${result.skipped ? `, ${result.skipped} skipped because they no longer qualify` : ''}.`; }); }} />
            </SelectionBar>
          ) : null}
        </>
      ) : data ? (
        <EmptyState title="Everyone with access is enrolled" message="No student with active access is missing from this term." icon={{ ios: 'checkmark.circle', android: 'task_alt', web: 'task_alt' }} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  inline: { gap: 12, paddingTop: 4 },
  consequence: { flexBasis: '100%' },
  start: { alignSelf: 'flex-start' },
  confirmBox: { gap: 12, borderRadius: Radius.tile, padding: Spacing.three },
  plainRow: { gap: 1, paddingVertical: 12 },
});
