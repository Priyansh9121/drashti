import type { ReactNode } from 'react';

/**
 * The words of a button that leads on (alpha.31, the owner's twenty, 19): pointed at, a line is drawn under them from the
 * left (ui/movement/arrows.css). The button says so too: `data-help-text-link`.
 */
export function LinkWords31({ children }: { children: ReactNode }) {
  return (
    <span data-help-link-words="" data-console-label="" data-console-motion-paint="">
      {children}
    </span>
  );
}
