import { AccessibilityInfo } from 'react-native';
import { toast } from 'sonner-native';

export type ToastTone = 'success' | 'info' | 'warning';

export interface ToastOptions {
  tone?: ToastTone;
  /** One short sentence under the title. */
  description?: string;
  /** Toasts with the same id replace each other instead of stacking. Defaults to the message. */
  id?: string;
}

/**
 * A brief confirmation after the server has saved a change (DESIGN.md §8.8). Errors and anything
 * the person must still act on stay inline on the screen, beside what they concern.
 * The web build uses Sonner itself (toast.web.ts); phones use its React Native port.
 */
export function showToast(message: string, { tone = 'success', description, id }: ToastOptions = {}) {
  toast[tone](message, { id: id ?? message, description });
  // sonner-native does not announce toasts; screen readers hear them here.
  AccessibilityInfo.announceForAccessibility(description ? `${message}. ${description}` : message);
}
