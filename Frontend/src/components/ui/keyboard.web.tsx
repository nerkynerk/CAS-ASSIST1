import type { ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps, type ViewProps } from 'react-native';

/** Browsers keep focused fields visible themselves; these match keyboard.tsx with plain views. */
export function KeyboardRoot({ children }: { children: ReactNode }) {
  return children;
}

/**
 * keyboardDismissMode is dropped: on web, "on-drag" blurs the focused field on every scroll,
 * including the browser's own scroll that brings a newly focused field into view.
 */
export function KeyboardScrollView({ bottomOffset: _bottomOffset, keyboardDismissMode: _dismissMode, ...props }: ScrollViewProps & { bottomOffset?: number }) {
  return <ScrollView keyboardShouldPersistTaps="handled" {...props} />;
}

export function KeyboardSafeView({
  behavior: _behavior,
  automaticOffset: _automaticOffset,
  keyboardVerticalOffset: _offset,
  ...props
}: ViewProps & { behavior?: string; automaticOffset?: boolean; keyboardVerticalOffset?: number }) {
  return <View {...props} />;
}
