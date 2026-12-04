import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, FilterChips, Notice, TextField, heading } from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { apiDelete, apiPost } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

import { AccountAccessPanel } from './account-access-panel';

export interface AccountListItem {
  id: string;
  display_name: string;
  email: string;
  student_number: string | null;
  role: 'student' | 'faculty' | 'staff' | 'super_admin';
  state: string;
  verification_status: string;
  account_status: 'pending' | 'active' | 'read_only' | 'revoked' | 'declined' | 'deleted';
  authority_level: 'primary' | 'delegated' | null;
  reported_program: string | null;
  reported_year: number | null;
  rejection_reason: string | null;
  created_at: string;
  deleted_at: string | null;
  membership: { program_code: string; year_level: number | null; block_code: string | null } | null;
}

type Program = { code: string; name: string };
type AssignableRole = 'student' | 'faculty' | 'staff';
type Mode = 'approve' | 'decline' | 'role' | 'delete' | 'access';

let programCache: Promise<Program[]> | null = null;
export function usePrograms() {
  const [programs, setPrograms] = useState<Program[]>([]);
  useEffect(() => {
    programCache ??= (async () => {
      const { data, error } = await supabase.from('cas_programs').select('code, name').eq('is_active', true).order('name');
      if (error) throw error;
      return (data as Program[] | null) ?? [];
    })();
    programCache.then(setPrograms, () => { programCache = null; });
  }, []);
  return programs;
}

/** Approve with a role and program, or change a role (Admin1 only, enforced by the API and database). */
function RoleForm({ account, mode, onDone, onCancel }: {
  account: AccountListItem;
  mode: 'approve' | 'role';
  onDone: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { colors } = useAppTheme();
  const programs = usePrograms();
  const [role, setRole] = useState<AssignableRole>(mode === 'role' && account.role !== 'super_admin' ? account.role : 'student');
  const [program, setProgram] = useState(account.membership?.program_code ?? account.reported_program ?? '');
  const [year, setYear] = useState(String(account.membership?.year_level ?? account.reported_year ?? ''));
  const [block, setBlock] = useState(account.membership?.block_code ?? '');
  const [reason, setReason] = useState(mode === 'approve' ? 'Verified as a CAS student against the enrollment list' : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (role === 'student' && (!program || !/^[1-8]$/.test(year))) { setError('Choose the student\'s CAS program and year level.'); return; }
    if (reason.trim().length < 5) { setError('Give a reason of at least 5 characters. It is kept in the audit log.'); return; }
    setSaving(true);
    try {
      await apiPost(`/api/admin/accounts/${account.id}/${mode}`, {
        role,
        ...(role === 'student' ? { programCode: program, yearLevel: Number(year), ...(block.trim() ? { blockCode: block.trim() } : {}) } : {}),
        reason: reason.trim(),
      });
      await onDone(mode === 'approve'
        ? `${account.display_name} can now use CAS Assist as ${role === 'student' ? 'a student' : role === 'faculty' ? 'faculty' : 'CAS staff'}. They were notified.`
        : `${account.display_name}'s role is now ${role}.`);
    } catch (cause) {
      setError(describeError(cause, 'The change was not saved. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.form, { backgroundColor: colors.surfaceMuted }]}>
      {account.reported_program || account.reported_year ? (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Reported at registration: {[account.reported_program, account.reported_year ? `year ${account.reported_year}` : null].filter(Boolean).join(', ')}. Check it against the CAS enrollment list.
        </Text>
      ) : null}
      <Text style={[styles.label, { color: colors.navy }]}>Role</Text>
      <FilterChips label="Role" value={role} onChange={setRole} options={[
        { value: 'student', label: 'Student' }, { value: 'faculty', label: 'Faculty' }, { value: 'staff', label: 'CAS staff' },
      ]} />
      {role === 'student' ? (
        <>
          <Text style={[styles.label, { color: colors.navy }]}>CAS program</Text>
          <FilterChips label="CAS program" value={program} onChange={setProgram} options={programs.map(item => ({ value: item.code, label: item.name }))} />
          <Text style={[styles.label, { color: colors.navy }]}>Year level</Text>
          <FilterChips label="Year level" value={year} onChange={setYear} options={['1', '2', '3', '4', '5'].map(value => ({ value, label: `Year ${value}` }))} />
          <TextField label="Block (optional)" value={block} onChangeText={setBlock} maxLength={20} placeholder="e.g. 2-A" />
        </>
      ) : (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          {role === 'staff' ? 'CAS staff can read and process every advising request.' : 'Faculty see their assigned classes and can post room changes for them.'}
        </Text>
      )}
      <TextField label="Reason (kept in the audit log)" value={reason} onChangeText={setReason} maxLength={500} multiline />
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.buttons}>
        <ActionButton label={mode === 'approve' ? 'Approve access' : 'Change role'} size="sm" onPress={submit} loading={saving} />
        <ActionButton label="Cancel" variant="ghost" size="sm" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}

function DeclineForm({ account, onDone, onCancel }: { account: AccountListItem; onDone: (message: string) => Promise<void>; onCancel: () => void }) {
  const { colors } = useAppTheme();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (reason.trim().length < 5) { setError('Write a reason of at least 5 characters.'); return; }
    setSaving(true);
    setError(null);
    try {
      await apiPost(`/api/admin/accounts/${account.id}/decline`, { reason: reason.trim() });
      await onDone(`${account.display_name}'s registration was declined. They will see your reason when they sign in.`);
    } catch (cause) {
      setError(describeError(cause, 'The registration was not declined. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.form, { backgroundColor: colors.surfaceMuted }]}>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>The applicant sees this reason, so write it for them.</Text>
      <TextField label="Reason shown to the applicant" value={reason} onChangeText={setReason} maxLength={500} multiline placeholder="e.g. Not found in the CAS enrollment list for this term. Visit the CAS office with your registration form." />
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.buttons}>
        <ActionButton label="Decline registration" variant="danger" size="sm" onPress={submit} loading={saving} />
        <ActionButton label="Cancel" variant="ghost" size="sm" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}

/**
 * Account deletion (super administrators). Personal details are erased and the
 * sign-in identity removed; advising records stay, de-identified, because the
 * office must keep them. The email must be typed exactly to confirm.
 */
function DeleteForm({ account, onDone, onCancel }: { account: AccountListItem; onDone: (message: string, tone?: 'success' | 'warning') => Promise<void>; onCancel: () => void }) {
  const { colors } = useAppTheme();
  const [reason, setReason] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = confirmEmail.trim().toLowerCase() === account.email.toLowerCase();

  async function submit() {
    if (reason.trim().length < 5) { setError('Give a reason of at least 5 characters. It is kept in the audit log.'); return; }
    if (!matches) { setError('Type the account email exactly to confirm.'); return; }
    setSaving(true);
    setError(null);
    try {
      const result = await apiDelete<{ identityRemoved: boolean }>(`/api/admin/accounts/${account.id}`, { reason: reason.trim(), confirmEmail: confirmEmail.trim() });
      await onDone(
        result.identityRemoved
          ? `${account.display_name}'s account was deleted. Their personal details were erased and they can no longer sign in.`
          : `${account.display_name}'s personal details were erased and all access is blocked, but the sign-in identity could not be removed. Open the deleted accounts list and delete it again to retry.`,
        result.identityRemoved ? 'success' : 'warning',
      );
    } catch (cause) {
      setError(describeError(cause, 'The account was not deleted. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.form, styles.danger, { borderColor: `${colors.error}55`, backgroundColor: colors.errorBg }]}>
      <Text {...heading(3)} style={[styles.dangerTitle, { color: colors.error }]}>Delete this account permanently</Text>
      <Text style={[styles.hint, { color: colors.text }]}>
        This erases {account.display_name}&apos;s name, email, student number and program, ends their CAS memberships and class enrollments,
        removes their notifications and push devices, and deletes their sign-in. Advising requests and audit history are kept without their identity,
        as the office must retain them. This cannot be undone.
      </Text>
      <TextField label="Reason (kept in the audit log)" value={reason} onChangeText={setReason} maxLength={500} multiline placeholder="e.g. Data deletion request received by the CAS office on December 1" />
      <TextField
        label={`Type ${account.email} to confirm`}
        value={confirmEmail}
        onChangeText={setConfirmEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        error={confirmEmail && !matches ? 'The email does not match yet.' : undefined}
      />
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.buttons}>
        <ActionButton label="Delete account" variant="danger" size="sm" onPress={submit} loading={saving} disabled={!matches} />
        <ActionButton label="Cancel" variant="ghost" size="sm" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}

/** What a super administrator can do with one account, given both people's authority. */
export function AccountActions({ account, viewerId, viewerIsPrimary, onChanged }: {
  account: AccountListItem;
  viewerId: string | undefined;
  viewerIsPrimary: boolean;
  /** Reloads the list; a message is shown when given (the access panel shows its own). */
  onChanged: (message?: string, tone?: 'success' | 'warning') => Promise<void>;
}) {
  // `mode` keeps its form while it closes; `open` says whether it is showing.
  const [mode, setMode] = useState<Mode>('approve');
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const primaryTarget = account.authority_level === 'primary';
  const adminTarget = account.role === 'super_admin';
  const status = account.account_status;

  if (account.id === viewerId) return null;

  const close = () => setOpen(false);
  const done = async (message: string, tone?: 'success' | 'warning') => {
    close();
    await onChanged(message, tone);
  };
  const show = (next: Mode) => {
    setMode(next);
    setOpen(true);
  };
  const actionProps = (item: Mode) => ({
    size: 'sm' as const,
    'aria-expanded': open && mode === item,
    onPress: () => (open && mode === item ? close() : show(item)),
  });

  async function retryIdentityRemoval() {
    setRetrying(true);
    setRetryError(null);
    try {
      // A deleted account needs no email confirmation; the API repeats the idempotent erase and the sign-in removal.
      const result = await apiDelete<{ identityRemoved: boolean }>(`/api/admin/accounts/${account.id}`, { reason: 'Retry removing the sign-in identity', confirmEmail: '' });
      await onChanged(
        result.identityRemoved ? 'The sign-in identity was removed.' : 'The sign-in identity still could not be removed. Try again later.',
        result.identityRemoved ? 'success' : 'warning',
      );
    } catch (cause) {
      setRetryError(describeError(cause, 'The retry did not complete. Try again.'));
    } finally {
      setRetrying(false);
    }
  }

  if (status === 'deleted') {
    if (!viewerIsPrimary) return null;
    return (
      <View style={styles.actions}>
        <ActionButton label="Remove sign-in again" variant="ghost" size="sm" onPress={retryIdentityRemoval} loading={retrying} style={styles.retry} />
        {retryError ? <Notice tone="error" message={retryError} /> : null}
      </View>
    );
  }

  // These mirror the Admin1/Admin2 rules; the API and database enforce them regardless.
  const canApprove = viewerIsPrimary && (status === 'pending' || status === 'declined');
  const canDecline = status === 'pending';
  const canChangeRole = viewerIsPrimary && status === 'active' && !adminTarget;
  // Permanent deletion is the primary administrator's alone (specification section 15.1).
  const canDelete = viewerIsPrimary && !primaryTarget;
  const canManageAccess = status !== 'pending' && status !== 'declined' && !primaryTarget && (viewerIsPrimary || !adminTarget);

  if (!canApprove && !canDecline && !canChangeRole && !canDelete && !canManageAccess) return null;

  return (
    <View style={styles.actions}>
      <View style={styles.buttons}>
        {canApprove ? <ActionButton label="Approve access" accessibilityLabel={`Approve access for ${account.display_name}`} {...actionProps('approve')} /> : null}
        {canDecline ? <ActionButton label="Decline" accessibilityLabel={`Decline ${account.display_name}`} variant="secondary" {...actionProps('decline')} /> : null}
        {canChangeRole ? <ActionButton label="Change role" accessibilityLabel={`Change role of ${account.display_name}`} variant="secondary" {...actionProps('role')} /> : null}
        {canManageAccess ? <ActionButton label="Manage access" accessibilityLabel={`Manage access for ${account.display_name}`} variant="secondary" {...actionProps('access')} /> : null}
        {canDelete ? <ActionButton label="Delete account" accessibilityLabel={`Delete account of ${account.display_name}`} variant="danger" {...actionProps('delete')} /> : null}
      </View>
      <Disclosure open={open} gap={Spacing.two}>
        {mode === 'approve' || mode === 'role' ? <RoleForm key={mode} account={account} mode={mode} onDone={done} onCancel={close} /> : null}
        {mode === 'decline' ? <DeclineForm account={account} onDone={done} onCancel={close} /> : null}
        {mode === 'delete' ? <DeleteForm account={account} onDone={done} onCancel={close} /> : null}
        {mode === 'access' ? <AccountAccessPanel account={account} onChanged={() => onChanged()} onClose={close} /> : null}
      </Disclosure>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12, borderRadius: Radius.tile, padding: Spacing.three },
  danger: { borderWidth: 1 },
  dangerTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  hint: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { gap: Spacing.two, paddingTop: 10 },
  retry: { alignSelf: 'flex-start', marginLeft: -12 },
});
