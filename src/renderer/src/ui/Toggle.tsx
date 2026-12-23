import type { InputHTMLAttributes, ReactNode } from 'react';
import type { DataAttributes } from './cx';
import { cx } from './cx';
import './toggle-forced-colors.css';
import { useConsoleToggle30 } from './use-console-toggle30';

/** An on/off switch with its label beside it (role "switch"). */
export function Toggle({
  checked,
  onChange,
  label,
  hideLabel = false,
  disabled,
  size = 'md',
  className,
  describedBy,
  ...data
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
  disabled?: boolean;
  size?: 'md' | 'lg';
  className?: string;
  /** The id of words that describe the switch, said with it when it has focus (aria-describedby). */
  describedBy?: string;
} & DataAttributes) {
  const motionKnob = useConsoleToggle30(checked, disabled);
  const track = size === 'lg' ? 'h-7 w-12' : 'h-5 w-9';
  // The track on the middle of the words' first line, the words from its left (alpha.27, ui-dialogs11, as the tick box
  // below): words that wrap kept it between their lines, centred like a button's. The shorter of the two (the track,
  // or a line of words) comes down to the other's middle, so one line of words sits as it always did.
  const trackDown =
    size === 'lg' ? 'mt-[max(0px,calc((1lh-1.75rem)/2))]' : 'mt-[max(0px,calc((1lh-1.25rem)/2))]';
  const wordsDown =
    size === 'lg' ? 'mt-[max(0px,calc((1.75rem-1lh)/2))]' : 'mt-[max(0px,calc((1.25rem-1lh)/2))]';
  const knob = size === 'lg' ? 'h-5 w-5' : 'h-3.5 w-3.5';
  const travel = size === 'lg' ? 'translate-x-5' : 'translate-x-4';
  return (
    <button
      type="button"
      role="switch"
      data-console-choice-toggle=""
      aria-checked={checked}
      aria-label={hideLabel ? label : undefined}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'group/toggle inline-flex items-start gap-2 rounded-md text-left text-sm text-fg disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
      {...data}
    >
      <span
        aria-hidden="true"
        data-toggle-track=""
        className={cx(
          'relative inline-flex shrink-0 items-center rounded-full border p-0.5 transition-colors',
          track,
          trackDown,
          checked ? 'border-primary-hi bg-primary' : 'border-field bg-panel-3',
          // Pointed at, its edge comes forward (alpha.28 UI pass, audit/tools.md X7: nothing answered the pointer until it
          // flipped); only where a pointer can hover, never while it cannot be used. Forced colours keep their own edge.
          !disabled &&
            (checked ? 'group-hover/toggle:border-primary-edge' : 'group-hover/toggle:border-muted'),
        )}
      >
        <span
          ref={motionKnob}
          className={cx(
            // A crisp edge beneath, no blur (app.css, "Depth"). The knob stands out from its track in every
            // appearance (Sessions 39–40): the primary's words colour on it when on, the words' when off. Pressed, it
            // takes Sutra's pressed-in shade (X7); nothing moves but its travel.
            'rounded-full shadow-[0_1px_0_rgb(0_0_0/0.35)] transition-transform',
            !disabled && 'group-active/toggle:shadow-[inset_0_1px_0_var(--depth-thumb)]',
            knob,
            checked ? `${travel} bg-on-primary` : 'translate-x-0 bg-fg',
          )}
        />
      </span>
      {!hideLabel && <span className={wordsDown}>{label}</span>}
    </button>
  );
}

/** A tick box with its label (a native checkbox, so it works everywhere a form does). */
export function Checkbox({
  label,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode }) {
  return (
    // The box on the middle of the words' first line (alpha.27, ui-dialogs11): words that wrap kept it there, not
    // between their lines. One line of words: the very same place as before.
    <label data-tick31="" className={cx('inline-flex items-start gap-2 text-sm text-fg', className)}>
      <input
        type="checkbox"
        className="mt-[calc((1lh-1rem)/2)] h-4 w-4 shrink-0 rounded-sm border-field accent-accent"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}
