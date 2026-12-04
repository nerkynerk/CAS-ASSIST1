import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ActionButton, Notice, SurfaceCard, TextField, heading } from '@/components/ui/academic-ui';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { passwordProblem } from '@/lib/passwords';

import { AuthFrame } from './auth-frame';

/** Shown after opening a password reset link, until a new password is saved. */
export default function ResetPasswordScreen() {
  const { profile, session, updatePassword, completePasswordRecovery, signOut } = useAuth();
  const { colors } = useAppTheme();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    const problem = passwordProblem(password, confirm);
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError(null);
    const result = await updatePassword(password);
    setSaving(false);
    if (result.error) { setError(result.error); return; }
    setPassword('');
    setConfirm('');
    setSaved(true);
  }

  return (
    <AuthFrame step="reset-password">
      <SurfaceCard style={styles.card}>
        <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>
          {saved ? 'Password changed' : 'Choose a new password'}
        </Text>
        <Text style={[styles.copy, { color: colors.textSecondary }]}>
          {saved
            ? 'Use your new password the next time you sign in.'
            : `For ${profile?.email ?? session?.user.email ?? 'your account'}. Use at least 8 characters with letters and numbers.`}
        </Text>
        {saved ? (
          <ActionButton label="Continue to CAS Assist" onPress={completePasswordRecovery} />
        ) : (
          <>
            <TextField label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" editable={!saving} />
            <TextField label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" textContentType="newPassword" editable={!saving} onSubmitEditing={save} />
            {error ? <Notice tone="error" message={error} /> : null}
            <ActionButton label="Save new password" onPress={save} loading={saving} />
            <ActionButton label="Cancel and sign out" variant="ghost" onPress={() => { void signOut(); }} disabled={saving} />
          </>
        )}
      </SurfaceCard>
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three, padding: Spacing.four },
  title: { fontFamily: Fonts.display, fontSize: TypeScale.title, lineHeight: 32, fontWeight: '600', letterSpacing: -0.6 },
  copy: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23 },
});
