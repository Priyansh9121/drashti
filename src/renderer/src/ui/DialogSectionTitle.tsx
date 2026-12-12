import type { ReactNode } from 'react';
import { cx } from './cx';

/*
 * One section title inside a dialog (alpha.28 UI pass, P6; reports/ui29/audit/tools.md X3): there were eight heading
 * styles for this one level (11 px capitals, 14 px bold, semibold in two colours, medium, 12 px muted, 16 px bold), so
 * a dialog's order of things changed from window to window. Now one, drawn as the panels' SectionTitle is, with the
 * hook each Layout styles (data-section-title) instead of a tag: Saral warms it, Ek writes it in its display face
 * without capitals, Rekha spaces its capitals. Named in its own words, never the capitals it is drawn in (lead 2's
 * item 38, ui/Panel.tsx).
 */
export function DialogSectionTitle({
  children,
  id,
  level = 3,
  className,
}: {
  children: ReactNode;
  id?: string;
  /** Its level in the dialog's outline (the dialog's own title is h2). */
  level?: 3 | 4;
  className?: string;
}) {
  const Tag = level === 4 ? 'h4' : 'h3';
  return (
    <Tag
      id={id}
      data-section-title=""
      aria-label={typeof children === 'string' ? children : undefined}
      className={cx('text-2xs font-bold tracking-wider text-heading uppercase', className)}
    >
      {children}
    </Tag>
  );
}
