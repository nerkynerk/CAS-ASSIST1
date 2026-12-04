/**
 * CAS Assist design tokens.
 *
 * A white desk: a white sidebar and top bar around a white page, flat cards drawn with hairlines, and
 * one blue for whatever is active or pressed. Depth is reserved for floating things (tooltips, the
 * phone dock). The seal's sun yellow marks today and the person's own place. Lifecycle stages keep
 * their hues (blue, green, orange, neutral) and always travel with a text label.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Palette = {
  ink: '#0F2B37',
  canvas: '#FFFFFF',
  paper: '#FFFFFF',
  blue: '#2B66E4',
  rule: '#E6E7EA',
  sage: '#C4D0C7',
  sun: '#F6D24E',
  amber: '#9A5B0B',
  green: '#1D7548',
  brick: '#B23A31',
  slate: '#53656C',
  // Legacy names kept for existing imports.
  mist: '#EEF4F1',
  aqua: '#0A7A72',
  mint: '#72DED5',
} as const;

export const Colors = {
  light: {
    primary: Palette.blue,
    primaryPressed: '#2254C4',
    onPrimary: '#FFFFFF',
    accent: '#2357C8',
    accentSoft: 'rgba(43,102,228,0.09)',
    text: '#17191E',
    textSecondary: '#535A65',
    textTertiary: '#656C77',
    navy: '#121A24',
    background: Palette.canvas,
    /** Page canvas. Opaque so stacked screens never show through. */
    page: Palette.canvas,
    /** Sign-in pages over the campus photo: the page colour, slightly see-through. */
    pageVeil: 'rgba(250,251,252,0.92)',
    /** Tint over the campus photo itself. */
    backdropVeil: 'rgba(214,220,226,0.5)',
    backgroundElement: '#FFFFFF',
    card: '#FFFFFF',
    surface: '#FFFFFF',
    /** Table headings, the figures strip and hovered rows. */
    surfaceMuted: '#F7F8F9',
    /** Text entry wells. */
    field: '#FFFFFF',
    sheet: '#FFFFFF',
    /** Floating chrome: translucent over the page. */
    chrome: 'rgba(255,255,255,0.92)',
    elevation1: 'none',
    elevation2: '0 2px 6px rgba(18,26,36,0.06), 0 18px 36px -16px rgba(18,26,36,0.26)',
    focusRing: 'rgba(43,102,228,0.22)',
    backgroundSelected: 'rgba(43,102,228,0.09)',
    softBlue: 'rgba(18,26,36,0.06)',
    muted: '#ECEEF1',
    border: Palette.rule,
    borderStrong: '#CDD1D8',
    /** Navigation sidebar and phone dock. */
    rail: '#FFFFFF',
    railText: '#3A424E',
    railMuted: '#656C77',
    railHover: '#F3F4F6',
    railRule: Palette.rule,
    railActive: Palette.blue,
    railActiveText: '#FFFFFF',
    /** The brand panel beside the sign-in pages. */
    inkPanel: Palette.ink,
    onInk: '#FFFFFF',
    /** Today, and the person's own place in line (seal sun). */
    sun: Palette.sun,
    onSun: '#14222A',
    onSunMuted: '#3D3A1E',
    /** Tinted panels that group related content. */
    mint: '#DDF5E2',
    sky: '#E4EDFD',
    /** Filled status labels, always with dark text. */
    pillSubmitted: '#B4CDFF',
    pillEvaluation: '#A6EBB0',
    pillAction: '#FFC691',
    pillResolved: '#E3E6EA',
    onPill: '#121A24',
    success: Palette.green,
    successBg: '#E3F2EA',
    warning: '#8F5309',
    warningBg: '#FDF2DF',
    error: Palette.brick,
    errorBg: '#FBE9E7',
    // Lifecycle stages, validated for color-vision deficiency (blue, teal, orange, neutral).
    statusSubmitted: '#2B6FD0',
    statusEvaluation: '#0A9B88',
    statusAction: '#D9661A',
    statusResolved: '#A3B0B3',
  },
  dark: {
    primary: '#8FB2FF',
    primaryPressed: '#B0C9FF',
    onPrimary: '#0A1733',
    accent: '#8FB2FF',
    accentSoft: 'rgba(143,178,255,0.14)',
    text: '#ECEFF3',
    textSecondary: '#AEB6C1',
    textTertiary: '#959EAA',
    navy: '#F1F4F8',
    background: '#0F1318',
    page: '#0F1318',
    pageVeil: 'rgba(15,19,24,0.9)',
    backdropVeil: 'rgba(5,8,12,0.6)',
    backgroundElement: '#161B22',
    card: '#161B22',
    surface: '#1B212A',
    surfaceMuted: '#12171D',
    field: '#12171D',
    sheet: '#1B212A',
    chrome: 'rgba(15,19,24,0.92)',
    elevation1: 'none',
    elevation2: '0 2px 6px rgba(0,0,0,0.30), 0 18px 36px -16px rgba(0,0,0,0.70)',
    focusRing: 'rgba(143,178,255,0.28)',
    backgroundSelected: 'rgba(143,178,255,0.14)',
    softBlue: 'rgba(236,239,243,0.08)',
    muted: '#212934',
    border: '#272F3A',
    borderStrong: '#3B4552',
    rail: '#0F1318',
    railText: '#D3D9E1',
    railMuted: '#98A1AD',
    railHover: '#1A2029',
    railRule: '#272F3A',
    railActive: '#2F66DF',
    railActiveText: '#FFFFFF',
    inkPanel: '#10272F',
    onInk: '#FFFFFF',
    sun: '#E2BE3C',
    onSun: '#17140A',
    onSunMuted: '#3A3418',
    mint: '#16301F',
    sky: '#17263F',
    pillSubmitted: '#8FB2F5',
    pillEvaluation: '#82CF8F',
    pillAction: '#EFA868',
    pillResolved: '#A4ADB8',
    onPill: '#0B1118',
    success: '#6CD9A0',
    successBg: 'rgba(108,217,160,0.14)',
    warning: '#F2BE6A',
    warningBg: 'rgba(242,190,106,0.15)',
    error: '#FF8F86',
    errorBg: 'rgba(255,143,134,0.15)',
    statusSubmitted: '#4D93EE',
    statusEvaluation: '#16B096',
    statusAction: '#E47F3E',
    statusResolved: '#5D6F72',
  },
} as const;

/** Static light values for module-level StyleSheets. Prefer theme colors in render. */
export const BrandColors = {
  primary: Colors.light.primary,
  navy: Colors.light.navy,
  accent: Colors.light.accent,
  background: Colors.light.page,
  card: Colors.light.card,
  muted: Colors.light.muted,
  textSecondary: Colors.light.textSecondary,
  border: Colors.light.border,
  softBlue: Colors.light.softBlue,
  mist: Palette.mist,
  sage: Palette.sage,
  aqua: Palette.aqua,
  slate: Palette.slate,
  mint: Palette.mint,
  warningBg: Colors.light.warningBg,
  warningText: Colors.light.warning,
  successBg: Colors.light.successBg,
  success: Colors.light.success,
  errorBg: Colors.light.errorBg,
  error: Colors.light.error,
} as const;

export type ThemeColors = { [K in keyof typeof Colors.light]: string };
export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    display: 'Georgia',
    serif: 'Georgia',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'sans-serif',
    display: 'serif',
    serif: 'serif',
    rounded: 'sans-serif',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-sans)',
    display: 'var(--font-display)',
    serif: 'var(--font-display)',
    rounded: 'var(--font-sans)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Modular scale for UI text; display sizes for titles, figures and room plates. */
export const TypeScale = {
  caption: 13,
  small: 14,
  body: 15,
  control: 16,
  section: 18,
  lead: 20,
  title: 26,
  display: 34,
  hero: 44,
  /** Desktop page titles. */
  headline: 36,
} as const;

/**
 * Motion. `press` answers a pointer; `reveal` is for things that open, close or arrive; `move` is for
 * something that travels on screen, such as a stage changing or a place in line moving up.
 * global.css holds the same curves for plain CSS. With reduced motion the fades stay and the movement goes.
 */
export const Motion = {
  press: 160,
  reveal: 200,
  move: 320,
  easeOut: 'cubic-bezier(0.23, 1, 0.32, 1)',
  easeInOut: 'cubic-bezier(0.77, 0, 0.175, 1)',
} as const;

/** Longest comfortable line of running text. */
export const ReadableWidth = 640;

export const Shadows = {
  card: {
    shadowColor: '#0E2A33',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  elevated: {
    shadowColor: '#0E2A33',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 6,
  },
} as const;

export const Layout = {
  compactBreakpoint: 720,
  wideBreakpoint: 980,
  contentPadding: Spacing.three,
  contentPaddingWide: Spacing.five,
  minTouchTarget: 44,
} as const;

/** Radius grows with hierarchy: chips < controls < tiles < cards. Status labels and the figures strip are pills. */
export const Radius = {
  chip: 6,
  control: 8,
  tile: 10,
  card: 12,
  panel: 16,
  pill: 999,
} as const;

/** The one selection highlight shape used by every dock and rail (phone app, phone web, desktop rail). */
export const NAV_PILL = { width: 56, height: 32, borderRadius: 10 } as const;

/** The one tab-change transition: a short cross-fade, the same on Android, iOS and web. */
export const TabTransition = {
  animation: 'fade',
  transitionSpec: { animation: 'timing', config: { duration: 180 } },
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 1360;
