import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import {
  AcademicIcon, ActionButton, EmptyState, FilterChips, ListCard, Notice, SearchField, StatStrip, StatusBadge, heading, rowFeedback,
} from '@/components/ui/academic-ui';
import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { apiConfigured } from '@/lib/api';
import { describeError } from '@/lib/errors';
import {
  ENROLLMENT_STATUS_LABEL,
  fetchImports,
  fetchRegistryOverview,
  fullName,
  queueInvitations,
  searchRegistry,
  type Page,
  type RegistryOverview,
  type RegistryStudent,
  type RosterImport,
} from '@/lib/registry';
import { formatDateTime } from '@/lib/tickets';

import { ClassRostersView } from './class-rosters';
import { Pager, PanelLoading, PanelScroll, panelStyles } from './panel';
import { RosterReview, RosterUpload } from './registry-import';
import { StudentInvite } from './registry-invite';
import { CorrectionsView, SemesterView } from './registry-lifecycle';
import { ApprovalsView, InvitationsView } from './registry-onboarding';

type PanelView = { kind: 'home' } | { kind: 'upload' } | { kind: 'invite' } | { kind: 'review'; batchId: string; notice: string | null };
type Section = 'imports' | 'classes' | 'invitations' | 'approvals' | 'corrections' | 'semester' | 'students';

const PAGE_SIZE = 25;

/**
 * Student Registry (specification section 9). The registrar's roster decides
 * who is a CAS student. Admin1 imports rosters; Admin2 can look but not change.
 */
export function RegistryPanel() {
  const { colors } = useAppTheme();
  const [overview, setOverview] = useState<RegistryOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [view, setView] = useState<PanelView>({ kind: 'home' });
  const [section, setSection] = useState<Section>('imports');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await fetchRegistryOverview());
      setError(null);
    } catch (cause) {
      setError(describeError(cause, 'The Student Registry could not be loaded.'));
    }
  }, []);

  useEffect(() => { void loadOverview(); }, [loadOverview]);

  const refresh = useCallback(async () => {
    setRefreshKey(key => key + 1);
    await loadOverview();
  }, [loadOverview]);

  if (!apiConfigured) {
    return <PanelScroll onRefresh={async () => undefined}><Notice tone="warning" message="The Student Registry needs the CAS Assist API, which is not set up for this build." /></PanelScroll>;
  }

  const canManage = overview?.can_manage === true;
  const finish = (text?: string) => {
    setView({ kind: 'home' });
    setMessage(text ?? null);
    void refresh();
  };

  return (
    <PanelScroll onRefresh={refresh}>
      {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void loadOverview(); } }} /> : null}
      {message ? <Notice tone="success" message={message} /> : null}
      {!overview && !error ? <PanelLoading label="Loading the Student Registry" /> : null}

      {overview && view.kind === 'upload' ? (
        <RosterUpload
          terms={overview.terms}
          onTermsChanged={loadOverview}
          onCancel={() => setView({ kind: 'home' })}
          onPreviewed={(batch, notice) => { setMessage(null); setView({ kind: 'review', batchId: batch.id, notice }); }}
        />
      ) : null}
      {overview && view.kind === 'invite' ? (
        <StudentInvite
          deliveryConfigured={overview.invitation_delivery.configured}
          onClose={changed => { setView({ kind: 'home' }); if (changed) void refresh(); }}
          onOpenApprovals={() => { setSection('approvals'); setView({ kind: 'home' }); void refresh(); }}
        />
      ) : null}
      {overview && view.kind === 'review' ? (
        <RosterReview batchId={view.batchId} canManage={canManage} notice={view.notice} onDone={finish} />
      ) : null}

      {overview && view.kind === 'home' ? (
        <>
          <View style={styles.lead}>
            <Text style={[panelStyles.body, styles.leadText, { color: colors.textSecondary }]}>
              {overview.current_term
                ? `Current term: ${overview.current_term.label}. Students come from the registrar's roster, not from sign-ups.`
                : 'No current term yet. Add one while importing the first roster.'}
              {canManage ? '' : ' Only the primary administrator can import rosters, invite students or change terms.'}
            </Text>
            {canManage ? (
              <View style={styles.leadActions}>
                <ActionButton label="Invite student" variant="secondary" icon={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }} onPress={() => { setMessage(null); setView({ kind: 'invite' }); }} />
                <ActionButton label="Import roster" icon={{ ios: 'doc.badge.arrow.up', android: 'upload_file', web: 'upload_file' }} onPress={() => { setMessage(null); setView({ kind: 'upload' }); }} />
              </View>
            ) : <StatusBadge label="View only" tone="muted" />}
          </View>
          <StatStrip
            items={[
              { label: 'Registered students', value: overview.students },
              { label: 'Enrolled this term', value: overview.enrolled_current_term },
              { label: 'With an account', value: overview.linked_accounts },
              { label: 'Imports waiting to confirm', value: overview.pending_imports },
            ]}
          />

          <FilterChips label="Show" value={section} onChange={setSection}
            options={[
              { value: 'imports', label: 'Roster imports' },
              { value: 'classes', label: 'Class rosters' },
              { value: 'invitations', label: 'Invitations' },
              { value: 'approvals', label: 'Approvals' },
              { value: 'corrections', label: 'Reported mistakes' },
              { value: 'semester', label: 'Term reconciliation' },
              { value: 'students', label: 'Find a student' },
            ]} />
          {section === 'imports'
            ? <ImportHistory refreshKey={refreshKey} onOpen={batch => setView({ kind: 'review', batchId: batch.id, notice: null })} />
            : null}
          {section === 'classes' ? <ClassRostersView canManage={canManage} terms={overview.terms} refreshKey={refreshKey} /> : null}
          {section === 'invitations' ? (
            <InvitationsView canManage={canManage} refreshKey={refreshKey}
              deliveryConfigured={overview.invitation_delivery.configured} dailyLimit={overview.invitation_delivery.daily_limit} />
          ) : null}
          {section === 'approvals' ? <ApprovalsView canManage={canManage} refreshKey={refreshKey} /> : null}
          {section === 'corrections' ? <CorrectionsView canManage={canManage} refreshKey={refreshKey} /> : null}
          {section === 'semester' ? (
            <SemesterView canManage={canManage} terms={overview.terms} refreshKey={refreshKey} onChanged={() => { void loadOverview(); }} />
          ) : null}
          {section === 'students' ? <StudentLookup refreshKey={refreshKey} canManage={canManage} /> : null}
        </>
      ) : null}
    </PanelScroll>
  );
}

const IMPORT_STATUS: Record<RosterImport['status'], { label: string; tone: 'warning' | 'success' | 'muted' }> = {
  previewed: { label: 'Not confirmed yet', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};

function ImportHistory({ refreshKey, onOpen }: { refreshKey: number; onOpen: (batch: RosterImport) => void }) {
  const { colors } = useAppTheme();
  const [page, setPage] = useState<Page<RosterImport> | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchImports(PAGE_SIZE, offset)
      .then(data => { if (active) { setPage(data); setError(null); } })
      .catch(cause => { if (active) setError(describeError(cause, 'Roster imports could not be loaded.')); });
    return () => { active = false; };
  }, [offset, refreshKey]);

  if (error && !page) return <Notice tone="error" message={error} />;
  if (!page) return <PanelLoading label="Loading roster imports" />;
  if (!page.items.length) {
    return <EmptyState title="No rosters imported yet" message="Import the registrar's roster to start the registry." icon={{ ios: 'tray', android: 'inbox', web: 'inbox' }} />;
  }
  return (
    <>
      <ListCard>
        {page.items.map(batch => {
          const status = IMPORT_STATUS[batch.status];
          const summary = batch.summary;
          return (
            <Pressable
              key={batch.id}
              accessibilityRole="button"
              onPress={() => onOpen(batch)}
              style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.importRow, rowFeedback(colors, state)]}>
              <View style={styles.importCopy}>
                <View style={panelStyles.cardTop}>
                  <Text {...heading(2)} style={[panelStyles.name, { color: colors.navy }]}>{batch.source === 'manual' ? `${batch.file_name} (added by Admin1)` : batch.file_name}</Text>
                  <StatusBadge label={status.label} tone={status.tone} />
                </View>
                <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                  {batch.term.label}, {batch.row_count} rows, uploaded {formatDateTime(batch.uploaded_at)}
                </Text>
                <Text style={[panelStyles.body, { color: colors.text }]}>
                  {batch.status === 'confirmed'
                    ? `${summary.applied ?? 0} applied: ${summary.new ?? 0} new, ${summary.update ?? 0} updated, ${summary.matched ?? 0} unchanged.`
                    : `${summary.new ?? 0} new, ${summary.update ?? 0} updates, ${summary.matched ?? 0} unchanged.`}
                  {' '}{(summary.total ?? 0) - (summary.new ?? 0) - (summary.update ?? 0) - (summary.matched ?? 0)} held back.
                </Text>
              </View>
              <AcademicIcon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} color={colors.textTertiary} />
            </Pressable>
          );
        })}
      </ListCard>
      <Pager offset={offset} limit={PAGE_SIZE} total={page.total} onChange={setOffset} noun="import" />
    </>
  );
}

function StudentLookup({ refreshKey, canManage }: { refreshKey: number; canManage: boolean }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [paging, setPaging] = useState({ query: '', offset: 0 });
  const offset = paging.query === query ? paging.offset : 0;
  const [page, setPage] = useState<Page<RegistryStudent> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const request = ++latest.current;
    searchRegistry(query, PAGE_SIZE, offset)
      .then(data => { if (request === latest.current) { setPage(data); setError(null); } })
      .catch(cause => { if (request === latest.current) setError(describeError(cause, 'Students could not be loaded.')); });
  }, [query, offset, refreshKey]);

  return (
    <>
      <SearchField value={search} onChangeText={setSearch} placeholder="Name, student number or email" label="Find a registered student" />
      {error ? <Notice tone="error" message={error} /> : null}
      {!page && !error ? <PanelLoading label="Loading students" /> : null}
      {page && !page.items.length ? (
        <EmptyState title={query ? 'No matching students' : 'The registry is empty'}
          message={query ? 'Check the spelling or search by student number.' : 'Students appear here after a roster is confirmed.'}
          icon={{ ios: 'person.crop.circle.badge.questionmark', android: 'person_search', web: 'person_search' }} />
      ) : null}
      {page?.items.length ? (
        <ListCard>
          {page.items.map(student => <StudentRow key={student.id} student={student} canManage={canManage} />)}
        </ListCard>
      ) : null}
      {page ? <Pager offset={offset} limit={PAGE_SIZE} total={page.total} onChange={next => setPaging({ query, offset: next })} noun="student" /> : null}
    </>
  );
}

function accountBadge(account: RegistryStudent['account']): { label: string; tone: 'success' | 'warning' | 'muted' | 'error' } {
  if (!account) return { label: 'No account yet', tone: 'muted' };
  if (account.deleted) return { label: 'Account deleted', tone: 'muted' };
  if (account.state !== 'active') return { label: 'Account read-only', tone: 'muted' };
  if (account.verification_status === 'verified') return { label: 'Account active', tone: 'success' };
  if (account.verification_status === 'rejected') return { label: 'Account declined', tone: 'error' };
  return { label: 'Account waiting for approval', tone: 'warning' };
}

function StudentRow({ student, canManage }: { student: RegistryStudent; canManage: boolean }) {
  const { colors } = useAppTheme();
  const badge = accountBadge(student.account);
  const enrollment = student.enrollment;
  const [inviting, setInviting] = useState(false);
  const [note, setNote] = useState<{ tone: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const invitable = canManage && enrollment?.enrollment_status === 'enrolled'
    && (!student.account || (student.account.verification_status !== 'verified' && !student.account.deleted));

  async function invite() {
    setInviting(true);
    try {
      const result = await queueInvitations({ registryIds: [student.id] });
      setNote(result.queued
        ? { tone: 'success', message: 'Invitation queued. Send it from Invitations.' }
        : { tone: 'warning', message: 'Not queued: this student already has an invitation in progress or has activated.' });
    } catch (cause) {
      setNote({ tone: 'error', message: describeError(cause, 'The invitation could not be queued.') });
    } finally {
      setInviting(false);
    }
  }
  return (
    <View style={panelStyles.row}>
      <View style={panelStyles.cardTop}>
        <Text {...heading(2)} style={[panelStyles.name, { color: colors.navy }]}>{fullName(student)}</Text>
        <StatusBadge label={badge.label} tone={badge.tone} />
      </View>
      <View>
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{student.student_number}, {student.institutional_email}</Text>
        <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
          {enrollment
            ? [enrollment.program_code, `year ${enrollment.year_level}`, enrollment.block_code && `block ${enrollment.block_code}`,
              (ENROLLMENT_STATUS_LABEL[enrollment.enrollment_status] ?? enrollment.enrollment_status).toLowerCase()].filter(Boolean).join(', ')
            : 'Not on the current term roster'}
        </Text>
      </View>
      {note ? <Notice tone={note.tone} message={note.message} /> : null}
      {invitable ? <ActionButton label="Invite" accessibilityLabel={`Invite ${fullName(student)}`} variant="secondary" size="sm" onPress={() => { void invite(); }} loading={inviting} style={styles.start} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  leadActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  leadText: { flexGrow: 1, flexShrink: 1, flexBasis: 280 },
  importRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: 20, paddingVertical: 14 },
  importCopy: { flex: 1, minWidth: 0, gap: 4 },
  start: { alignSelf: 'flex-start' },
});
