import type { CSSProperties, ReactNode } from 'react';
import { Toaster } from 'sonner';

import { Radius } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/**
 * Sonner for the website, themed like shadcn/ui's Sonner component: its colour variables come from
 * the CAS tokens, so toasts match the cards and follow the light or dark theme.
 */
export function ToastRoot({ children }: { children: ReactNode }) {
  const { colors, resolvedTheme } = useAppTheme();
  return (
    <>
      {children}
      <Toaster
        theme={resolvedTheme}
        position="top-center"
        duration={4000}
        visibleToasts={3}
        style={{
          '--normal-bg': colors.sheet,
          '--normal-text': colors.navy,
          '--normal-border': colors.border,
          '--border-radius': `${Radius.tile}px`,
        } as CSSProperties}
        toastOptions={{ style: { fontFamily: 'var(--font-sans)' } }}
      />
    </>
  );
}
