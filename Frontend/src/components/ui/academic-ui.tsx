import { SymbolView } from 'expo-symbols';
import type { LucideIcon } from 'lucide-react-native';
import Activity from 'lucide-react-native/icons/activity';
import Archive from 'lucide-react-native/icons/archive';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import ArrowUp from 'lucide-react-native/icons/arrow-up';
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right';
import BadgeCheck from 'lucide-react-native/icons/badge-check';
import Bell from 'lucide-react-native/icons/bell';
import BellDot from 'lucide-react-native/icons/bell-dot';
import BookOpen from 'lucide-react-native/icons/book-open';
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business';
import Building2 from 'lucide-react-native/icons/building';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import CalendarPlus from 'lucide-react-native/icons/calendar-plus';
import ChartBar from 'lucide-react-native/icons/chart-bar';
import Camera from 'lucide-react-native/icons/camera';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import Circle from 'lucide-react-native/icons/circle';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import CheckCircle2 from 'lucide-react-native/icons/circle-check-big';
import CircleHelp from 'lucide-react-native/icons/circle-question-mark';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import Clock3 from 'lucide-react-native/icons/clock-3';
import Contrast from 'lucide-react-native/icons/contrast';
import Database from 'lucide-react-native/icons/database';
import Eye from 'lucide-react-native/icons/eye';
import FileText from 'lucide-react-native/icons/file-text';
import FileUp from 'lucide-react-native/icons/file-up';
import Flag from 'lucide-react-native/icons/flag';
import GraduationCap from 'lucide-react-native/icons/graduation-cap';
import Hourglass from 'lucide-react-native/icons/hourglass';
import House from 'lucide-react-native/icons/house';
import Inbox from 'lucide-react-native/icons/inbox';
import Info from 'lucide-react-native/icons/info';
import Landmark from 'lucide-react-native/icons/landmark';
import LayoutGrid from 'lucide-react-native/icons/layout-grid';
import LibraryBig from 'lucide-react-native/icons/library-big';
import List from 'lucide-react-native/icons/list';
import Lock from 'lucide-react-native/icons/lock';
import LogOut from 'lucide-react-native/icons/log-out';
import Mail from 'lucide-react-native/icons/mail';
import MapPin from 'lucide-react-native/icons/map-pin';
import Megaphone from 'lucide-react-native/icons/megaphone';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import MessageSquareText from 'lucide-react-native/icons/message-square-text';
import Moon from 'lucide-react-native/icons/moon';
import NotebookPen from 'lucide-react-native/icons/notebook-pen';
import PanelLeft from 'lucide-react-native/icons/panel-left';
import Paperclip from 'lucide-react-native/icons/paperclip';
import Pencil from 'lucide-react-native/icons/pencil';
import Pin from 'lucide-react-native/icons/pin';
import Plus from 'lucide-react-native/icons/plus';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import Search from 'lucide-react-native/icons/search';
import Send from 'lucide-react-native/icons/send';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Square from 'lucide-react-native/icons/square';
import SquareCheckBig from 'lucide-react-native/icons/square-check-big';
import Sun from 'lucide-react-native/icons/sun';
import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import User from 'lucide-react-native/icons/user';
import UserCog from 'lucide-react-native/icons/user-cog';
import UserPlus from 'lucide-react-native/icons/user-plus';
import UserSearch from 'lucide-react-native/icons/user-search';
import Users from 'lucide-react-native/icons/users';
import X from 'lucide-react-native/icons/x';
import { Children, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { BrandColors, Fonts, Layout, MaxContentWidth, Motion, Radius, ReadableWidth, Shadows, Spacing, TypeScale, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import {
  STATUS_LABEL,
  TICKET_STATUSES,
  isTicketStatus,
  statusIndex,
  type TicketStatus,
} from '@/lib/tickets';

export type AcademicIconName = ComponentProps<typeof SymbolView>['name'];

const ICONS: Record<string, LucideIcon> = {
  account_balance: Landmark,
  activity: Activity,
  add: Plus,
  add_a_photo: Camera,
  analytics: ChartBar,
  archive: Archive,
  arrow_back: ArrowLeft,
  arrow_forward: ArrowRight,
  arrow_outward: ArrowUpRight,
  arrow_upward: ArrowUp,
  assignment: ClipboardList,
  attach_file: Paperclip,
  auto_awesome: Sparkles,
  badge: BadgeCheck,
  calendar_month: CalendarDays,
  calendar_today: CalendarDays,
  campaign: Megaphone,
  chat_bubble: MessageCircle,
  check: Check,
  check_box: SquareCheckBig,
  check_box_outline_blank: Square,
  check_circle: CheckCircle2,
  chevron_left: ChevronLeft,
  chevron_right: ChevronRight,
  close: X,
  contrast: Contrast,
  dark_mode: Moon,
  database: Database,
  description: FileText,
  domain: Building2,
  edit: Pencil,
  edit_note: NotebookPen,
  event: CalendarPlus,
  expand_less: ChevronUp,
  expand_more: ChevronDown,
  flag: Flag,
  forum: MessageSquareText,
  format_list_bulleted: List,
  grid_view: LayoutGrid,
  groups: Users,
  home: House,
  hourglass_empty: Hourglass,
  inbox: Inbox,
  info: Info,
  keyboard_arrow_down: ChevronDown,
  keyboard_arrow_up: ChevronUp,
  library_books: LibraryBig,
  light_mode: Sun,
  location_on: MapPin,
  lock: Lock,
  logout: LogOut,
  mail: Mail,
  manage_accounts: UserCog,
  menu_book: BookOpen,
  notifications: Bell,
  notifications_active: BellDot,
  person: User,
  person_add: UserPlus,
  person_search: UserSearch,
  priority_high: CircleAlert,
  push_pin: Pin,
  radio_button_unchecked: Circle,
  refresh: RefreshCw,
  restart_alt: RefreshCw,
  schedule: Clock3,
  school: GraduationCap,
  search: Search,
  send: Send,
  task_alt: CheckCircle2,
  tune: SlidersHorizontal,
  upload_file: FileUp,
  verified_user: ShieldCheck,
  view_sidebar: PanelLeft,
  visibility: Eye,
  warning: TriangleAlert,
  work: BriefcaseBusiness,
};

/** Static light palette for module-level styles. Prefer `useAppTheme().colors` in render. */
export const Academic = BrandColors;

type Colors = ThemeColors;

const isWeb = process.env.EXPO_OS === 'web';

/** Short, decisive feedback for anything a person presses or selects (web). */
export const INTERACTIVE_TRANSITION = isWeb
  ? ({
      transitionProperty: 'background-color, border-color, box-shadow, transform, opacity',
      transitionDuration: `${Motion.press}ms`,
      transitionTimingFunction: Motion.easeOut,
    } as ViewStyle)
  : null;

/** Something travelling or changing in place, such as a lifecycle stage (web). */
export const MOVE_TRANSITION = isWeb
  ? ({
      transitionProperty: 'transform, background-color, border-color, box-shadow',
      transitionDuration: `${Motion.move}ms`,
      transitionTimingFunction: Motion.easeInOut,
    } as ViewStyle)
  : null;

type InteractionState = PressableStateCallbackType & { hovered?: boolean };

/** Feedback for a pressable list row: the fill answers the pointer, nothing moves. */
export function rowFeedback(colors: Colors, state: InteractionState): StyleProp<ViewStyle> {
  return [
    INTERACTIVE_TRANSITION,
    { backgroundColor: state.pressed ? colors.muted : state.hovered ? colors.surfaceMuted : 'transparent' },
  ];
}

/** Heading semantics: h1 to h3 on web, a header on native. A page has one level 1, its title. */
export function heading(level: 1 | 2 | 3) {
  return { accessibilityRole: 'header', 'aria-level': level } as const;
}

/**
 * Surface materials. Depth encodes hierarchy:
 * - `pane`: solid content cards (elevation 1)
 * - `raised`: floating chrome such as the top bar and phone dock (translucent, elevation 2)
 * - `control`: buttons, chips and other small controls
 */
export type MaterialLevel = 'pane' | 'raised' | 'control';

export function material(colors: Colors, level: MaterialLevel = 'pane'): ViewStyle {
  if (level === 'control') {
    return { backgroundColor: colors.surface, borderColor: colors.borderStrong, ...INTERACTIVE_TRANSITION };
  }
  if (level === 'raised') {
    if (!isWeb) return { backgroundColor: colors.card, borderColor: colors.border, ...Shadows.elevated };
    return {
      backgroundColor: colors.chrome,
      borderColor: colors.border,
      backdropFilter: 'blur(16px) saturate(150%)',
      WebkitBackdropFilter: 'blur(16px) saturate(150%)',
      boxShadow: colors.elevation2,
    } as ViewStyle;
  }
  if (!isWeb) return { backgroundColor: colors.card, borderColor: colors.border, ...Shadows.card };
  return { backgroundColor: colors.card, borderColor: colors.border, boxShadow: colors.elevation1 } as ViewStyle;
}

/** Pages paint their own opaque canvas; native also gets a backdrop layer. */
export function AppBackdrop() {
  const { colors } = useAppTheme();
  if (isWeb) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />;
}

const SEAL = require('@/assets/images/cas-seal.png');

/**
 * The official seal of the NEU College of Arts and Sciences, used as the product logo.
 * It always sits on a white disc so it stays legible on the ink rail and in dark mode.
 */
export function SealMark({ size = 40, decorative = false }: { size?: number; decorative?: boolean }) {
  return (
    <View
      accessible={!decorative}
      aria-hidden={decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : 'Seal of the New Era University College of Arts and Sciences'}
      style={[styles.seal, { width: size, height: size, borderRadius: size / 2 }]}>
      <Image source={SEAL} style={{ width: size, height: size }} resizeMode="contain" />
    </View>
  );
}

const AVATAR_TINTS = {
  light: [['#DDF0E5', '#0F3B2C'], ['#DDE9F5', '#12304D'], ['#FBEFC4', '#4A3A08'], ['#F6E1DE', '#5A1F18'], ['#E7E2F6', '#2E2457']],
  dark: [['#173A31', '#BFEBD6'], ['#173048', '#C6DCF4'], ['#3D3415', '#F4E2A2'], ['#402322', '#F5CBC5'], ['#2E2846', '#D8D0F5']],
} as const;

/** The person's photo when there is one; otherwise initials in a tint chosen from the name, so the same person always looks the same. */
export function Avatar({ name, size = 36, photoUrl }: { name: string; size?: number; photoUrl?: string | null }) {
  const { resolvedTheme } = useAppTheme();
  const clean = name.trim() || '?';
  const initials = clean.split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join('');
  const hash = [...clean].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const [bg, fg] = AVATAR_TINTS[resolvedTheme][hash % AVATAR_TINTS.light.length];
  if (photoUrl) {
    return (
      <Image
        accessible={false}
        alt=""
        source={{ uri: photoUrl }}
        style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}
        resizeMode="cover"
      />
    );
  }
  return (
    <View accessible={false} aria-hidden style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <Text style={[styles.avatarText, { color: fg, fontSize: Math.round(size * 0.38) }]}>{initials}</Text>
    </View>
  );
}

export type StatusTone = 'blue' | 'warning' | 'success' | 'error' | 'muted' | 'navy';

function toneColors(tone: StatusTone, colors: Colors) {
  switch (tone) {
    case 'success':
      return { bg: colors.successBg, text: colors.success };
    case 'warning':
      return { bg: colors.warningBg, text: colors.warning };
    case 'error':
      return { bg: colors.errorBg, text: colors.error };
    case 'muted':
      return { bg: colors.muted, text: colors.textSecondary };
    case 'navy':
      return { bg: colors.softBlue, text: colors.navy };
    case 'blue':
    default:
      return { bg: colors.accentSoft, text: colors.accent };
  }
}

export function ticketStatusColor(status: string | null | undefined, colors: Colors): string {
  switch (status) {
    case 'submitted': return colors.statusSubmitted;
    case 'under_evaluation': return colors.statusEvaluation;
    case 'action_required': return colors.statusAction;
    case 'resolved': return colors.statusResolved;
    default: return colors.textTertiary;
  }
}

export function AcademicIcon({
  name,
  size = 20,
  color = Academic.primary,
}: {
  name: AcademicIconName;
  size?: number;
  color?: string;
  /** Retained for compatibility; icons no longer animate on mount. */
  animated?: boolean;
}) {
  if (process.env.EXPO_OS === 'ios') {
    return <SymbolView name={name} size={size} tintColor={color} weight="medium" style={{ width: size, height: size }} />;
  }

  const materialName = typeof name === 'object'
    ? process.env.EXPO_OS === 'android' ? name.android : name.web
    : undefined;
  const Icon = materialName ? ICONS[materialName] ?? CircleHelp : CircleHelp;

  return (
    <View aria-hidden style={{ width: size, height: size }} pointerEvents="none">
      <Icon color={color} size={size} strokeWidth={1.9} absoluteStrokeWidth />
    </View>
  );
}

/** Points down when closed and up when open, for a control that opens content in place. */
export function ExpandIcon({ open, color, size = 18 }: { open: boolean; color: string; size?: number }) {
  return (
    <View style={[INTERACTIVE_TRANSITION, open && styles.expandOpen]}>
      <AcademicIcon name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={size} color={color} />
    </View>
  );
}

export function StatusBadge({ label, tone = 'blue' }: { label: string; tone?: StatusTone }) {
  const { colors } = useAppTheme();
  const palette = toneColors(tone, colors);
  return (
    <View style={styles.badgeRow}>
      <View style={[styles.badge, { backgroundColor: palette.bg }]}>
        <Text style={[styles.badgeText, { color: palette.text }]} numberOfLines={1}>{label}</Text>
      </View>
    </View>
  );
}

function ticketPillColor(status: string, colors: Colors): string {
  switch (status) {
    case 'submitted': return colors.pillSubmitted;
    case 'under_evaluation': return colors.pillEvaluation;
    case 'action_required': return colors.pillAction;
    default: return colors.pillResolved;
  }
}

/** Exact research label on its lifecycle color. Never relabel these states. */
export function TicketStatusBadge({ status }: { status: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.badgeRow}>
      <View style={[styles.badge, INTERACTIVE_TRANSITION, { backgroundColor: ticketPillColor(status, colors) }]}>
        <Text style={[styles.badgeText, { color: colors.onPill }]} numberOfLines={1}>
          {isTicketStatus(status) ? STATUS_LABEL[status] : 'Unknown status'}
        </Text>
      </View>
    </View>
  );
}

/**
 * The four-station request lifecycle (Submitted → Under Evaluation → Action Required → Resolved).
 * It marks the current stage only; it does not claim which earlier stages a request visited.
 */
export function LifecycleRail({ status }: { status: string }) {
  const { colors } = useAppTheme();
  const current = statusIndex(status);
  const currentColor = ticketStatusColor(status, colors);
  const label = isTicketStatus(status)
    ? `Request stage ${current + 1} of 4: ${STATUS_LABEL[status]}`
    : 'Request stage unknown';

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.rail}>
      {TICKET_STATUSES.map((stage, index) => {
        const isCurrent = index === current;
        const isPast = index < current;
        const resolvedHere = isCurrent && stage === 'resolved';
        return (
          <View key={stage} style={styles.railStation}>
            <View style={styles.railTrack}>
              <View style={[styles.railLine, MOVE_TRANSITION, { backgroundColor: index === 0 ? 'transparent' : index <= current ? colors.borderStrong : colors.border }]} />
              <View
                style={[
                  styles.railNode,
                  MOVE_TRANSITION,
                  {
                    backgroundColor: isCurrent ? currentColor : isPast ? colors.borderStrong : colors.surface,
                    borderColor: isCurrent ? currentColor : colors.borderStrong,
                    boxShadow: isCurrent ? `0 0 0 5px ${currentColor}2E` : `0 0 0 0 ${currentColor}00`,
                    transform: [{ scale: isCurrent ? 1 : 0.6 }],
                  } as ViewStyle,
                ]}>
                {resolvedHere ? <AcademicIcon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={13} color={colors.surface} /> : null}
              </View>
              <View style={[styles.railLine, MOVE_TRANSITION, { backgroundColor: index === TICKET_STATUSES.length - 1 ? 'transparent' : index < current ? colors.borderStrong : colors.border }]} />
            </View>
            <Text
              numberOfLines={2}
              style={[
                styles.railLabel,
                { color: isCurrent ? colors.navy : isPast ? colors.textSecondary : colors.textTertiary },
                isCurrent && styles.railLabelCurrent,
              ]}>
              {STATUS_LABEL[stage as TicketStatus]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function SectionHeader({
  title,
  description,
  action,
  onAction,
  badge,
}: {
  title: string;
  description?: string;
  action?: string;
  onAction?: () => void;
  badge?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionHeaderCopy}>
        <View style={styles.sectionTitleRow}>
          <Text {...heading(2)} style={[styles.sectionTitle, { color: colors.navy }]}>{title}</Text>
          {badge ? <StatusBadge label={badge} tone="warning" /> : null}
        </View>
        {description ? <Text style={[styles.sectionDescription, { color: colors.textSecondary }]}>{description}</Text> : null}
      </View>
      {action && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={8}
          accessibilityRole="link"
          accessibilityLabel={`${action}, ${title}`}
          style={(state: InteractionState) => [styles.sectionActionButton, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: colors.accentSoft }, state.pressed && styles.pressed]}>
          <Text style={[styles.sectionAction, { color: colors.accent }]}>{action}</Text>
          <AcademicIcon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={15} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Page header: the page's name and one sentence about it. `meta` holds live status under the title,
 * `right` the page's primary action, and `label` only a fact the title cannot carry (a read-only account).
 */
export function RoleHeroHeader({
  label,
  title,
  subtitle,
  meta,
  right,
  stackOnMobile = true,
}: {
  label?: string;
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  right?: ReactNode;
  stackOnMobile?: boolean;
}) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  const wide = width >= Layout.wideBreakpoint;
  // Actions drop under the title before they would squeeze it into two lines.
  const stacked = stackOnMobile && width < 860;

  return (
    <View style={[styles.pageHeader, stacked && styles.pageHeaderStacked]}>
      <View style={styles.pageHeaderCopy}>
        {label ? <Text style={[styles.pageHeaderLabel, { color: colors.textSecondary }]}>{label}</Text> : null}
        <Text
          {...heading(1)}
          style={[styles.pageHeaderTitle, wide && styles.pageHeaderTitleWide, compact && styles.pageHeaderTitleCompact, { color: colors.navy }]}>
          {title}
        </Text>
        {subtitle ? <Text style={[styles.pageHeaderSubtitle, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
        {meta}
      </View>
      {right ? <View style={[styles.pageHeaderRight, stacked && styles.pageHeaderRightStacked]}>{right}</View> : null}
    </View>
  );
}

export const PageHeader = RoleHeroHeader;

export type SurfaceTone = 'default' | 'sun' | 'mint' | 'sky' | 'muted';

export function SurfaceCard({
  children,
  style,
  accent,
  tone = 'default',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  accent?: 'blue' | 'success' | 'error' | 'warning';
  /** `sun` marks the single most important card on a screen; `mint` and `sky` group related content. */
  tone?: SurfaceTone;
}) {
  const { colors } = useAppTheme();
  const toneStyle = tone === 'default'
    ? null
    : ({ backgroundColor: { sun: colors.sun, mint: colors.mint, sky: colors.sky, muted: colors.surfaceMuted }[tone], borderColor: 'transparent', boxShadow: 'none' } as ViewStyle);
  const accentColor = accent === 'success'
    ? colors.success
    : accent === 'error'
      ? colors.error
      : accent === 'warning'
        ? colors.warning
        : accent === 'blue'
          ? colors.accent
          : undefined;

  return (
    <View style={[styles.card, material(colors, 'pane'), toneStyle, accentColor ? { borderColor: `${accentColor}8C` } : null, style]}>
      {children}
    </View>
  );
}

/** One card holding rows divided by hairlines. Use it instead of a stack of look-alike cards. */
export function ListCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useAppTheme();
  return (
    <SurfaceCard style={[styles.listCard, style]}>
      {Children.toArray(children).map((child, index) => (
        <View key={index} style={index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }}>{child}</View>
      ))}
    </SurfaceCard>
  );
}

export function MetricCard({
  label,
  value,
  icon,
  tone = 'blue',
  detail,
}: {
  label: string;
  value: string | number;
  icon: AcademicIconName;
  tone?: StatusTone;
  detail?: string;
}) {
  const { colors } = useAppTheme();
  const palette = toneColors(tone, colors);
  return (
    <SurfaceCard style={styles.metricCard}>
      <View style={styles.metricTop}>
        <Text style={[styles.metricLabel, { color: colors.textSecondary }]} numberOfLines={2}>{label}</Text>
        <AcademicIcon name={icon} size={16} color={palette.text} />
      </View>
      <Text style={[styles.metricValue, { color: colors.navy }]} numberOfLines={1}>{value}</Text>
      {detail ? <Text style={[styles.metricDetail, { color: colors.textTertiary }]} numberOfLines={2}>{detail}</Text> : null}
    </SurfaceCard>
  );
}

export type StatItem = {
  label: string;
  value: string | number;
  detail?: string;
  /** Identity color (e.g. a lifecycle stage); always paired with the label. */
  color?: string;
  onPress?: () => void;
};

/**
 * One card split into equal segments, each a label and a figure. Use it for the
 * headline numbers of a screen instead of a row of look-alike cards.
 */
export function StatStrip({ items, label }: { items: readonly StatItem[]; label?: string }) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const columns = width < Layout.compactBreakpoint ? 2 : items.length;

  return (
    <SurfaceCard style={styles.statStrip}>
      {label ? <Text style={[styles.statStripLabel, { color: colors.textSecondary, borderBottomColor: colors.border }]}>{label}</Text> : null}
      <View style={styles.statRow}>
        {items.map((item, index) => {
          const content = (
            <>
              <View style={styles.statLabelRow}>
                {item.color ? <View style={[styles.statDot, { backgroundColor: item.color }]} /> : null}
                <Text style={[styles.statLabel, { color: colors.textSecondary }]} numberOfLines={2}>{item.label}</Text>
              </View>
              <Text style={[styles.statValue, { color: colors.navy }]} numberOfLines={1}>{item.value}</Text>
              {item.detail ? <Text style={[styles.statDetail, { color: colors.textTertiary }]} numberOfLines={2}>{item.detail}</Text> : null}
            </>
          );
          // An odd last item on a two-column phone layout takes the whole row.
          const spansRow = columns < items.length && items.length % columns !== 0 && index === items.length - 1;
          const cellStyle: StyleProp<ViewStyle> = [
            styles.statCell,
            { width: spansRow ? '100%' : `${100 / columns}%` as `${number}%`, borderColor: colors.border },
            index % columns !== 0 && styles.statCellDivided,
            index >= columns && styles.statCellBelow,
          ];
          return item.onPress ? (
            <Pressable
              key={item.label}
              onPress={item.onPress}
              accessibilityRole="button"
              style={(state: InteractionState) => [cellStyle, rowFeedback(colors, state)]}>
              {content}
            </Pressable>
          ) : (
            <View key={item.label} style={cellStyle}>
              {content}
            </View>
          );
        })}
      </View>
    </SurfaceCard>
  );
}

export function EmptyState({
  title,
  message,
  icon,
  action,
}: {
  title: string;
  message: string;
  icon?: AcademicIconName;
  action?: { label: string; onPress: () => void };
}) {
  const { colors } = useAppTheme();
  return (
    <SurfaceCard style={styles.emptyState}>
      {icon ? (
        <View style={[styles.emptyIcon, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
          <AcademicIcon name={icon} color={colors.textSecondary} size={20} />
        </View>
      ) : null}
      <Text style={[styles.emptyTitle, { color: colors.navy }]}>{title}</Text>
      <Text style={[styles.emptyMessage, { color: colors.textSecondary }]}>{message}</Text>
      {action ? <ActionButton label={action.label} variant="secondary" size="sm" onPress={action.onPress} style={styles.emptyAction} /> : null}
    </SurfaceCard>
  );
}

export type NoticeTone = 'info' | 'success' | 'warning' | 'error';

/** Inline message with a clear next step. Use `polite` for results of an action. */
export function Notice({
  tone = 'info',
  title,
  message,
  action,
  polite = true,
}: {
  tone?: NoticeTone;
  title?: string;
  message: string;
  action?: { label: string; onPress: () => void };
  polite?: boolean;
}) {
  const { colors } = useAppTheme();
  const palette = tone === 'success'
    ? { bg: colors.successBg, fg: colors.success, icon: 'check_circle' }
    : tone === 'warning'
      ? { bg: colors.warningBg, fg: colors.warning, icon: 'warning' }
      : tone === 'error'
        ? { bg: colors.errorBg, fg: colors.error, icon: 'priority_high' }
        : { bg: colors.accentSoft, fg: colors.accent, icon: 'info' };

  return (
    <View
      accessibilityLiveRegion={polite ? 'polite' : 'none'}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[styles.notice, styles.arrives, { backgroundColor: palette.bg, borderColor: `${palette.fg}40` }]}>
      <AcademicIcon name={{ ios: 'info.circle', android: palette.icon, web: palette.icon } as AcademicIconName} size={18} color={palette.fg} />
      <View style={styles.noticeCopy}>
        {title ? <Text style={[styles.noticeTitle, { color: colors.navy }]}>{title}</Text> : null}
        <Text style={[styles.noticeMessage, { color: colors.text }]}>{message}</Text>
      </View>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          hitSlop={6}
          style={(state: InteractionState) => [styles.noticeAction, INTERACTIVE_TRANSITION, { borderColor: `${palette.fg}66` }, state.hovered && { backgroundColor: `${palette.fg}14` }, state.pressed && styles.pressed]}>
          <Text style={[styles.noticeActionText, { color: palette.fg }]}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  label,
  scrolls = false,
}: {
  options: readonly { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  /** One row that scrolls sideways instead of wrapping, for a long list on a phone. */
  scrolls?: boolean;
}) {
  const { colors } = useAppTheme();
  const chips = (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={scrolls ? styles.chipsRow : styles.chips}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            aria-checked={selected}
            onPress={() => onChange(option.value)}
            style={(state: InteractionState) => [
              styles.chip,
              selected
                ? [{ backgroundColor: colors.primary, borderColor: colors.primary }, INTERACTIVE_TRANSITION]
                : [material(colors, 'control'), state.hovered && { backgroundColor: colors.surfaceMuted }],
              state.pressed && styles.pressed,
            ]}>
            {selected ? <AcademicIcon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} color={colors.onPrimary} /> : null}
            <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.navy }]}>{option.label}</Text>
            {option.count !== undefined ? (
              <Text style={[styles.chipCount, { color: selected ? colors.onPrimary : colors.textSecondary }]}>{option.count}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
  if (!scrolls) return chips;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
      {chips}
    </ScrollView>
  );
}

export function KeyValueRow({ label, value }: { label: string; value: ReactNode }) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  return (
    <View style={[styles.keyValue, compact && styles.keyValueCompact]}>
      <Text style={[styles.keyLabel, compact && styles.keyLabelCompact, { color: colors.textSecondary }]}>{label}</Text>
      <View style={styles.keyCell}>
        {typeof value === 'string' || typeof value === 'number'
          ? <Text style={[styles.keyText, compact && styles.keyTextCompact, { color: colors.navy }]} numberOfLines={3}>{value}</Text>
          : value}
      </View>
    </View>
  );
}

export function IconButton({
  icon,
  onPress,
  color,
  bg,
  label,
}: {
  icon: AcademicIconName;
  onPress: () => void;
  color?: string;
  bg?: string;
  label: string;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      style={(state: InteractionState) => [
        styles.iconButton,
        material(colors, 'control'),
        state.hovered && { backgroundColor: colors.surfaceMuted },
        bg ? { backgroundColor: bg } : null,
        state.pressed && styles.pressed,
      ]}
      accessibilityLabel={label}
      accessibilityRole="button">
      <AcademicIcon name={icon} color={color ?? colors.navy} size={18} />
    </Pressable>
  );
}

export type ActionButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function ActionButton({
  label,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  flush = false,
  style,
  disabled,
  ...props
}: Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: ActionButtonVariant;
  size?: 'sm' | 'md';
  icon?: AcademicIconName;
  loading?: boolean;
  /** Lines a text button's label up with the text above it. */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  const palette = {
    primary: { bg: colors.primary, hover: colors.primaryPressed, fg: colors.onPrimary, border: colors.primary },
    secondary: { bg: colors.surface, hover: colors.surfaceMuted, fg: colors.navy, border: colors.borderStrong },
    ghost: { bg: 'transparent', hover: colors.accentSoft, fg: colors.accent, border: 'transparent' },
    danger: { bg: colors.surface, hover: colors.errorBg, fg: colors.error, border: `${colors.error}59` },
  }[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      {...props}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? label}
      aria-busy={loading}
      style={(state: InteractionState) => [
        styles.actionButton,
        size === 'sm' && styles.actionButtonSmall,
        flush && (size === 'sm' ? styles.actionButtonFlushSmall : styles.actionButtonFlush),
        variant === 'secondary' ? material(colors, 'control') : INTERACTIVE_TRANSITION,
        { backgroundColor: state.hovered && !inactive ? palette.hover : palette.bg, borderColor: palette.border },
        inactive && styles.actionButtonDisabled,
        state.pressed && !inactive && styles.pressed,
        style,
      ]}>
      {/* The label keeps its space while loading, so the button does not change width under the pointer. */}
      <View style={[styles.actionButtonContent, size === 'sm' && styles.actionButtonContentSmall, loading && styles.actionButtonHidden]}>
        {icon ? <AcademicIcon name={icon} size={size === 'sm' ? 16 : 18} color={palette.fg} /> : null}
        <Text style={[styles.actionButtonText, size === 'sm' && styles.actionButtonTextSmall, { color: palette.fg }]}>{label}</Text>
      </View>
      {loading ? (
        <View style={styles.actionButtonSpinner}>
          <ActivityIndicator color={palette.fg} size="small" />
        </View>
      ) : null}
    </Pressable>
  );
}

export function TextField({
  label,
  hint,
  error,
  trailing,
  inputRef,
  containerStyle,
  style: inputStyle,
  placeholderTextColor,
  ...props
}: TextInputProps & {
  label: string;
  hint?: string;
  error?: string;
  trailing?: ReactNode;
  inputRef?: Ref<TextInput>;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(error);

  return (
    <View style={[styles.fieldGroup, containerStyle]}>
      <Text style={[styles.fieldLabel, { color: colors.navy }]}>{label}</Text>
      <View
        style={[
          styles.textFieldShell,
          props.multiline && styles.textFieldShellMultiline,
          fieldWell(colors, focused, hasError),
          props.editable === false && styles.textFieldDisabled,
        ]}>
        <TextInput
          {...props}
          ref={inputRef}
          accessibilityLabel={props.accessibilityLabel ?? label}
          {...(hasError ? { 'aria-invalid': true } : null)}
          onFocus={event => { setFocused(true); props.onFocus?.(event); }}
          onBlur={event => { setFocused(false); props.onBlur?.(event); }}
          placeholderTextColor={placeholderTextColor ?? colors.textTertiary}
          style={[styles.textFieldInput, props.multiline && styles.textFieldInputMultiline, { color: colors.text }, inputStyle]}
        />
        {trailing ? <View style={styles.textFieldTrailing}>{trailing}</View> : null}
      </View>
      {error || hint ? (
        <Text accessibilityLiveRegion={hasError ? 'polite' : 'none'} style={[styles.fieldHint, hasError && styles.fieldError, { color: hasError ? colors.error : colors.textSecondary }]}>
          {error ?? hint}
        </Text>
      ) : null}
    </View>
  );
}

/** An error shown right under a control that is not a text field, such as a set of choices. */
export function FieldError({ message }: { message: string }) {
  const { colors } = useAppTheme();
  return (
    <Text accessibilityLiveRegion="polite" style={[styles.fieldHint, styles.fieldError, { color: colors.error }]}>{message}</Text>
  );
}

/**
 * Recessed field well shared by every text entry. One border, one focus ring drawn by
 * the shell (never by the bare input), so fields cannot show doubled outlines.
 */
export function fieldWell(colors: Colors, focused: boolean, hasError = false): ViewStyle {
  const borderColor = hasError ? colors.error : focused ? colors.accent : colors.borderStrong;
  const ring = focused ? `0 0 0 4px ${hasError ? colors.errorBg : colors.focusRing}` : '0 0 0 0 transparent';
  return {
    backgroundColor: colors.field,
    borderColor,
    ...(isWeb
      ? ({
          boxShadow: `inset 0 1px 2px rgba(15,43,55,0.08), ${ring}`,
          transitionProperty: 'border-color, box-shadow',
          transitionDuration: `${Motion.press}ms`,
          transitionTimingFunction: Motion.easeOut,
        } as ViewStyle)
      : null),
  };
}

/** Search entry with a leading magnifier. Use for every list filter. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  label,
  style,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  /** Accessible name; the field shows no visible label. */
  label: string;
  style?: StyleProp<ViewStyle>;
  onSubmitEditing?: () => void;
}) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.searchShell, fieldWell(colors, focused), style]}>
      <AcademicIcon name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} color={focused ? colors.accent : colors.textTertiary} size={17} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel={label}
        returnKeyType="search"
        autoCorrect={false}
        onSubmitEditing={onSubmitEditing}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.searchInput, { color: colors.text }]}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
          style={(state: InteractionState) => [styles.searchClear, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: colors.muted }, state.pressed && styles.pressed]}>
          <AcademicIcon name={{ ios: 'xmark', android: 'close', web: 'close' }} color={colors.textSecondary} size={15} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ContentContainer({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  return (
    <View style={[styles.contentContainer, { paddingHorizontal: compact ? Layout.contentPadding : Layout.contentPaddingWide }, style]}>
      {children}
    </View>
  );
}

export function formatCategory(value: string | null | undefined) {
  if (!value) return 'General request';
  const text = value.split(/[_\s-]+/).filter(Boolean).join(' ');
  return text === 'cas assist' ? 'CAS Assist' : text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatRelative(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const future = diff < 0;
  const minutes = Math.floor(Math.abs(diff) / 60_000);
  const wrap = (text: string) => (future ? `in ${text}` : `${text} ago`);
  if (minutes < 1) return future ? 'In a moment' : 'Just now';
  if (minutes < 60) return wrap(`${minutes} min`);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return wrap(`${hours} hr`);
  const days = Math.floor(hours / 24);
  return wrap(`${days} day${days === 1 ? '' : 's'}`);
}

/** Results and messages rise a few pixels into place (web), so they are noticed where they appear. */
export const ARRIVES: ViewStyle = isWeb
  ? ({ animationKeyframes: 'cas-rise', animationDuration: `${Motion.reveal}ms`, animationTimingFunction: Motion.easeOut } as ViewStyle)
  : {};

const styles = StyleSheet.create({
  arrives: ARRIVES,
  pressed: { transform: [{ scale: 0.97 }] },
  expandOpen: { transform: [{ rotate: '180deg' }] },
  seal: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 },
  avatar: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarText: { fontFamily: Fonts.sans, fontWeight: '700', letterSpacing: 0.2 },
  statStrip: { padding: 0 },
  statStripLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1 },
  statRow: { flexDirection: 'row', flexWrap: 'wrap' },
  statCell: { minWidth: 0, paddingHorizontal: 20, paddingVertical: 16, gap: 4 },
  statCellDivided: { borderLeftWidth: 1 },
  statCellBelow: { borderTopWidth: 1 },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20 },
  statDot: { width: 8, height: 8, borderRadius: 4 },
  statLabel: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
  statValue: { fontFamily: Fonts.display, fontSize: 30, lineHeight: 36, fontWeight: '500', letterSpacing: -0.6, fontVariant: ['lining-nums', 'tabular-nums'] },
  statDetail: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  // The row sits where its parent puts it (centered in a list row, at the start of a column); the pill keeps its own width.
  badgeRow: { flexDirection: 'row', flexShrink: 0, maxWidth: '100%' },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgeText: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
  rail: { flexDirection: 'row', alignItems: 'flex-start', width: '100%' },
  railStation: { flex: 1, alignItems: 'center', gap: 8, minWidth: 0 },
  railTrack: { flexDirection: 'row', alignItems: 'center', width: '100%', height: 28 },
  railLine: { flex: 1, height: 2, marginHorizontal: -4 },
  railNode: { width: 20, height: 20, borderRadius: 10, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  railLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17, textAlign: 'center', paddingHorizontal: 2 },
  railLabelCurrent: { fontWeight: '700' },
  sectionHeader: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  sectionHeaderCopy: { flex: 1, gap: 2 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  sectionTitle: { fontFamily: Fonts.display, fontSize: 19, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 },
  sectionDescription: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, maxWidth: ReadableWidth },
  sectionActionButton: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4, paddingLeft: 10, paddingRight: 6, marginRight: -6, borderRadius: Radius.control },
  sectionAction: { fontFamily: Fonts.sans, fontSize: TypeScale.small, fontWeight: '600' },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  pageHeaderStacked: { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.three },
  pageHeaderCopy: { flex: 1, gap: 6, minWidth: 0 },
  pageHeaderLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '500' },
  pageHeaderTitle: {
    fontFamily: Fonts.display,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '500',
    letterSpacing: -0.8,
  },
  pageHeaderTitleWide: { fontSize: TypeScale.headline, lineHeight: 44, letterSpacing: -1 },
  pageHeaderTitleCompact: { fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  pageHeaderSubtitle: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 24, maxWidth: ReadableWidth },
  pageHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  pageHeaderRightStacked: { alignSelf: 'flex-start' },
  card: {
    position: 'relative',
    borderRadius: Radius.card,
    borderCurve: 'continuous',
    padding: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  listCard: { padding: 0 },
  metricCard: { flex: 1, flexBasis: 170, gap: 6, minHeight: 112, paddingVertical: 18 },
  metricTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.two },
  metricLabel: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 18, fontWeight: '500' },
  metricValue: {
    fontFamily: Fonts.display,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '500',
    letterSpacing: -0.8,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  metricDetail: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17 },
  emptyState: { alignItems: 'center', gap: 6, paddingVertical: Spacing.five, paddingHorizontal: Spacing.four },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600', textAlign: 'center' },
  emptyMessage: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, textAlign: 'center', maxWidth: 440 },
  emptyAction: { marginTop: Spacing.two },
  // On a narrow screen the action wraps under the message instead of squeezing it.
  notice: { borderRadius: Radius.tile, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 10, rowGap: 8 },
  noticeCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 0, gap: 2 },
  noticeTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  noticeMessage: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, maxWidth: ReadableWidth },
  noticeAction: { minHeight: 34, paddingHorizontal: 14, borderRadius: Radius.control, borderWidth: 1, justifyContent: 'center' },
  noticeActionText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  chips: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chipsRow: { flexDirection: 'row', gap: Spacing.two },
  // Runs to the screen edges, with room for focus rings inside the clip.
  chipScroll: { flexGrow: 0, marginHorizontal: -Spacing.three, marginVertical: -6 },
  chipScrollContent: { paddingHorizontal: Spacing.three, paddingVertical: 6 },
  chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: Radius.control, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  chipText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  chipCount: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500', fontVariant: ['tabular-nums'] },
  keyValue: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.three, paddingVertical: 6 },
  keyLabel: { width: 128, flexShrink: 0, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
  keyValueCompact: { gap: 12 },
  keyLabelCompact: { width: 108 },
  keyTextCompact: { fontSize: TypeScale.small, lineHeight: 20 },
  keyCell: { flex: 1, minWidth: 0 },
  keyText: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21 },
  iconButton: {
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radius.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButton: {
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: 18,
    borderRadius: Radius.control,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonSmall: { minHeight: 36, paddingHorizontal: 14 },
  actionButtonFlush: { alignSelf: 'flex-start', marginLeft: -19 },
  actionButtonFlushSmall: { alignSelf: 'flex-start', marginLeft: -15 },
  actionButtonDisabled: { opacity: 0.5 },
  actionButtonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  actionButtonContentSmall: { gap: 6 },
  actionButtonHidden: { opacity: 0 },
  actionButtonSpinner: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  actionButtonText: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  actionButtonTextSmall: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  textFieldShell: {
    minHeight: 46,
    borderRadius: Radius.control,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    gap: Spacing.two,
  },
  textFieldShellMultiline: { alignItems: 'flex-start', paddingVertical: 10 },
  textFieldDisabled: { opacity: 0.6 },
  textFieldInput: { flex: 1, minHeight: 44, paddingVertical: 0, fontFamily: Fonts.sans, fontSize: 16, lineHeight: 22 },
  textFieldInputMultiline: { minHeight: 120, textAlignVertical: 'top' },
  textFieldTrailing: { alignItems: 'center', justifyContent: 'center' },
  fieldHint: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  fieldError: { fontWeight: '600' },
  searchShell: { minHeight: 44, borderRadius: Radius.control, borderWidth: 1, paddingLeft: 14, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 42, paddingVertical: 0, fontFamily: Fonts.sans, fontSize: 15, lineHeight: 20 },
  searchClear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  contentContainer: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
});
