import type { ReactNode } from 'react';
import { cx } from '../drawing/cx';

/*
 * The one heading over a part of a panel, a dialog or a window. In a panel it is small and in capitals; in a dialog it
 * leads its part, larger than what is under it and in words (styles/look.css, by the hook data-section-title). Named in
 * its own words, never the capitals it is drawn in (lead 2's item 38). A file of its own, reaching nothing of the bridge,
 * so the slide editor's window draws it without Panel's help (tests/rules/releasing/page-groups.test.ts).
 */
export function SectionTitle({
  children,
  id,
  level = 3,
  className,
}: {
  children: ReactNode;
  id?: string;
  /** Its level in the outline (a dialog's own title is h2). */
  level?: 3 | 4;
  className?: string;
}) {
  const Tag = level === 4 ? 'h4' : 'h3';
  return (
    <Tag
      id={id}
      aria-label={typeof children === 'string' ? children : undefined}
      data-section-title=""
      className={cx('text-2xs font-bold tracking-wider text-heading uppercase', className)}
    >
      {children}
    </Tag>
  );
}
