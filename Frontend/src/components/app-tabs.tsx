import { Tabs } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View, type ColorValue, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/app-header';
import { AcademicIcon, type AcademicIconName } from '@/components/ui/academic-ui';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { Fonts, NAV_PILL, Radius, TabTransition } from '@/constants/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function tabIcon(name: AcademicIconName) {
  return function TabBarIcon({ color, size }: { color: ColorValue; size: number }) {
    return (
      <AcademicIcon name={name} color={String(color)} size={size} animated={false} />
    );
  };
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  return open;
}

/**
 * The phone dock: the same white bar and blue active pill as the phone browser's dock
 * (app-tabs.web.tsx), drawn over the gesture area so nothing shows through it.
 */
function NativeDock({ state, descriptors, navigation }: TabBarProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keyboardOpen = useKeyboardOpen();
  // Detail and full-screen routes hide the dock with `tabBarStyle: { display: 'none' }`.
  const focusedStyle = StyleSheet.flatten(descriptors[state.routes[state.index].key].options.tabBarStyle);
  const hiddenHere = typeof focusedStyle === 'object' && focusedStyle !== null && 'display' in focusedStyle && focusedStyle.display === 'none';
  if (keyboardOpen || hiddenHere) return null;
  const showLabels = width >= 340;

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.dock, { backgroundColor: colors.rail, borderColor: colors.railRule, paddingBottom: insets.bottom + 6, boxShadow: colors.elevation2 } as ViewStyle]}>
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        // Expo Router hides `href: null` routes this way.
        if (StyleSheet.flatten(options.tabBarItemStyle)?.display === 'none') return null;
        const active = state.index === index;
        const label = options.title ?? route.name;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!active && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            accessibilityRole="tab"
            accessibilityLabel={label}
            aria-selected={active}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <View style={[styles.iconWrap, active && { backgroundColor: colors.railActive }]}>
              {options.tabBarIcon?.({ focused: active, color: active ? colors.railActiveText : colors.railMuted, size: 20 })}
            </View>
            {showLabels ? (
              <Text style={[styles.label, { color: active ? colors.navy : colors.railMuted }, active && styles.labelActive]} numberOfLines={1}>
                {label}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export default function AppTabs() {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const role = profile?.role;
  const isStudent = role === 'student';
  const isStaff = role === 'staff';
  const isSuperAdmin = role === 'super_admin';
  // Screens with their own back header (detail and full-screen routes) hide the app header and the dock.
  const ownHeader = { headerShown: false, tabBarStyle: { display: 'none' } } as const;

  return (
    <Tabs
      tabBar={props => <NativeDock {...props} />}
      screenOptions={{
        // One header on every tab: brand, read-only notice and the inbox bell (specification §18).
        headerShown: true,
        header: () => <AppHeader topInset={insets.top} />,
        // Same short cross-fade as the web app; none when the system asks for reduced motion.
        ...(reduceMotion ? { animation: 'none' as const } : TabTransition),
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: isStudent ? 'Home' : 'Overview',
          tabBarIcon: tabIcon({ ios: 'house.fill', android: 'home', web: 'home' }),
        }}
      />

      <Tabs.Protected guard={isStaff || isSuperAdmin}>
        <Tabs.Screen
          name="admin"
          options={{
            title: 'Management',
            tabBarIcon: tabIcon({ ios: 'briefcase.fill', android: 'work', web: 'work' }),
          }}
        />
      </Tabs.Protected>

      <Tabs.Protected guard={isSuperAdmin}>
        <Tabs.Screen
          name="analytics"
          options={{
            title: 'Analytics',
            tabBarIcon: tabIcon({ ios: 'chart.bar.xaxis', android: 'analytics', web: 'analytics' }),
          }}
        />
      </Tabs.Protected>

      {/* Students: Home, Requests, Services, Profile (specification §18). Everything else is under Services. */}
      <Tabs.Protected guard={isStudent}>
        <Tabs.Screen
          name="tickets"
          options={{
            title: 'Requests',
            tabBarIcon: tabIcon({ ios: 'doc.text.fill', android: 'assignment', web: 'assignment' }),
          }}
        />
        <Tabs.Screen
          name="services"
          options={{
            title: 'Services',
            tabBarIcon: tabIcon({ ios: 'square.grid.2x2.fill', android: 'grid_view', web: 'grid_view' }),
          }}
        />
      </Tabs.Protected>

      <Tabs.Screen
        name="explore"
        options={{
          title: 'Updates',
          tabBarIcon: tabIcon({ ios: 'megaphone.fill', android: 'campaign', web: 'campaign' }),
          // Students reach Updates from Services; staff and admins publish and manage notices under Management.
          ...(isStudent || isStaff || isSuperAdmin ? { href: null } : {}),
        }}
      />
      {/* The inbox opens from the header bell. */}
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: tabIcon({ ios: 'person.fill', android: 'person', web: 'person' }),
        }}
      />
      <Tabs.Screen name="calendar" options={{ href: null }} />
      <Tabs.Screen name="chatbot" options={{ href: null, ...ownHeader }} />
      <Tabs.Screen name="faq" options={{ href: null, ...ownHeader }} />
      <Tabs.Screen name="ticket/[id]" options={{ href: null, ...ownHeader }} />
      <Tabs.Screen name="reset-password" options={{ href: null }} />
      <Tabs.Screen name="activate" options={{ href: null }} />
      <Tabs.Protected guard={isStudent}>
        <Tabs.Screen name="documents" options={{ href: null }} />
        <Tabs.Screen name="classes" options={{ href: null }} />
      </Tabs.Protected>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    paddingHorizontal: 6,
    paddingTop: 8,
    borderTopLeftRadius: Radius.panel,
    borderTopRightRadius: Radius.panel,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 52 },
  pressed: { opacity: 0.8 },
  iconWrap: { ...NAV_PILL, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: Fonts.sans, fontSize: 11, lineHeight: 14, fontWeight: '500' },
  labelActive: { fontWeight: '600' },
});
