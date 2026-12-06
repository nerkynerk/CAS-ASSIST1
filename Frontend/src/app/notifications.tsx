import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import {
  AcademicIcon,
  ActionButton,
  EmptyState,
  FilterChips,
  INTERACTIVE_TRANSITION,
  ListCard,
  Notice,
  RoleHeroHeader,
  SectionHeader,
  SurfaceCard,
  formatRelative,
  rowFeedback,
  type AcademicIconName,
} from '@/components/ui/academic-ui';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useNotifications } from '@/context/notifications';
import { useAppTheme } from '@/context/theme';
import type { InboxNotification, NotificationKind } from '@/lib/notifications';

type Filter = 'unread' | 'all';

const KIND_META: Record<NotificationKind, { label: string; icon: AcademicIconName; urgent?: boolean }> = {
  room_change: { label: 'Room change', icon: { ios: 'mappin', android: 'location_on', web: 'location_on' }, urgent: true },
  ticket_update: { label: 'Request update', icon: { ios: 'doc.text', android: 'assignment', web: 'assignment' } },
  ticket_message: { label: 'New message', icon: { ios: 'bubble.left', android: 'forum', web: 'forum' } },
  document_update: { label: 'Document request', icon: { ios: 'doc', android: 'description', web: 'description' } },
  document_message: { label: 'Document message', icon: { ios: 'bubble.left', android: 'forum', web: 'forum' } },
  queue_position: { label: 'Your place in line', icon: { ios: 'hourglass', android: 'hourglass_empty', web: 'hourglass_empty' }, urgent: true },
  visit_call: { label: 'Called to the desk', icon: { ios: 'bell.badge', android: 'notifications_active', web: 'notifications_active' }, urgent: true },
  office_visit: { label: 'Office visit', icon: { ios: 'calendar', android: 'event', web: 'event' } },
  announcement: { label: 'Notice', icon: { ios: 'megaphone', android: 'campaign', web: 'campaign' } },
  account: { label: 'Account', icon: { ios: 'person.badge.shield.checkmark', android: 'verified_user', web: 'verified_user' } },
};

function dayGroup(iso: string): 'Today' | 'This week' | 'Earlier' {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (date.getTime() >= startOfToday) return 'Today';
  if (date.getTime() >= startOfToday - 6 * 86_400_000) return 'This week';
  return 'Earlier';
}

export default function NotificationsScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { items, unreadCount, loading, error, markRead, markAllRead, refresh } = useNotifications();
  const [filter, setFilter] = useState<Filter>('unread');
  const [refreshing, setRefreshing] = useState(false);

  const visible = items.filter(item => filter === 'all' || !item.read_at);
  const groups = (['Today', 'This week', 'Earlier'] as const)
    .map(title => ({ title, items: visible.filter(item => dayGroup(item.created_at) === title) }))
    .filter(group => group.items.length > 0);

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  function open(item: InboxNotification) {
    markRead(item.id);
    if (item.link) router.navigate(item.link as Href);
  }

  return (
    <Screen>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={[screenStyles.scroll, styles.scroll]}>
        <RoleHeroHeader
          title="Inbox"
          subtitle={unreadCount ? `${unreadCount} unread. Read status is the same on every device.` : 'You are up to date. Read status is the same on every device.'}
          right={unreadCount ? <ActionButton label="Mark all as read" variant="secondary" onPress={() => { void markAllRead(); }} /> : undefined}
        />

        <FilterChips
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'unread', label: 'Unread', count: unreadCount },
            { value: 'all', label: 'All notifications' },
          ]}
        />

        {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}

        {loading ? (
          <SurfaceCard style={styles.listCard}><SkeletonRows rows={3} avatar label="Loading notifications" /></SurfaceCard>
        ) : error && items.length === 0 ? null : groups.length === 0 ? (
          <EmptyState
            title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            message={filter === 'unread'
              ? 'New request updates, messages and room changes will appear here.'
              : 'When something changes on your requests or classes, you will be notified here.'}
            icon={{ ios: 'tray', android: 'inbox', web: 'inbox' }}
            action={filter === 'unread' && items.length ? { label: 'Show all notifications', onPress: () => setFilter('all') } : undefined}
          />
        ) : groups.map(group => (
          <View key={group.title} style={screenStyles.section}>
            <SectionHeader title={group.title} />
            <ListCard>
              {group.items.map(item => {
                const read = Boolean(item.read_at);
                const meta = KIND_META[item.kind] ?? KIND_META.account;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => open(item)}
                    accessibilityRole={item.link ? 'link' : 'button'}
                    style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.row, rowFeedback(colors, state)]}>
                    {/* The dot fades when the notification is read; the row keeps its place. */}
                    <View
                      role={read ? undefined : 'img'}
                      aria-hidden={read}
                      aria-label={read ? undefined : 'Unread'}
                      style={[styles.unreadDot, INTERACTIVE_TRANSITION, { backgroundColor: colors.accent, opacity: read ? 0 : 1 }]}
                    />
                    <View role="img" aria-label={meta.label}>
                      <AcademicIcon name={meta.icon} size={20} color={meta.urgent ? colors.warning : colors.textSecondary} />
                    </View>
                    <View style={styles.rowCopy}>
                      <View style={styles.rowHead}>
                        <Text style={[styles.rowTitle, { color: colors.navy }, !read && styles.rowTitleUnread]} numberOfLines={2}>{item.title}</Text>
                        <Text style={[styles.rowTime, { color: colors.textSecondary }]}>{formatRelative(item.created_at)}</Text>
                      </View>
                      {item.body ? <Text style={[styles.rowBody, { color: colors.textSecondary }]} numberOfLines={3}>{item.body}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
            </ListCard>
          </View>
        ))}

        <Text style={[styles.footnote, { color: colors.textSecondary }]}>
          To also get these on this device when CAS Assist is closed, turn on notifications in Profile.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { maxWidth: 880 },
  listCard: { padding: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingLeft: 14, paddingRight: 18, paddingVertical: 14 },
  rowCopy: { flex: 1, minWidth: 0, gap: 1 },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.three },
  rowTime: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 22, flexShrink: 0 },
  rowTitle: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '500' },
  rowTitleUnread: { fontWeight: '600' },
  rowBody: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, maxWidth: ReadableWidth },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  footnote: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
});
