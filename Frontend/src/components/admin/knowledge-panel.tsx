import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import {
  ActionButton,
  EmptyState,
  FilterChips,
  ListCard,
  Notice,
  SearchField,
  SectionHeader,
  StatusBadge,
  SurfaceCard,
  TextField,
  formatCategory,
  heading,
  type StatusTone,
} from '@/components/ui/academic-ui';
import { CheckChips } from '@/components/ui/choice';
import { Disclosure } from '@/components/ui/disclosure';
import { screenStyles } from '@/components/ui/screen';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { apiConfigured, apiPost, apiPut } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { audienceLabel, audienceSummary } from '@/lib/roles';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/tickets';

import { PanelLoading, PanelScroll, panelStyles } from './panel';

type SourceType = 'provisional_reference' | 'official_handbook' | 'official_memo' | 'office_procedure' | 'app_guide';
type DocStatus = 'draft' | 'provisional' | 'approved' | 'archived';
type Role = 'student' | 'faculty' | 'staff' | 'super_admin';

interface KnowledgeDocument {
  id: string;
  slug: string;
  title: string;
  category: string;
  source_type: SourceType;
  status: DocStatus;
  version: number;
  summary: string;
  body: string;
  keywords: string[];
  audience_roles: Role[];
  source_note: string | null;
  updated_at: string;
  approved_at: string | null;
  approver: { display_name: string } | null;
}

interface VersionRow { id: number; version: number; title: string; status: string; created_at: string; editor: { display_name: string } | null }

interface PreviewResult {
  status: string;
  mode: string;
  answer: string;
  knowledgeStatus: string | null;
  sources: { title: string; section: string | null; status: string; version: number }[];
}

const SOURCE_LABEL: Record<SourceType, string> = {
  provisional_reference: 'Provisional reference',
  official_handbook: 'CAS handbook',
  official_memo: 'CAS memo',
  office_procedure: 'Office procedure',
  app_guide: 'CAS Assist guide',
};

const STATUS_BADGE: Record<DocStatus, { label: string; tone: StatusTone }> = {
  draft: { label: 'Draft, not used', tone: 'muted' },
  provisional: { label: 'Provisional, used with a caveat', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  archived: { label: 'Archived', tone: 'muted' },
};

const ROLES: Role[] = ['student', 'faculty', 'staff', 'super_admin'];

type Filter = 'in_use' | 'provisional' | 'draft' | 'archived' | 'all';

interface Draft {
  id: string | null;
  title: string;
  category: string;
  sourceType: SourceType;
  summary: string;
  body: string;
  keywords: string;
  audience: Role[];
  sourceNote: string;
}

const EMPTY_DRAFT: Draft = {
  id: null, title: '', category: '', sourceType: 'official_memo', summary: '', body: '', keywords: '', audience: ['student'], sourceNote: '',
};

function draftFrom(doc: KnowledgeDocument): Draft {
  return {
    id: doc.id, title: doc.title, category: doc.category, sourceType: doc.source_type, summary: doc.summary, body: doc.body,
    keywords: doc.keywords.join(', '), audience: doc.audience_roles, sourceNote: doc.source_note ?? '',
  };
}

/** Allowed next statuses; mirrors knowledge_status_allowed() in the database. */
function statusActions(doc: KnowledgeDocument): { to: DocStatus; label: string; variant: 'primary' | 'secondary' | 'ghost' | 'danger' }[] {
  const provisionalSource = doc.source_type === 'provisional_reference';
  const actions: { to: DocStatus; label: string; variant: 'primary' | 'secondary' | 'ghost' | 'danger' }[] = [];
  if (!provisionalSource && doc.status !== 'approved') actions.push({ to: 'approved', label: 'Approve for answers', variant: 'primary' });
  if (provisionalSource && doc.status !== 'provisional') actions.push({ to: 'provisional', label: 'Use as provisional', variant: 'secondary' });
  if (doc.status !== 'draft') actions.push({ to: 'draft', label: 'Take out of use', variant: 'ghost' });
  if (doc.status !== 'archived') actions.push({ to: 'archived', label: 'Archive', variant: 'danger' });
  return actions;
}

/**
 * The CAS assistant's knowledge base (review C1, M2). The starting pack is a
 * provisional reference written from common Philippine college office
 * practice; the CAS office replaces or confirms it here with official
 * documents. Only approved and provisional documents are used for answers, and
 * every change is versioned and audited.
 */
export function KnowledgePanel() {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const sideBySide = width >= 1160;
  const [docs, setDocs] = useState<KnowledgeDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('in_use');
  const [search, setSearch] = useState('');
  // The draft stays set while its form closes; `draftOpen` says whether it is showing.
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [history, setHistory] = useState<VersionRow[] | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('knowledge_documents')
      .select('id, slug, title, category, source_type, status, version, summary, body, keywords, audience_roles, source_note, updated_at, approved_at, approver:approved_by(display_name)')
      .order('updated_at', { ascending: false });
    setError(loadError ? describeError(loadError, 'The knowledge base could not be loaded. Try again.') : null);
    if (!loadError) setDocs((data as unknown as KnowledgeDocument[] | null) ?? []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => {
    const all = docs ?? [];
    return {
      approved: all.filter(doc => doc.status === 'approved').length,
      provisional: all.filter(doc => doc.status === 'provisional').length,
    };
  }, [docs]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (docs ?? []).filter(doc => {
      const matchesFilter = filter === 'all'
        || (filter === 'in_use' && (doc.status === 'approved' || doc.status === 'provisional'))
        || doc.status === filter;
      return matchesFilter && (!needle || `${doc.title} ${doc.category} ${doc.keywords.join(' ')} ${doc.summary}`.toLowerCase().includes(needle));
    });
  }, [docs, filter, search]);

  function editDraft(next: Draft | null) {
    if (next) setDraft(next);
    setDraftOpen(next !== null);
    setDraftError(null);
  }

  async function save() {
    if (!draft || saving) return;
    setDraftError(null);
    if (draft.title.trim().length < 3 || draft.body.trim().length < 40) { setDraftError('Write a title and at least 40 characters of content.'); return; }
    if (!/^[a-z][a-z_]{1,39}$/.test(draft.category.trim())) { setDraftError('Use a lowercase category such as grades or enrollment.'); return; }
    if (!draft.audience.length) { setDraftError('Choose who can receive answers from this document.'); return; }
    setSaving(true);
    const body = {
      title: draft.title.trim(),
      category: draft.category.trim(),
      sourceType: draft.sourceType,
      summary: draft.summary.trim(),
      body: draft.body.trim(),
      keywords: draft.keywords.split(',').map(word => word.trim()).filter(Boolean).slice(0, 80),
      audienceRoles: draft.audience,
      ...(draft.sourceNote.trim() ? { sourceNote: draft.sourceNote.trim() } : {}),
    };
    try {
      if (draft.id) await apiPut(`/api/admin/knowledge/${draft.id}`, body);
      else await apiPost('/api/admin/knowledge', body);
      setNotice(draft.id
        ? 'Saved as a new version. If the content changed, an approved official document returns to draft until approved again.'
        : 'Document saved as a draft. Approve it to use it for answers.');
      editDraft(null);
      await load();
    } catch (cause) {
      setDraftError(describeError(cause, 'The document was not saved. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(doc: KnowledgeDocument, status: DocStatus) {
    setBusy(`${doc.id}:${status}`);
    setError(null);
    try {
      await apiPost(`/api/admin/knowledge/${doc.id}/status`, { status });
      setNotice(`${doc.title}: ${STATUS_BADGE[status].label.toLowerCase()}.`);
      await load();
    } catch (cause) {
      setError(describeError(cause, 'The status was not changed. Try again.'));
    } finally {
      setBusy(null);
    }
  }

  async function toggleHistory(doc: KnowledgeDocument) {
    if (historyFor === doc.id) { setHistoryFor(null); return; }
    setHistoryFor(doc.id);
    setHistory(null);
    const { data } = await supabase
      .from('knowledge_document_versions')
      .select('id, version, title, status, created_at, editor:changed_by(display_name)')
      .eq('document_id', doc.id)
      .order('created_at', { ascending: false })
      .limit(20);
    setHistory((data as unknown as VersionRow[] | null) ?? []);
  }

  if (!apiConfigured) {
    return (
      <PanelScroll onRefresh={load}>
        <Notice tone="warning" message="Managing the knowledge base needs the CAS Assist API, which is not configured for this build." />
      </PanelScroll>
    );
  }

  const editor = draft ? <DocumentEditor draft={draft} onChange={setDraft} error={draftError} saving={saving} onSave={save} onCancel={() => editDraft(null)} /> : null;

  const aside = (
    <View style={[styles.aside, sideBySide && styles.asideWide]}>
      <SurfaceCard tone="sun" style={styles.summary}>
        {docs === null && !error ? <SkeletonBlock label="Loading the knowledge base" lines={3} tint={`${colors.onSun}1F`} /> : (
          <>
            <Text {...heading(2)} style={[styles.summaryTitle, { color: colors.onSun }]}>
              {docs === null ? 'Documents in use' : `${counts.approved} approved, ${counts.provisional} provisional document${counts.provisional === 1 ? '' : 's'} in use`}
            </Text>
            <Text style={[styles.summaryText, { color: colors.onSunMuted }]}>
              Provisional documents were written from common Philippine college office practice because the CAS handbook has not been provided.
              The assistant labels answers from them as general guidance to confirm with the office. Replace each one with an approved CAS document
              and archive the provisional version.
            </Text>
          </>
        )}
      </SurfaceCard>
      <PreviewCard />
    </View>
  );

  return (
    <PanelScroll onRefresh={load}>
      {notice ? <Notice tone="success" message={notice} action={{ label: 'Dismiss', onPress: () => setNotice(null) }} /> : null}
      {error ? <Notice tone="error" message={error} /> : null}

      <View style={sideBySide ? styles.columns : styles.stack}>
        {aside}
        <View style={[screenStyles.section, styles.list]}>
          <View style={panelStyles.toolbar}>
            <SearchField value={search} onChangeText={setSearch} placeholder="Search titles, categories and keywords" label="Search the knowledge base" style={panelStyles.search} />
            {draftOpen && !draft?.id ? null : (
              <ActionButton label="Add a document" icon={{ ios: 'plus', android: 'add', web: 'add' }} onPress={() => editDraft({ ...EMPTY_DRAFT })} />
            )}
          </View>
          <Disclosure open={draftOpen && !draft?.id} gap={12}>
            {draft && !draft.id ? <SurfaceCard>{editor}</SurfaceCard> : null}
          </Disclosure>
          <FilterChips label="Show" value={filter} onChange={setFilter} options={[
            { value: 'in_use', label: 'In use' }, { value: 'provisional', label: 'Provisional' }, { value: 'draft', label: 'Drafts' },
            { value: 'archived', label: 'Archived' }, { value: 'all', label: 'All' },
          ]} />

          {docs === null ? error ? null : <PanelLoading label="Loading the knowledge base" /> : visible.length === 0 ? (
            <EmptyState
              title={search ? 'No documents match' : 'No documents here'}
              message={search ? 'Try a different word, or clear the search.' : 'Add official CAS documents so the assistant can answer from them.'}
              icon={{ ios: 'books.vertical', android: 'library_books', web: 'library_books' }}
              action={search ? { label: 'Clear search', onPress: () => setSearch('') } : undefined}
            />
          ) : (
            <ListCard>
              {visible.map(doc => {
                const badge = STATUS_BADGE[doc.status];
                const editing = draftOpen && draft?.id === doc.id;
                return (
                  <View key={doc.id} style={panelStyles.row}>
                    <View style={panelStyles.cardTop}>
                      <Text {...heading(2)} style={[panelStyles.title, styles.title, { color: colors.navy }]}>{doc.title}</Text>
                      <StatusBadge label={badge.label} tone={badge.tone} />
                    </View>
                    <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                      {SOURCE_LABEL[doc.source_type]} ({formatCategory(doc.category)}), for {audienceSummary(doc.audience_roles)}. Version {doc.version}, updated {formatDateTime(doc.updated_at)}
                      {doc.approver ? `, approved by ${doc.approver.display_name}` : ''}.
                    </Text>
                    {doc.summary ? <Text style={[panelStyles.body, { color: colors.text }]}>{doc.summary}</Text> : null}
                    {doc.source_note ? <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>Source: {doc.source_note}</Text> : null}
                    <View style={[panelStyles.actionRow, styles.actions]}>
                      <ActionButton label="Edit" accessibilityLabel={`Edit ${doc.title}`} variant="secondary" size="sm" aria-expanded={editing} onPress={() => editDraft(editing ? null : draftFrom(doc))} />
                      {statusActions(doc).map(action => (
                        <ActionButton
                          key={action.to}
                          label={action.label}
                          accessibilityLabel={`${action.label}, ${doc.title}`}
                          variant={action.variant}
                          size="sm"
                          onPress={() => setStatus(doc, action.to)}
                          loading={busy === `${doc.id}:${action.to}`}
                          disabled={Boolean(busy)}
                        />
                      ))}
                      <ActionButton label={historyFor === doc.id ? 'Hide history' : 'History'} variant="ghost" size="sm" aria-expanded={historyFor === doc.id} onPress={() => toggleHistory(doc)} />
                    </View>
                    <Disclosure open={editing} gap={6}>
                      {draft?.id === doc.id ? <View style={[styles.editor, { borderTopColor: colors.border }]}>{editor}</View> : null}
                    </Disclosure>
                    <Disclosure open={historyFor === doc.id} gap={6}>
                      <View style={[styles.history, { borderTopColor: colors.border }]}>
                        {history === null ? <SkeletonBlock label="Loading the version history" lines={1} /> : history.length === 0 ? (
                          <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>No earlier versions.</Text>
                        ) : history.map(row => (
                          <Text key={row.id} style={[panelStyles.meta, { color: colors.textSecondary }]}>
                            Version {row.version}, {row.status}, {formatDateTime(row.created_at)}{row.editor ? `, by ${row.editor.display_name}` : ''}
                          </Text>
                        ))}
                      </View>
                    </Disclosure>
                  </View>
                );
              })}
            </ListCard>
          )}
        </View>
      </View>
    </PanelScroll>
  );
}

/** The document form, opened under the toolbar for a new document or inside the row being edited. */
function DocumentEditor({ draft, onChange, error, saving, onSave, onCancel }: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  error: string | null;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.form}>
      <SectionHeader title={draft.id ? 'Edit document' : 'New document'} description="Saving creates a new version; earlier versions stay in the history." />
      <TextField label="Title" value={draft.title} onChangeText={title => onChange({ ...draft, title })} maxLength={160} />
      <View style={styles.pair}>
        <TextField label="Category" value={draft.category} onChangeText={category => onChange({ ...draft, category: category.toLowerCase() })} placeholder="e.g. grades" maxLength={40} containerStyle={styles.category} />
        <TextField label="Source note (optional)" value={draft.sourceNote} onChangeText={sourceNote => onChange({ ...draft, sourceNote })} placeholder="e.g. CAS Memo 2026-14, signed by the Dean" maxLength={400} containerStyle={styles.sourceNote} />
      </View>
      <View style={styles.field}>
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Source</Text>
        <FilterChips
          label="Source"
          value={draft.sourceType}
          onChange={sourceType => onChange({ ...draft, sourceType })}
          options={(Object.keys(SOURCE_LABEL) as SourceType[]).map(value => ({ value, label: SOURCE_LABEL[value] }))}
        />
      </View>
      <TextField label="Summary (optional)" value={draft.summary} onChangeText={summary => onChange({ ...draft, summary })} maxLength={400} multiline />
      <TextField
        label="Content"
        value={draft.body}
        onChangeText={body => onChange({ ...draft, body })}
        multiline
        maxLength={40000}
        hint="Use ## headings for sections; the assistant answers from the section that matches a question best."
        style={styles.bodyInput}
      />
      <TextField label="Keywords (comma separated, English and Filipino)" value={draft.keywords} onChangeText={keywords => onChange({ ...draft, keywords })} placeholder="e.g. INC, incomplete grade, kulang na requirement" />
      <View style={styles.field}>
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Who can receive answers from it</Text>
        <CheckChips
          label="Who can receive answers from it"
          options={ROLES.map(role => ({ value: role, label: audienceLabel(role) }))}
          values={draft.audience}
          onToggle={role => onChange({ ...draft, audience: draft.audience.includes(role) ? draft.audience.filter(item => item !== role) : [...draft.audience, role] })}
          disabled={saving}
        />
      </View>
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={panelStyles.actionRow}>
        <ActionButton label="Save document" size="sm" onPress={onSave} loading={saving} />
        <ActionButton label="Cancel" variant="ghost" size="sm" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}

/** Ask the assistant as a chosen role without logging the question, to check answers before approving. */
function PreviewCard() {
  const { colors } = useAppTheme();
  const [question, setQuestion] = useState('');
  const [role, setRole] = useState<Role>('student');
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    if (question.trim().length < 3 || loading) return;
    setLoading(true);
    setError(null);
    try {
      setResult(await apiPost<PreviewResult>('/api/admin/knowledge/preview', { question: question.trim(), role }));
    } catch (cause) {
      setError(describeError(cause, 'The preview did not run. Try again.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SurfaceCard style={styles.form}>
      <SectionHeader title="Try a question" description="See the answer a person in that role would get. Previews are not logged." />
      <TextField label="Question" value={question} onChangeText={setQuestion} placeholder="e.g. Paano mag-complete ng INC?" onSubmitEditing={ask} />
      <View style={styles.field}>
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Ask as</Text>
        <FilterChips label="Ask as" value={role} onChange={setRole} options={ROLES.map(value => ({ value, label: audienceLabel(value) }))} />
      </View>
      <ActionButton label="Preview answer" variant="secondary" size="sm" onPress={ask} loading={loading} disabled={question.trim().length < 3} style={styles.start} />
      {error ? <Notice tone="error" message={error} /> : null}
      {result ? (
        <View accessibilityLiveRegion="polite" style={[styles.preview, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
            {result.status === 'answered' ? `Answered (${result.mode === 'generated' ? 'written by Claude from the passages' : 'quoted from the best passage'})` : `Not answered: ${result.status.replace(/_/g, ' ')}`}
          </Text>
          <Text style={[panelStyles.body, { color: colors.text }]}>{result.answer}</Text>
          {result.sources.length ? (
            <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
              Sources: {result.sources.map(source => `${source.title}${source.section ? `, ${source.section}` : ''} (v${source.version}, ${source.status})`).join('; ')}
            </Text>
          ) : null}
        </View>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.four },
  // The notes are read first; beside the list on desktop they sit in the right column.
  columns: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: Spacing.four },
  aside: { gap: Spacing.three },
  asideWide: { width: 372, flexShrink: 0 },
  list: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
  actions: { paddingTop: Spacing.one },
  form: { gap: 12 },
  field: { gap: 6 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  category: { flexGrow: 1, flexBasis: 160 },
  sourceNote: { flexGrow: 2, flexBasis: 240 },
  start: { alignSelf: 'flex-start' },
  summary: { gap: Spacing.two, padding: Spacing.four },
  summaryTitle: { fontFamily: Fonts.display, fontSize: 22, lineHeight: 28, fontWeight: '600', letterSpacing: -0.4 },
  summaryText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: 760 },
  bodyInput: { minHeight: 240 },
  editor: { borderTopWidth: 1, paddingTop: Spacing.three, marginTop: Spacing.two },
  history: { borderTopWidth: 1, paddingTop: 10, marginTop: Spacing.two, gap: 4 },
  preview: { borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 12, gap: Spacing.one },
});
