import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Toaster } from 'sonner-native';

import { Fonts, Radius, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/**
 * Hosts the brief confirmations sent with `showToast` (lib/toast). Toasts arrive at the top, clear
 * of the phone dock, and can be swiped away. The web build uses Sonner itself (toaster.web.tsx).
 */
export function ToastRoot({ children }: { children: ReactNode }) {
  const { colors, resolvedTheme } = useAppTheme();
  return (
    <GestureHandlerRootView style={styles.root}>
      {children}
      <Toaster
        theme={resolvedTheme}
        position="top-center"
        duration={4000}
        visibleToasts={3}
        swipeToDismissDirection="up"
        toastOptions={{
          style: { backgroundColor: colors.sheet, borderColor: colors.border, borderWidth: 1, borderRadius: Radius.tile },
          titleStyle: { fontFamily: Fonts.sans, fontSize: TypeScale.body, fontWeight: '600', color: colors.navy },
          descriptionStyle: { fontFamily: Fonts.sans, fontSize: TypeScale.small, color: colors.textSecondary },
        }}
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
