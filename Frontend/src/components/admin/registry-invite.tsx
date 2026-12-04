import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, FilterChips, Notice, StatusBadge, SurfaceCard, TextField, heading, type StatusTone } from '@/components/ui/academic-ui';
import { CheckField } from '@/components/ui/choice';
import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import {
  ENROLLMENT_STATUS_LABEL,
  fullName,
  inviteStudent,
  lookupStudent,
  processInvitations,
  queueInvitations,
  resendInvitation,
  type AcademicTerm,
  type StudentStatus,
} from '@/lib/registry';
import { formatDateTime } from '@/lib/tickets';

import { usePrograms } from './account-actions';
import { panelStyles } from './panel';

type Step =
  | { kind: 'lookup' }
  | { kind: 'form'; existingAccount: boolean; term: AcademicTerm | null; prefill?: StudentStatus }
  | { kind: 'student'; student: StudentStatus };

const EMAIL = /^[^@\s]+@neu\.edu\.ph$/i;
const NUMBER = /^[0-9-]{5,24}$/;

/**
 * Invite one student without a roster file (a late enrollee). Admin1 looks the student up first; a
 * student already in the registry uses the existing invitation, and a missing one is entered with the
 * roster's fields. The server stages the entry like a one-row roster, so a later CSV matches it.
 */
export function StudentInvite({ deliveryConfigured, onClose, onOpenApprovals }: {
  deliveryConfigured: boolean;
  onClose: (changed: boolean) => void;
  onOpenApprovals: () => void;
}) {
  const { colors } = useAppTheme();
  const [studentNumber, setStudentNumber] = useState('');
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'lookup' });
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);

  const numberValue = studentNumber.replace(/\s/g, '');
  const emailValue = email.trim().toLowerCase();
  const lookupReady = NUMBER.test(numberValue) && EMAIL.test(emailValue);

  async function find() {
    setBusy(true); setError(null); setConflict(null);
    try {
      const result = await lookupStudent(numberValue, emailValue);
      if (result.result === 'found') setStep({ kind: 'student', student: result.student });
      else if (result.result === 'conflict') setConflict(result.reason);
      else setStep({ kind: 'form', existingAccount: result.existing_account, term: result.current_term });
    } catch (cause) {
      setError(describeError(cause, 'The student could not be looked up.'));
    } finally {
      setBusy(false);
    }
  }

  /** Re-reads the student so the status shown is the stored one, never a guess. */
  async function reload(note?: string) {
    const result = await lookupStudent(numberValue, emailValue);
    if (result.result === 'found') setStep({ kind: 'student', student: result.student });
    if (note) setError(note);
  }

  return (
    <SurfaceCard style={styles.card}>
      <View style={panelStyles.cardTop}>
        <Text {...heading(2)} style={[panelStyles.name, { color: colors.navy }]}>Invite student</Text>
        <ActionButton label="Close" variant="ghost" size="sm" onPress={() => onClose(changed)} />
      </View>
      <Text style={[panelStyles.body, { color: colors.textSecondary }]}>
        For one Registrar-verified student, such as a late enrollee. No roster file is needed, and a later roster that lists the same student updates this record instead of adding another.
      </Text>

      <View style={styles.pair}>
        <TextField label="Student number" value={studentNumber} onChangeText={value => { setStudentNumber(value); setStep({ kind: 'lookup' }); setConflict(null); }}
          autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" containerStyle={styles.half} />
        <TextField label="Institutional email" value={email} onChangeText={value => { setEmail(value); setStep({ kind: 'lookup' }); setConflict(null); }}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" containerStyle={styles.half} />
      </View>
      {step.kind === 'lookup' ? (
        <ActionButton label="Look up" onPress={() => { void find(); }} loading={busy} disabled={!lookupReady} style={styles.start} />
      ) : null}

      {conflict ? (
        <Notice tone="error" message={`${conflict} Nothing was changed. Check both values with the Registrar; if the records really belong to one person, correct them before inviting.`} />
      ) : null}
      {error ? <Notice tone="error" message={error} /> : null}

      {step.kind === 'form' ? (
        <StudentForm
          studentNumber={numberValue}
          email={emailValue}
          existingAccount={step.existingAccount}
          term={step.term}
          prefill={step.prefill}
          onCancel={() => setStep({ kind: 'lookup' })}
          onDone={student => { setChanged(true); setStep({ kind: 'student', student }); setError(null); }}
          onHeld={reason => { setStep({ kind: 'lookup' }); setConflict(reason); }}
        />
      ) : null}

      {step.kind === 'student' ? (
        <StudentStatusCard
          student={step.student}
          deliveryConfigured={deliveryConfigured}
          onChanged={async note => { setChanged(true); await reload(note); }}
          onEnterDetails={() => setStep({ kind: 'form', existingAccount: Boolean(step.student.account), term: null, prefill: step.student })}
          onOpenApprovals={onOpenApprovals}
        />
      ) : null}
    </SurfaceCard>
  );
}

function StudentForm({ studentNumber, email, existingAccount, term, prefill, onCancel, onDone, onHeld }: {
  studentNumber: string;
  email: string;
  existingAccount: boolean;
  term: AcademicTerm | null;
  prefill?: StudentStatus;
  onCancel: () => void;
  onDone: (student: StudentStatus) => void;
  onHeld: (reason: string) => void;
}) {
  const { colors } = useAppTheme();
  const programs = usePrograms();
  const [firstName, setFirstName] = useState(prefill?.first_name ?? '');
  const [middleName, setMiddleName] = useState(prefill?.middle_name ?? '');
  const [lastName, setLastName] = useState(prefill?.last_name ?? '');
  const [program, setProgram] = useState('');
  const [yearLevel, setYearLevel] = useState('');
  const [block, setBlock] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blockValue = block.trim().toUpperCase();
  const problems = [
    !firstName.trim() && 'first name',
    !lastName.trim() && 'last name',
    !program && 'program',
    !/^[1-8]$/.test(yearLevel) && 'year level',
    blockValue && !/^[A-Z0-9-]{1,20}$/.test(blockValue) && 'a block of letters, numbers and dashes',
  ].filter(Boolean);

  async function submit() {
    setSaving(true); setError(null);
    try {
      const result = await inviteStudent({
        studentNumber, email, firstName: firstName.trim(), middleName: middleName.trim() || undefined, lastName: lastName.trim(),
        programCode: program, yearLevel: Number(yearLevel), blockCode: blockValue || undefined, enrollmentConfirmed: true,
      });
      if (result.result === 'held') {
        onHeld(`This student was held for review: ${result.issues.join('; ')}.`);
        return;
      }
      onDone(result.student);
    } catch (cause) {
      setError(describeError(cause, 'The student could not be added.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.form}>
      <Text style={[panelStyles.body, { color: colors.text }]}>
        {prefill ? 'This student is in the registry but not enrolled this term. ' : 'Not in the Student Registry yet. '}
        Enter the details exactly as the Registrar verified them{term ? ` for ${term.label}` : ' for the current term'}.
      </Text>
      {existingAccount ? (
        <Notice tone="info" message="This email already has a CAS Assist sign-in account. It will be linked as it is: the password and the student's records stay unchanged." />
      ) : null}
      <View style={styles.pair}>
        <TextField label="First name" value={firstName} onChangeText={setFirstName} containerStyle={styles.half} />
        <TextField label="Middle name (optional)" value={middleName} onChangeText={setMiddleName} containerStyle={styles.half} />
      </View>
      <TextField label="Last name" value={lastName} onChangeText={setLastName} />
      <FilterChips label="Active CAS program" value={program} onChange={setProgram}
        options={programs.map(item => ({ value: item.code, label: item.name }))} />
      <View style={styles.pair}>
        <TextField label="Year level" value={yearLevel} onChangeText={setYearLevel} keyboardType="number-pad" maxLength={1} hint="1 to 8" containerStyle={styles.half} />
        <TextField label="Block (if applicable)" value={block} onChangeText={setBlock} autoCapitalize="characters" containerStyle={styles.half} />
      </View>
      <CheckField
        label="I checked this student's enrollment with the Registrar"
        hint="Required. Only Registrar-verified students can be added."
        checked={confirmed}
        onChange={setConfirmed}
      />
      {problems.length ? <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>Still needed: {problems.join(', ')}.</Text> : null}
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.actions}>
        <ActionButton label="Add and invite" onPress={() => { void submit(); }} loading={saving} disabled={!confirmed || problems.length > 0} />
        <ActionButton label="Back" variant="ghost" onPress={onCancel} disabled={saving} />
      </View>
    </View>
  );
}

function statusOf(student: StudentStatus): { label: string; tone: StatusTone; detail: string } {
  const invitation = student.invitation;
  const readiness = student.readiness.readiness;
  if (readiness === 'approved') return { label: 'Approved', tone: 'success', detail: 'The student has access for the current term.' };
  if (invitation?.status === 'accepted' || (student.account && readiness === 'ready')) {
    return readiness === 'ready'
      ? { label: 'Activated', tone: 'success', detail: 'The student activated the account. Approve access in Approvals.' }
      : { label: 'Activated', tone: 'warning', detail: student.readiness.reason ?? 'Review this student in Approvals.' };
  }
  switch (invitation?.status) {
    case 'queued': return { label: 'Queued', tone: 'muted', detail: 'The invitation is waiting to be sent.' };
    case 'sending': return { label: 'Sending', tone: 'blue', detail: 'The invitation is being sent now.' };
    case 'sent': return { label: 'Sent', tone: 'blue', detail: `Sent ${invitation.sent_at ? formatDateTime(invitation.sent_at) : ''}. The link works until ${invitation.expires_at ? formatDateTime(invitation.expires_at) : 'it expires'}.` };
    case 'failed': return { label: 'Not delivered', tone: 'error', detail: `Delivery failed${invitation.last_error ? `: ${invitation.last_error}` : ''}. Retry sends the same invitation again.` };
    case 'expired': return { label: 'Expired', tone: 'warning', detail: 'The link expired before the student used it.' };
    case 'revoked': return { label: 'Withdrawn', tone: 'muted', detail: 'The invitation was withdrawn.' };
    default: return { label: 'Not invited', tone: 'muted', detail: student.readiness.reason ?? 'No invitation yet.' };
  }
}

function StudentStatusCard({ student, deliveryConfigured, onChanged, onEnterDetails, onOpenApprovals }: {
  student: StudentStatus;
  deliveryConfigured: boolean;
  onChanged: (note?: string) => Promise<void>;
  onEnterDetails: () => void;
  onOpenApprovals: () => void;
}) {
  const { colors } = useAppTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = statusOf(student);
  const enrollment = student.enrollment;
  const enrolled = enrollment?.enrollment_status === 'enrolled';
  const invitation = student.invitation;
  const activated = Boolean(student.account && (student.readiness.readiness === 'approved' || invitation?.status === 'accepted'
    || student.account.verification_status === 'verified'));
  const canInvite = enrolled && !activated && (!invitation || ['expired', 'revoked'].includes(invitation.status));

  async function run(label: string, action: () => Promise<string | undefined>) {
    setBusy(label); setError(null);
    try {
      await onChanged(await action());
    } catch (cause) {
      setError(describeError(cause, 'That did not work. Try again.'));
    } finally {
      setBusy(null);
    }
  }

  const send = async () => {
    if (!deliveryConfigured) return 'Invitation email is not set up yet, so the invitation stays queued until it is.';
    const result = await processInvitations();
    return result.failed ? 'Some invitations could not be delivered. Retry when the mail service is back.' : undefined;
  };

  return (
    <View style={[styles.student, { borderColor: colors.border }]}>
      <View style={panelStyles.cardTop}>
        <Text style={[panelStyles.name, { color: colors.navy }]}>{fullName(student)}</Text>
        <StatusBadge label={status.label} tone={status.tone} />
      </View>
      <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>{student.student_number}, {student.institutional_email}</Text>
      <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
        {enrollment
          ? [enrollment.program_code, `year ${enrollment.year_level}`, enrollment.block_code && `block ${enrollment.block_code}`,
            (ENROLLMENT_STATUS_LABEL[enrollment.enrollment_status] ?? enrollment.enrollment_status).toLowerCase()].filter(Boolean).join(', ')
          : 'Not on the current term roster'}
      </Text>
      <Text style={[panelStyles.body, { color: colors.text }]}>{status.detail}</Text>
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.actions}>
        {!enrolled && !activated ? <ActionButton label="Enter Registrar-verified details" onPress={onEnterDetails} /> : null}
        {canInvite ? (
          <ActionButton label="Invite" loading={busy === 'invite'} onPress={() => { void run('invite', async () => {
            const result = await queueInvitations({ registryIds: [student.id] });
            return result.queued ? undefined : 'Not queued: the student already has an invitation in progress or has activated.';
          }); }} />
        ) : null}
        {invitation?.status === 'queued' ? (
          <ActionButton label="Send queued invitations" loading={busy === 'send'} onPress={() => { void run('send', send); }} />
        ) : null}
        {invitation && ['failed', 'sent'].includes(invitation.status) && !activated ? (
          <ActionButton label={invitation.status === 'failed' ? 'Retry' : 'Resend'} variant={invitation.status === 'failed' ? 'primary' : 'secondary'}
            loading={busy === 'resend'}
            onPress={() => { void run('resend', async () => { await resendInvitation(invitation.id); return send(); }); }} />
        ) : null}
        {status.label === 'Activated' ? <ActionButton label="Open Approvals" variant="secondary" onPress={onOpenApprovals} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  half: { flexGrow: 1, flexBasis: 220 },
  start: { alignSelf: 'flex-start' },
  form: { gap: Spacing.three },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  student: { gap: 6, borderWidth: 1, borderRadius: 12, padding: Spacing.three },
});
