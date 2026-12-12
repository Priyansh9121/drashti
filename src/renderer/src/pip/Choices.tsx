import type { ReactNode } from 'react';
import { cx } from '../ui/cx';
import { radioKeys, radioTabIndex } from '../ui/radio';

/*
 * A row of choices in the Picture in Picture window (alpha.28 P8): one Tab stop, the arrow keys (and Home and End)
 * moving the choice and the focus together (ui/radio.ts), as in any radio group. The window has no show keys of its
 * own, so the arrows are always the group's (in the operator window's panel they are only after the keyboard put the
 * focus there: operator/pip-panel.ts keyboardOnly).
 * While a change is on its way (`disabled`) the choices say so (aria-disabled) and take no key or click, but keep the
 * keyboard: a disabled button would drop the focus to the page, so Home on the corners, or an arrow, lost it at once
 * (owner-pipspecs, 11 Dec 2026: the panel's keyboard test, re-aimed at the window).
 */

/** Chosen: the accent's edge and bold words; in forced colours, the system's highlight edge. */
const CHOICE =
  'flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border px-1.5 py-1 text-center text-xs aria-disabled:cursor-not-allowed aria-disabled:opacity-40';
const CHOSEN =
  'border-accent bg-panel-3 font-bold text-fg forced-colors:border-[Highlight] forced-colors:border-2';
const UNCHOSEN = 'border-field bg-panel-2 text-muted hover:border-muted forced-colors:border-[ButtonText]';

export function Choices<T extends string>({
  label,
  labelledBy,
  choices,
  value,
  onChoose,
  testId,
  className,
  disabled = false,
}: {
  /** Its name; or, with `labelledBy`, what names it on the page. */
  label: string;
  labelledBy?: string;
  choices: readonly { id: T; label: string; picture: ReactNode; description?: string }[];
  value: T | null;
  onChoose: (choice: T) => void;
  testId: string;
  className: string;
  disabled?: boolean;
}) {
  const first = choices[0]?.id;
  if (first === undefined) return null;
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy === undefined ? label : undefined}
      aria-labelledby={labelledBy}
      data-testid={testId}
      className={cx('grid gap-1.5', className)}
      onKeyDown={
        disabled
          ? undefined
          : radioKeys(
              choices.map((c) => c.id),
              value ?? first,
              onChoose,
            )
      }
    >
      {choices.map((c, i) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={radioTabIndex(on, i, value !== null)}
            title={c.description}
            data-testid={`${testId}-${c.id}`}
            aria-disabled={disabled || undefined}
            onClick={() => {
              if (!disabled) onChoose(c.id);
            }}
            className={cx(CHOICE, on ? CHOSEN : UNCHOSEN)}
          >
            {c.picture}
            <span className="min-w-0">{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}
