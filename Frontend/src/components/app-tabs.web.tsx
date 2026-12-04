import { Tabs, useGlobalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType, type TextStyle, type ViewStyle } from 'react-native';

import { AcademicIcon, ActionButton, Avatar, INTERACTIVE_TRANSITION, SealMark, ticketStatusColor, type AcademicIconName } from './ui/academic-ui';
import { APP_HEADER_HEIGHT, AppHeader } from '@/components/app-header';
import { NotificationBell } from '@/components/notification-bell';
import { useTicketCategories } from '@/components/tickets/ticket-category-picker';
import { TopSearch } from '@/components/top-search';
import { Fonts, Layout, Motion, NAV_PILL, Radius, TabTransition, TypeScale } from '@/constants/theme';
import { useAuth, type UserProfile } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { fetchOpenRequests, type OpenRequest } from '@/lib/open-requests';
import { canUseAssistant as assistantAllowed } from '@/lib/roles';
import { useProfilePhotoUrl } from '@/lib/profile-photo';
import { STATUS_LABEL, isTicketStatus, requestReference } from '@/lib/tickets';

/** Desktop frame: a white sidebar and top bar around one white page. */
const RAIL_EXPANDED = 236;
const RAIL_COLLAPSED = 80;
/** Below this width the rail starts as icons only; people can still expand it. */
const RAIL_AUTO_EXPAND = 1200;
/** From this width the top bar also names the account beside its photo. */
const ACCOUNT_NAME_FROM = 1240;
const TOPBAR_HEIGHT = 68;
/** Extra side padding around the page, on top of each page's own padding. */
const CANVAS_INSET = 12;
/** How far the phone dock floats from the screen edges. */
const DOCK_MARGIN = 10;
const MOBILE_TOPBAR_HEIGHT = APP_HEADER_HEIGHT;
const MOBILE_DOCK_HEIGHT = 64;
/** Unfocused tabs stay mounted on web; `display: none` hides them completely (nothing inside can override it). */
const HIDDEN_SCENE: ViewStyle = { display: 'none' };
/** Tab changes fade in briefly unless the person asks for reduced motion. */
const REDUCED_MOTION = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Role = UserProfile['role'];

type NavItem = {
  key: string;
  label: string;
  href: Href;
  icon: AcademicIconName;
  path: string;
  tab?: string;
  /** Other paths that belong to this item, such as the screens listed under Services. */
  matches?: readonly string[];
};

/** A group without a visible heading keeps its title as an accessible name. `foot` groups sit at the bottom of the rail. */
type NavGroup = { title: string; hideTitle?: boolean; foot?: boolean; items: NavItem[] };

const icon = (web: string, ios: string): AcademicIconName => ({ ios, android: web, web } as AcademicIconName);

const ITEMS = {
  home: (label: string): NavItem => ({ key: 'home', label, href: '/', path: '/', icon: icon('home', 'house') }),
  requests: { key: 'requests', label: 'My requests', href: '/tickets', path: '/tickets', icon: icon('assignment', 'doc.text') },
  services: {
    key: 'services', label: 'Services', href: '/services' as Href, path: '/services', icon: icon('grid_view', 'square.grid.2x2'),
    matches: ['/explore', '/calendar', '/classes', '/documents', '/faq', '/chatbot'],
  },
  assistant: { key: 'assistant', label: 'Ask CAS AI', href: '/chatbot', path: '/chatbot', icon: icon('auto_awesome', 'sparkles') },
  faq: { key: 'faq', label: 'FAQ', href: '/faq', path: '/faq', icon: icon('menu_book', 'book') },
  updates: { key: 'updates', label: 'Updates', href: '/explore', path: '/explore', icon: icon('campaign', 'megaphone') },
  calendar: { key: 'calendar', label: 'Academic calendar', href: '/calendar' as Href, path: '/calendar', icon: icon('calendar_today', 'calendar') },
  queue: { key: 'queue', label: 'Advising queue', href: '/admin?tab=tickets' as Href, path: '/admin', tab: 'tickets', icon: icon('assignment', 'list.bullet.clipboard') },
  docQueue: { key: 'docQueue', label: 'Document requests', href: '/admin?tab=documents' as Href, path: '/admin', tab: 'documents', icon: icon('description', 'doc') },
  announce: { key: 'announce', label: 'Announcements', href: '/admin?tab=announce' as Href, path: '/admin', tab: 'announce', icon: icon('campaign', 'megaphone') },
  registry: { key: 'registry', label: 'Student Registry', href: '/admin?tab=registry' as Href, path: '/admin', tab: 'registry', icon: icon('badge', 'person.text.rectangle') },
  users: { key: 'users', label: 'Accounts', href: '/admin?tab=users' as Href, path: '/admin', tab: 'users', icon: icon('manage_accounts', 'person.2') },
  audit: { key: 'audit', label: 'Audit log', href: '/admin?tab=audit' as Href, path: '/admin', tab: 'audit', icon: icon('verified_user', 'checkmark.shield') },
  knowledge: { key: 'knowledge', label: 'AI knowledge base', href: '/admin?tab=knowledge' as Href, path: '/admin', tab: 'knowledge', icon: icon('library_books', 'books.vertical') },
  rooms: { key: 'rooms', label: 'Rooms', href: '/admin?tab=rooms' as Href, path: '/admin', tab: 'rooms', icon: icon('domain', 'building.2') },
  analytics: { key: 'analytics', label: 'Analytics', href: '/analytics', path: '/analytics', icon: icon('analytics', 'chart.bar') },
  profile: { key: 'profile', label: 'Profile & settings', href: '/profile', path: '/profile', icon: icon('person', 'person') },
} satisfies Record<string, NavItem | ((label: string) => NavItem)>;

export function navigationGroups(role: Role, canUseAssistant: boolean): NavGroup[] {
  const support = { title: 'Support', hideTitle: true, foot: true, items: [...(canUseAssistant && assistantAllowed(role) ? [ITEMS.assistant] : []), ITEMS.faq] };
  // The inbox opens from the bell in the top bar, for every role.
  const account = { title: 'Account', hideTitle: true, foot: true, items: [ITEMS.profile] };
  switch (role) {
    case 'student':
      // Same four destinations as the phone (specification §18); the rest is listed under Services.
      return [
        { title: 'Workspace', hideTitle: true, items: [ITEMS.home('Home'), ITEMS.requests, ITEMS.services] },
        account,
      ];
    case 'faculty':
      return [
        { title: 'Workspace', hideTitle: true, items: [ITEMS.home('Overview')] },
        { title: 'Communication', items: [ITEMS.updates, ITEMS.calendar] },
        support,
        account,
      ];
    case 'staff':
      return [
        { title: 'Workspace', hideTitle: true, items: [ITEMS.home('Overview')] },
        { title: 'Operations', items: [ITEMS.queue, ITEMS.docQueue, ITEMS.rooms] },
        { title: 'Communication', items: [ITEMS.announce, ITEMS.calendar] },
        support,
        account,
      ];
    case 'super_admin':
    default:
      return [
        { title: 'Workspace', hideTitle: true, items: [ITEMS.home('Overview')] },
        { title: 'Operations', items: [ITEMS.queue, ITEMS.docQueue] },
        { title: 'Communication', items: [ITEMS.announce, ITEMS.calendar] },
        { title: 'Insights', items: [ITEMS.analytics] },
        { title: 'Administration', items: [ITEMS.registry, ITEMS.users, ITEMS.knowledge, ITEMS.rooms, ITEMS.audit] },
        support,
        account,
      ];
  }
}

function mobileItems(role: Role): NavItem[] {
  switch (role) {
    case 'student': return [ITEMS.home('Home'), { ...ITEMS.requests, label: 'Requests' }, ITEMS.services, { ...ITEMS.profile, label: 'Profile' }];
    case 'faculty': return [ITEMS.home('Overview'), ITEMS.updates, { ...ITEMS.calendar, label: 'Calendar' }, { ...ITEMS.profile, label: 'Profile' }];
    case 'staff': return [ITEMS.home('Overview'), { ...ITEMS.queue, label: 'Queue' }, { ...ITEMS.announce, label: 'Notices' }, { ...ITEMS.profile, label: 'Profile' }];
    default: return [ITEMS.home('Overview'), { ...ITEMS.queue, label: 'Queue' }, ITEMS.analytics, { ...ITEMS.profile, label: 'Profile' }];
  }
}

const ROLE_LABEL: Record<Role, string> = {
  student: 'Student',
  faculty: 'Faculty',
  staff: 'CAS office staff',
  super_admin: 'Super administrator',
};

/** Browser tab titles for screens whose name is not a navigation label. */
const SCREEN_TITLE: Record<string, string> = {
  '/explore': 'Updates',
  '/calendar': 'Academic calendar',
  '/notifications': 'Inbox',
  '/profile': 'Profile and settings',
  '/chatbot': 'Ask CAS AI',
  '/faq': 'Frequently asked questions',
  '/documents': 'Document requests',
  '/classes': 'Class schedule',
};

function useScreenTitle(pathname: string, activeLabel: string | undefined) {
  const name = pathname.startsWith('/ticket/') ? 'Advising request' : SCREEN_TITLE[pathname] ?? activeLabel;
  useEffect(() => {
    document.title = name ? `${name} | CAS Assist` : 'CAS Assist';
    return () => { document.title = 'CAS Assist'; };
  }, [name]);
}

const RailContext = createContext<{ collapsed: boolean; setCollapsed: Dispatch<SetStateAction<boolean | null>> }>({
  collapsed: false,
  setCollapsed: () => undefined,
});

function isActive(item: NavItem, pathname: string, tab: string | undefined) {
  if (item.matches?.includes(pathname)) return true;
  if (item.path === '/') return pathname === '/' || pathname === '';
  if (item.path === '/admin') return pathname === '/admin' && (tab ?? 'tickets') === item.tab;
  if (item.path === '/tickets') return pathname === '/tickets' || pathname.startsWith('/ticket/');
  return pathname === item.path;
}

function isFullScreenRoute(pathname: string) {
  return pathname === '/chatbot' || pathname === '/faq' || pathname.startsWith('/ticket/');
}

function useShellState() {
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ tab?: string | string[] }>();
  const tab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  return { pathname, tab };
}

export default function AppTabs() {
  const { width } = useWindowDimensions();
  const { colors } = useAppTheme();
  const pathname = usePathname();
  const desktop = width >= Layout.wideBreakpoint;
  // `null` follows the window width; a person's choice sticks for the session.
  const [manualCollapsed, setManualCollapsed] = useState<boolean | null>(null);
  const collapsed = manualCollapsed ?? width < RAIL_AUTO_EXPAND;
  const { profile } = useAuth();
  const role = profile?.role ?? 'student';
  const isStudent = role === 'student';
  const isStaff = role === 'staff';
  const isSuperAdmin = role === 'super_admin';
  const rail = collapsed ? RAIL_COLLAPSED : RAIL_EXPANDED;
  const mobileFullScreen = !desktop && isFullScreenRoute(pathname);

  return (
    <RailContext.Provider value={{ collapsed, setCollapsed: setManualCollapsed }}>
      <Tabs
        tabBar={() => <WorkspaceNavigation />}
        screenOptions={({ navigation }) => ({
          headerShown: false,
          ...(REDUCED_MOTION ? { animation: 'none' as const } : TabTransition),
          sceneStyle: [
            desktop
              ? {
                  backgroundColor: colors.page,
                  marginLeft: rail,
                  paddingTop: TOPBAR_HEIGHT,
                  paddingHorizontal: CANVAS_INSET,
                }
              : [
                  { backgroundColor: colors.page },
                  mobileFullScreen ? null : { paddingTop: MOBILE_TOPBAR_HEIGHT, paddingBottom: MOBILE_DOCK_HEIGHT + DOCK_MARGIN * 2 },
                ],
            // On web the navigator keeps visited tabs mounted underneath the active one;
            // `display: none` removes them from view, the tab order and the accessibility tree.
            navigation.isFocused() ? null : HIDDEN_SCENE,
          ],
        })}>
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Protected guard={isStaff || isSuperAdmin}>
          <Tabs.Screen name="admin" options={{ title: 'Management' }} />
        </Tabs.Protected>
        <Tabs.Protected guard={isSuperAdmin}>
          <Tabs.Screen name="analytics" options={{ title: 'Analytics' }} />
        </Tabs.Protected>
        <Tabs.Protected guard={isStudent}>
          <Tabs.Screen name="tickets" options={{ title: 'Requests' }} />
          <Tabs.Screen name="services" options={{ title: 'Services' }} />
        </Tabs.Protected>
        <Tabs.Screen name="explore" options={{ title: 'Updates' }} />
        <Tabs.Screen name="calendar" options={{ title: 'Calendar' }} />
        <Tabs.Screen name="notifications" options={{ title: 'Inbox' }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
        <Tabs.Screen name="chatbot" options={{ href: null }} />
        <Tabs.Screen name="faq" options={{ href: null }} />
        <Tabs.Screen name="ticket/[id]" options={{ href: null }} />
        <Tabs.Screen name="reset-password" options={{ href: null }} />
        <Tabs.Screen name="activate" options={{ href: null }} />
        <Tabs.Protected guard={isStudent}>
          <Tabs.Screen name="documents" options={{ href: null }} />
          <Tabs.Screen name="classes" options={{ href: null }} />
        </Tabs.Protected>
      </Tabs>
    </RailContext.Provider>
  );
}

function WorkspaceNavigation() {
  const { width } = useWindowDimensions();
  const desktop = width >= Layout.wideBreakpoint;
  const { pathname } = useShellState();
  if (!desktop) {
    if (isFullScreenRoute(pathname)) return null;
    return (
      <>
        <MobileTopBar />
        <MobileNavigation />
      </>
    );
  }
  return <DesktopNavigation />;
}

type Tip = { label: string; top: number };
type Mark = { top: number; height: number; settled: boolean };

function rectOf(node: unknown) {
  return (node as { getBoundingClientRect?: () => DOMRect } | null)?.getBoundingClientRect?.() ?? null;
}

/**
 * Where the selection pill sits in the rail. It travels from the previous item to the new one, and is
 * placed without moving the first time and whenever the rail changes width.
 */
function useNavMark(activeKey: string | undefined, layoutKey: string) {
  const frame = useRef<View>(null);
  const links = useRef(new Map<string, View>());
  const lastLayout = useRef(layoutKey);
  const [mark, setMark] = useState<Mark | null>(null);

  useLayoutEffect(() => {
    const link = activeKey ? rectOf(links.current.get(activeKey)) : null;
    const box = rectOf(frame.current);
    const sameLayout = lastLayout.current === layoutKey;
    lastLayout.current = layoutKey;
    setMark(previous => (link && box ? { top: link.top - box.top, height: link.height, settled: previous !== null && sameLayout } : null));
  }, [activeKey, layoutKey]);

  function register(key: string, node: View | null) {
    if (node) links.current.set(key, node);
    else links.current.delete(key);
  }

  return { frame, mark, register };
}

/** The one thing each role starts most often, always in the same corner. */
const PRIMARY_ACTION: Record<Role, { label: string; href: Href }> = {
  student: { label: 'New request', href: '/tickets?compose=1' as Href },
  faculty: { label: 'Post room change', href: '/?post=room-change' as Href },
  staff: { label: 'New announcement', href: '/admin?tab=announce' as Href },
  super_admin: { label: 'New announcement', href: '/admin?tab=announce' as Href },
};

const RAIL_REQUESTS = 4;

/** A student's open requests for the sidebar, read again whenever they move to another page. */
function useRailRequests(studentId: string | undefined, pathname: string) {
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  useEffect(() => {
    if (!studentId) return;
    let current = true;
    void fetchOpenRequests(studentId, RAIL_REQUESTS).then(({ data }) => {
      if (current && data) setRequests(data as OpenRequest[]);
    });
    return () => { current = false; };
  }, [studentId, pathname]);
  return requests;
}

function DesktopNavigation() {
  const { colors, resolvedTheme, setPreference } = useAppTheme();
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { pathname, tab } = useShellState();
  const { collapsed, setCollapsed } = useContext(RailContext);
  const [tip, setTip] = useState<Tip | null>(null);
  const role = profile?.role ?? 'student';
  const canAct = Boolean(profile?.hasActiveCasAccess);
  const groups = navigationGroups(role, canAct);
  const allItems = groups.flatMap(group => group.items);
  const active = allItems.find(item => isActive(item, pathname, tab));
  useScreenTitle(pathname, active?.label);
  const requests = useRailRequests(role === 'student' ? profile?.id : undefined, pathname);
  const { frame, mark, register } = useNavMark(active?.key, `${collapsed}:${allItems.length}:${requests.length}`);
  const rail = collapsed ? RAIL_COLLAPSED : RAIL_EXPANDED;
  const name = profile?.display_name ?? profile?.email ?? 'Signed in';
  const photoUrl = useProfilePhotoUrl(profile?.avatarPath);
  const showTip = collapsed ? setTip : () => undefined;
  const primary = PRIMARY_ACTION[role];

  const renderGroup = (group: NavGroup, index: number) => (
    <View key={group.title} style={styles.navGroup}>
      {index > 0 && (collapsed || group.hideTitle) ? <View style={[styles.navGroupRule, { backgroundColor: colors.railRule }]} /> : null}
      {collapsed || group.hideTitle ? null : <Text aria-hidden style={[styles.navGroupTitle, { color: colors.navy }]}>{group.title}</Text>}
      <View role="list" aria-label={group.title} style={styles.navList}>
        {group.items.map(item => (
          <View key={item.key} role="listitem">
            <RailLink
              item={item}
              active={active?.key === item.key}
              collapsed={collapsed}
              register={register}
              onTip={showTip}
              onPress={() => router.navigate(item.href)}
            />
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <View nativeID="app-tab-bar" pointerEvents="box-none" style={styles.desktopLayer}>
      <View nativeID="app-rail" role="navigation" aria-label="Main" style={[styles.rail, { width: rail, backgroundColor: colors.rail, borderRightColor: colors.railRule }]}>
        <View style={[styles.brand, collapsed && styles.brandCollapsed]}>
          <SealMark size={38} />
          {!collapsed ? <Text style={[styles.brandName, { color: colors.navy }]} numberOfLines={1}>CAS Assist</Text> : null}
        </View>

        <ScrollView style={styles.navScroll} contentContainerStyle={styles.navScrollContent} showsVerticalScrollIndicator={false}>
          <View ref={frame} style={[styles.navContent, collapsed && styles.navContentCollapsed]}>
            {mark ? (
              <View
                pointerEvents="none"
                style={[
                  styles.navMark,
                  collapsed ? styles.navMarkCollapsed : null,
                  mark.settled && TRAVEL,
                  { height: mark.height, backgroundColor: colors.railActive, transform: [{ translateY: mark.top }] },
                ]}
              />
            ) : null}
            {groups.filter(group => !group.foot).map(renderGroup)}
            {!collapsed && role === 'student' && (requests.length > 0 || canAct) ? (
              <RailRequests requests={requests} canStart={canAct} pathname={pathname} />
            ) : null}
            <View style={styles.navSpacer} />
            {groups.filter(group => group.foot).map(group => renderGroup(group, 0))}
            <RailAction label="Sign out" iconName={icon('logout', 'rectangle.portrait.and.arrow.right')} collapsed={collapsed} onTip={showTip} onPress={() => { void signOut(); }} />
          </View>
        </ScrollView>
      </View>

      <View role="banner" style={[styles.topbar, { left: rail, backgroundColor: colors.page, borderBottomColor: colors.border }]}>
        <TopIconButton
          label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          iconName={icon('view_sidebar', 'sidebar.left')}
          onPress={() => setCollapsed(!collapsed)}
        />
        <TopSearch role={role} />
        <View style={styles.topbarActions}>
          {profile?.state === 'archived_read_only' ? (
            <View style={[styles.readOnlyPill, { backgroundColor: colors.warningBg }]}>
              <Text style={[styles.readOnlyText, { color: colors.warning }]}>Read-only account</Text>
            </View>
          ) : null}
          {canAct ? (
            <ActionButton label={primary.label} size="sm" icon={icon('add', 'plus')} onPress={() => router.navigate(primary.href)} style={styles.topPrimary} />
          ) : null}
          <TopIconButton
            label={resolvedTheme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            iconName={resolvedTheme === 'dark' ? icon('light_mode', 'sun.max') : icon('dark_mode', 'moon')}
            onPress={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
          />
          <NotificationBell />
          <Pressable
            onPress={() => router.navigate('/profile')}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${ROLE_LABEL[role]}. Open profile and settings`}
            style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
              styles.topAccount,
              INTERACTIVE_TRANSITION,
              state.hovered && { backgroundColor: colors.railHover },
              state.pressed && styles.pressed,
            ]}>
            <Avatar name={name} size={36} photoUrl={photoUrl} />
            {width >= ACCOUNT_NAME_FROM ? (
              <View style={styles.topAccountCopy}>
                <Text style={[styles.topAccountName, { color: colors.navy }]} numberOfLines={1}>{name}</Text>
                <Text style={[styles.topAccountRole, { color: colors.textSecondary }]} numberOfLines={1}>{ROLE_LABEL[role]}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      {tip ? (
        <View key={tip.label} pointerEvents="none" style={[styles.tip, styles.tipArrives, { top: tip.top - 15, left: rail + 8, backgroundColor: colors.navy, boxShadow: colors.elevation2 } as ViewStyle]}>
          <Text style={[styles.tipText, { color: colors.page }]} numberOfLines={1}>{tip.label}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The student's open requests, each with its stage color, and a way to start another. */
function RailRequests({ requests, canStart, pathname }: { requests: OpenRequest[]; canStart: boolean; pathname: string }) {
  const { colors } = useAppTheme();
  const { labelOf } = useTicketCategories();
  const router = useRouter();
  return (
    <View style={[styles.navGroup, styles.requestsGroup, { borderTopColor: colors.railRule }]}>
      <View style={styles.requestsHead}>
        <Text aria-hidden style={[styles.navGroupTitle, styles.requestsTitle, { color: colors.navy }]}>Open requests</Text>
        {canStart ? (
          <Pressable
            onPress={() => router.navigate('/tickets?compose=1' as Href)}
            accessibilityRole="link"
            accessibilityLabel="Start a new request"
            style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.requestsAdd, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: colors.railHover }, state.pressed && styles.pressed]}>
            <AcademicIcon name={icon('add', 'plus')} size={17} color={colors.navy} />
          </Pressable>
        ) : null}
      </View>
      {requests.length === 0 ? (
        <Text style={[styles.requestsEmpty, { color: colors.railMuted }]}>None right now</Text>
      ) : (
        <View role="list" aria-label="Open requests" style={styles.navList}>
          {requests.map(request => {
            const here = pathname === `/ticket/${request.id}`;
            return (
              <View key={request.id} role="listitem">
                <Pressable
                  onPress={() => router.navigate(`/ticket/${request.id}` as Href)}
                  accessibilityRole="link"
                  accessibilityLabel={`${labelOf(request.category)}, ${requestReference(request)}, ${isTicketStatus(request.status) ? STATUS_LABEL[request.status] : 'Unknown status'}`}
                  {...(here ? CURRENT_PAGE : null)}
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                    styles.navLink,
                    INTERACTIVE_TRANSITION,
                    { backgroundColor: here || state.hovered ? colors.railHover : 'transparent' },
                    state.pressed && styles.pressed,
                  ]}>
                  <View style={styles.requestMarkSlot}>
                    <View style={[styles.requestMark, { backgroundColor: ticketStatusColor(request.status, colors) }]} />
                  </View>
                  <Text style={[styles.navLabel, { color: here ? colors.navy : colors.railText }, here && styles.navLabelActive]} numberOfLines={1}>{labelOf(request.category)}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** Reads a web element's vertical center so the rail tooltip can line up with it. */
function centerOf(node: unknown) {
  const element = node as { getBoundingClientRect?: () => { top: number; height: number } } | null;
  const rect = element?.getBoundingClientRect?.();
  return rect ? rect.top + rect.height / 2 : null;
}

function RailLink({ item, active, collapsed, register, onTip, onPress }: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  register: (key: string, node: View | null) => void;
  onTip: (tip: Tip | null) => void;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const ref = useRef<View>(null);
  const reveal = () => {
    const top = centerOf(ref.current);
    if (top !== null) onTip({ label: item.label, top });
  };
  return (
    <Pressable
      ref={node => { ref.current = node; register(item.key, node); }}
      onPress={onPress}
      onHoverIn={reveal}
      onHoverOut={() => onTip(null)}
      onFocus={reveal}
      onBlur={() => onTip(null)}
      accessibilityRole="link"
      accessibilityLabel={item.label}
      {...(active ? CURRENT_PAGE : null)}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.navLink,
        collapsed && styles.navLinkCollapsed,
        INTERACTIVE_TRANSITION,
        { backgroundColor: !active && state.hovered ? colors.railHover : 'transparent' },
        state.pressed && styles.pressed,
      ]}>
      <AcademicIcon name={item.icon} size={19} color={active ? colors.railActiveText : colors.railMuted} />
      {!collapsed ? (
        <Text style={[styles.navLabel, LABEL_FADE, { color: active ? colors.railActiveText : colors.railText }, active && styles.navLabelActive]} numberOfLines={1}>
          {item.label}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** A sidebar row that does something instead of going somewhere. */
function RailAction({ label, iconName, collapsed, onTip, onPress }: {
  label: string;
  iconName: AcademicIconName;
  collapsed: boolean;
  onTip: (tip: Tip | null) => void;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const ref = useRef<View>(null);
  const reveal = () => {
    const top = centerOf(ref.current);
    if (top !== null) onTip({ label, top });
  };
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onHoverIn={reveal}
      onHoverOut={() => onTip(null)}
      onFocus={reveal}
      onBlur={() => onTip(null)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.navLink,
        collapsed && styles.navLinkCollapsed,
        INTERACTIVE_TRANSITION,
        { backgroundColor: state.hovered ? colors.railHover : 'transparent' },
        state.pressed && styles.pressed,
      ]}>
      <AcademicIcon name={iconName} size={19} color={colors.railMuted} />
      {collapsed ? null : <Text style={[styles.navLabel, { color: colors.railText }]} numberOfLines={1}>{label}</Text>}
    </Pressable>
  );
}

function TopIconButton({ label, iconName, onPress }: { label: string; iconName: AcademicIconName; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.topIconButton,
        INTERACTIVE_TRANSITION,
        { backgroundColor: state.hovered ? colors.railHover : 'transparent' },
        state.pressed && styles.pressed,
      ]}>
      <AcademicIcon name={iconName} size={19} color={colors.navy} />
    </Pressable>
  );
}

function MobileTopBar() {
  const { resolvedTheme, setPreference } = useAppTheme();
  return (
    <View nativeID="app-top-bar" role="banner" style={styles.mobileTop}>
      <AppHeader
        trailing={(
          <TopIconButton
            label={resolvedTheme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            iconName={resolvedTheme === 'dark' ? icon('light_mode', 'sun.max') : icon('dark_mode', 'moon')}
            onPress={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
          />
        )}
      />
    </View>
  );
}

function MobileNavigation() {
  const { colors } = useAppTheme();
  const { profile } = useAuth();
  const router = useRouter();
  const { pathname, tab } = useShellState();
  const items = mobileItems(profile?.role ?? 'student');
  const activeIndex = items.findIndex(item => isActive(item, pathname, tab));
  useScreenTitle(pathname, items[activeIndex]?.label);

  return (
    <View
      nativeID="app-tab-bar"
      role="navigation"
      aria-label="Main"
      style={[styles.mobileBar, { backgroundColor: colors.rail, borderColor: colors.railRule, boxShadow: colors.elevation2 } as ViewStyle]}>
      <View role="list" style={styles.mobileItems}>
        {activeIndex >= 0 ? (
          // One slot wide, so moving by whole slots needs no measuring.
          <View
            aria-hidden
            pointerEvents="none"
            style={[styles.mobileMark, TRAVEL, { width: `${100 / items.length}%`, transform: [{ translateX: `${activeIndex * 100}%` }] }]}>
            <View style={[styles.mobileIconWrap, { backgroundColor: colors.railActive }]} />
            <View style={styles.mobileLabelSpace} />
          </View>
        ) : null}
        {items.map((item, index) => {
          const active = index === activeIndex;
          return (
            <View key={item.key} role="listitem" style={styles.mobileSlot}>
              <Pressable
                onPress={() => router.navigate(item.href)}
                accessibilityRole="link"
                accessibilityLabel={item.label}
                {...(active ? CURRENT_PAGE : null)}
                style={({ pressed }) => [styles.mobileItem, INTERACTIVE_TRANSITION, pressed && styles.pressed]}>
                <View style={styles.mobileIconWrap}>
                  <AcademicIcon name={item.icon} size={20} color={active ? colors.railActiveText : colors.railMuted} />
                </View>
                <Text style={[styles.mobileLabel, LABEL_FADE, { color: active ? colors.navy : colors.railMuted }, active && styles.navLabelActive]} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** The selection pill travels; its label changes color with it. */
const TRAVEL = {
  transitionProperty: 'transform',
  transitionDuration: `${Motion.reveal}ms`,
  transitionTimingFunction: Motion.easeOut,
} as ViewStyle;
const LABEL_FADE = { transitionProperty: 'color', transitionDuration: `${Motion.press}ms` } as TextStyle;
/** React Native has no `aria-current`; react-native-web passes it through. */
const CURRENT_PAGE = { 'aria-current': 'page' } as object;

const styles = StyleSheet.create({
  pressed: { opacity: 0.8 },
  desktopLayer: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 20, pointerEvents: 'box-none' },
  rail: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRightWidth: 1, zIndex: 2 },
  brand: { height: TOPBAR_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, marginBottom: 8 },
  brandCollapsed: { justifyContent: 'center', paddingHorizontal: 0 },
  brandName: { flex: 1, minWidth: 0, fontFamily: Fonts.display, fontSize: 21, lineHeight: 26, fontWeight: '600', letterSpacing: -0.4 },
  navScroll: { flex: 1 },
  navScrollContent: { flexGrow: 1, paddingBottom: 16 },
  navContent: { flexGrow: 1, paddingHorizontal: 14, gap: 10 },
  navContentCollapsed: { paddingHorizontal: 0, alignItems: 'center', gap: 6 },
  navMark: { position: 'absolute', top: 0, left: 14, right: 14, borderRadius: Radius.control },
  navMarkCollapsed: { left: (RAIL_COLLAPSED - NAV_PILL.width) / 2, right: (RAIL_COLLAPSED - NAV_PILL.width) / 2 },
  navGroup: { alignItems: 'stretch' },
  navList: { gap: 2 },
  navSpacer: { flexGrow: 1, minHeight: 8 },
  navGroupTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600', paddingHorizontal: 12, marginTop: 6, marginBottom: 4 },
  navGroupRule: { height: 1, width: 28, alignSelf: 'center', marginVertical: 6 },
  navLink: { minHeight: 38, borderRadius: Radius.control, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  navLinkCollapsed: { width: NAV_PILL.width, height: 40, minHeight: 40, justifyContent: 'center', paddingHorizontal: 0, gap: 0 },
  navLabel: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 20, fontWeight: '400' },
  navLabelActive: { fontWeight: '600' },
  requestsGroup: { borderTopWidth: 1, marginHorizontal: -14, marginTop: 10, paddingHorizontal: 14, paddingTop: 14 },
  requestsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 6, marginBottom: 2 },
  requestsTitle: { marginTop: 0, marginBottom: 0 },
  requestsAdd: { width: 32, height: 32, borderRadius: Radius.control, alignItems: 'center', justifyContent: 'center' },
  requestsEmpty: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, paddingHorizontal: 12, paddingVertical: 6 },
  requestMarkSlot: { width: 19, alignItems: 'center' },
  requestMark: { width: 13, height: 13, borderRadius: 3 },
  topbar: { position: 'absolute', right: 0, top: 0, height: TOPBAR_HEIGHT, paddingLeft: 16, paddingRight: 20, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, zIndex: 3 },
  topbarActions: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  topPrimary: { marginRight: 8 },
  readOnlyPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill, marginRight: 4 },
  readOnlyText: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, fontWeight: '600' },
  topIconButton: { width: 40, height: 40, borderRadius: Radius.control, alignItems: 'center', justifyContent: 'center' },
  topAccount: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginLeft: 6, paddingHorizontal: 6, borderRadius: Radius.control },
  topAccountCopy: { maxWidth: 170, minWidth: 0 },
  topAccountName: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 19, fontWeight: '600' },
  topAccountRole: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17 },
  tipArrives: { animationKeyframes: 'cas-tip', animationDuration: '125ms', animationTimingFunction: Motion.easeOut } as ViewStyle,
  tip: { position: 'absolute', height: 30, paddingHorizontal: 12, borderRadius: Radius.chip, justifyContent: 'center', zIndex: 30 },
  tipText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, fontWeight: '600' },
  mobileTop: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
  mobileBar: { position: 'absolute', left: DOCK_MARGIN, right: DOCK_MARGIN, bottom: DOCK_MARGIN, minHeight: MOBILE_DOCK_HEIGHT, borderRadius: Radius.panel, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 4, paddingTop: 6, paddingBottom: 6, zIndex: 20 },
  mobileItems: { flexDirection: 'row' },
  mobileSlot: { flex: 1 },
  mobileItem: { alignItems: 'center', gap: 3, minHeight: 52, justifyContent: 'center' },
  mobileMark: { position: 'absolute', top: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 3 },
  mobileIconWrap: { ...NAV_PILL, alignItems: 'center', justifyContent: 'center' },
  mobileLabelSpace: { height: 15 },
  mobileLabel: { fontFamily: Fonts.sans, fontSize: 12, lineHeight: 15, fontWeight: '500' },
});
