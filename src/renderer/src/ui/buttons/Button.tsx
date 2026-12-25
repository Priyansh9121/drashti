import { useRef } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode, Ref } from 'react';
// A button that is not a show control answers the pointer and the keyboard (alpha.24, ui/movement/motion.css).
import '../movement/motion.css';
import { SuccessTick31 } from '../movement/Answers31';
import { cx } from '../drawing/cx';
import {
  ButtonPaint30,
  ConsoleIcon30,
  buttonWords30,
  buttonPlainWords30,
  useButtonPaint30,
  useWorkWords31,
} from './ConsoleButtonPaint';
import type { ButtonWork30 } from './ConsoleButtonPaint';
import { CircleCheck } from '../drawing/icons';
import type { Icon } from '../drawing/icons';
import { Kbd } from '../drawing/Kbd';
import { Tooltip } from '../panels/Tooltip';
import { LateWait } from '../numbers/Waiting';

/*
 * Buttons. A button always says what it does in words: with text, or (an
 * IconButton) with an aria-label that also shows as its tooltip.
 */

export type ButtonVariant = 'primary' | 'strong' | 'secondary' | 'ghost' | 'danger' | 'live' | 'warning';
/**
 * sm and md for panels; lg for dialogs and the live controls; xl and xxl for Simple Mode; xs (24 px, the ?'s size and
 * WCAG 2.5.8's least target) for a line that must not grow, as the live zoom's on Oops's line (alpha.27); tool for a
 * window's few main tools, the icon over its word (alpha.31, the slide editor's).
 */
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | 'tool';

const variants: Record<ButtonVariant, string> = {
  /*
   * The next thing to do, one per screen (docs/design.md): the appearance's primary, lit from above, with a
   * glow of its own colour beneath; flat and darker while pressed. Disabled, it gives up the light entirely,
   * so a primary that can't be pressed never looks like the thing to do.
   */
  primary:
    'bg-linear-to-b from-primary-hi via-primary via-55% to-primary-lo text-on-primary border-primary-lo shadow-primary hover:shadow-primary-hover active:bg-none active:bg-primary-lo disabled:bg-none disabled:bg-transparent disabled:text-faint disabled:border-line-strong disabled:shadow-none disabled:opacity-100',
  // A strong secondary (Clear all in a show): the primary's edge and bold words, with no light of its own.
  strong: 'bg-panel-2 text-fg border-primary-edge hover:bg-panel-3',
  // Its edge is the solid field colour: at least 3:1 wherever a control sits (Session 25; 2.13:1 at 60%).
  secondary: 'bg-panel-2 text-fg border-field hover:bg-panel-3 hover:border-muted',
  ghost: 'bg-transparent text-muted border-transparent hover:bg-panel-2 hover:text-fg',
  danger: 'bg-transparent text-danger border-danger hover:bg-danger-bg hover:text-danger-fg',
  // On the screens now, or "on" (black-out): the live colour, always with words saying so.
  live: 'bg-live text-white border-live hover:brightness-110',
  // Its edge is the solid warning colour, at least 3:1 in every appearance (Sessions 39–40).
  warning: 'bg-warning-bg text-warning-fg border-warning hover:border-warning-fg',
};

const sizes: Record<ButtonSize, string> = {
  xs: 'h-6 gap-1 px-1.5 text-xs rounded-md',
  sm: 'h-7 gap-1 px-2 text-xs rounded-md',
  md: 'h-8 gap-1.5 px-3 text-sm rounded-md',
  lg: 'h-10 gap-2 px-4 text-base rounded-lg [--glow-spread:-12px]',
  xl: 'min-h-16 gap-3 px-5 py-2 text-xl rounded-xl [--glow-spread:-18px]',
  xxl: 'min-h-24 gap-4 px-6 py-3 text-3xl rounded-xl [--glow-spread:-18px]',
  tool: 'h-13 min-w-13 flex-col gap-1 px-1.5 text-xs leading-none rounded-lg',
};

export const iconSizes: Record<ButtonSize, number> = {
  xs: 14,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 26,
  xxl: 36,
  tool: 20,
};
const squareSizes: Record<ButtonSize, string> = {
  xs: 'h-6 w-6 rounded-md',
  sm: 'h-7 w-7 rounded-md',
  md: 'h-8 w-8 rounded-md',
  lg: 'h-10 w-10 rounded-lg [--glow-spread:-12px]',
  xl: 'h-16 w-16 rounded-xl [--glow-spread:-18px]',
  xxl: 'h-24 w-24 rounded-xl [--glow-spread:-18px]',
  tool: 'h-13 w-13 rounded-lg',
};

/*
 * Disabled: faded to 40 %; in forced colours (a contrast theme) the theme's own colour for what can't be used, GrayText,
 * on its words and edge at full strength instead, so it reads as disabled and stays legible (alpha.27, ui3's N1). The
 * words and edge are important: the header's unlayered rules (styles/app.css) colour its buttons and would beat them
 * otherwise (splitter's L1, tests/rules/look/colours-and-movement/button-forced-colors-header.test.ts). Pointed at it has no filter at all, not one
 * that changes nothing: any filter makes a small button the ground its unseen press target stands on (hit-areas.css),
 * which then counts as contents of its own, 3 px past its right edge.
 */
const base =
  'inline-flex shrink-0 select-none items-center justify-center border disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:filter-none forced-colors:disabled:opacity-100 forced-colors:disabled:text-[GrayText]! forced-colors:disabled:border-[GrayText]!';
/** The primary and the strong secondary speak up: bold words. Every other button is medium. */
const weight = (variant: ButtonVariant) =>
  variant === 'primary' || variant === 'strong' ? 'font-bold' : 'font-medium';
/**
 * A short colour change on hover and focus. Never on a show control (Session 25): Black-out, Logo,
 * the clears, Next and Back change in the same frame as the screens, so `instant` leaves it out. Since alpha.24 a
 * button that is not one also eases its focus ring in, dims while pressed and (Lively) lifts a pixel when pointed at
 * (ui/movement/motion.css, by its data-variant, never with data-show-control).
 */
const fade = 'transition-[background-color,border-color,color,box-shadow,filter]';

/** The class names of a button, for the odd element that must look like one. */
export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md'): string {
  return cx(base, 'whitespace-nowrap', fade, weight(variant), variants[variant], sizes[size]);
}

/** What `busy` lays over a key. Its form is not sent either, which Enter in a field presses the key for. */
const BUSY = {
  'aria-busy': true,
  'aria-disabled': true,
  'data-busy': '',
  onClick: (event: { preventDefault: () => void }) => event.preventDefault(),
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonWork30 {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** An icon before the words (decorative: the words are the label). */
  icon?: Icon;
  /** An icon after the words. */
  iconEnd?: Icon;
  /** The keyboard shortcut, shown as a key hint after the words. */
  kbd?: string;
  /**
   * Classes for the key hint alone, in place of its 4 px margin: a caller that places the key itself (NextBack's, a fixed
   * room its start padding answers for) and can hide it in a narrow row. Hide it with a variant (a width query's
   * `hidden`, as `@max-[20.5rem]/nextback:hidden`): a plain `hidden` loses to the key's own inline-flex.
   */
  kbdClassName?: string;
  /** A show control: its state (on, lit) changes at once, with no colour fade. */
  instant?: boolean;
  /**
   * Its words may go onto more lines, for a narrow button with long words (a phone's side button); one line otherwise.
   * A class name cannot do it: whitespace-normal and the button's own whitespace-nowrap would both apply.
   */
  wrap?: boolean;
  /**
   * What it was pressed for goes on: it looks switched off (busyAsDisabled, src/main/styles-build/css-group-has.ts) and a press does nothing, but it keeps
   * the keyboard, which `disabled` loses at the next frame. That is for a key that is off for another reason.
   */
  busy?: boolean;
  /** As `busy`, and the sign of a short wait takes its icon's place, once that is half a second. */
  waits?: boolean;
  ref?: Ref<HTMLButtonElement>;
  children?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon: IconBefore,
  iconEnd: IconAfter,
  kbd,
  kbdClassName,
  instant = false,
  wrap = false,
  waits = false,
  busy = waits,
  className,
  children,
  type = 'button',
  workState,
  workProgress,
  workId,
  successKey,
  onClick,
  ...props
}: ButtonProps) {
  const iconPx = iconSizes[size];
  const paint = useButtonPaint30({ workState, workProgress, workId, successKey });
  const workLabel = useRef<HTMLSpanElement>(null);
  useWorkWords31(workLabel, paint.done);
  const before =
    IconBefore &&
    (paint.enabled ? (
      <ConsoleIcon30 icon={paint.done ? CircleCheck : IconBefore} size={iconPx} className="shrink-0" />
    ) : (
      <IconBefore size={iconPx} aria-hidden="true" className="shrink-0" />
    ));
  const name = props['aria-label'] ?? (workState && typeof children === 'string' ? children : undefined);
  return (
    <button
      type={type}
      className={cx(
        base,
        wrap ? 'whitespace-normal' : 'whitespace-nowrap',
        !instant && fade,
        weight(variant),
        variants[variant],
        sizes[size],
        className,
      )}
      data-show-control={instant ? '' : undefined}
      data-variant={variant}
      data-console-button30=""
      data-work-id30={workId}
      data-console-work-state30={workState}
      data-console-work-morph30={paint.morph}
      data-console-work-face-owner30={paint.enabled && workState !== undefined ? '' : undefined}
      aria-busy={workState === 'busy' || undefined}
      {...props}
      aria-label={paint.done && name ? `${name} — Done` : name}
      onClick={(event) => {
        paint.capturePointer(event.detail > 0, event.currentTarget);
        onClick?.(event);
      }}
      {...(busy && BUSY)}
    >
      <ButtonPaint30
        {...paint}
        shine={variant === 'primary'}
        workState={workState}
        workProgress={workProgress}
      />
      {waits ? <LateWait size={iconPx}>{before}</LateWait> : before}
      {workState ? (
        <span
          ref={workLabel}
          data-console-work-label30=""
          data-console-work-measure30={buttonPlainWords30(children)}
          style={
            {
              '--console-work-label-x30': `${((IconAfter ? iconPx + 8 : 0) - (IconBefore ? iconPx + 8 : 0)) / 2}px`,
            } as CSSProperties
          }
          data-console-motion-paint30=""
          data-done={paint.done ? '' : undefined}
        >
          <span data-console-work-current30="" aria-hidden={paint.done || undefined}>
            {paint.enabled ? buttonWords30(children) : children}
            <span
              data-console-work-percent30=""
              aria-hidden={paint.percent === null || undefined}
              style={{
                display: paint.bar && paint.percent !== null ? 'inline-block' : 'none',
                marginInlineStart: '.3em',
                textAlign: 'right',
              }}
            >
              {paint.percent ?? ''}
            </span>
          </span>
          <span aria-hidden={!paint.done}>
            {paint.done && !IconBefore ? (
              <span data-answer-done31="">
                <SuccessTick31 size={iconPx} />
                Done
              </span>
            ) : (
              'Done'
            )}
          </span>
        </span>
      ) : paint.enabled ? (
        buttonWords30(children)
      ) : (
        children
      )}
      {IconAfter &&
        (paint.enabled ? (
          <ConsoleIcon30 icon={IconAfter} size={iconPx} className="shrink-0" />
        ) : (
          <IconAfter size={iconPx} aria-hidden="true" className="shrink-0" />
        ))}
      {kbd && <Kbd className={kbdClassName ?? 'ml-1'}>{kbd}</Kbd>}
    </button>
  );
}

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>, ButtonWork30 {
  icon: Icon;
  /** What it does, for screen readers and the tooltip ("Close", "More for Ravi Sabha"). */
  label: string;
  iconContent?: ReactNode;
  /** The keyboard shortcut, shown in the tooltip. */
  kbd?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Where the tooltip goes. */
  tooltipSide?: 'top' | 'bottom';
  /**
   * A show control (alpha.24, the release lead's review of uimotion, S4: a timer's Start or Show for the audience): its
   * state changes at once, with no colour fade, and nothing ever moves it (data-show-control).
   */
  instant?: boolean;
  /** Its name is told beside its column instead (data-tip, ui/panels/GlideTip.tsx). */
  besideTip?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const never = () => false;

/** A button that is only an icon: its label is read out and shown as a tooltip. */
export function IconButton({
  icon: IconShape,
  iconContent,
  label,
  kbd,
  variant = 'ghost',
  size = 'md',
  tooltipSide = 'top',
  besideTip = false,
  instant = false,
  className,
  type = 'button',
  workState,
  workProgress,
  workId,
  successKey,
  onClick,
  ...props
}: IconButtonProps) {
  const paint = useButtonPaint30({ workState, workProgress, workId, successKey });
  return (
    <Tooltip
      content={label}
      kbd={kbd}
      side={tooltipSide}
      describes={false}
      {...(besideTip ? { onlyWhen: never } : {})}
    >
      <button
        type={type}
        data-tip={besideTip ? label : undefined}
        aria-label={paint.done ? `${label} — Done` : label}
        aria-busy={workState === 'busy' || undefined}
        data-work-id30={workId}
        data-console-work-state30={workState}
        data-console-work-morph30={paint.morph}
        data-console-work-face-owner30={paint.enabled && workState !== undefined ? '' : undefined}
        data-variant={variant}
        data-console-button30=""
        data-show-control={instant ? '' : undefined}
        className={cx(
          base,
          'whitespace-nowrap',
          !instant && fade,
          weight(variant),
          variants[variant],
          squareSizes[size],
          'px-0',
          className,
        )}
        {...props}
        onClick={(event) => {
          paint.capturePointer(event.detail > 0, event.currentTarget);
          onClick?.(event);
        }}
      >
        <ButtonPaint30
          {...paint}
          shine={variant === 'primary'}
          workState={workState}
          workProgress={workProgress}
        />
        {paint.done ? (
          // Its name says Done (aria-label); the tick is drawn in the icon's own place.
          <span data-console-icon-done30="">
            <SuccessTick31 size={iconSizes[size]} />
          </span>
        ) : (
          (iconContent ??
          (paint.enabled ? (
            <ConsoleIcon30 icon={IconShape} size={iconSizes[size]} />
          ) : (
            <IconShape size={iconSizes[size]} aria-hidden="true" />
          )))
        )}
      </button>
    </Tooltip>
  );
}
