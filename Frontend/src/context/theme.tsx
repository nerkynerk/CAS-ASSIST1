import 'expo-sqlite/localStorage/install';

import type { ReactNode } from 'react';
import { createContext, use, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

type ThemeContextValue = {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  colors: (typeof Colors.light | typeof Colors.dark) & {
    /** Surface of signed-in screens; clear on web, where the shell paints the whole scene. */
    screenVeil: string;
  };
  setPreference: (preference: ThemePreference) => void;
};

const STORAGE_KEY = 'cas-assist.theme-preference';
const ThemePreferenceContext = createContext<ThemeContextValue | null>(null);

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** Read before the first paint, so a dark-theme session never flashes light. */
function storedPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isThemePreference(stored)) return stored;
  } catch {
    // Keep the light default if device storage is unavailable.
  }
  return 'light';
}

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const deviceScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>(storedPreference);

  const setPreference = (nextPreference: ThemePreference) => {
    setPreferenceState(nextPreference);
    try {
      localStorage.setItem(STORAGE_KEY, nextPreference);
    } catch {
      // The in-memory selection still applies for the current session.
    }
  };

  const resolvedTheme: ResolvedTheme = preference === 'system'
    ? deviceScheme === 'dark' ? 'dark' : 'light'
    : preference;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  const value = useMemo<ThemeContextValue>(() => {
    const base = Colors[resolvedTheme];
    return {
      preference,
      resolvedTheme,
      colors: { ...base, screenVeil: Platform.OS === 'web' ? 'transparent' : base.page },
      setPreference,
    };
  }, [preference, resolvedTheme]);

  return <ThemePreferenceContext value={value}>{children}</ThemePreferenceContext>;
}

export function useAppTheme() {
  const context = use(ThemePreferenceContext);
  if (!context) throw new Error('useAppTheme must be used within AppThemeProvider.');
  return context;
}
