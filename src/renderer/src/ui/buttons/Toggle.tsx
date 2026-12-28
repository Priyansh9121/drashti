import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import type { DataAttributes } from '../drawing/cx';
import { cx } from '../drawing/cx';
import './toggle-forced-colors.css';
import { GlassTrack } from '../switches/GlassTrack';
import { useSwitchesShown } from '../switches/styles-shown';
import { useConsoleToggle30 } from './use-console-toggle';

const TRACK = {
  md: { track: 'h-5 w-9 p-0.5', knob: 'h-3.5 w-3.5', travel: 'translate-x-4' },
  lg: { track: 'h-7 w-12 p-0.5', knob: 'h-5 w-5', travel: 'translate-x-5' },
  // The same switch, three times as large (the Appearance window).
  show: { track: 'h-[3.75rem] w-[6.75rem] p-1.5', knob: 'h-[2.75rem] w-[2.75rem]', travel: 'translate-x-12' },
} as const;

/** The plain switch's track and knob; the large one is the Appearance window's. */
export function Track({
  checked,
  disabled,
  size,
  className,
}: {
  checked: boolean;
  disabled?: boolean | undefined;
  size: keyof typeof TRACK;
  className?: string;
}) {
  const motionKnob = useConsoleToggle30(checked, disabled);
  const { track, knob, travel } = TRACK[size];
  return (
    <span
      aria-hidden="true"
      data-toggle-track=""
      className={cx(
        'relative inline-flex shrink-0 items-center rounded-full border transition-colors',
        track,
        className,
        checked ? 'border-primary-hi bg-primary' : 'border-field bg-panel-3',
        // Pointed at, its edge comes forward (alpha.28 UI pass, audit/tools.md X7: nothing answered the pointer until it
        // flipped); only where a pointer can hover, never while it cannot be used. Forced colours keep their own edge.
        !disabled && (checked ? 'group-hover/toggle:border-primary-edge' : 'group-hover/toggle:border-muted'),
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
  );
}

/** A switch as the style chosen in the Appearance window draws it, where that is not Plain. */
export function ChosenSwitch({
  checked,
  disabled,
  h,
  className,
}: {
  checked: boolean;
  disabled?: boolean | undefined;
  h: number;
  className?: string;
}) {
  const { style, ready, drawn, dark, dpr } = useSwitchesShown();
  if (style === 'glass' && ready)
    return <GlassTrack checked={checked} disabled={disabled} h={h} {...(className && { className })} />;
  if (drawn)
    return (
      <drawn.Face
        name={style}
        drawing={drawn.drawing}
        on={checked}
        dark={dark}
        dpr={dpr}
        h={h}
        {...(className && { className })}
      />
    );
  // Its drawing is on its way, a moment after it was chosen: its room is kept.
  return <span className={cx('shrink-0', className)} style={{ width: (h * 44) / 24, height: h }} />;
}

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
  ref?: Ref<HTMLButtonElement>;
} & DataAttributes) {
  // How it is drawn is chosen in the Appearance window (switches/); what it is and does is the same in every one.
  const { style } = useSwitchesShown();
  const height = size === 'lg' ? 28 : style === 'plain' ? 20 : 24;
  // The track on the middle of the words' first line, the words from its left (alpha.27, ui-dialogs11, as the tick box
  // below): words that wrap kept it between their lines, centred like a button's. The shorter of the two (the track,
  // or a line of words) comes down to the other's middle, so one line of words sits as it always did. A drawn one is 4 px
  // taller than the plain one and takes no more room: 2 px of it stand over the row above and below.
  const trackDown =
    size === 'lg'
      ? 'mt-[max(0px,calc((1lh-1.75rem)/2))]'
      : style === 'plain'
        ? 'mt-[max(0px,calc((1lh-1.25rem)/2))]'
        : '-mb-0.5 mt-[calc(max(0px,(1lh-1.25rem)/2)-2px)]';
  // Pointed at, its edge comes forward, and held down it dims, as the plain one's does; both at once, no movement.
  const answers =
    !disabled &&
    'group-hover/toggle:outline-1 group-hover/toggle:outline-muted group-active/toggle:brightness-90';
  const wordsDown =
    size === 'lg' ? 'mt-[max(0px,calc((1.75rem-1lh)/2))]' : 'mt-[max(0px,calc((1.25rem-1lh)/2))]';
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
      {style === 'plain' ? (
        <Track checked={checked} disabled={disabled} size={size} className={trackDown} />
      ) : (
        <ChosenSwitch checked={checked} disabled={disabled} h={height} className={cx(trackDown, answers)} />
      )}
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
    <label data-tick="" className={cx('inline-flex items-start gap-2 text-sm text-fg', className)}>
      <input
        type="checkbox"
        className="mt-[calc((1lh-1rem)/2)] h-4 w-4 shrink-0 rounded-sm border-field accent-accent"
        {...props}
      />
      <span>{label}</span>
    </label>
  );
}
