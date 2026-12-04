import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type PressableStateCallbackType,
} from 'react-native';

import RoleGuard from '@/components/role-guard';
import { VisitCallCard } from '@/components/visits/visit-call-card';
import { AttachmentPickerList } from '@/components/tickets/attachment-list';
import { NextStepLine } from '@/components/tickets/next-step';
import { QueueEstimateCard } from '@/components/tickets/queue-estimate-card';
import { TicketCategoryPicker, readCategorySuggestion, useTicketCategories, type CategorySuggestion } from '@/components/tickets/ticket-category-picker';
import {
  AcademicIcon,
  ActionButton,
  EmptyState,
  FieldError,
  FilterChips,
  ListCard,
  Notice,
  RoleHeroHeader,
  SectionHeader,
  SurfaceCard,
  SearchField,
  TextField,
  TicketStatusBadge,
  formatRelative,
  heading,
  rowFeedback,
} from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { apiConfigured, apiPost } from '@/lib/api';
import { uploadTicketAttachment } from '@/lib/attachments';
import { describeError } from '@/lib/errors';
import type { PickedFile } from '@/lib/file-picker-types';
import { randomUuid } from '@/lib/ids';
import { supabase } from '@/lib/supabase';
import { showToast } from '@/lib/toast';
import { ACTIVE_TICKET_STATUSES, TICKET_STATUSES, requestReference, statusLabel, type TicketStatus } from '@/lib/tickets';

interface Ticket {
  id: string;
  reference_no: number | null;
  category: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
}

type RequestFilter = 'active' | 'resolved' | 'all';
type CreatedTicket = { id: string; reference_no: number; duplicate: boolean };

const DESCRIPTION_LIMIT = 2000;
/** The category suggestion reads the opening of the description. */
const CLASSIFY_LIMIT = 800;
const MAX_FILES_AT_SUBMISSION = 5;

function isActiveStatus(status: string) {
  return (ACTIVE_TICKET_STATUSES as readonly string[]).includes(status);
}

/** One request: its number and stage first, then the type, then who acts next. */
function RequestRow({ ticket, label, onPress }: { ticket: Ticket; label: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.row, rowFeedback(colors, state)]}>
      <View style={styles.rowMain}>
        <View style={styles.rowHead}>
          <Text style={[styles.rowRef, { color: colors.navy }]}>{requestReference(ticket)}</Text>
          <TicketStatusBadge status={ticket.status} />
        </View>
        <Text {...heading(2)} style={[styles.rowTitle, { color: colors.navy }]} numberOfLines={1}>{label}</Text>
        <Text style={[styles.rowDescription, { color: colors.textSecondary }]} numberOfLines={1}>{ticket.description}</Text>
        <NextStepLine status={ticket.status} viewer="student" />
        <Text style={[styles.rowMeta, { color: colors.textTertiary }]}>
          Submitted {formatRelative(ticket.created_at)}{ticket.updated_at !== ticket.created_at ? `, updated ${formatRelative(ticket.updated_at)}` : ''}
        </Text>
      </View>
      <AcademicIcon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} color={colors.textTertiary} size={18} />
    </Pressable>
  );
}

/** Retired advising type: document concerns are handled in Document requests (migration 202611290002). */
const DOCUMENT_TYPE_CODE = 'document_request';

function NewRequestForm({ onCancel, onSubmitted }: {
  onCancel: () => void;
  onSubmitted: (ticket: CreatedTicket, failedUploads: number) => void;
}) {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const router = useRouter();
  const { labelOf } = useTicketCategories();
  const { width } = useWindowDimensions();
  // Side-by-side panels need tablet width; phones stack them at full width.
  const compact = width < Layout.compactBreakpoint;
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [submitting, setSubmitting] = useState<'creating' | 'uploading' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<CategorySuggestion | null>(null);
  const [suggestionError, setSuggestionError] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const requestId = useRef(0);
  // One key per draft: a retried submission returns the request already created
  // instead of creating a second one (FR-22, review L1).
  const idempotencyKey = useRef(randomUuid());
  // Blocks a second press that lands before the busy state renders.
  const inFlight = useRef(false);
  const descriptionRef = useRef<TextInput>(null);
  const trimmed = description.trim();

  function editDescription(text: string) {
    requestId.current += 1;
    setDescription(text);
    setDescriptionError(null);
    setSuggestion(null);
    setSuggestionError(false);
    setClassifying(false);
  }

  function chooseCategory(code: string) {
    setCategory(code);
    setCategoryError(null);
  }

  async function suggestCategory() {
    if (!profile?.hasActiveCasAccess || classifying || trimmed.length < 3) return;
    const id = ++requestId.current;
    setClassifying(true);
    setSuggestion(null);
    setSuggestionError(false);
    try {
      const response = await apiPost('/api/ai/classify', { text: trimmed.slice(0, CLASSIFY_LIMIT) });
      if (id === requestId.current) setSuggestion(readCategorySuggestion(response, labelOf));
    } catch {
      if (id === requestId.current) setSuggestionError(true);
    } finally {
      if (id === requestId.current) setClassifying(false);
    }
  }

  async function submit() {
    if (!profile?.hasActiveCasAccess || submitting || inFlight.current) return;
    setFormError(null);
    // Every problem shows beside its own field at once; the entered text stays.
    const nextDescriptionError = trimmed.length < 10 ? 'Describe your concern in at least 10 characters so staff can act on it.' : null;
    const nextCategoryError = category ? null : 'Choose a request type.';
    setDescriptionError(nextDescriptionError);
    setCategoryError(nextCategoryError);
    if (nextDescriptionError) descriptionRef.current?.focus();
    if (nextDescriptionError || nextCategoryError) return;

    inFlight.current = true;
    setSubmitting('creating');
    const { data, error } = await supabase.rpc('create_advising_ticket', {
      p_category: category,
      p_description: trimmed,
      p_idempotency_key: idempotencyKey.current,
    });
    if (error || !data) {
      inFlight.current = false;
      setSubmitting(null);
      setFormError(describeError(error, 'Your request was not submitted. Try again; your text is kept here.'));
      return;
    }
    const created = data as CreatedTicket;

    let failedUploads = 0;
    if (!created.duplicate && files.length) {
      setSubmitting('uploading');
      for (const file of files) {
        try {
          await uploadTicketAttachment(created.id, file);
        } catch {
          failedUploads += 1;
        }
      }
    }
    setSubmitting(null);
    onSubmitted(created, failedUploads);
  }

  return (
    <View style={compact ? styles.formStack : styles.formLayout}>
      <SurfaceCard style={compact ? styles.formPanelCompact : styles.formCard}>
        <SectionHeader title="1. Describe your concern" description="English, Filipino or Taglish. Include subject codes, terms and what you need from CAS." />
        <TextField
          label="Details"
          inputRef={descriptionRef}
          value={description}
          onChangeText={editDescription}
          multiline
          numberOfLines={6}
          maxLength={DESCRIPTION_LIMIT}
          placeholder="e.g. I failed MATH 101 last term and need advising on which subjects I can take this semester."
          hint={`${description.length}/${DESCRIPTION_LIMIT} characters`}
          error={descriptionError ?? undefined}
        />

        <SectionHeader title="2. Choose a request type" description="You decide the type. The suggestion is optional." />
        {apiConfigured ? (
          <View style={styles.suggestRow}>
            <ActionButton
              label="Suggest a type from my description"
              variant="secondary"
              size="sm"
              icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
              onPress={suggestCategory}
              loading={classifying}
              disabled={Boolean(submitting) || trimmed.length < 3}
            />
          </View>
        ) : null}
        {suggestionError ? <Notice tone="warning" message="Suggestion unavailable right now. Choose a type below; your request is not affected." /> : null}
        <Disclosure open={suggestion !== null} gap={Spacing.three}>
          {suggestion?.code === DOCUMENT_TYPE_CODE ? (
            <View style={[styles.suggestion, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
              <Text style={[styles.suggestionTitle, { color: colors.navy }]} accessibilityLiveRegion="polite">This sounds like a document request</Text>
              <Text style={[styles.suggestionText, { color: colors.textSecondary }]}>Certificates, forms and records, and questions about them, go to Document requests, where you can also message CAS staff.</Text>
              <ActionButton label="Open Document requests" variant="ghost" size="sm" flush onPress={() => router.navigate('/documents' as Href)} />
            </View>
          ) : suggestion ? (
            <View style={[styles.suggestion, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
              <Text style={[styles.suggestionTitle, { color: colors.navy }]} accessibilityLiveRegion="polite">
                {suggestion.uncertain ? 'Not sure. A person should review this.' : `Suggested type: ${suggestion.label}`}
              </Text>
              <Text style={[styles.suggestionText, { color: colors.textSecondary }]}>{suggestion.explanation}</Text>
              <ActionButton
                label={category === suggestion.code ? 'Suggestion applied' : `Use ${suggestion.label}`}
                variant="ghost"
                size="sm"
                flush
                disabled={Boolean(submitting) || category === suggestion.code}
                onPress={() => chooseCategory(suggestion.code)}
              />
            </View>
          ) : null}
        </Disclosure>
        <TicketCategoryPicker value={category} onChange={chooseCategory} disabled={Boolean(submitting)} detailed />
        {categoryError ? <FieldError message={categoryError} /> : null}
        <Text style={[styles.suggestionText, { color: colors.textSecondary }]}>
          Need a certificate, form or record?{' '}
          <Text accessibilityRole="link" onPress={() => router.navigate('/documents' as Href)} style={[styles.inlineLink, { color: colors.accent }]}>Use Document requests</Text>.
        </Text>

        <SectionHeader title="3. Attach files (optional)" description="Grades, a study plan, a checklist or a form the office needs." />
        <AttachmentPickerList files={files} onChange={setFiles} max={MAX_FILES_AT_SUBMISSION} disabled={Boolean(submitting)} />

        {formError ? <Notice tone="error" message={formError} /> : descriptionError || categoryError ? (
          <Notice tone="error" message="Not submitted yet. Fix the fields marked above; everything you entered is kept." />
        ) : null}
        <View style={[styles.formActions, compact && styles.formActionsCompact]}>
          <ActionButton label="Cancel" variant="secondary" onPress={onCancel} disabled={Boolean(submitting)} />
          <ActionButton
            label={submitting === 'uploading' ? 'Attaching files…' : 'Submit request'}
            icon={{ ios: 'paperplane', android: 'send', web: 'send' }}
            onPress={submit}
            loading={Boolean(submitting)}
          />
        </View>
      </SurfaceCard>

      <SurfaceCard style={compact ? styles.formPanelCompact : styles.formAside}>
        <Text {...heading(2)} style={[styles.asideTitle, { color: colors.navy }]}>What happens next</Text>
        {TICKET_STATUSES.map((stage: TicketStatus, index) => (
          <View key={stage} style={styles.asideStep}>
            <Text style={[styles.asideNumber, { color: colors.accent }]}>{index + 1}</Text>
            <View style={styles.asideCopy}>
              <Text style={[styles.asideStage, { color: colors.navy }]}>{statusLabel(stage)}</Text>
              <Text style={[styles.asideText, { color: colors.textSecondary }]}>
                {stage === 'submitted' ? 'You get a REQ reference number right away.'
                  : stage === 'under_evaluation' ? 'A CAS staff member reviews your concern.'
                    : stage === 'action_required' ? 'If staff need more, they ask you here and you reply on the request.'
                      : 'An authorized person records the outcome. AI never decides.'}
              </Text>
            </View>
          </View>
        ))}
      </SurfaceCard>
    </View>
  );
}

function TicketsScreenContent() {
  const { profile, session } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ compose?: string | string[] }>();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const { labelOf } = useTicketCategories();
  const compact = width < Layout.compactBreakpoint;
  const wide = width >= Layout.wideBreakpoint;
  const composeParam = Array.isArray(params.compose) ? params.compose[0] : params.compose;
  const [composing, setComposing] = useState(composeParam === '1');
  const [filter, setFilter] = useState<RequestFilter>('active');
  const [query, setQuery] = useState('');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updateAlert, setUpdateAlert] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const userId = profile?.id ?? session?.user.id;
  const canSubmit = Boolean(profile?.hasActiveCasAccess);
  const fetchRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const statusById = useRef(new Map<string, string>());

  useEffect(() => {
    if (composeParam === '1' && canSubmit) setComposing(true);
  }, [canSubmit, composeParam]);

  const fetchTickets = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('advising_ticket_pipeline')
      .select('id, reference_no, category, description, status, created_at, updated_at')
      .eq('student_id', userId)
      .eq('state', 'active')
      .order('updated_at', { ascending: false });
    setLoadError(error ? describeError(error, 'Your requests could not be loaded. Try again.') : null);
    if (!error) setTickets((data as Ticket[] | null) ?? []);
  }, [userId]);

  useEffect(() => { fetchRef.current = fetchTickets; }, [fetchTickets]);
  useEffect(() => { statusById.current = new Map(tickets.map(ticket => [ticket.id, ticket.status])); }, [tickets]);

  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    void fetchTickets().finally(() => setLoading(false));
    const channel = supabase
      .channel(`tickets-${userId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'advising_ticket_pipeline', filter: `student_id=eq.${userId}` }, payload => {
        const next = payload.new as { id: string; reference_no: number | null; status: string };
        // A new message or file also updates the row; only a change of stage is announced.
        const before = statusById.current.get(next.id);
        if (before && before !== next.status) setUpdateAlert(`${requestReference(next)} is now ${statusLabel(next.status)}.`);
        void fetchRef.current?.();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [fetchTickets, userId]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchTickets();
    setRefreshing(false);
  }

  function closeForm() {
    setComposing(false);
    if (composeParam) router.setParams({ compose: undefined });
  }

  function handleSubmitted(ticket: CreatedTicket, failedUploads: number) {
    closeForm();
    void fetchTickets();
    const reference = requestReference(ticket);
    // The server has confirmed the request; the toast is the receipt, and the request page keeps
    // showing its stage and next step after the toast is gone. One id per request: never two toasts.
    if (ticket.duplicate) {
      showToast('Already submitted', { tone: 'info', description: `${reference} was not sent twice.`, id: `ticket-${ticket.id}` });
    } else {
      showToast('Request submitted', { description: `${reference} is now Submitted. You will be notified when it changes.`, id: `ticket-${ticket.id}` });
    }
    const created = ticket.duplicate ? 'existing' : '1';
    router.push(`/ticket/${ticket.id}?created=${created}${failedUploads ? `&uploadFailed=${failedUploads}` : ''}` as Href);
  }

  const activeTickets = tickets.filter(ticket => isActiveStatus(ticket.status));
  const resolvedTickets = tickets.filter(ticket => ticket.status === 'resolved');
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tickets.filter(ticket => {
      const matchesStatus = filter === 'active' ? isActiveStatus(ticket.status) : filter === 'resolved' ? ticket.status === 'resolved' : true;
      const haystack = `${requestReference(ticket)} ${labelOf(ticket.category)} ${ticket.description}`.toLowerCase();
      return matchesStatus && (!needle || haystack.includes(needle));
    });
  }, [filter, labelOf, query, tickets]);

  return (
    <Screen>
      <KeyboardScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title={composing ? 'New advising request' : 'My requests'}
          subtitle={composing
            ? 'Submit your concern to the CAS office. You can track it and talk with staff here without visiting in person.'
            : 'Your advising concerns, with the current stage, messages and history of each.'}
          right={!composing && canSubmit ? (
            <ActionButton label="New request" icon={{ ios: 'plus', android: 'add', web: 'add' }} onPress={() => setComposing(true)} />
          ) : !canSubmit ? (
            <Text style={[styles.readOnly, { color: colors.warning }]}>Read-only account. New requests are disabled.</Text>
          ) : undefined}
        />
        {!composing ? <VisitCallCard /> : null}

        {composing && canSubmit ? (
          <NewRequestForm onCancel={closeForm} onSubmitted={handleSubmitted} />
        ) : (
          <>
            {updateAlert ? <Notice tone="info" message={updateAlert} action={{ label: 'Dismiss', onPress: () => setUpdateAlert(null) }} /> : null}
            {loadError ? <Notice tone="error" message={loadError} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

            <View style={[styles.columns, wide && styles.columnsWide]}>
              {/* The requests and their stages come first everywhere; the wait estimate follows on
                  phones and sits beside the list on desktop. */}
              <View style={[styles.listColumn, wide && styles.listColumnWide]}>
                <View style={[styles.toolbar, compact && styles.toolbarCompact]}>
                  <SearchField
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search by REQ number, type or details"
                    label="Search my requests"
                    style={compact ? undefined : styles.search}
                  />
                  <FilterChips
                    label="Request status"
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { value: 'active', label: 'Open', count: loading ? undefined : activeTickets.length },
                      { value: 'resolved', label: 'Resolved', count: loading ? undefined : resolvedTickets.length },
                      { value: 'all', label: 'All', count: loading ? undefined : tickets.length },
                    ]}
                  />
                </View>

                {loading ? (
                  <SurfaceCard style={styles.listCard}><SkeletonRows rows={3} label="Loading your requests" /></SurfaceCard>
                ) : loadError && tickets.length === 0 ? null : visible.length === 0 ? (
                  <EmptyState
                    title={query ? 'No requests match your search' : filter === 'active' ? 'No open requests' : 'No requests here yet'}
                    message={query ? 'Try a different REQ number or word, or clear the search.' : canSubmit ? 'Start a request when you need advising, a waiver review or schedule guidance.' : 'Requests you submitted earlier appear here.'}
                    icon={{ ios: 'tray', android: 'inbox', web: 'inbox' }}
                    action={query ? { label: 'Clear search', onPress: () => setQuery('') } : canSubmit ? { label: 'Start a request', onPress: () => setComposing(true) } : undefined}
                  />
                ) : (
                  <ListCard>
                    {visible.map(ticket => (
                      <RequestRow key={ticket.id} ticket={ticket} label={labelOf(ticket.category)} onPress={() => router.push(`/ticket/${ticket.id}` as Href)} />
                    ))}
                  </ListCard>
                )}
              </View>
              {canSubmit ? (wide ? <View style={styles.sideColumn}><QueueEstimateCard /></View> : <QueueEstimateCard />) : null}
            </View>
          </>
        )}
      </KeyboardScrollView>
    </Screen>
  );
}

export default function TicketsScreen() {
  return (
    <RoleGuard allowed={['student']}>
      <TicketsScreenContent />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  readOnly: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600', maxWidth: 260 },
  columns: { gap: Spacing.four },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  listColumn: { gap: Spacing.three, minWidth: 0 },
  listColumnWide: { flex: 1 },
  sideColumn: { width: 340, flexShrink: 0 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, flexWrap: 'wrap' },
  toolbarCompact: { flexDirection: 'column', alignItems: 'stretch', flexWrap: 'nowrap' },
  search: { flexGrow: 1, flexBasis: 260 },
  listCard: { padding: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: 20, paddingVertical: 16 },
  rowMain: { flex: 1, minWidth: 0, gap: 3 },
  rowHead: { flexDirection: 'row', alignItems: 'center', columnGap: 10, rowGap: 6, flexWrap: 'wrap', marginBottom: 2 },
  rowRef: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '700', letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
  rowTitle: { fontFamily: Fonts.display, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.3 },
  rowMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  rowDescription: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: ReadableWidth, marginBottom: 2 },
  formLayout: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, alignItems: 'flex-start' },
  formCard: { flexGrow: 2, flexBasis: 480, gap: Spacing.three, padding: Spacing.four },
  formAside: { flexGrow: 1, flexBasis: 260, gap: Spacing.three, padding: Spacing.four },
  formStack: { gap: Spacing.three },
  formPanelCompact: { gap: Spacing.three, padding: Spacing.three },
  suggestRow: { flexDirection: 'row' },
  suggestion: { borderWidth: 1, borderRadius: Radius.control, padding: 12, gap: 4 },
  suggestionTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  suggestionText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  inlineLink: { fontWeight: '600', textDecorationLine: 'underline' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two, flexWrap: 'wrap' },
  formActionsCompact: { flexDirection: 'column-reverse', alignItems: 'stretch', flexWrap: 'nowrap' },
  asideTitle: { fontFamily: Fonts.display, fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 },
  asideStep: { flexDirection: 'row', gap: 12 },
  asideNumber: { fontFamily: Fonts.display, fontSize: 20, lineHeight: 22, fontWeight: '600', width: 18, fontVariant: ['lining-nums'] },
  asideCopy: { flex: 1, gap: 2 },
  asideStage: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  asideText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
});
