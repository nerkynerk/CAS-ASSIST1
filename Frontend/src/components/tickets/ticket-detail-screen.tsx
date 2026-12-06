import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import RoleGuard from '@/components/role-guard';
import {
  AcademicIcon,
  ActionButton,
  Avatar,
  EmptyState,
  IconButton,
  KeyValueRow,
  LifecycleRail,
  Notice,
  StatusBadge,
  SurfaceCard,
  TextField,
  formatRelative,
  heading,
  ticketStatusColor,
} from '@/components/ui/academic-ui';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonBlock, SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { officeVisitStage, useOfficeVisit } from '@/lib/office-visits';
import { supabase } from '@/lib/supabase';
import { formatDateTime, isTicketStatus, requestReference, statusLabel } from '@/lib/tickets';
import { showToast } from '@/lib/toast';

import { TicketAttachments } from './attachment-list';
import { NextStepLine } from './next-step';
import { TicketCategoryPicker, useTicketCategories } from './ticket-category-picker';
import { TicketHandlingCard } from './ticket-handling';
import { TicketOutcomeCard, type TicketOutcome } from './ticket-outcome';
import { TicketComposer, TicketThread, type TicketMessage } from './ticket-thread';
import { OfficeVisitCard } from '@/components/visits/office-visit-card';
import { TicketVisitCard } from '@/components/visits/ticket-visit-card';
import { VisitCallCard } from '@/components/visits/visit-call-card';

interface TicketRow {
  id: string;
  reference_no: number | null;
  student_id: string;
  category: string;
  description: string;
  status: string;
  state: string;
  origin: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  assigned_to: string | null;
  flagged: boolean;
  student_outcome: TicketOutcome;
}

interface HistoryRow { id: number; status: string; entered_at: string; actor: { display_name: string } | null }
interface NoteRow { id: string; note: string; created_at: string; author: { display_name: string } | null }
interface StudentContext { display_name: string; email: string; student_number: string | null }

const TICKET_COLUMNS = 'id, reference_no, student_id, category, description, status, state, origin, created_at, updated_at, resolved_at, assigned_to, flagged, student_outcome';

function TicketDetailContent({ ticketId, created, uploadFailed }: { ticketId: string | undefined; created: string | null; uploadFailed: number }) {
  const router = useRouter();
  const { profile, session } = useAuth();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const { labelOf } = useTicketCategories();
  const wide = width >= Layout.wideBreakpoint;
  const [ticket, setTicket] = useState<TicketRow | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [student, setStudent] = useState<StudentContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [filesVersion, setFilesVersion] = useState(0);
  const fetchRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const replyRef = useRef<TextInput>(null);
  const officeVisit = useOfficeVisit(ticketId);

  const userId = profile?.id ?? session?.user.id;
  const canManage = profile?.role === 'staff' || profile?.role === 'super_admin';
  const canUpdate = canManage && profile?.hasActiveCasAccess === true;

  const fetchTicket = useCallback(async () => {
    if (!ticketId || !userId) {
      setLoadError('This request link is invalid.');
      setTicket(null);
      return;
    }
    const [ticketRes, messageRes, historyRes] = await Promise.all([
      supabase.from('advising_ticket_pipeline').select(TICKET_COLUMNS).eq('id', ticketId).maybeSingle(),
      supabase.from('ticket_messages').select('id, author_id, author_role, kind, body, created_at, author:author_id(display_name)')
        .eq('ticket_id', ticketId).order('created_at', { ascending: true }),
      supabase.from('ticket_status_history').select('id, status, entered_at, actor:actor_id(display_name)')
        .eq('ticket_id', ticketId).order('entered_at', { ascending: true }).order('id', { ascending: true }),
    ]);
    const next = ticketRes.data as TicketRow | null;
    if (ticketRes.error || !next || (profile?.role === 'student' && next.student_id !== userId)) {
      setLoadError(ticketRes.error
        ? describeError(ticketRes.error, 'This request could not be loaded. Try again.')
        : 'This request could not be found, or your account does not have access to it.');
      setTicket(null);
      return;
    }
    setLoadError(null);
    setTicket(next);
    setMessages((messageRes.data as unknown as TicketMessage[] | null) ?? []);
    setHistory((historyRes.data as unknown as HistoryRow[] | null) ?? []);
    if (canManage) {
      const { data } = await supabase.from('users_account_registry').select('display_name, email, student_number').eq('id', next.student_id).maybeSingle();
      setStudent((data as StudentContext | null) ?? null);
    }
  }, [canManage, profile?.role, ticketId, userId]);

  useEffect(() => { fetchRef.current = fetchTicket; }, [fetchTicket]);

  useEffect(() => {
    setLoading(true);
    void fetchTicket().finally(() => setLoading(false));
    if (!ticketId) return;
    const channel = supabase
      .channel(`ticket-detail-${ticketId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'advising_ticket_pipeline', filter: `id=eq.${ticketId}` }, () => {
        void fetchRef.current?.();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_messages', filter: `ticket_id=eq.${ticketId}` }, () => {
        void fetchRef.current?.();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [fetchTicket, ticketId]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchTicket();
    setFilesVersion(version => version + 1);
    setRefreshing(false);
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace(canManage ? '/admin' : '/tickets');
  }

  /** Called after the server confirmed a change. The status card shows the new stage once reloaded. */
  async function afterAction(message: string) {
    setActionError(null);
    if (ticketId) showToast(message, { id: `ticket-${ticketId}` });
    // A reply can hand an office visit back to staff, so both are refreshed.
    await Promise.all([fetchTicket(), officeVisit.reload()]);
  }

  async function startEvaluation() {
    if (!ticket || starting) return;
    setStarting(true);
    setActionError(null);
    const { error } = await supabase.rpc('start_ticket_evaluation', { p_ticket_id: ticket.id });
    setStarting(false);
    if (error) {
      setActionError(describeError(error, 'The request could not be opened for evaluation. Refresh and try again.'));
      return;
    }
    requestPushDelivery();
    await afterAction(`${requestReference(ticket)} is now Under Evaluation and assigned to you if no one had it.`);
  }

  if (loading) {
    return (
      <Screen>
        <View style={[screenStyles.scroll, styles.scroll]}>
          <SurfaceCard style={styles.bodyCard}><SkeletonBlock label="Loading the request" lines={2} /></SurfaceCard>
          <SurfaceCard style={styles.loadingThread}><SkeletonRows rows={3} avatar label="Loading the conversation" /></SurfaceCard>
        </View>
      </Screen>
    );
  }

  if (loadError || !ticket) {
    return (
      <Screen>
        <View style={styles.errorState}>
          <EmptyState
            title="Request unavailable"
            message={loadError ?? 'This request is no longer available.'}
            icon={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
            action={{ label: canManage ? 'Back to the queue' : 'Back to my requests', onPress: goBack }}
          />
        </View>
      </Screen>
    );
  }

  const status = isTicketStatus(ticket.status) ? ticket.status : null;
  const reference = requestReference(ticket);
  const isOwner = ticket.student_id === userId;
  const resolved = status === 'resolved';
  const canStudentWrite = isOwner && profile?.hasActiveCasAccess === true;
  // The newest thing staff asked for: written information, or an office visit (shown in its own card).
  const latestRequest = [...messages].reverse().find(message => message.kind === 'info_request' || message.kind === 'visit_request');
  const lastMessageRole = messages[messages.length - 1]?.author_role ?? null;
  const visitStage = officeVisitStage(officeVisit.state);
  const studentMustReply = isOwner && status === 'action_required' && !visitStage;

  const mainColumn = (
    <View style={[styles.column, wide && styles.mainColumnWide]}>
      {isOwner ? <VisitCallCard ticketId={ticket.id} showLink={false} /> : null}
      {/* Stage, who acts next and the one action that moves the request on, ahead of everything else. */}
      <SurfaceCard style={styles.stageCard}>
        <View style={styles.stageHead}>
          <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Current stage</Text>
          <Text style={[styles.stamp, { color: colors.textSecondary }]}>Updated {formatRelative(ticket.updated_at)}</Text>
        </View>
        <LifecycleRail status={ticket.status} />
        <View style={[styles.nextStep, { borderTopColor: colors.border }]}>
          <NextStepLine status={ticket.status} viewer={canManage ? 'staff' : 'student'} lastMessageRole={lastMessageRole} visit={visitStage} prominent />
          {studentMustReply && latestRequest?.kind === 'info_request' ? (
            <View style={[styles.asked, { backgroundColor: colors.warningBg }]}>
              <Text style={[styles.askedLabel, { color: colors.warning }]}>CAS staff asked</Text>
              <Text style={[styles.askedText, { color: colors.text }]} selectable>{latestRequest.body}</Text>
            </View>
          ) : null}
          {canUpdate && status === 'submitted' ? (
            <ActionButton label="Start evaluation" icon={{ ios: 'play', android: 'arrow_forward', web: 'arrow_forward' }} onPress={startEvaluation} loading={starting} style={styles.inlineAction} />
          ) : studentMustReply && canStudentWrite ? (
            <ActionButton
              label="Write your reply"
              icon={{ ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' }}
              onPress={() => replyRef.current?.focus()}
              style={styles.inlineAction}
            />
          ) : canUpdate && status === 'under_evaluation' ? (
            <ActionButton
              label="Write to the student"
              variant="secondary"
              icon={{ ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' }}
              onPress={() => replyRef.current?.focus()}
              style={styles.inlineAction}
            />
          ) : null}
        </View>
      </SurfaceCard>

      <OfficeVisitCard
        ticketId={ticket.id}
        reference={reference}
        viewer={canManage ? 'staff' : 'student'}
        canAct={canManage ? canUpdate : canStudentWrite}
        resolved={resolved}
        visit={officeVisit}
        onChanged={fetchTicket}
        onReplyInstead={canStudentWrite && !resolved ? () => replyRef.current?.focus() : undefined}
      />

      <SurfaceCard style={styles.bodyCard}>
        <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>{isOwner ? 'What you submitted' : 'Student’s concern'}</Text>
        <Text style={[styles.description, { color: colors.text }]} selectable>{ticket.description}</Text>
        {ticket.origin === 'ai_escalation' ? (
          <Text style={[styles.cardHint, { color: colors.textSecondary }]}>Sent from the CAS assistant when it could not answer.</Text>
        ) : null}
        <View style={[styles.threadHead, { borderTopColor: colors.border }]}>
          <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Conversation</Text>
          <Text style={[styles.cardHint, { color: colors.textSecondary }]}>
            {canManage ? 'Messages here are visible to the student.' : 'Messages between you and the CAS office about this request.'}
          </Text>
        </View>
        <TicketThread messages={messages} viewerId={userId} />
        {status && !resolved && (canStudentWrite || canUpdate) ? (
          <TicketComposer ticketId={ticket.id} status={status} role={canStudentWrite ? 'student' : 'staff'} onDone={afterAction} inputRef={replyRef} />
        ) : null}
        {resolved ? (
          <TicketOutcomeCard
            ticketId={ticket.id}
            outcome={ticket.student_outcome}
            resolvedAt={ticket.resolved_at}
            canAnswer={canStudentWrite}
            isOwner={isOwner}
            onDone={afterAction}
          />
        ) : null}
      </SurfaceCard>

      {canManage ? <InternalNotes ticketId={ticket.id} canWrite={canUpdate} /> : null}

      <SurfaceCard style={styles.bodyCard}>
        <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Status history</Text>
        <View role="list" style={styles.timeline}>
          {history.length === 0 ? (
            <Text style={[styles.cardHint, { color: colors.textSecondary }]}>Submitted {formatDateTime(ticket.created_at)}.</Text>
          ) : history.map((item, index) => (
            <View key={item.id} role="listitem" style={styles.timelineRow}>
              <View style={styles.timelineGutter}>
                <View style={[styles.timelineDot, { backgroundColor: ticketStatusColor(item.status, colors) }]} />
                {index < history.length - 1 ? <View style={[styles.timelineLine, { backgroundColor: colors.border }]} /> : null}
              </View>
              <View style={[styles.timelineCopy, index === history.length - 1 && styles.timelineLast]}>
                <Text style={[styles.timelineTitle, { color: colors.navy }]}>
                  {index === 0 ? 'Submitted' : `Moved to ${statusLabel(item.status)}`}
                  {canManage && item.actor ? ` by ${item.actor.display_name}` : ''}
                </Text>
                <Text style={[styles.timelineDate, { color: colors.textSecondary }]}>{formatDateTime(item.entered_at)}</Text>
              </View>
            </View>
          ))}
        </View>
      </SurfaceCard>
    </View>
  );

  const sideColumn = (
    <View style={[styles.column, wide && styles.sideColumn]}>
      {canManage ? (
        <TicketVisitCard ticketId={ticket.id} canUpdate={canUpdate} resolved={resolved}
          bookedSlot={officeVisit.state?.appointment?.status === 'booked' ? officeVisit.state.appointment.slot : null} />
      ) : null}
      {canManage ? (
        <TicketHandlingCard
          ticketId={ticket.id}
          assignedTo={ticket.assigned_to}
          flagged={ticket.flagged}
          viewerId={userId}
          canUpdate={canUpdate}
          resolved={resolved}
          onChanged={afterAction}
        />
      ) : null}

      <SurfaceCard style={styles.bodyCard}>
        <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Files</Text>
        <TicketAttachments
          ticketId={ticket.id}
          canUpload={!resolved && (canStudentWrite || canUpdate)}
          refreshKey={`${filesVersion}`}
          onUploaded={() => { void fetchTicket(); }}
        />
      </SurfaceCard>

      <SurfaceCard style={styles.bodyCard}>
        <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Request record</Text>
        <View>
          <KeyValueRow label="Reference" value={reference} />
          <KeyValueRow label="Type" value={labelOf(ticket.category)} />
          <KeyValueRow label="Submitted" value={formatDateTime(ticket.created_at)} />
          <KeyValueRow label="Last updated" value={formatDateTime(ticket.updated_at)} />
          {ticket.resolved_at ? <KeyValueRow label="Resolved" value={formatDateTime(ticket.resolved_at)} /> : null}
        </View>
        {canUpdate && profile?.role === 'staff' && ticket.state === 'active' && !resolved ? (
          <CategoryCorrection key={`${ticket.id}:${ticket.category}:${ticket.updated_at}`} ticket={ticket} onSaved={() => afterAction('Request type corrected.')} />
        ) : null}
      </SurfaceCard>

      {canManage && student ? (
        <SurfaceCard style={styles.bodyCard}>
          <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Student</Text>
          <View style={styles.studentRow}>
            <Avatar name={student.display_name} size={40} />
            <View style={styles.studentCopy}>
              <Text style={[styles.studentName, { color: colors.navy }]}>{student.display_name}</Text>
              <Text style={[styles.studentMeta, { color: colors.textSecondary }]} selectable>{student.email}</Text>
              {student.student_number ? <Text style={[styles.studentMeta, { color: colors.textSecondary }]}>Student no. {student.student_number}</Text> : null}
            </View>
          </View>
        </SurfaceCard>
      ) : null}

      <View style={styles.privacy}>
        <AcademicIcon name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }} color={colors.textSecondary} size={15} />
        <Text style={[styles.privacyText, { color: colors.textSecondary }]}>
          {canManage ? 'Internal notes are visible to CAS staff and administrators only.' : 'Only you and authorized CAS staff can see this request and its files.'}
        </Text>
      </View>
    </View>
  );

  return (
    <Screen>
      <KeyboardScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={[screenStyles.scroll, styles.scroll]}>
        <View style={styles.header}>
          <IconButton icon={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} onPress={goBack} label={canManage ? 'Back to the queue' : 'Back to my requests'} />
          <View style={styles.headerCopy}>
            <Text {...heading(1)} style={[styles.headerTitle, { color: colors.navy }]}>{labelOf(ticket.category)}</Text>
            <Text style={[styles.headerMeta, { color: colors.textSecondary }]}>
              <Text style={[styles.headerRef, { color: colors.navy }]}>{reference}</Text>, submitted {formatDateTime(ticket.created_at)}
            </Text>
          </View>
          {canManage && ticket.flagged ? <StatusBadge label="Flagged" tone="warning" /> : null}
        </View>

        {/* "Request submitted" arrives as a toast from the form; anything still to do stays here. */}
        {created === 'existing' ? <Notice tone="info" message={`This request was already submitted, so it was not sent twice. It is ${reference}.`} /> : null}
        {uploadFailed > 0 ? (
          <Notice tone="warning" message={`${uploadFailed} file${uploadFailed === 1 ? ' was' : 's were'} not attached. Attach ${uploadFailed === 1 ? 'it' : 'them'} again under Files.`} />
        ) : null}
        {actionError ? <Notice tone="error" message={actionError} /> : null}

        <View style={[styles.columns, wide && styles.columnsWide]}>
          {mainColumn}
          {sideColumn}
        </View>
      </KeyboardScrollView>
    </Screen>
  );
}

/** Staff working notes: attributed to the author by the database and never edited or deleted. */
function InternalNotes({ ticketId, canWrite }: { ticketId: string; canWrite: boolean }) {
  const { colors } = useAppTheme();
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('ticket_internal_notes')
      .select('id, note, created_at, author:author_id(display_name)')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: true });
    setError(loadError ? describeError(loadError, 'Internal notes could not be loaded.') : null);
    setNotes((data as unknown as NoteRow[] | null) ?? []);
    setLoading(false);
  }, [ticketId]);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    const note = draft.trim();
    if (!note || saving) return;
    setSaving(true);
    setError(null);
    const { error: insertError } = await supabase.from('ticket_internal_notes').insert({ ticket_id: ticketId, note });
    setSaving(false);
    if (insertError) {
      setError(describeError(insertError, 'The note was not saved. Your text is kept; try again.'));
      return;
    }
    setDraft('');
    await load();
  }

  return (
    <SurfaceCard style={styles.bodyCard}>
      <View style={styles.stageHead}>
        <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Internal notes</Text>
        <StatusBadge label="Staff only" tone="warning" />
      </View>
      <Text style={[styles.cardHint, { color: colors.textSecondary }]}>Never shown to the student. Notes are signed with your name and cannot be edited later.</Text>
      {loading ? <SkeletonBlock label="Loading internal notes" lines={1} /> : notes.length === 0 ? (
        <Text style={[styles.cardHint, { color: colors.textSecondary }]}>No notes yet.</Text>
      ) : notes.map(note => (
        <View key={note.id} style={[styles.note, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.noteMeta, { color: colors.textSecondary }]}>{note.author?.display_name ?? 'CAS staff'}, {formatDateTime(note.created_at)}</Text>
          <Text style={[styles.noteText, { color: colors.text }]}>{note.note}</Text>
        </View>
      ))}
      {error ? <Notice tone="error" message={error} /> : null}
      {canWrite ? (
        <>
          <TextField label="Add a note" value={draft} onChangeText={setDraft} multiline maxLength={2000} placeholder="e.g. Checked prerequisite record; waiting for the chair's input." />
          <ActionButton label="Save note" variant="secondary" icon={{ ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' }} onPress={save} loading={saving} disabled={!draft.trim()} style={styles.noteButton} />
        </>
      ) : null}
    </SurfaceCard>
  );
}

function CategoryCorrection({ ticket, onSaved }: { ticket: TicketRow; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!choice || choice === ticket.category || saving) return;
    setError(null);
    setSaving(true);
    const result = await supabase.rpc('correct_advising_ticket_category', {
      p_ticket_id: ticket.id, p_expected_category: ticket.category,
      p_expected_updated_at: ticket.updated_at, p_category: choice,
    });
    setSaving(false);
    if (result.error) {
      const conflict = result.error.code === 'P0002' || result.error.code === '40001';
      setError(conflict
        ? 'This request changed while you were editing. Refresh, review its type and try again.'
        : describeError(result.error, 'The request type was not corrected. Refresh and try again.'));
      return;
    }
    setEditing(false);
    await onSaved();
  }

  if (!editing) return <ActionButton label="Correct request type" variant="ghost" size="sm" flush onPress={() => { setChoice(null); setError(null); setEditing(true); }} />;
  return (
    <View style={styles.correction}>
      <TicketCategoryPicker value={choice ?? ticket.category} onChange={setChoice} disabled={saving} />
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.confirmActions}>
        <ActionButton label="Cancel" variant="secondary" size="sm" onPress={() => setEditing(false)} disabled={saving} />
        <ActionButton label="Save type" size="sm" onPress={save} loading={saving} disabled={!choice || choice === ticket.category} />
      </View>
    </View>
  );
}

export default function TicketDetailScreen({ ticketId, created = null, uploadFailed = 0 }: {
  ticketId: string | undefined;
  created?: string | null;
  uploadFailed?: number;
}) {
  return (
    <RoleGuard allowed={['student', 'staff', 'super_admin']}>
      <TicketDetailContent ticketId={ticketId} created={created} uploadFailed={uploadFailed} />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: Spacing.three },
  loadingThread: { padding: 0 },
  errorState: { flex: 1, justifyContent: 'center', padding: Spacing.three, maxWidth: 560, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.two },
  headerCopy: { flex: 1, minWidth: 0, gap: 4 },
  headerRef: { fontWeight: '600' },
  headerTitle: { fontFamily: Fonts.display, fontSize: TypeScale.display, lineHeight: 40, fontWeight: '500', letterSpacing: -0.9 },
  headerMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  columns: { gap: Spacing.three },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  // Columns stretch only side by side; stacked on a phone they take their content height,
  // otherwise a shrunken column lets the next one draw over it.
  column: { gap: Spacing.three, minWidth: 0 },
  mainColumnWide: { flex: 1 },
  sideColumn: { flex: 0.6 },
  stageCard: { gap: Spacing.three, padding: Spacing.four },
  stageHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  nextStep: { gap: Spacing.three, paddingTop: Spacing.three, borderTopWidth: 1 },
  asked: { borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 10, gap: 2, marginLeft: 48 },
  askedLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
  askedText: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23, maxWidth: ReadableWidth },
  inlineAction: { alignSelf: 'flex-start', marginLeft: 48 },
  stamp: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  bodyCard: { gap: Spacing.two, padding: Spacing.four },
  cardTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  cardHint: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  description: { fontFamily: Fonts.sans, fontSize: 17, lineHeight: 28, maxWidth: ReadableWidth },
  threadHead: { gap: 2, marginTop: Spacing.three, paddingTop: Spacing.three, borderTopWidth: 1 },
  timeline: { marginTop: Spacing.one },
  timelineRow: { flexDirection: 'row', gap: 12 },
  timelineGutter: { width: 12, alignItems: 'center' },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  timelineLine: { width: 2, flex: 1, marginVertical: 2 },
  timelineCopy: { flex: 1, paddingBottom: Spacing.three, gap: 1 },
  timelineLast: { paddingBottom: 0 },
  timelineTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  timelineDate: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  confirmActions: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  correction: { gap: Spacing.two, marginTop: Spacing.two },
  studentRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  studentCopy: { flex: 1, minWidth: 0, gap: 1 },
  studentName: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  studentMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  privacy: { paddingHorizontal: 4, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  privacyText: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  note: { borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  noteMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
  noteText: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  noteButton: { alignSelf: 'flex-start' },
});
