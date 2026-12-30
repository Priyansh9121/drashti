import { createContext, useContext, useEffect, useId, useState } from 'react';
import type {
  CSSProperties,
  InputHTMLAttributes,
  MouseEvent,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { chunk31 } from '../chunk';
import { consoleChoicePaintOwned30 } from '../buttons/choice-paint-owned';
import { cx } from '../drawing/cx';
import { ChevronDown } from '../drawing/icons';
import './level.css';
import type { Stops } from '../numbers/slider-stops';
import { pulled, usualStops } from '../numbers/slider-stops';
import '../numbers/slider.css';

/*
 * Form fields. A Field gives a control its visible label, a hint and an
 * error, tied to it for screen readers; the controls inside pick that up.
 * A control with no visible label needs an aria-label instead.
 */

interface FieldInfo {
  id: string;
  labelId: string;
  describedBy: string | undefined;
  invalid: boolean;
}

/** For a control made of several, which is a group named by the label (ui/numbers/TimeInput.tsx). */
export const FieldContext = createContext<FieldInfo | null>(null);

export function Field({
  label,
  hint,
  error,
  layout = 'stack',
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  /** The label above the control (stack), or beside it (inline). */
  layout?: 'stack' | 'inline';
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const labelId = `${id}-label`;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <FieldContext.Provider value={{ id, labelId, describedBy, invalid: Boolean(error) }}>
      <div className={cx(layout === 'inline' ? 'flex items-center gap-2' : 'flex flex-col gap-1', className)}>
        <label id={labelId} htmlFor={id} className={cx('d-label', layout === 'inline' && 'shrink-0')}>
          {label}
        </label>
        {children}
        {hint && (
          <p id={hintId} className="text-xs text-faint">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} data-field-error="" className="text-xs text-danger-fg">
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}

/** The id, description and error state a control gets from its Field. */
export function useField(own: {
  id?: string | undefined;
  'aria-describedby'?: string | undefined;
  'aria-invalid'?: InputHTMLAttributes<HTMLInputElement>['aria-invalid'];
}) {
  const field = useContext(FieldContext);
  return {
    id: own.id ?? field?.id,
    'aria-describedby': own['aria-describedby'] ?? field?.describedBy,
    'aria-invalid': field?.invalid ? true : own['aria-invalid'],
  };
}

/**
 * A control's look, its height apart. Its edge eases as a button's does (alpha.28 UI pass, audit/tools.md X6: a field's
 * changed at once beside a button's 120 ms), only once the window has opened with a graphics chip, as a button's
 * (ui/movement/motion.css; a28-review-ui), and it fades as far as a button or a switch when it cannot be used.
 */
const controlLook =
  'rounded-md border border-field bg-panel-2 px-2 text-sm text-fg [:root[data-opened][data-chip=yes]_&]:transition-[border-color] placeholder:text-faint hover:border-muted aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-40';

export const controlClass = `h-8 ${controlLook}`;

export function TextInput({
  className,
  ref,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  const tie = useField(props);
  return (
    // Hebrew and Arabic are typed from the right (alpha.31): what is written says which way it goes.
    <input
      ref={ref}
      type="text"
      dir="auto"
      {...props}
      {...tie}
      className={cx(
        controlClass,
        'min-w-0',
        // The cross that empties a search is not seen while there is nothing to empty: no 20 px kept for it then, which
        // cut the last letter of what the box says it finds.
        props.type === 'search' && '[&:placeholder-shown::-webkit-search-cancel-button]:hidden',
        className,
      )}
    />
  );
}

/** A number, with an optional unit after it ("%", "px"). */
export function NumberInput({
  className,
  unit,
  ref,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { unit?: string; ref?: Ref<HTMLInputElement> }) {
  const tie = useField(props);
  const input = (
    <input
      ref={ref}
      type="number"
      {...props}
      {...tie}
      className={cx(controlClass, 'w-20 tabular-nums', className)}
    />
  );
  if (!unit) return input;
  return (
    <span className="inline-flex items-center gap-1">
      {input}
      <span className="text-xs text-muted">{unit}</span>
    </span>
  );
}

/**
 * Few or many choices opened with the mouse (ui/buttons/ChoicesInPlace.tsx): read as the mouse first comes to a dropdown. A press
 * before it is read opens the system's own list: none is lost.
 */
const inPlace = chunk31(() => import('../buttons/ChoicesInPlace'));
const ChoicesInPlace = inPlace.part((m) => m.ChoicesInPlace);
let read = false;
const readInPlace = () => {
  if (!read)
    inPlace.load().then(
      () => (read = true),
      () => undefined,
    );
};
export const opensInPlace = (choices: number): boolean => (choices > 1 && choices < 5) || choices > 10;

export function Select({
  className,
  children,
  ref,
  onMouseDown,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  const tie = useField(props);
  const [open, setOpen] = useState<HTMLSelectElement | null>(null);
  const press = (event: MouseEvent<HTMLSelectElement>) => {
    onMouseDown?.(event);
    // It opened a list of its own (a slide change's gallery): not this one over it.
    if (event.defaultPrevented) return;
    const select = event.currentTarget;
    const ours =
      read &&
      event.button === 0 &&
      opensInPlace(select.options.length) &&
      consoleChoicePaintOwned30() &&
      !select.closest('[data-show-control]') &&
      !matchMedia('(forced-colors: active)').matches;
    if (!open && !ours) return;
    // Not the system's list.
    event.preventDefault();
    select.focus({ preventScroll: true, focusVisible: false });
    setOpen(open ? null : select);
  };
  // A height given (h-7 in the slide editor's groups) is the control's own: the select fills its box, 32 px otherwise
  // (alpha.21's fit pass: in a 28 px box it stayed 32 px, and lay over the name of its group of tools under it).
  const ownHeight = /(?:^|\s)h-/u.test(className ?? '');
  return (
    <span
      className={cx('relative inline-flex min-w-0', !ownHeight && 'h-8', className)}
      onPointerEnter={readInPlace}
    >
      <select
        ref={ref}
        {...props}
        {...tie}
        onMouseDown={press}
        className={cx(controlLook, 'h-full w-full min-w-0 appearance-none truncate pr-7')}
      >
        {children}
      </select>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-muted"
      />
      {open && <ChoicesInPlace select={open} onClose={() => setOpen(null)} />}
    </span>
  );
}

/** A colour: the system picker, with the colour written beside it. */
export function ColorInput({
  value,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value'> & { value: string }) {
  const tie = useField(props);
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <input
        type="color"
        value={value}
        {...props}
        {...tie}
        className="h-8 w-10 cursor-pointer rounded-md border border-field bg-panel-2 p-0.5 hover:border-muted"
      />
      <span className="font-mono text-xs text-muted uppercase">{value}</span>
    </span>
  );
}

/** What a slider is drawn with (ui/panels/level.css), as LIVE's volumes: the box and its height are the slider's own. */
export const levelClass =
  'live-level cursor-pointer appearance-none bg-transparent [--live-level-fill:var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-40';

/** How far along its range a value stands, 0 to 1, as the slider's rail is filled. */
export function levelStyle(
  value: number,
  min: number | string = 0,
  max: number | string = 100,
): CSSProperties {
  const [from, to] = [Number(min), Number(max)];
  const share = to > from ? (value - from) / (to - from) : 0;
  return { '--live-level': Math.min(1, Math.max(0, share)) } as CSSProperties;
}

/**
 * A value along a range, with the value shown beside it, and over the knob while it is held. The hand is drawn softly to
 * the places with a name (`stops`: half, or as it was); the arrow keys go to every value.
 */
export function Slider({
  value,
  format = String,
  readout,
  stops,
  className,
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value'> & {
  value: number;
  stops?: Stops;
  format?: (value: number) => string;
  /** In place of the value beside it: a field to type it in. */
  readout?: ReactNode;
}) {
  const tie = useField(props);
  const [min, max] = [Number(props.min ?? 0), Number(props.max ?? 100)];
  const named = stops ?? usualStops(min, max);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!held) return;
    const letGo = () => setHeld(false);
    const ends = ['pointerup', 'pointercancel', 'blur'] as const;
    for (const end of ends) window.addEventListener(end, letGo);
    return () => ends.forEach((end) => window.removeEventListener(end, letGo));
  }, [held]);
  const level = levelStyle(value, min, max);
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <span data-slider="" className="flex min-w-24 flex-1 items-center">
        <input
          type="range"
          value={value}
          {...props}
          {...tie}
          onPointerDown={(e) => {
            if (e.button === 0) setHeld(true);
          }}
          onChange={(e) => {
            if (held) e.target.value = String(pulled(Number(e.target.value), named, min, max));
            onChange?.(e);
          }}
          aria-valuetext={format(value)}
          className={cx(levelClass, 'h-1.5 min-w-24 flex-1')}
          style={{ ...props.style, ...level }}
        />
        {held && (
          <span aria-hidden="true" data-slider-says="" style={level}>
            {Object.keys(named).map((stop) => (
              <i key={stop} style={{ left: `${String(((Number(stop) - min) / (max - min)) * 100)}%` }} />
            ))}
            <span>
              <b data-slider-now="" data-value={format(value)} data-stop={named[value]} />
            </span>
          </span>
        )}
      </span>
      {readout ?? (
        <output className="min-w-10 text-right text-xs whitespace-nowrap text-muted tabular-nums">
          {format(value)}
        </output>
      )}
    </span>
  );
}

export function Textarea({
  className,
  ref,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  const tie = useField(props);
  return (
    <textarea
      ref={ref}
      dir="auto"
      {...props}
      {...tie}
      className={cx(
        'rounded-md border border-field bg-panel-2 p-3 text-sm text-fg placeholder:text-faint hover:border-muted aria-invalid:border-danger',
        className,
      )}
    />
  );
}
