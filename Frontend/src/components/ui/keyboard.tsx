import type { ComponentProps, ReactNode } from 'react';
import { KeyboardAvoidingView, KeyboardAwareScrollView, KeyboardProvider } from 'react-native-keyboard-controller';

/**
 * Keyboard handling for phones. Android now draws apps edge to edge, so the window no longer
 * shrinks when the keyboard opens and screens must move their own content out of its way.
 * The web build uses plain views (keyboard.web.tsx); browsers handle this themselves.
 */
export function KeyboardRoot({ children }: { children: ReactNode }) {
  return <KeyboardProvider>{children}</KeyboardProvider>;
}

/** A scroll view that keeps the focused field visible above the keyboard. Use it for forms. */
export function KeyboardScrollView(props: ComponentProps<typeof KeyboardAwareScrollView>) {
  return <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" {...props} />;
}

/** A view that ends at the top of the keyboard. Use it when the input sits at the bottom (the assistant). */
export function KeyboardSafeView(props: ComponentProps<typeof KeyboardAvoidingView>) {
  return <KeyboardAvoidingView behavior="padding" automaticOffset {...props} />;
}
