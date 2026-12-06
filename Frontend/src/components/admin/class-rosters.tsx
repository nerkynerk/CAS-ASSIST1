import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  ActionButton, EmptyState, FilterChips, ListCard, Notice, SectionHeader, StatStrip, StatusBadge, SurfaceCard, TextField, heading,
} from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { pickFile } from '@/lib/file-picker';
import {
  applyClassRoster,
  CLASS_ROW_STATUS,
  downloadClassTemplate,
  fetchClassRosters,
  previewClassRoster,
  removeTermClass,
  type AcademicTerm,
  type ClassRosterClass,
  type ClassRosterOverview,
  type ClassRosterProblem,
  type ClassRosterResult,
  type TermClass,
} from '@/lib/registry';
import { formatDateTime } from '@/lib/tickets';

import { PanelLoading, panelStyles } from './panel';

const CSV_TYPES = ['.csv', 'text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'] as const;
const MAX_FILE_BYTES = 900_000;

type Preview = { result: ClassRosterResult; csv: string; ignoredColumns: string[] };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Class rosters (gap G-01): who teaches which class, and which students are in it, for one term.
 * A faculty member's room change reaches exactly the students listed here. Admin1 imports the
 * file; Admin2 can see the term's totals and recent imports.
 */
export function ClassRostersView({ canManage, terms, refreshKey }: { canManage: boolean; terms: AcademicTerm[]; refreshKey: number }) {
  const { colors } = useAppTheme();
  const [termId, setTermId] = useState(() => terms.find(term => term.is_current)?.id ?? terms[0]?.id ?? '');
  const [overview, setOverview] = useState<ClassRosterOverview | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'apply' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!termId) return;
    const request = ++latest.current;
    try {
      const data = await fetchClassRosters(termId);
      if (request === latest.current) { setOverview(data); setError(null); }
    } catch (cause) {
      if (request === latest.current) setError(describeError(cause, 'Class rosters could not be loaded.'));
    }
  }, [termId]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  if (!terms.length) {
    return <EmptyState title="No terms yet" message="Add a term while importing the registrar's roster, then import class rosters for it."
      icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} />;
  }

  function changeTerm(next: string) {
    setTermId(next);
    setOverview(null);
    setPreview(null);
    setConfirming(false);
    setMessage(null);
  }

  async function chooseFile() {
    setError(null);
    setMessage(null);
    const file = await pickFile(CSV_TYPES);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { setError('Choose a .csv file. In Excel or Google Sheets, use Save as or Download as CSV.'); return; }
    if (file.size > MAX_FILE_BYTES) { setError('The file is too large. Split it into files of at most 5,000 rows.'); return; }
    setBusy('preview');
    try {
      const { result, csv, ignoredColumns } = await previewClassRoster(termId, file);
      setPreview({ result, csv, ignoredColumns });
      setConfirming(false);
    } catch (cause) {
      setError(describeError(cause, 'The class roster could not be checked. Try again.'));
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!preview) return;
    setBusy('apply');
    setError(null);
    try {
      const { result } = await applyClassRoster({
        termId, fileName: preview.result.fileName, csv: preview.csv, sha256: preview.result.sha256,
      });
      setPreview(null);
      setConfirming(false);
      setMessage(`Class roster applied: ${plural(result.classes.length, 'class', 'classes')}, ${plural(result.enrolled, 'student', 'students')} enrolled`
        + `${result.dropped ? `, ${plural(result.dropped, 'enrollment', 'enrollments')} ended` : ''}`
        + `${result.skipped ? `, ${plural(result.skipped, 'row', 'rows')} skipped` : ''}.`);
      await load();
    } catch (cause) {
      setError(describeError(cause, 'The class roster could not be applied.'));
      setConfirming(false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.stack}>
      <View style={styles.field}>
        <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Term</Text>
        <FilterChips label="Term" value={termId} onChange={changeTerm}
          options={terms.map(term => ({ value: term.id, label: term.is_current ? `${term.label} (current)` : term.label }))} />
      </View>

      {message ? <Notice tone="success" message={message} /> : null}
      {error ? <Notice tone="error" message={error} action={overview ? undefined : { label: 'Retry', onPress: () => { void load(); } }} /> : null}
      {!overview && !error ? <PanelLoading label="Loading class rosters" /> : null}

      {overview ? (
        <StatStrip items={[
          { label: 'Classes', value: overview.classes },
          { label: 'Faculty teaching', value: overview.faculty },
          { label: 'Class enrollments', value: overview.enrollments },
        ]} />
      ) : null}

      {preview ? (
        <ClassRosterPreview preview={preview} confirming={confirming} busy={busy}
          onConfirm={() => setConfirming(true)} onBack={() => setConfirming(false)} onApply={() => { void apply(); }}
          onChooseAgain={() => { void chooseFile(); }} onCancel={() => { setPreview(null); setConfirming(false); }} />
      ) : canManage ? (
        <SurfaceCard style={styles.card}>
          <View style={styles.intro}>
            <Text {...heading(2)} style={[panelStyles.title, { color: colors.navy }]}>Import class rosters</Text>
            <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
              One row per student per class. Faculty must have a verified CAS Assist account, rooms must be in the Rooms list,
              and students must be enrolled this term in the Student Registry. You will see every class and problem before anything is saved.
            </Text>
          </View>
          <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
            <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Required columns</Text>
            <Text style={[panelStyles.body, { color: colors.text }]}>
              subject_code, subject_title, section_code, faculty_email, days, start_time, end_time, student_number
            </Text>
            <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Optional columns</Text>
            <Text style={[panelStyles.body, { color: colors.text }]}>block_code, room</Text>
            <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
              Write days like MWF, TTh or Monday, and times like 09:00 or 1:30 PM. Importing a class again replaces its list:
              students the new file no longer lists leave that class. Classes not in the file are left alone; to take one off,
              use Remove under Classes in this term.
            </Text>
          </View>
          <View style={panelStyles.actionRow}>
            <ActionButton label="Choose CSV file" icon={{ ios: 'doc.badge.arrow.up', android: 'upload_file', web: 'upload_file' }}
              onPress={() => { void chooseFile(); }} loading={busy === 'preview'} disabled={!termId} />
            <ActionButton label="Download template" variant="secondary"
              onPress={() => { void downloadClassTemplate().catch(cause => setError(describeError(cause, 'The template could not be downloaded.'))); }} />
          </View>
        </SurfaceCard>
      ) : (
        <Notice tone="info" message="Only the primary administrator can import class rosters." />
      )}

      {overview?.class_list && !preview ? (
        <TermClasses classes={overview.class_list} hasImports={overview.imports.length > 0} canManage={canManage}
          scheduleNote={scheduleNote(terms.find(term => term.is_current), termId)}
          onRemoved={() => { setError(null); setMessage(null); void load(); }} />
      ) : null}

      {overview && !preview ? <ImportHistory imports={overview.imports} /> : null}
    </View>
  );
}

/** Schedules show only the current term's classes, or every class while no term is current. */
function scheduleNote(current: AcademicTerm | undefined, termId: string) {
  if (!current) return 'On faculty and student schedules, because no term is marked current.';
  if (current.id === termId) return 'On faculty and student schedules now.';
  return `Not on anyone's schedule: only ${current.label} classes appear there. They stay here as a record.`;
}

function TermClasses({ classes, hasImports, canManage, scheduleNote: note, onRemoved }: {
  classes: TermClass[];
  hasImports: boolean;
  canManage: boolean;
  scheduleNote: string;
  onRemoved: () => void;
}) {
  const { colors } = useAppTheme();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Shown beside the list, where the administrator is looking, rather than at the top of the tab.
  const [done, setDone] = useState<string | null>(null);

  function startRemoving(id: string) {
    setRemovingId(id);
    setReason('');
    setError(null);
    setDone(null);
  }

  async function remove(item: TermClass) {
    setBusy(true);
    setError(null);
    try {
      const result = await removeTermClass(item.id, reason.trim());
      const name = `${item.subject_code} ${item.section_code}`;
      setRemovingId(null);
      setDone(result.removed
        ? `Removed ${name}. ${result.enrollments_ended ? `${plural(result.enrollments_ended, 'student', 'students')} left the class.` : 'No students were enrolled.'}`
        : `${name} was already removed.`);
      onRemoved();
    } catch (cause) {
      setError(describeError(cause, 'The class could not be removed.'));
    } finally {
      setBusy(false);
    }
  }

  // Nothing to show for a term with no classes and no imports; the import history explains what to do.
  if (!classes.length && !hasImports && !done) return null;

  return (
    <View style={styles.stack}>
      <SectionHeader title="Classes in this term" description={note} />
      {done ? <Notice tone="success" message={done} /> : null}
      {classes.length ? (
        <ListCard>
          {classes.map(item => (
            <View key={item.id} style={panelStyles.row}>
              <View style={panelStyles.cardTop}>
                <View style={panelStyles.cardTitleGroup}>
                  <Text style={[panelStyles.name, { color: colors.navy }]}>{item.subject_code} {item.section_code}: {item.subject_title}</Text>
                  <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                    {[item.faculty_name, item.days && item.starts_at && item.ends_at ? `${item.days} ${item.starts_at} to ${item.ends_at}` : null,
                      item.room ?? 'no room listed'].filter(Boolean).join(', ')}
                  </Text>
                </View>
                <View style={panelStyles.badges}>
                  <StatusBadge label={plural(item.students, 'student', 'students')} tone="navy" />
                  {canManage && removingId !== item.id ? (
                    <ActionButton label="Remove" variant="danger" size="sm" accessibilityLabel={`Remove ${item.subject_code} ${item.section_code}`}
                      onPress={() => startRemoving(item.id)} disabled={busy} />
                  ) : null}
                </View>
              </View>
              <Disclosure open={removingId === item.id} gap={10}>
                <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
                  <Text style={[panelStyles.body, { color: colors.text }]}>
                    Remove {item.subject_code} {item.section_code}? {item.students
                      ? `Its ${plural(item.students, 'student leaves', 'students leave')} the class, and it leaves ${item.students === 1 ? 'their schedule' : 'their schedules'} and the faculty member's.`
                      : 'It leaves the faculty member\'s schedule.'}
                    {' '}Students are not notified. Nothing is deleted: import the class again to bring it back.
                  </Text>
                  {error ? <Notice tone="error" message={error} /> : null}
                  <TextField label="Reason for the audit log" value={reason} onChangeText={setReason} editable={!busy}
                    placeholder="Class cancelled by the dean's office" />
                  <View style={panelStyles.actionRow}>
                    <ActionButton label="Remove class" variant="danger" onPress={() => { void remove(item); }}
                      loading={busy} disabled={reason.trim().length < 5} />
                    <ActionButton label="Go back" variant="ghost" onPress={() => setRemovingId(null)} disabled={busy} />
                  </View>
                </View>
              </Disclosure>
            </View>
          ))}
        </ListCard>
      ) : (
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>No classes are saved for this term.</Text>
      )}
      {classes.length === 500 ? (
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>The first 500 classes are shown.</Text>
      ) : null}
    </View>
  );
}

function ClassRosterPreview({ preview, confirming, busy, onConfirm, onBack, onApply, onChooseAgain, onCancel }: {
  preview: Preview;
  confirming: boolean;
  busy: 'preview' | 'apply' | null;
  onConfirm: () => void;
  onBack: () => void;
  onApply: () => void;
  onChooseAgain: () => void;
  onCancel: () => void;
}) {
  const { colors } = useAppTheme();
  const { result, ignoredColumns } = preview;
  const newClasses = result.classes.filter(item => !item.existing).length;
  const canApply = result.blocking === 0 && result.classes.length > 0;

  return (
    <>
      <SurfaceCard style={styles.card}>
        <View style={panelStyles.cardTop}>
          <View style={panelStyles.cardTitleGroup}>
            <Text {...heading(2)} style={[panelStyles.title, { color: colors.navy }]}>{result.fileName}</Text>
            <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{result.term.label}, {plural(result.rows, 'row', 'rows')}</Text>
          </View>
          <StatusBadge label="Not applied yet" tone="warning" />
        </View>
        {ignoredColumns.length ? <Notice tone="info" message={`Ignored columns: ${ignoredColumns.join(', ')}.`} /> : null}
        {result.blocking ? (
          <Notice tone="error" message={`${plural(result.blocking, 'row needs', 'rows need')} fixing before this file can be applied. Correct the file and choose it again; nothing was saved.`} />
        ) : null}

        {confirming ? (
          <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
            <Text style={[panelStyles.body, { color: colors.text }]}>
              Save {plural(result.classes.length, 'class', 'classes')} ({newClasses} new) and enroll {plural(result.ready, 'student row', 'student rows')}?
              {' '}Students these classes no longer list will leave them. Rows are checked again as you apply.
            </Text>
            <View style={panelStyles.actionRow}>
              <ActionButton label="Apply class roster" onPress={onApply} loading={busy === 'apply'} />
              <ActionButton label="Go back" variant="ghost" onPress={onBack} disabled={busy !== null} />
            </View>
          </View>
        ) : (
          <View style={panelStyles.actionRow}>
            <ActionButton label={canApply ? 'Apply class roster' : 'Cannot apply yet'} onPress={onConfirm} disabled={!canApply || busy !== null} />
            <ActionButton label="Choose a different file" variant="secondary" onPress={onChooseAgain} loading={busy === 'preview'} disabled={busy === 'apply'} />
            <ActionButton label="Cancel" variant="ghost" onPress={onCancel} disabled={busy !== null} />
          </View>
        )}
      </SurfaceCard>

      <StatStrip items={[
        { label: 'Classes', value: result.classes.length, detail: newClasses ? `${newClasses} new` : undefined },
        { label: 'Students ready', value: result.ready },
        { label: 'Skipped rows', value: result.skipped, detail: result.skipped ? 'Not enrolled' : undefined },
        { label: 'Rows to fix', value: result.blocking },
      ]} />

      {result.classes.length ? (
        <ListCard>
          {result.classes.map(item => <ClassRow key={`${item.subject_code}|${item.section_code}`} item={item} />)}
        </ListCard>
      ) : null}
      {result.problems.length ? (
        <>
          <Text {...heading(3)} style={[panelStyles.filterLabel, { color: colors.navy }]}>Rows that were not accepted</Text>
          <ListCard>
            {result.problems.map(problem => <ProblemRow key={problem.row_number} problem={problem} />)}
          </ListCard>
          {result.problems.length === 300 ? (
            <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>The first 300 problems are shown.</Text>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function ClassRow({ item }: { item: ClassRosterClass }) {
  const { colors } = useAppTheme();
  return (
    <View style={panelStyles.row}>
      <View style={panelStyles.cardTop}>
        <View style={panelStyles.cardTitleGroup}>
          <Text style={[panelStyles.name, { color: colors.navy }]}>{item.subject_code} {item.section_code}: {item.subject_title}</Text>
          <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
            {[item.faculty_name, `${item.days} ${item.starts_at} to ${item.ends_at}`, item.room ?? 'no room listed'].filter(Boolean).join(', ')}
          </Text>
        </View>
        <View style={panelStyles.badges}>
          <StatusBadge label={plural(item.students, 'student', 'students')} tone="navy" />
          <StatusBadge label={item.existing ? 'Existing class' : 'New class'} tone={item.existing ? 'muted' : 'success'} />
        </View>
      </View>
    </View>
  );
}

function ProblemRow({ problem }: { problem: ClassRosterProblem }) {
  const { colors } = useAppTheme();
  const status = CLASS_ROW_STATUS[problem.status];
  return (
    <View style={panelStyles.row}>
      <View style={panelStyles.cardTop}>
        <View style={panelStyles.cardTitleGroup}>
          <Text style={[panelStyles.name, { color: colors.navy }]}>
            Line {problem.row_number}: {[problem.subject_code, problem.section_code].filter(Boolean).join(' ') || 'class missing'}
          </Text>
          <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>Student {problem.student_number || 'number missing'}</Text>
        </View>
        <StatusBadge label={status.label} tone={status.tone} />
      </View>
      <Text style={[panelStyles.body, { color: status.blocks ? colors.error : colors.text }]}>{problem.message}</Text>
    </View>
  );
}

function ImportHistory({ imports }: { imports: ClassRosterOverview['imports'] }) {
  const { colors } = useAppTheme();
  if (!imports.length) {
    return <EmptyState title="No class rosters imported for this term" message="Room changes reach students only after their classes are imported."
      icon={{ ios: 'tray', android: 'inbox', web: 'inbox' }} />;
  }
  return (
    <View style={styles.stack}>
      <SectionHeader title="Recent imports" description="The last ten class roster files applied for this term." />
      <ListCard>
        {imports.map(item => (
          <View key={item.id} style={panelStyles.row}>
            <Text style={[panelStyles.name, { color: colors.navy }]}>{item.file_name}</Text>
            <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
              {formatDateTime(item.imported_at)}{item.imported_by ? ` by ${item.imported_by}` : ''}
            </Text>
            <Text style={[panelStyles.body, { color: colors.text }]}>
              {plural(item.classes, 'class', 'classes')}, {plural(item.enrolled, 'student', 'students')} enrolled
              {item.dropped ? `, ${plural(item.dropped, 'enrollment', 'enrollments')} ended` : ''}
              {item.skipped ? `, ${plural(item.skipped, 'row', 'rows')} skipped` : ''}.
            </Text>
          </View>
        ))}
      </ListCard>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  field: { gap: 6 },
  card: { gap: Spacing.three, padding: Spacing.four, maxWidth: 880 },
  intro: { gap: 4 },
  box: { gap: 6, borderRadius: Radius.tile, padding: Spacing.three },
});
