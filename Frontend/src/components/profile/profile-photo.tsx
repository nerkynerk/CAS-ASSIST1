import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ActionButton, Avatar, Notice } from '@/components/ui/academic-ui';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { chooseProfilePhoto, ProfilePhotoError, removeProfilePhoto, saveProfilePhoto, useProfilePhotoUrl } from '@/lib/profile-photo';

/** The person's photo with controls to add, change or remove it. The name beside it is `children`. */
export function ProfilePhotoEditor({ name, canChange, children }: { name: string; canChange: boolean; children: ReactNode }) {
  const { colors } = useAppTheme();
  const { profile, refreshProfile } = useAuth();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  const photoUrl = useProfilePhotoUrl(profile?.avatarPath);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasPhoto = Boolean(profile?.avatarPath);
  const available = profile?.photosAvailable === true;

  async function run(kind: 'save' | 'remove', action: () => Promise<unknown>) {
    setError(null);
    setBusy(kind);
    try {
      await action();
      await refreshProfile();
    } catch (cause) {
      setError(cause instanceof ProfilePhotoError ? cause.message : 'Something went wrong with your photo. Try again.');
    } finally {
      setBusy(null);
    }
  }

  async function change() {
    if (!profile) return;
    const uri = await chooseProfilePhoto();
    if (!uri) return;
    await run('save', () => saveProfilePhoto(profile.id, uri, profile.avatarPath));
  }

  async function remove() {
    if (!profile?.avatarPath) return;
    const path = profile.avatarPath;
    await run('remove', () => removeProfilePhoto(profile.id, path));
  }

  const caption = !available
    ? 'Profile photos are not available yet.'
    : canChange
      ? 'Your photo is visible to you and the CAS office staff.'
      : 'Read-only accounts can remove their photo but not add one.';

  const actions = available ? (
    <View style={styles.actions}>
      {canChange ? (
        <ActionButton
          label={hasPhoto ? 'Change photo' : 'Add photo'}
          size="sm"
          variant="secondary"
          icon={{ ios: 'photo', android: 'add_a_photo', web: 'add_a_photo' }}
          onPress={() => { void change(); }}
          loading={busy === 'save'}
          disabled={busy !== null}
        />
      ) : null}
      {hasPhoto ? (
        <ActionButton
          label="Remove"
          accessibilityLabel="Remove photo"
          size="sm"
          variant="secondary"
          onPress={() => { void remove(); }}
          loading={busy === 'remove'}
          disabled={busy !== null}
        />
      ) : null}
    </View>
  ) : null;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Avatar name={name} size={72} photoUrl={photoUrl} />
        <View style={styles.copy}>
          {children}
          {compact ? null : actions}
        </View>
      </View>
      {compact ? actions : null}
      <Text style={[styles.caption, { color: colors.textSecondary }]}>{caption}</Text>
      {error ? <Notice tone="error" message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  copy: { flex: 1, minWidth: 0, gap: Spacing.two },
  caption: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
