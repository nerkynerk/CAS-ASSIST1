import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, INTERACTIVE_TRANSITION } from '@/components/ui/academic-ui';
import { Fonts, Radius } from '@/constants/theme';
import { useNotifications } from '@/context/notifications';
import { useAppTheme } from '@/context/theme';

/**
 * The header bell (specification §18): opens the inbox and carries the unread count, so the
 * inbox needs no permanent navigation slot. Same badge colors as the navigation rail.
 */
export function NotificationBell() {
  const { colors } = useAppTheme();
  const { unreadCount } = useNotifications();
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.navigate('/notifications' as Href)}
      accessibilityRole="button"
      accessibilityLabel={unreadCount ? `Inbox, ${unreadCount} unread` : 'Inbox'}
      hitSlop={4}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.button,
        INTERACTIVE_TRANSITION,
        { backgroundColor: state.hovered ? colors.railHover : 'transparent' },
        state.pressed && styles.pressed,
      ]}>
      <AcademicIcon name={{ ios: 'bell', android: 'notifications', web: 'notifications' }} size={20} color={colors.navy} />
      {unreadCount ? (
        <View aria-hidden pointerEvents="none" style={[styles.badge, { backgroundColor: colors.sun, borderColor: colors.page }]}>
          <Text style={[styles.badgeText, { color: colors.onSun }]}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 40, height: 40, borderRadius: Radius.control, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  badge: { position: 'absolute', top: 0, right: 0, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: Fonts.sans, fontSize: 11, fontWeight: '700', lineHeight: 13, fontVariant: ['tabular-nums'] },
});
