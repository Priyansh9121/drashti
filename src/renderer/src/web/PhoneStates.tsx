import type { ReactNode } from 'react';
import type { DataAttributes } from '../ui/drawing/cx';
import { cx } from '../ui/drawing/cx';
import type { Icon } from '../ui/drawing/icons';
import { CircleAlert } from '../ui/drawing/icons';

/*
 * The phone pages' own empty places and problems (alpha.28 UI pass, P7; audit 6 P6, P7, P3, P11). Every word on a phone
 * page is 16 px or more (docs/design.md §16), so these are the phone's, not ui/States's window sizes.
 */

/**
 * A section with nothing in it yet: a small card of its own, a quiet icon tile and its words, so it never reads as a
 * line of the section above it (audit 6 P6). The tile is the Today mockup's: the look's Next colour at 16 % for its
 * field, its words' colour for the icon (Saral's warmth, from the look's own tokens). Never a button: what fills it is
 * done on the computer, or is right under it (the chat's text box). Its title, where it has one, is the card's heading,
 * for a screen reader too (audit 6 E0c).
 */
export function PhoneEmpty({
  icon: IconShape,
  title,
  children,
  className,
  ...data
}: {
  icon: Icon;
  /** What is empty, when the words under it say more. */
  title?: string;
  children?: ReactNode;
  className?: string;
} & DataAttributes) {
  return (
    <div
      data-empty="true"
      className={cx(
        'flex items-center gap-3 rounded-lg border border-line bg-panel-2 p-3 text-base',
        className,
      )}
      {...data}
    >
      <span
        aria-hidden="true"
        data-empty-tile="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-next/16 text-next-fg"
      >
        <IconShape size={20} strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        {title && <h3 className="font-semibold text-fg">{title}</h3>}
        {children && <p className="text-muted">{children}</p>}
      </div>
    </div>
  );
}

/**
 * Something could not be read or done: said as a problem, with its icon as well as its colour (audit 6 P11), never in
 * the words or the quiet grey of a wait (audit 6 P3). `alert` announces it at once (what the person just did, as a
 * pairing); otherwise it is a status (what the page read by itself, which must not interrupt a show).
 */
export function PhoneProblem({
  children,
  tone = 'warning',
  alert = false,
  className,
  ...data
}: {
  children: ReactNode;
  tone?: 'warning' | 'danger';
  alert?: boolean;
  className?: string;
} & DataAttributes) {
  return (
    <p
      role={alert ? 'alert' : 'status'}
      data-problem="true"
      className={cx(
        'flex items-start gap-2 text-base',
        tone === 'danger' ? 'text-danger-fg' : 'text-warning-fg',
        className,
      )}
      {...data}
    >
      <CircleAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
    </p>
  );
}
