import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { NotificationBell } from '@/components/notification-bell';
import { SealMark } from '@/components/ui/academic-ui';
import { Fonts, Radius, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';

export const APP_HEADER_HEIGHT = 56;

/**
 * Phone header shared by the native app and the narrow web layout: who this app is, a read-only
 * notice when it applies, and the inbox bell. `topInset` is the status-bar inset on native.
 */
export function AppHeader({ topInset = 0, trailing }: { topInset?: number; trailing?: ReactNode }) {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  return (
    <View style={[styles.bar, { paddingTop: topInset, backgroundColor: colors.page, borderBottomColor: colors.border }]}>
      <View style={styles.row}>
        <View style={styles.brand}>
          <SealMark size={34} />
          <View style={styles.brandCopy}>
            <Text style={[styles.name, { color: colors.navy }]} numberOfLines={1}>CAS Assist</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]} numberOfLines={1}>College of Arts and Sciences</Text>
          </View>
        </View>
        {profile?.state === 'archived_read_only' ? (
          <View style={[styles.readOnly, { backgroundColor: colors.warningBg }]}>
            <Text style={[styles.readOnlyText, { color: colors.warning }]}>Read-only</Text>
          </View>
        ) : null}
        <NotificationBell />
        {trailing}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: '100%', borderBottomWidth: 1 },
  row: { height: APP_HEADER_HEIGHT, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  brandCopy: { flex: 1, minWidth: 0 },
  name: { fontFamily: Fonts.display, fontSize: 17, lineHeight: 20, fontWeight: '600', letterSpacing: -0.2 },
  caption: { fontFamily: Fonts.sans, fontSize: 12, lineHeight: 15 },
  readOnly: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  readOnlyText: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, fontWeight: '600' },
});
