import type { ReactNode } from 'react';

export interface DisclosureProps {
  open: boolean;
  children: ReactNode;
  /** The parent's `gap`, absorbed while closed so neighbours do not jump when the content leaves. */
  gap?: number;
}

/** Content that opens and closes in place. The web version (disclosure.web.tsx) animates the change. */
export function Disclosure({ open, children }: DisclosureProps) {
  return open ? children : null;
}
