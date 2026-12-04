import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  ActionButton,
  EmptyState,
  FilterChips,
  ListCard,
  Notice,
  SearchField,
  StatusBadge,
  TextField,
  formatCategory,
  heading,
  type StatusTone,
} from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { DocumentRequestThread } from '@/components/documents/document-thread';
import { formatDateTime } from '@/lib/tickets';

import { PanelLoading, PanelScroll, panelStyles } from './panel';

interface DocRow {
  id: string;
  document_type: string;
  purpose: string;
  copies: number;
  status: string;
  remarks: string | null;
  requested_at: string;
  student_id: { display_name: string; email: string } | null;
}

const DOC_LABEL: Record<string, string> = {
  transcript_of_records: 'Transcript of Records',
  certificate_of_enrollment: 'Certificate of Enrollment',
  certificate_of_good_moral: 'Certificate of Good Moral Character',
  honorable_dismissal: 'Honorable Dismissal',
  diploma: 'Diploma',
  other: 'Other document',
};

/** Teal is the office's own work, amber waits on the student, green is ready to collect. */
const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  submitted: { label: 'Submitted', tone: 'blue' },
  under_evaluation: { label: 'Under evaluation', tone: 'blue' },
  action_required: { label: 'Waiting on student', tone: 'warning' },
  processing: { label: 'Processing', tone: 'blue' },
  ready_for_pickup: { label: 'Ready for pickup', tone: 'success' },
  completed: { label: 'Completed', tone: 'muted' },
  rejected: { label: 'Declined', tone: 'muted' },
};

type Step = { to: string; label: string; needsNote: boolean; danger?: boolean };

/** Mirrors document_request_transition_allowed() in the database, which enforces it. */
const NEXT: Record<string, Step[]> = {
  submitted: [{ to: 'under_evaluation', label: 'Start evaluation', needsNote: false }, { to: 'rejected', label: 'Decline', needsNote: true, danger: true }],
  under_evaluation: [
    { to: 'processing', label: 'Start processing', needsNote: false },
    { to: 'action_required', label: 'Ask the student for something', needsNote: true },
    { to: 'rejected', label: 'Decline', needsNote: true, danger: true },
  ],
  action_required: [
    { to: 'under_evaluation', label: 'Resume evaluation', needsNote: false },
    { to: 'processing', label: 'Start processing', needsNote: false },
    { to: 'rejected', label: 'Decline', needsNote: true, danger: true },
  ],
  processing: [{ to: 'ready_for_pickup', label: 'Mark ready for pickup', needsNote: false }, { to: 'rejected', label: 'Decline', needsNote: true, danger: true }],
  ready_for_pickup: [{ to: 'completed', label: 'Mark completed', needsNote: false }],
};

type Filter = 'open' | 'ready' | 'closed' | 'all';

/**
 * CAS-level document assistance (review M3): server-normalized on creation,
 * guarded transitions, every change audited and the student notified. Official
 * records are issued by the University Registrar, not by CAS Assist.
 */
export function DocumentRequestsPanel() {
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const canUpdate = profile?.hasActiveCasAccess === true;
  const [docs, setDocs] = useState<DocRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('open');
  const [search, setSearch] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  // The request whose note was opened last, the step waiting for that note if any, and whether it is showing.
  const [writing, setWriting] = useState<{ id: string; step: Step | null } | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('document_requests')
      .select('id, document_type, purpose, copies, status, remarks, requested_at, student_id(display_name, email)')
      .eq('state', 'active')
      .order('requested_at', { ascending: true })
      .limit(300);
    setError(loadError ? describeError(loadError, 'Document requests could not be loaded. Try again.') : null);
    if (!loadError) setDocs((data as unknown as DocRow[] | null) ?? []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (docs ?? []).filter(doc => {
      const group = doc.status === 'ready_for_pickup' ? 'ready' : doc.status === 'completed' || doc.status === 'rejected' ? 'closed' : 'open';
      const matches = !needle || `${DOC_LABEL[doc.document_type] ?? doc.document_type} ${doc.purpose} ${doc.student_id?.display_name ?? ''} ${doc.student_id?.email ?? ''}`.toLowerCase().includes(needle);
      return matches && (filter === 'all' || filter === group);
    });
  }, [docs, filter, search]);

  function write(id: string, step: Step | null) {
    setWriting({ id, step });
    setNoteOpen(true);
    setRowError(null);
  }

  function closeNote() {
    setNoteOpen(false);
    setRowError(null);
  }

  async function move(doc: DocRow, step: Step) {
    const { to } = step;
    const note = (notes[doc.id] ?? '').trim();
    if (step.needsNote && note.length < 5) {
      setRowError({ id: doc.id, message: 'Write a note for the student explaining what is needed or why it is declined.' });
      return;
    }
    setBusy(`${doc.id}:${to}`);
    setRowError(null);
    const { error: updateError } = await supabase.from('document_requests').update({ status: to, remarks: note || doc.remarks }).eq('id', doc.id);
    setBusy(null);
    if (updateError) { setRowError({ id: doc.id, message: describeError(updateError, 'The request was not updated. Refresh and try again.') }); return; }
    requestPushDelivery();
    setNotes(current => ({ ...current, [doc.id]: '' }));
    setNoteOpen(false);
    setNotice(`Request moved to ${STATUS[to]?.label.toLowerCase() ?? to}. The student was notified.`);
    await load();
  }

  return (
    <PanelScroll onRefresh={load}>
      {notice ? <Notice tone="success" message={notice} action={{ label: 'Dismiss', onPress: () => setNotice(null) }} /> : null}
      {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void load(); } }} /> : null}
      <View style={panelStyles.toolbar}>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search student, document or purpose" label="Search document requests" style={panelStyles.search} />
        <FilterChips label="Show" value={filter} onChange={setFilter} options={[
          { value: 'open', label: 'In progress' }, { value: 'ready', label: 'Ready for pickup' }, { value: 'closed', label: 'Completed or declined' }, { value: 'all', label: 'All' },
        ]} />
      </View>
      {docs === null ? error ? null : <PanelLoading label="Loading document requests" /> : visible.length === 0 ? (
        <EmptyState
          title={search ? 'No document requests match' : 'No document requests here'}
          message={search ? 'Try a different word, or clear the search.' : 'Student document requests appear in these lists as they move along.'}
          icon={{ ios: 'doc.text', android: 'description', web: 'description' }}
          action={search ? { label: 'Clear search', onPress: () => setSearch('') } : undefined}
        />
      ) : (
        <ListCard>
          {visible.map(doc => {
            const status = STATUS[doc.status] ?? { label: formatCategory(doc.status), tone: 'muted' as StatusTone };
            const actions = NEXT[doc.status] ?? [];
            const label = DOC_LABEL[doc.document_type] ?? formatCategory(doc.document_type);
            const step = writing?.id === doc.id ? writing.step : null;
            const open = noteOpen && writing?.id === doc.id;
            const failed = rowError?.id === doc.id ? rowError.message : null;
            return (
              <View key={doc.id} style={[panelStyles.row, styles.row]}>
                <View style={panelStyles.cardTop}>
                  <Text {...heading(2)} style={[panelStyles.title, styles.title, { color: colors.navy }]}>{label}</Text>
                  <StatusBadge label={status.label} tone={status.tone} />
                </View>
                <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                  {doc.student_id ? <Text style={[styles.student, { color: colors.navy }]}>{doc.student_id.display_name}</Text> : null}
                  {doc.student_id ? `, ${doc.student_id.email}, ` : ''}{doc.copies} {doc.copies === 1 ? 'copy' : 'copies'}, requested {formatDateTime(doc.requested_at)}
                </Text>
                <Text style={[panelStyles.body, { color: colors.text }]}>Purpose: {doc.purpose}</Text>
                {doc.remarks ? (
                  <View style={[styles.note, { backgroundColor: colors.surfaceMuted }]}>
                    <Text style={[styles.noteLabel, { color: colors.textSecondary }]}>Note to the student</Text>
                    <Text style={[panelStyles.body, { color: colors.text }]}>{doc.remarks}</Text>
                  </View>
                ) : null}
                {canUpdate && actions.length ? (
                  <View style={[panelStyles.actionRow, styles.actions]}>
                    {actions.map(action => (
                      <ActionButton
                        key={action.to}
                        label={action.label}
                        accessibilityLabel={`${action.label}, ${label}${doc.student_id ? ` for ${doc.student_id.display_name}` : ''}`}
                        size="sm"
                        variant={action.danger ? 'danger' : 'secondary'}
                        aria-expanded={action.needsNote ? open && step?.to === action.to : undefined}
                        onPress={() => { if (action.needsNote) write(doc.id, action); else void move(doc, action); }}
                        loading={busy === `${doc.id}:${action.to}`}
                        disabled={Boolean(busy)}
                      />
                    ))}
                    {open ? null : <ActionButton label="Add a note" variant="ghost" size="sm" onPress={() => write(doc.id, null)} disabled={Boolean(busy)} />}
                  </View>
                ) : null}
                {failed && !open ? <Notice tone="error" message={failed} /> : null}
                <Disclosure open={open} gap={6}>
                  <View style={styles.form}>
                    <TextField
                      label="Note to the student"
                      value={notes[doc.id] ?? ''}
                      onChangeText={value => setNotes(current => ({ ...current, [doc.id]: value }))}
                      placeholder="What is needed, or why it is declined"
                      hint={step ? undefined : 'Sent with the next change you make to this request.'}
                      error={failed ?? undefined}
                      maxLength={500}
                      multiline
                    />
                    <View style={panelStyles.actionRow}>
                      {step ? (
                        <ActionButton
                          label={step.label}
                          size="sm"
                          variant={step.danger ? 'danger' : 'primary'}
                          onPress={() => { void move(doc, step); }}
                          loading={busy === `${doc.id}:${step.to}`}
                        />
                      ) : null}
                      <ActionButton label={step ? 'Cancel' : 'Close'} variant="ghost" size="sm" onPress={closeNote} disabled={Boolean(busy)} />
                    </View>
                  </View>
                </Disclosure>
                <DocumentRequestThread requestId={doc.id} viewerId={profile?.id} closed={!canUpdate || doc.status === 'completed' || doc.status === 'rejected'} />
              </View>
            );
          })}
        </ListCard>
      )}
    </PanelScroll>
  );
}

const styles = StyleSheet.create({
  row: { paddingBottom: 10 },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
  student: { fontWeight: '600' },
  note: { maxWidth: 720, borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  noteLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500' },
  actions: { paddingTop: Spacing.one },
  form: { maxWidth: 720, gap: 10, paddingTop: Spacing.one },
});
