import type { ReactNode } from 'react';
import { cx } from './cx';

/*
 * A small heading over a part of a panel (ui/Panel.tsx says it again for its own users). A file of its own, reaching
 * nothing of the bridge, so the slide editor's window draws its section titles as every window does without Panel's
 * help, whose "What is this?" reaches the bridge's manual (src/main/release-checks/page-groups.test.ts).
 */

/** A small heading over a part of a panel, in the appearance's heading colour (Session 42). */
export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h3
      // Named in its own words, never the capitals it is drawn in (lead 2's item 38).
      aria-label={typeof children === 'string' ? children : undefined}
      // Each Layout draws its section titles its own way (styles/layouts.css), by this hook alone.
      data-section-title=""
      className={cx('text-2xs font-bold tracking-wider text-heading uppercase', className)}
    >
      {children}
    </h3>
  );
}
