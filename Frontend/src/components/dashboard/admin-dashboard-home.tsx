import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ServiceQualityCard } from '@/components/dashboard/service-quality';
import {
  ActionButton,
  Avatar,
  ListCard,
  Notice,
  RoleHeroHeader,
  SectionHeader,
  StatStrip,
  SurfaceCard,
  type AcademicIconName,
} from '@/components/ui/academic-ui';
import { LinkRow } from '@/components/ui/link-row';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { supabase } from '@/lib/supabase';
import { STATUS_LABEL } from '@/lib/tickets';

interface RecentUser {
  id: string;
  display_name: string;
  email: string;
  role: string;
  created_at: string;
}

const ROLE_NAME: Record<string, string> = {
  student: 'Student',
  faculty: 'Faculty',
  staff: 'CAS staff',
  super_admin: 'Administrator',
};

const glyph = (web: string, ios: string): AcademicIconName => ({ ios, android: web, web } as AcademicIconName);

/** Everything the desktop rail lists that the phone dock does not. */
const MORE_TOOLS: { label: string; caption: string; icon: AcademicIconName; href: Href }[] = [
  { label: 'Announcements', caption: 'Publish and schedule official notices.', icon: glyph('campaign', 'megaphone'), href: '/admin?tab=announce' as Href },
  { label: 'Document requests', caption: 'Move student document requests along.', icon: glyph('description', 'doc.text'), href: '/admin?tab=documents' as Href },
  { label: 'Student Registry', caption: 'Rosters, eligibility and approvals.', icon: glyph('badge', 'person.text.rectangle'), href: '/admin?tab=registry' as Href },
  { label: 'AI knowledge base', caption: 'What the assistant may answer from.', icon: glyph('library_books', 'books.vertical'), href: '/admin?tab=knowledge' as Href },
  { label: 'Rooms', caption: 'Keep the verified room list current.', icon: glyph('domain', 'building.2'), href: '/admin?tab=rooms' as Href },
  { label: 'Audit log', caption: 'Review protected events.', icon: glyph('verified_user', 'checkmark.shield'), href: '/admin?tab=audit' as Href },
  { label: 'Academic calendar', caption: 'Official dates students and faculty see.', icon: glyph('calendar_today', 'calendar'), href: '/calendar' as Href },
  { label: 'FAQ', caption: 'CAS procedures and requirements.', icon: glyph('menu_book', 'book'), href: '/faq' as Href },
];

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function AdminDashboardHome() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;
  const compact = width < Layout.compactBreakpoint;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failed, setFailed] = useState({ users: false, tickets: false, actionReq: false, announcements: false, recent: false });
  const [stats, setStats] = useState({ users: 0, openTickets: 0, actionReq: 0, announcements: 0 });
  const [recentUsers, setRecentUsers] = useState<RecentUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchData = useCallback(async () => {
    const [userCount, ticketData, actionCount, annCount, latestUsers] = await Promise.all([
      supabase.from('users_account_registry').select('id', { count: 'exact', head: true }),
      supabase.from('advising_ticket_pipeline').select('status').eq('state', 'active'),
      supabase.from('advising_ticket_pipeline').select('id', { count: 'exact', head: true }).eq('status', 'action_required'),
      supabase.from('announcements').select('id', { count: 'exact', head: true }).eq('state', 'published'),
      supabase.from('users_account_registry').select('id, display_name, email, role, created_at').order('created_at', { ascending: false }).limit(5),
    ]);

    const openCount = (ticketData.data ?? []).filter(t => t.status === 'submitted').length;
    setStats({
      users: userCount.count ?? 0,
      openTickets: openCount,
      actionReq: actionCount.count ?? 0,
      announcements: annCount.count ?? 0,
    });
    setRecentUsers(latestUsers.data ?? []);
    setFailed({
      users: Boolean(userCount.error),
      tickets: Boolean(ticketData.error),
      actionReq: Boolean(actionCount.error),
      announcements: Boolean(annCount.error),
      recent: Boolean(latestUsers.error),
    });
    setLoadError([userCount, ticketData, actionCount, annCount, latestUsers].some(result => result.error)
      ? 'Some overview figures could not be loaded.'
      : null);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    await fetchData();
    setLoading(false);
  }, [fetchData]);

  async function onRefresh() {
    setRefreshing(true);
    setRefreshKey(key => key + 1);
    await fetchData();
    setRefreshing(false);
  }

  useEffect(() => { void load(); }, [load]);

  const openQueue = () => router.navigate({ pathname: '/admin', params: { tab: 'tickets' } });
  const known = (failedPart: boolean, value: number) => (loading || failedPart ? '–' : value);

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader
          title="System overview"
          subtitle="Accounts, advising requests and published notices across CAS Assist."
          right={(
            <>
              <ActionButton label="Open advising queue" icon={{ ios: 'list.bullet', android: 'format_list_bulleted', web: 'format_list_bulleted' }} onPress={openQueue} />
              <ActionButton label="Manage accounts" variant="secondary" icon={{ ios: 'person.2', android: 'manage_accounts', web: 'manage_accounts' }} onPress={() => router.navigate({ pathname: '/admin', params: { tab: 'users' } })} />
            </>
          )}
        />

        {loadError ? <Notice tone="error" message={loadError} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        <StatStrip
          items={[
            { label: 'Registered accounts', value: known(failed.users, stats.users), onPress: () => router.navigate({ pathname: '/admin', params: { tab: 'users' } }) },
            { label: STATUS_LABEL.submitted, value: known(failed.tickets, stats.openTickets), detail: 'Waiting to be opened', color: colors.statusSubmitted, onPress: openQueue },
            { label: STATUS_LABEL.action_required, value: known(failed.actionReq, stats.actionReq), detail: 'Waiting on students', color: colors.statusAction, onPress: openQueue },
            { label: 'Published announcements', value: known(failed.announcements, stats.announcements), onPress: () => router.navigate({ pathname: '/admin', params: { tab: 'announce' } }) },
          ]}
        />

        <View style={[styles.columns, wide && styles.columnsWide]}>
          <ServiceQualityCard highlight onOpenQueue={openQueue} refreshKey={refreshKey} style={wide ? styles.sideColumn : undefined} />
          <View style={[screenStyles.section, wide && styles.mainColumn]}>
            <SectionHeader title="Recently registered" />
            {loading ? (
              <SurfaceCard style={styles.listCard}><SkeletonRows rows={4} avatar label="Loading recent accounts" /></SurfaceCard>
            ) : recentUsers.length === 0 ? (
              <Text style={[styles.quiet, { color: colors.textSecondary }]}>
                {failed.recent ? 'Recent accounts could not be loaded.' : 'New account registry entries will appear here.'}
              </Text>
            ) : (
              <ListCard>
                {recentUsers.map(user => (
                  <View key={user.id} style={styles.user}>
                    <Avatar name={user.display_name || user.email} size={38} />
                    <View style={styles.userCopy}>
                      <Text style={[styles.userName, { color: colors.navy }]} numberOfLines={1}>{user.display_name}</Text>
                      <Text style={[styles.userMeta, { color: colors.textSecondary }]} numberOfLines={1}>{user.email}</Text>
                      {compact ? <Text style={[styles.userMeta, { color: colors.textSecondary }]}>{ROLE_NAME[user.role] ?? user.role}, joined {formatDate(user.created_at)}</Text> : null}
                    </View>
                    {compact ? null : (
                      <View style={styles.userSide}>
                        <Text style={[styles.userRole, { color: colors.navy }]}>{ROLE_NAME[user.role] ?? user.role}</Text>
                        <Text style={[styles.userMeta, { color: colors.textSecondary }]}>Joined {formatDate(user.created_at)}</Text>
                      </View>
                    )}
                  </View>
                ))}
              </ListCard>
            )}
          </View>
        </View>

        {/* The rail already lists these on desktop; the phone dock does not. */}
        {wide ? null : (
          <View style={screenStyles.section}>
            <SectionHeader title="More tools" />
            <ListCard>
              {MORE_TOOLS.map(tool => (
                <LinkRow key={tool.label} label={tool.label} caption={tool.caption} icon={tool.icon} onPress={() => router.navigate(tool.href)} />
              ))}
            </ListCard>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  columns: { gap: Spacing.four },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  sideColumn: { width: 400, flexShrink: 0 },
  mainColumn: { flex: 1, minWidth: 0 },
  listCard: { padding: 0 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  user: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 12 },
  userCopy: { flex: 1, minWidth: 0 },
  userName: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600' },
  userMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  userSide: { alignItems: 'flex-end' },
  userRole: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
});
