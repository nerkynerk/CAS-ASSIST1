import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, FilterChips, ListCard, Notice, StatStrip, StatusBadge, SurfaceCard, TextField, heading } from '@/components/ui/academic-ui';
import { CheckField } from '@/components/ui/choice';
import { Disclosure } from '@/components/ui/disclosure';
import { Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { pickFile } from '@/lib/file-picker';
import {
  CLASSIFICATION,
  CLASSIFICATION_ORDER,
  decideImport,
  downloadIssues,
  downloadTemplate,
  ENROLLMENT_STATUS_LABEL,
  fetchImport,
  fullName,
  previewRoster,
  queueInvitations,
  saveTerm,
  SEMESTER_LABEL,
  type AcademicTerm,
  type ImportRow,
  type Page,
  type RosterImport,
  type RowClassification,
} from '@/lib/registry';
import { formatDateTime } from '@/lib/tickets';

import { Pager, PanelLoading, panelStyles } from './panel';

const CSV_TYPES = ['.csv', 'text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'] as const;
const MAX_FILE_BYTES = 900_000;
const ROW_PAGE = 50;

/**
 * Step 1 and 2 of a roster import: choose the term, then the registrar's CSV.
 * The upload only previews; nothing changes until the preview is confirmed.
 */
export function RosterUpload({ terms, onPreviewed, onTermsChanged, onCancel }: {
  terms: AcademicTerm[];
  onPreviewed: (batch: RosterImport, notice: string | null) => void;
  onTermsChanged: () => Promise<unknown>;
  onCancel: () => void;
}) {
  const { colors } = useAppTheme();
  const [termId, setTermId] = useState(() => terms.find(term => term.is_current)?.id ?? terms[0]?.id ?? '');
  const [addingTerm, setAddingTerm] = useState(terms.length === 0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function chooseFile() {
    setError(null);
    const file = await pickFile(CSV_TYPES);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { setError('Choose a .csv file. In Excel or Google Sheets, use Save as or Download as CSV.'); return; }
    if (file.size > MAX_FILE_BYTES) { setError('The file is too large. Split the roster into files of at most 5,000 students.'); return; }
    setUploading(true);
    try {
      const result = await previewRoster(termId, file);
      const notes = [
        result.import.duplicate_upload ? 'This file was already uploaded for this term, so its earlier preview is shown.' : null,
        result.ignoredColumns.length ? `Ignored columns: ${result.ignoredColumns.join(', ')}.` : null,
      ].filter(Boolean);
      onPreviewed(result.import, notes.length ? notes.join(' ') : null);
    } catch (cause) {
      setError(describeError(cause, 'The roster could not be checked. Try again.'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <SurfaceCard style={styles.upload}>
      <View style={styles.intro}>
        <Text {...heading(2)} style={[panelStyles.title, { color: colors.navy }]}>Import a registrar roster</Text>
        <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
          Upload the roster the registrar provides for one term. You will see what changes before anything is saved.
        </Text>
      </View>

      {terms.length ? (
        <View style={styles.field}>
          <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Term</Text>
          <FilterChips
            label="Term"
            value={termId}
            onChange={setTermId}
            options={terms.map(term => ({ value: term.id, label: term.is_current ? `${term.label} (current)` : term.label }))}
          />
        </View>
      ) : null}
      {addingTerm ? null : <ActionButton label="Add a term" variant="ghost" size="sm" flush onPress={() => setAddingTerm(true)} />}
      <Disclosure open={addingTerm} gap={Spacing.three}>
        <TermForm
          onSaved={async term => { await onTermsChanged(); setTermId(term.id); setAddingTerm(false); }}
          onCancel={terms.length ? () => setAddingTerm(false) : undefined}
        />
      </Disclosure>

      <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Required columns</Text>
        <Text style={[panelStyles.body, { color: colors.text }]}>
          student_number, first_name, last_name, institutional_email, program_code, year_level, enrollment_status
        </Text>
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Optional columns</Text>
        <Text style={[panelStyles.body, { color: colors.text }]}>
          middle_name, block_code, academic_year, semester (when present they must match the term)
        </Text>
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
          Enrollment status is one of enrolled, not enrolled, leave of absence, withdrawn, transferred out or graduated.
          Grades, addresses and other personal details are not needed and should not be included.
        </Text>
      </View>

      {error ? <Notice tone="error" message={error} /> : null}
      <View style={panelStyles.actionRow}>
        <ActionButton label="Choose CSV file" icon={{ ios: 'doc.badge.arrow.up', android: 'upload_file', web: 'upload_file' }}
          onPress={chooseFile} loading={uploading} disabled={!termId || addingTerm} />
        <ActionButton label="Download template" variant="secondary" onPress={() => { void downloadTemplate().catch(cause => setError(describeError(cause, 'The template could not be downloaded.'))); }} />
        <ActionButton label="Cancel" variant="ghost" onPress={onCancel} disabled={uploading} />
      </View>
    </SurfaceCard>
  );
}

function TermForm({ onSaved, onCancel }: { onSaved: (term: AcademicTerm) => Promise<void>; onCancel?: () => void }) {
  const { colors } = useAppTheme();
  const thisYear = new Date().getFullYear();
  const [academicYear, setAcademicYear] = useState(`${thisYear}-${thisYear + 1}`);
  const [semester, setSemester] = useState<'1' | '2' | '3'>('1');
  const [makeCurrent, setMakeCurrent] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const match = /^(\d{4})-(\d{4})$/.exec(academicYear.trim());
    if (!match || Number(match[2]) !== Number(match[1]) + 1) {
      setError('Enter the academic year as YYYY-YYYY, for example 2026-2027.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const term = await saveTerm({ academicYear: academicYear.trim(), semester: Number(semester) as 1 | 2 | 3, makeCurrent });
      await onSaved(term);
    } catch (cause) {
      setError(describeError(cause, 'The term could not be saved. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.box, styles.termForm, { backgroundColor: colors.surfaceMuted }]}>
      <TextField label="Academic year" value={academicYear} onChangeText={setAcademicYear} placeholder="2026-2027" autoCapitalize="none" editable={!saving} />
      <View style={styles.field}>
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Semester</Text>
        <FilterChips label="Semester" value={semester} onChange={setSemester}
          options={([1, 2, 3] as const).map(value => ({ value: String(value) as '1' | '2' | '3', label: SEMESTER_LABEL[value] }))} />
      </View>
      <CheckField label="Make this the current term" checked={makeCurrent} onChange={setMakeCurrent} disabled={saving} />
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={panelStyles.actionRow}>
        <ActionButton label="Save term" size="sm" onPress={save} loading={saving} />
        {onCancel ? <ActionButton label="Cancel" variant="ghost" size="sm" onPress={onCancel} disabled={saving} /> : null}
      </View>
    </View>
  );
}

/**
 * Step 3: what the roster would change, row by row with reasons, then confirm.
 * Also used to look back at an earlier import.
 */
export function RosterReview({ batchId, canManage, notice, onDone }: {
  batchId: string;
  canManage: boolean;
  notice?: string | null;
  onDone: (message?: string) => void;
}) {
  const { colors } = useAppTheme();
  const [batch, setBatch] = useState<(RosterImport & { rows: Page<ImportRow> }) | null>(null);
  const [filter, setFilter] = useState<RowClassification | 'all'>('all');
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState<'confirm' | 'cancel' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteNote, setInviteNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await fetchImport(batchId, { classification: filter === 'all' ? undefined : filter, limit: ROW_PAGE, offset });
      if (request !== latest.current) return;
      setBatch(data);
      setError(null);
    } catch (cause) {
      if (request === latest.current) setError(describeError(cause, 'The import could not be loaded.'));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [batchId, filter, offset]);

  useEffect(() => { void load(); }, [load]);

  async function decide(decision: 'confirm' | 'cancel') {
    setDeciding(decision);
    setError(null);
    try {
      const result = await decideImport(batchId, decision);
      if (decision === 'cancel') { onDone('Import cancelled. Nothing was changed.'); return; }
      const applied = result.summary.applied ?? 0;
      onDone(`Roster confirmed. ${applied} ${applied === 1 ? 'row was' : 'rows were'} applied to the registry.`);
    } catch (cause) {
      setError(describeError(cause, decision === 'confirm' ? 'The roster could not be confirmed.' : 'The import could not be cancelled.'));
      setConfirming(false);
      await load();
    } finally {
      setDeciding(null);
    }
  }

  async function inviteRoster() {
    setInviting(true);
    setError(null);
    try {
      const result = await queueInvitations({ batchId });
      setInviteNote(result.queued
        ? `${result.queued} ${result.queued === 1 ? 'invitation' : 'invitations'} queued. Send them from Invitations.${result.skipped ? ` ${result.skipped} skipped (already invited, activated or not enrolled).` : ''}`
        : 'No invitations queued: everyone from this roster is already invited, activated or not enrolled this term.');
    } catch (cause) {
      setError(describeError(cause, 'Invitations could not be queued.'));
    } finally {
      setInviting(false);
    }
  }

  if (loading && !batch) return <PanelLoading label="Loading the import" />;
  if (!batch) return <Notice tone="error" message={error ?? 'The import could not be loaded.'} action={{ label: 'Back', onPress: () => onDone() }} />;

  const summary = batch.summary;
  const count = (key: RowClassification) => summary[key] ?? 0;
  const heldBack = CLASSIFICATION_ORDER.filter(key => !CLASSIFICATION[key].applies).reduce((sum, key) => sum + count(key), 0);
  const willChange = count('new') + count('update');
  const previewed = batch.status === 'previewed';

  return (
    <View style={styles.review}>
      <SurfaceCard style={panelStyles.card}>
        <View style={panelStyles.cardTop}>
          <View style={panelStyles.cardTitleGroup}>
            <Text {...heading(2)} style={[panelStyles.title, { color: colors.navy }]}>{batch.file_name}</Text>
            <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
              {batch.term.label}, uploaded {formatDateTime(batch.uploaded_at)}{batch.uploaded_by ? ` by ${batch.uploaded_by}` : ''}
            </Text>
          </View>
          <StatusBadge
            label={previewed ? 'Not confirmed yet' : batch.status === 'confirmed' ? 'Confirmed' : 'Cancelled'}
            tone={previewed ? 'warning' : batch.status === 'confirmed' ? 'success' : 'muted'}
          />
        </View>
        {notice ? <Notice tone="info" message={notice} /> : null}
        {summary.linkable_accounts ? (
          <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
            {summary.linkable_accounts} of these students already have a CAS Assist account; it will be linked to their registry record.
          </Text>
        ) : null}
        {batch.status === 'confirmed' && summary.applied !== undefined ? (
          <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
            {summary.applied} rows were applied{batch.decided_by ? ` by ${batch.decided_by}` : ''} on {formatDateTime(batch.decided_at)}.
          </Text>
        ) : null}
        {error ? <Notice tone="error" message={error} /> : null}
        {inviteNote ? <Notice tone="success" message={inviteNote} /> : null}

        {previewed && canManage ? (
          confirming ? (
            <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={[panelStyles.body, { color: colors.text }]}>
                Add {count('new')} new {count('new') === 1 ? 'student' : 'students'} and update {count('update')}? Rows are checked again
                as you confirm, so the final numbers can differ if the registry changed since this preview.
                {heldBack ? ` ${heldBack} held-back ${heldBack === 1 ? 'row is' : 'rows are'} not applied.` : ''}
              </Text>
              <View style={panelStyles.actionRow}>
                <ActionButton label="Confirm roster" onPress={() => decide('confirm')} loading={deciding === 'confirm'} />
                <ActionButton label="Go back" variant="ghost" onPress={() => setConfirming(false)} disabled={deciding !== null} />
              </View>
            </View>
          ) : (
            <View style={panelStyles.actionRow}>
              <ActionButton label={willChange ? 'Confirm roster' : 'Nothing to apply'} onPress={() => setConfirming(true)} disabled={!willChange || deciding !== null} />
              <ActionButton label="Cancel import" variant="secondary" onPress={() => decide('cancel')} loading={deciding === 'cancel'} disabled={deciding !== null} />
              {heldBack ? <ActionButton label="Download held-back rows" variant="ghost" onPress={() => { void downloadIssues(batch.id).catch(cause => setError(describeError(cause, 'The report could not be downloaded.'))); }} /> : null}
            </View>
          )
        ) : (
          <View style={panelStyles.actionRow}>
            {batch.status === 'confirmed' && canManage && !inviteNote ? (
              <ActionButton label="Invite students from this roster" onPress={() => { void inviteRoster(); }} loading={inviting} />
            ) : null}
            {heldBack ? <ActionButton label="Download held-back rows" variant="secondary" onPress={() => { void downloadIssues(batch.id).catch(cause => setError(describeError(cause, 'The report could not be downloaded.'))); }} /> : null}
            <ActionButton label="Back" variant="ghost" onPress={() => onDone()} />
          </View>
        )}
      </SurfaceCard>

      <StatStrip
        items={[
          { label: 'New students', value: count('new'), onPress: () => { setFilter('new'); setOffset(0); } },
          { label: 'Updates', value: count('update'), onPress: () => { setFilter('update'); setOffset(0); } },
          { label: 'No change', value: count('matched'), onPress: () => { setFilter('matched'); setOffset(0); } },
          { label: 'Held back', value: heldBack, detail: heldBack ? 'Not applied' : undefined },
        ]}
      />

      <FilterChips
        label="Show"
        value={filter}
        onChange={value => { setFilter(value); setOffset(0); }}
        options={[
          { value: 'all' as const, label: 'All rows', count: summary.total },
          ...CLASSIFICATION_ORDER.filter(key => count(key) > 0).map(key => ({ value: key, label: CLASSIFICATION[key].label, count: count(key) })),
        ]}
      />
      {filter !== 'all' ? <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{CLASSIFICATION[filter].help}</Text> : null}
      {batch.rows.items.length ? (
        <ListCard>
          {batch.rows.items.map(row => <RosterRow key={row.row_number} row={row} />)}
        </ListCard>
      ) : null}
      <Pager offset={offset} limit={ROW_PAGE} total={batch.rows.total} onChange={setOffset} noun="row" />
    </View>
  );
}

function RosterRow({ row }: { row: ImportRow }) {
  const { colors } = useAppTheme();
  const meta = CLASSIFICATION[row.classification];
  const name = fullName(row) || 'Name missing';
  return (
    <View style={panelStyles.row}>
      <View style={panelStyles.cardTop}>
        <View style={panelStyles.cardTitleGroup}>
          <Text style={[panelStyles.name, { color: colors.navy }]}>{name}</Text>
          <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
            Line {row.row_number}, {[row.student_number || 'no student number', row.institutional_email || 'no email'].join(', ')}
          </Text>
          <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
            {[row.program_code, row.year_level && `year ${row.year_level}`, row.block_code && `block ${row.block_code}`,
              (ENROLLMENT_STATUS_LABEL[row.enrollment_status] ?? row.enrollment_status).toLowerCase()].filter(Boolean).join(', ')}
          </Text>
        </View>
        <View style={panelStyles.badges}>
          <StatusBadge label={meta.label} tone={meta.tone} />
          {row.has_account ? <StatusBadge label="Has an account" tone="navy" /> : null}
        </View>
      </View>
      {row.issues.length ? (
        <View style={styles.issues}>
          {row.issues.map(issue => (
            <Text key={issue} style={[panelStyles.body, { color: meta.tone === 'error' ? colors.error : colors.text }]}>• {issue}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  upload: { gap: Spacing.three, padding: Spacing.four, maxWidth: 880 },
  intro: { gap: 4 },
  field: { gap: 6 },
  box: { gap: 6, borderRadius: Radius.tile, padding: Spacing.three },
  termForm: { gap: 12 },
  review: { gap: Spacing.three },
  issues: { gap: 2 },
});
