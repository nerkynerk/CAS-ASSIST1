import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { NotificationSettings } from '@/components/profile/notification-settings';
import { PasswordSettings } from '@/components/profile/password-settings';
import { ProfilePhotoEditor } from '@/components/profile/profile-photo';
import { RegistrarRecordCard } from '@/components/profile/registrar-record';
import { ActionButton, FilterChips, KeyValueRow, Notice, RoleHeroHeader, SurfaceCard, TextField, heading } from '@/components/ui/academic-ui';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { Screen, screenStyles } from '@/components/ui/screen';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { type ThemePreference, useAppTheme } from '@/context/theme';
import { supabase } from '@/lib/supabase';

const ROLE_LABEL: Record<string, string> = {
  student: 'Student',
  faculty: 'Faculty',
  staff: 'CAS Staff',
  super_admin: 'Super Administrator',
};

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Follow device' },
];

export default function ProfileScreen() {
  const { profile, signOut } = useAuth();
  const { colors, preference, setPreference } = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;
  const compact = width < Layout.compactBreakpoint;
  const [editing, setEditing] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const role = profile?.role ?? 'student';
  const currentName = savedName ?? profile?.display_name ?? '';
  const canEdit = profile?.hasActiveCasAccess === true;

  function startEditing() {
    setDisplayName(currentName);
    setSaveError(null);
    setSaveSuccess(false);
    setEditing(true);
  }

  async function handleSave() {
    if (!displayName.trim()) { setSaveError('Write your name.'); return; }
    if (!profile || !canEdit) { setSaveError('This profile cannot be edited.'); return; }
    setSaveError(null);
    setSaving(true);

    const { error } = await supabase
      .from('users_account_registry')
      .update({ display_name: displayName.trim() })
      .eq('id', profile!.id);

    setSaving(false);
    if (error) {
      setSaveError('Your name was not changed. Try again.');
    } else {
      setSavedName(displayName.trim());
      setSaveSuccess(true);
      setEditing(false);
      setTimeout(() => setSaveSuccess(false), 3000);
    }
  }

  const identity = (
    <SurfaceCard style={styles.identity}>
      <ProfilePhotoEditor name={currentName || profile?.email || 'User'} canChange={canEdit}>
        {editing ? (
          <View style={styles.nameForm}>
            <TextField
              label="Display name"
              value={displayName}
              onChangeText={setDisplayName}
              autoFocus
              selectTextOnFocus
              maxLength={60}
              placeholder="Your name as staff will see it"
              onSubmitEditing={() => { void handleSave(); }}
              error={saveError ?? undefined}
            />
            <View style={styles.row}>
              <ActionButton label="Save name" size="sm" onPress={handleSave} loading={saving} />
              <ActionButton label="Cancel" variant="ghost" size="sm" onPress={() => { setEditing(false); setSaveError(null); }} disabled={saving} />
            </View>
          </View>
        ) : (
          <View style={[styles.nameRow, compact && styles.nameRowCompact]}>
            <Text {...heading(2)} style={[styles.name, { color: colors.navy }]}>{currentName || 'No name set'}</Text>
            {canEdit ? (
              <ActionButton label="Edit name" variant="ghost" size="sm" flush={compact} icon={{ ios: 'pencil', android: 'edit', web: 'edit' }} onPress={startEditing} />
            ) : null}
          </View>
        )}
      </ProfilePhotoEditor>
      {saveSuccess ? <Notice tone="success" message="Your name was changed." /> : null}
      <View style={[styles.details, { borderTopColor: colors.border }]}>
        <KeyValueRow label="Email" value={profile?.email ?? 'Not recorded'} />
        {role === 'student' ? <KeyValueRow label="Student number" value={profile?.student_number ?? 'Not recorded'} /> : null}
        <KeyValueRow label="Role" value={ROLE_LABEL[role] ?? role} />
        <KeyValueRow label="Status" value={profile?.state === 'archived_read_only' ? 'Archived read-only' : 'Active'} />
      </View>
      <ActionButton
        label="Sign out"
        variant="danger"
        icon={{ ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' }}
        onPress={() => { void signOut(); }}
        style={styles.signOut}
      />
    </SurfaceCard>
  );

  const settings = (
    <>
      <SurfaceCard style={styles.card}>
        <Text {...heading(2)} style={[styles.cardTitle, { color: colors.navy }]}>Appearance</Text>
        <FilterChips label="Appearance" options={THEME_OPTIONS} value={preference} onChange={setPreference} />
        <Text style={[styles.hint, { color: colors.textSecondary }]}>Follow device matches your phone, computer or browser setting.</Text>
      </SurfaceCard>
      <NotificationSettings canChange={canEdit} />
      <PasswordSettings />
    </>
  );

  return (
    <Screen>
      <KeyboardScrollView contentContainerStyle={screenStyles.scroll} showsVerticalScrollIndicator={false}>
        <RoleHeroHeader title="Profile and settings" subtitle="Your account details, appearance, notifications and password." />

        {!canEdit ? <Notice tone="warning" message="This account is read-only. Contact a CAS administrator to change account details." polite={false} /> : null}

        <View style={[styles.columns, wide && styles.columnsWide]}>
          <View style={[styles.column, wide && styles.mainColumn]}>
            {identity}
            {role === 'student' ? <RegistrarRecordCard /> : null}
          </View>
          <View style={[styles.column, wide && styles.sideColumn]}>{settings}</View>
        </View>

        <Text style={[styles.hint, { color: colors.textSecondary }]}>CAS Assist, College of Arts and Sciences, New Era University.</Text>
      </KeyboardScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { gap: Spacing.three },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.four },
  column: { gap: Spacing.three, minWidth: 0 },
  mainColumn: { flex: 1.25 },
  sideColumn: { flex: 1 },
  identity: { gap: Spacing.three },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.one },
  nameRowCompact: { columnGap: 12, minHeight: 72, alignContent: 'center' },
  name: { fontFamily: Fonts.display, fontSize: 26, lineHeight: 34, fontWeight: '600', letterSpacing: -0.5 },
  nameForm: { gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  details: { borderTopWidth: 1, paddingTop: 10 },
  signOut: { alignSelf: 'flex-start' },
  card: { gap: 12 },
  cardTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  hint: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
});
