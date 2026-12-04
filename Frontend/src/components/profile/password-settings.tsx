import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, Notice, SurfaceCard, TextField, heading } from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { passwordProblem } from '@/lib/passwords';

/** Change the password of the signed-in account (review L4). */
export function PasswordSettings() {
  const { updatePassword } = useAuth();
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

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
    setOpen(false);
    setDone(true);
  }

  return (
    <SurfaceCard style={styles.card}>
      <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>Password</Text>
      {done ? <Notice tone="success" message="Password changed. Use it the next time you sign in." /> : null}
      {open ? null : (
        <>
          <Text style={[styles.text, { color: colors.textSecondary }]}>Choose a new password for signing in to CAS Assist.</Text>
          <ActionButton label="Change password" variant="secondary" size="sm" onPress={() => { setOpen(true); setDone(false); }} style={styles.button} />
        </>
      )}
      <Disclosure open={open} gap={Spacing.two}>
        <View style={styles.form}>
          <TextField label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" editable={!saving} hint="At least 8 characters with letters and numbers." />
          <TextField label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" textContentType="newPassword" editable={!saving} onSubmitEditing={save} />
          {error ? <Notice tone="error" message={error} /> : null}
          <View style={styles.buttons}>
            <ActionButton label="Cancel" variant="secondary" size="sm" onPress={() => { setOpen(false); setError(null); }} disabled={saving} />
            <ActionButton label="Change password" size="sm" onPress={save} loading={saving} />
          </View>
        </View>
      </Disclosure>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  text: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  form: { gap: 12 },
  buttons: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  button: { alignSelf: 'flex-start' },
});
