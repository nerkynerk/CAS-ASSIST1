import { useEffect, useState, type CSSProperties } from 'react';

import { Motion } from '@/constants/theme';

import classes from './disclosure.module.css';
import type { DisclosureProps } from './disclosure';

/**
 * Opens and closes content in place. Height has no transform equivalent, so this is the one layout
 * animation in the app: 200 ms, and the content stays mounted just long enough to close.
 */
export function Disclosure({ open, children, gap = 0 }: DisclosureProps) {
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);

  useEffect(() => {
    if (open || !present) return;
    const timer = setTimeout(() => setPresent(false), Motion.reveal);
    return () => clearTimeout(timer);
  }, [open, present]);

  if (!open && !present) return null;
  return (
    <div
      className={classes.disclosure}
      data-open={open || undefined}
      inert={!open}
      style={{ '--disclosure-gap': `${gap}px` } as CSSProperties}>
      <div className={classes.content}>{children}</div>
    </div>
  );
}
