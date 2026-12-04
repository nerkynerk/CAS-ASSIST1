import { toast } from 'sonner';

import type { ToastOptions } from './toast';

export type { ToastOptions, ToastTone } from './toast';

/** Web twin of toast.ts. Sonner's own live region announces each toast. */
export function showToast(message: string, { tone = 'success', description, id }: ToastOptions = {}) {
  toast[tone](message, { id: id ?? message, description });
}
