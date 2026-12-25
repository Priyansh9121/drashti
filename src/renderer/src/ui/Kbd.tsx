import type { ReactNode } from 'react';
import { cx } from './cx';

/**
 * A key hint, such as "F1" or "⌘⇧S". It takes the colour of the text around
 * it, so it stays readable on every button. Beside a button's words in the
 * operator window it shows only while Help is on or Alt (Option ⌥) is held
 * (alpha.24, help/help.css), and is read out all the while; meanwhile it is
 * drawn see-through in its room, so nothing moves as it comes and goes; in a
 * tooltip, a menu or a sentence it always shows.
 */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cx(
        'inline-flex min-w-5 items-center justify-center rounded-xs border border-current/40 px-1 text-2xs leading-4 font-medium',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
