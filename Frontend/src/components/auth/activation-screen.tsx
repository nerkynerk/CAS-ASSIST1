import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, KeyValueRow, Notice, SurfaceCard, TextField, heading } from '@/components/ui/academic-ui';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { acceptInvitation, inspectInvitation, type InvitationState, type InvitedStudent } from '@/lib/activation';
import { describeError } from '@/lib/errors';
import { passwordProblem } from '@/lib/passwords';

import { AuthFrame } from './auth-frame';

const CLOSED: Record<'invalid' | 'expired' | 'revoked' | 'used' | 'incomplete', { title: string; message: string }> = {
  incomplete: {
    title: 'This link is incomplete',
    message: 'Open the activation link from your invitation email again. If you copied it, make sure you copied all of it.',
  },
  invalid: {
    title: 'This link no longer works',
    message: 'A newer invitation may have replaced it. Use the most recent invitation email, or ask the CAS office to send a new one.',
  },
  expired: {
    title: 'This invitation has expired',
    message: 'Invitations work for 7 days. Ask the CAS office to send you a new one.',
  },
  revoked: {
    title: 'This invitation was withdrawn',
    message: 'The CAS office withdrew this invitation. Contact them if you think this is a mistake.',
  },
  used: {
    title: 'This invitation was already used',
    message: 'Your account is activated. Sign in with your institutional email and password.',
  },
};

type Phase =
  | { kind: 'checking' }
  | { kind: 'closed'; reason: keyof typeof CLOSED }
  | { kind: 'form'; invitation: Extract<InvitationState, { state: 'valid' }> }
  | { kind: 'done'; existingAccount: boolean }
  | { kind: 'error'; message: string };

/**
 * Invitation activation (section 12): shows the registrar's details, which the
 * student cannot change, sets a password (or links an existing account) and
 * explains that the CAS office approves access next.
 */
export default function ActivationScreen({ token, onFinished }: { token: string | null; onFinished: () => void }) {
  const { colors } = useAppTheme();
  const [phase, setPhase] = useState<Phase>(token ? { kind: 'checking' } : { kind: 'closed', reason: 'incomplete' });
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    inspectInvitation(token)
      .then(result => {
        if (!active) return;
        if (result.state === 'valid') {
          setDisplayName(result.student.first_name);
          setPhase({ kind: 'form', invitation: result });
        } else {
          setPhase({ kind: 'closed', reason: result.state });
        }
      })
      .catch(cause => { if (active) setPhase({ kind: 'error', message: describeError(cause, 'The invitation could not be checked. Try again.') }); });
    return () => { active = false; };
  }, [token]);

  async function activate(hasAccount: boolean) {
    if (!token) return;
    if (!hasAccount) {
      const problem = passwordProblem(password, confirm);
      if (problem) { setFormError(problem); return; }
    }
    setSaving(true);
    setFormError(null);
    try {
      const result = await acceptInvitation({
        token,
        password: hasAccount ? undefined : password,
        displayName: displayName.trim() || undefined,
      });
      setPassword('');
      setConfirm('');
      setPhase(result.state === 'accepted' ? { kind: 'done', existingAccount: result.existingAccount } : { kind: 'closed', reason: result.state });
    } catch (cause) {
      setFormError(describeError(cause, 'Your account could not be activated. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthFrame step="activation" maxWidth={500}>
          <SurfaceCard style={styles.card}>
            {phase.kind === 'checking' ? (
              <>
                <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>Checking your invitation</Text>
                <SkeletonBlock label="Checking your invitation" lines={4} />
              </>
            ) : null}

            {phase.kind === 'closed' ? (
              <>
                <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>{CLOSED[phase.reason].title}</Text>
                <Text style={[styles.copy, { color: colors.textSecondary }]}>{CLOSED[phase.reason].message}</Text>
                <ActionButton label="Go to sign in" onPress={onFinished} />
              </>
            ) : null}

            {phase.kind === 'error' ? (
              <>
                <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>Something went wrong</Text>
                <Notice tone="error" message={phase.message} />
                <ActionButton label="Go to sign in" variant="secondary" onPress={onFinished} />
              </>
            ) : null}

            {phase.kind === 'form' ? (
              <>
                <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>Activate your account</Text>
                <Text style={[styles.copy, { color: colors.textSecondary }]}>
                  You are on the College of Arts and Sciences roster from the Registrar. Check your details, then
                  {phase.invitation.hasAccount ? ' link your existing account.' : ' choose a password.'}
                </Text>
                <RegistrarDetails student={phase.invitation.student} />
                <TextField label="What should we call you?" value={displayName} onChangeText={setDisplayName}
                  autoComplete="nickname" editable={!saving} hint="Your preferred name. Your official name stays as the Registrar has it." />
                {phase.invitation.hasAccount ? (
                  <Notice tone="info" message="You already have a CAS Assist account with this email. Activating links it to your registrar record; keep using your current password." />
                ) : (
                  <>
                    <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password"
                      textContentType="newPassword" editable={!saving} hint="At least 8 characters with letters and numbers." />
                    <TextField label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password"
                      textContentType="newPassword" editable={!saving} onSubmitEditing={() => { void activate(false); }} />
                  </>
                )}
                {formError ? <Notice tone="error" message={formError} /> : null}
                <ActionButton label={phase.invitation.hasAccount ? 'Link my account' : 'Activate account'}
                  onPress={() => { void activate(phase.invitation.hasAccount); }} loading={saving} />
              </>
            ) : null}

            {phase.kind === 'done' ? (
              <>
                <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>Your account is activated</Text>
                <Text style={[styles.copy, { color: colors.textSecondary }]}>
                  {phase.existingAccount ? 'Sign in with your current password. ' : 'Sign in with your institutional email and the password you chose. '}
                  The CAS office checks your details against the roster before you can use CAS Assist; you will see a notice when your access is approved.
                </Text>
                <ActionButton label="Go to sign in" onPress={onFinished} />
              </>
            ) : null}
          </SurfaceCard>
    </AuthFrame>
  );
}

function RegistrarDetails({ student }: { student: InvitedStudent }) {
  const { colors } = useAppTheme();
  const name = [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(' ');
  const program = student.program_name ? `${student.program_name} (${student.program_code})` : student.program_code;
  return (
    <View style={[styles.details, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
      <Text style={[styles.detailsTitle, { color: colors.textSecondary }]}>From the Registrar</Text>
      <KeyValueRow label="Name" value={name} />
      <KeyValueRow label="Student number" value={student.student_number} />
      <KeyValueRow label="Institutional email" value={student.email} />
      {program ? <KeyValueRow label="Program" value={program} /> : null}
      {student.year_level ? <KeyValueRow label="Year level" value={`Year ${student.year_level}${student.block_code ? `, block ${student.block_code}` : ''}`} /> : null}
      {student.term ? <KeyValueRow label="Term" value={student.term} /> : null}
      <Text style={[styles.detailsNote, { color: colors.textSecondary }]}>
        If any of these are wrong, contact the CAS office before you activate. They cannot be changed here.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three, padding: Spacing.four },
  title: { fontFamily: Fonts.display, fontSize: TypeScale.title, lineHeight: 32, fontWeight: '600', letterSpacing: -0.6 },
  copy: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23 },
  details: { gap: 2, borderWidth: 1, borderRadius: Radius.control, padding: Spacing.three },
  detailsTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600', marginBottom: 4 },
  detailsNote: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, marginTop: 6 },
});
