import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, StyleSheet, Text, useWindowDimensions, View, type TextInput } from 'react-native';

import { DocumentRequestThread } from '@/components/documents/document-thread';
import RoleGuard from '@/components/role-guard';
import {
  ActionButton,
  EmptyState,
  FieldError,
  FilterChips,
  ListCard,
  Notice,
  RoleHeroHeader,
  SearchField,
  SectionHeader,
  StatusBadge,
  SurfaceCard,
  TextField,
  heading,
  type StatusTone,
} from '@/components/ui/academic-ui';
import { ChoiceCards } from '@/components/ui/choice';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { showToast } from '@/lib/toast';

interface DocumentRequest {
  id: string;
  document_type: string;
  purpose: string;
  copies: number;
  status: string;
  remarks: string | null;
  requested_at: string;
}

type ScreenView = 'list' | 'new';

const DOC_TYPES: { value: string; label: string; description: string }[] = [
  { value: 'transcript_of_records', label: 'Transcript of Records', description: 'Official academic record of grades' },
  { value: 'certificate_of_enrollment', label: 'Certificate of Enrollment', description: 'Proof of current enrollment' },
  { value: 'certificate_of_good_moral', label: 'Certificate of Good Moral', description: 'Character reference certificate' },
  { value: 'honorable_dismissal', label: 'Honorable Dismissal', description: 'Transfer clearance document' },
  { value: 'diploma', label: 'Diploma', description: 'Graduation certificate' },
  { value: 'other', label: 'Other', description: 'Other document not listed above' },
];

const DOC_LABEL: Record<string, string> = Object.fromEntries(DOC_TYPES.map(item => [item.value, item.label]));

const STATUS_LABEL: Record<string, string> = {
  submitted: 'Submitted',
  under_evaluation: 'Under Evaluation',
  action_required: 'Action Required',
  processing: 'Processing',
  ready_for_pickup: 'Ready for Pickup',
  completed: 'Completed',
  rejected: 'Rejected',
};

/** Amber waits on the student, green is ready to collect; the office's own steps stay neutral. */
const STATUS_TONE: Record<string, StatusTone> = {
  submitted: 'muted',
  under_evaluation: 'blue',
  action_required: 'warning',
  processing: 'blue',
  ready_for_pickup: 'success',
  completed: 'muted',
  rejected: 'error',
};

const COPY_OPTIONS = ['1', '2', '3', '4', '5'].map(value => ({ value, label: value }));

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function RequestRow({ item, viewerId, onChanged }: { item: DocumentRequest; viewerId: string | undefined; onChanged: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <Text {...heading(2)} style={[styles.rowTitle, { color: colors.navy }]}>{DOC_LABEL[item.document_type] ?? item.document_type}</Text>
        <StatusBadge label={STATUS_LABEL[item.status] ?? item.status} tone={STATUS_TONE[item.status] ?? 'muted'} />
      </View>
      <Text style={[styles.rowMeta, { color: colors.textSecondary }]}>
        {item.copies} {item.copies === 1 ? 'copy' : 'copies'}, requested {formatDate(item.requested_at)}
      </Text>
      <Text style={[styles.rowText, { color: colors.textSecondary }]}>Purpose: {item.purpose}</Text>
      {item.remarks ? (
        <View style={[styles.note, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.noteLabel, { color: colors.textSecondary }]}>Note from CAS staff</Text>
          <Text style={[styles.rowText, { color: colors.text }]}>{item.remarks}</Text>
        </View>
      ) : null}
      <DocumentRequestThread requestId={item.id} viewerId={viewerId} closed={item.status === 'completed' || item.status === 'rejected'} onSent={onChanged} />
    </View>
  );
}

function DocumentsScreenContent() {
  const { profile, session } = useAuth();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  const [view, setView] = useState<ScreenView>('list');
  const [requests, setRequests] = useState<DocumentRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [docType, setDocType] = useState('');
  const [purpose, setPurpose] = useState('');
  const [copies, setCopies] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [docTypeError, setDocTypeError] = useState<string | null>(null);
  const [purposeError, setPurposeError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const purposeRef = useRef<TextInput>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loadError, setLoadError] = useState<string | null>(null);

  const userId = profile?.id ?? session?.user.id;

  const fetchRequests = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('document_requests')
      .select('id, document_type, purpose, copies, status, remarks, requested_at')
      .eq('student_id', userId)
      .eq('state', 'active')
      .order('requested_at', { ascending: false });
    if (error) {
      setLoadError(describeError(error, 'Your document requests could not be loaded. Try again.'));
      return;
    }
    setLoadError(null);
    setRequests(data ?? []);
  }, [userId]);

  const load = useCallback(async () => { setLoading(true); await fetchRequests(); setLoading(false); }, [fetchRequests]);
  async function onRefresh() { setRefreshing(true); await fetchRequests(); setRefreshing(false); }

  useEffect(() => { void load(); }, [load]);

  // Only the statuses the student's own requests are in; a filter that leads nowhere is not offered.
  const statusOptions = useMemo(() => [
    { value: 'all', label: 'All', count: requests.length },
    ...Object.keys(STATUS_LABEL)
      .map(status => ({ value: status, label: STATUS_LABEL[status]!, count: requests.filter(item => item.status === status).length }))
      .filter(option => option.count > 0),
  ], [requests]);
  const appliedStatus = statusOptions.some(option => option.value === statusFilter) ? statusFilter : 'all';

  const visibleRequests = useMemo(() => {
    const query = search.trim().toLowerCase();
    return requests.filter(item => {
      const label = DOC_LABEL[item.document_type] ?? item.document_type;
      const matchesSearch = !query || `${label} ${item.purpose} ${item.remarks ?? ''}`.toLowerCase().includes(query);
      return matchesSearch && (appliedStatus === 'all' || item.status === appliedStatus);
    });
  }, [appliedStatus, requests, search]);

  function openForm() {
    setFormError(null);
    setDocTypeError(null);
    setPurposeError(null);
    setView('new');
  }

  function chooseDocType(value: string) {
    setDocType(value);
    setDocTypeError(null);
  }

  function editPurpose(value: string) {
    setPurpose(value);
    if (value.trim()) setPurposeError(null);
  }

  async function handleSubmit() {
    if (!profile?.hasActiveCasAccess || inFlight.current) return;
    setFormError(null);
    const missingType = docType ? null : 'Choose the document you need.';
    const missingPurpose = purpose.trim() ? null : 'Write what the document is for.';
    setDocTypeError(missingType);
    setPurposeError(missingPurpose);
    if (missingType || missingPurpose) {
      if (missingPurpose && !missingType) purposeRef.current?.focus();
      return;
    }
    if (!userId) { setFormError('Your session expired. Sign in again.'); return; }

    inFlight.current = true;
    setSubmitting(true);
    const { error } = await supabase.from('document_requests').insert({
      student_id: userId,
      document_type: docType,
      purpose: purpose.trim(),
      copies,
      status: 'submitted',
    });
    setSubmitting(false);
    inFlight.current = false;

    if (error) {
      setFormError('Your request was not submitted. Try again; your text is kept here.');
    } else {
      const label = DOC_LABEL[docType] ?? 'Your document request';
      setDocType('');
      setPurpose('');
      setCopies(1);
      await fetchRequests();
      setView('list');
      showToast('Document request submitted', {
        description: `${label} is now Submitted. Its progress appears in your list.`,
        id: 'document-request-submitted',
      });
    }
  }

  if (view === 'new' && profile?.hasActiveCasAccess) {
    return (
      <Screen>
        <KeyboardScrollView
          key="new"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={screenStyles.scroll}>
          <RoleHeroHeader title="New document request" subtitle="Processing time depends on office verification." />
          <SurfaceCard style={[styles.form, compact && styles.formCompact]}>
            <SectionHeader title="1. Choose a document" />
            <ChoiceCards label="Document type" options={DOC_TYPES} value={docType} onChange={chooseDocType} disabled={submitting} />
            {docTypeError ? <FieldError message={docTypeError} /> : null}

            <SectionHeader title="2. Say what it is for" description="Include any instructions for the office. Files cannot be attached to document requests." />
            <TextField
              label="Purpose"
              placeholder="For example, scholarship application or employment requirements"
              value={purpose}
              onChangeText={editPurpose}
              inputRef={purposeRef}
              error={purposeError ?? undefined}
              multiline
              numberOfLines={4}
              maxLength={300}
              textAlignVertical="top"
              hint={`${purpose.length}/300 characters`}
            />

            <SectionHeader title="3. Number of copies" />
            <FilterChips label="Number of copies" options={COPY_OPTIONS} value={String(copies)} onChange={value => setCopies(Number(value))} />

            {docTypeError || purposeError ? (
              <Notice tone="error" message="Not submitted yet. Fix the fields marked above; everything you entered is kept." />
            ) : null}
            {formError ? <Notice tone="error" message={formError} /> : null}
            <View style={[styles.formActions, compact && styles.formActionsCompact]}>
              <ActionButton label="Cancel" variant="secondary" onPress={() => setView('list')} disabled={submitting} />
              <ActionButton label="Submit request" icon={{ ios: 'paperplane', android: 'send', web: 'send' }} onPress={handleSubmit} loading={submitting} />
            </View>
          </SurfaceCard>
        </KeyboardScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <KeyboardScrollView
        key="list"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title="Document requests"
          subtitle="Certificates, forms and records you asked the CAS office for."
          right={profile?.hasActiveCasAccess ? (
            <ActionButton
              label="New request"
              icon={{ ios: 'plus', android: 'add', web: 'add' }}
              onPress={openForm}
            />
          ) : <StatusBadge label="Read-only account" tone="warning" />}
        />

        {loadError ? <Notice tone="error" message={loadError} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        {requests.length > 1 ? (
          <View style={[styles.toolbar, compact && styles.toolbarCompact]}>
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder="Search document, purpose or staff note"
              label="Search document requests"
              style={compact ? undefined : styles.search}
            />
            {statusOptions.length > 2 ? <FilterChips label="Request status" options={statusOptions} value={appliedStatus} onChange={setStatusFilter} /> : null}
          </View>
        ) : null}

        {loading ? (
          <SurfaceCard style={styles.listCard}><SkeletonRows rows={3} label="Loading your document requests" /></SurfaceCard>
        ) : visibleRequests.length > 0 ? (
          <ListCard>
            {visibleRequests.map(item => <RequestRow key={item.id} item={item} viewerId={userId} onChanged={() => { void fetchRequests(); }} />)}
          </ListCard>
        ) : requests.length > 0 ? (
          <EmptyState
            title="No matching requests"
            message="Try another word or status."
            icon={{ ios: 'doc.text', android: 'description', web: 'description' }}
            action={{ label: 'Show all requests', onPress: () => { setSearch(''); setStatusFilter('all'); } }}
          />
        ) : loadError ? null : (
          <EmptyState
            title="No document requests"
            message={profile?.hasActiveCasAccess ? 'Ask the CAS office for a certificate, form or record and follow it here.' : 'Requests you made earlier appear here.'}
            icon={{ ios: 'doc.text', android: 'description', web: 'description' }}
            action={profile?.hasActiveCasAccess ? { label: 'Request a document', onPress: openForm } : undefined}
          />
        )}
      </KeyboardScrollView>
    </Screen>
  );
}

export default function DocumentsScreen() {
  return (
    <RoleGuard allowed={['student']}>
      <DocumentsScreenContent />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  listCard: { padding: 0 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, flexWrap: 'wrap' },
  toolbarCompact: { flexDirection: 'column', alignItems: 'stretch', flexWrap: 'nowrap' },
  search: { flexGrow: 1, flexBasis: 260 },
  row: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10, gap: 6 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.three, rowGap: 6, flexWrap: 'wrap' },
  rowTitle: { flexShrink: 1, fontFamily: Fonts.display, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.3 },
  rowMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  rowText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: ReadableWidth },
  note: { maxWidth: 720, borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 10, gap: 2, marginTop: 4 },
  noteLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500' },
  form: { maxWidth: 880, gap: Spacing.three, padding: Spacing.four },
  formCompact: { padding: Spacing.three },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two, flexWrap: 'wrap' },
  formActionsCompact: { flexDirection: 'column-reverse', alignItems: 'stretch', flexWrap: 'nowrap' },
});
