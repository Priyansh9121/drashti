import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { FOLLOW } from '../../../../shared/appearance/appearances';
import { STOP_NAMES, SWITCH_STOPS } from '../../../../shared/appearance/switch-stops';
import { nearing31 } from '../in-sight31';
import { Near31 } from '../Near31';
import { onPagePress } from '../page-press';
import { radioKeys, radioTabIndex } from '../radio';
import { Tooltip } from '../Tooltip';
import { useMediaQuery } from '../use-media-query';
import { useAppearance } from '../../appearance/appearance-store';
import { DayGlass, DayKey } from './DayGlass';
import { beadStand, paintDay, standAt, standing } from './day-look';
import { nearDay, stopOf, turnTo } from './day-turn';
import './day-switch.css';

/*
 * The sun switch (alpha.31, the owner's four colours in one toggle): Sunrise, Day, Dusk and Night in one pill of glass,
 * with one knob that slides between them. A press on a stop goes there, one on the knob goes one on, and the knob can be
 * taken along; for the keyboard and a screen reader it is a group of four choices. With another colour chosen no stop is
 * lit. Its drawing is DayGlass.tsx's, its movement day-crossing.ts's.
 */

/** The stop shown (or on the way to), -1 for none, and whether the colour shown is a dark one. */
function useDay(): { stop: number; rest: number; dark: boolean; going: boolean } {
  const view = useAppearance((state) => state.view);
  const going = useAppearance((state) => state.going);
  // Before the first answer: what the window is drawn in.
  const html = typeof document === 'undefined' ? undefined : document.documentElement.dataset;
  const shown = view?.shown ?? html?.['appearance'];
  const base = view?.list.find((colour) => colour.id === shown)?.base ?? html?.['base'];
  const rest = stopOf(shown);
  return { stop: going ? stopOf(going) : rest, rest, dark: base !== 'light', going: Boolean(going) };
}

/** The large one is drawn once its window stands, as the colours' pictures under it are (DepthPreview.tsx). */
const nearing = nearing31(null);

/** The keys that choose here (radioKeys). */
const HOLDS = /^(?:Arrow|Home$|End$)/u;
/** From where a hand that has moved this far takes the knob along. */
const TAKES = 4;

export function DaySwitch({ size, onDone }: { size: 'small' | 'large'; onDone?: () => void }) {
  const { stop, rest, dark, going } = useDay();
  const list = useAppearance((state) => state.view?.list);
  const pill = useRef<HTMLDivElement>(null);
  const hand = useRef<{ x: number; at: number; moved: boolean } | null>(null);
  // The press now ending was the knob's: its click is no stop's.
  const knobs = useRef(false);
  // A hand or the keyboard has been near: all four stops are drawn, to go to any at once.
  const [near, setNear] = useState(false);
  const settle = useCallback(() => {
    if (pill.current) paintDay(pill.current, rest < 0 ? beadStand(dark) : standAt(rest));
  }, [rest, dark]);
  useLayoutEffect(() => {
    if (!going) settle();
  }, [going, settle]);
  const glass = (
    <DayGlass
      stop={rest}
      dark={dark}
      whole={near || going}
      size={size}
      // On the way it stays where it is going.
      paint={() => {
        const now = pill.current && standing(pill.current);
        if (going && pill.current && now) paintDay(pill.current, now);
        else settle();
      }}
    />
  );
  const go = (to: number, then?: () => void) => {
    if (pill.current) void turnTo(to, pill.current).then(then);
  };
  const release = (event: PointerEvent) => {
    const held = hand.current;
    hand.current = null;
    if (!held) return;
    if (event.type === 'pointercancel') settle();
    else go(held.moved ? Math.round(held.at) : (stop + 1) % STOP_NAMES.length, onDone);
  };
  return (
    <div
      ref={pill}
      role="radiogroup"
      aria-label="Time of day"
      data-day-switch=""
      data-day-size={size}
      data-testid="day-switch"
      onPointerEnter={() => {
        setNear(true);
        void nearDay();
      }}
      onFocus={() => {
        setNear(true);
      }}
      onKeyDown={(event) => {
        // Held down, a key is one choice: each is a file written and every window told, also while live.
        if (event.repeat && HOLDS.test(event.key)) event.preventDefault();
        else
          radioKeys(STOP_NAMES, STOP_NAMES[stop] ?? 'Sunrise', (name) => {
            go(STOP_NAMES.indexOf(name));
          })(event);
      }}
      // The mouse leaves the keyboard where it is: a clicker's arrows are the show's, never the colour's.
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        const on = event.target instanceof Element && event.target.closest('[role="radio"]');
        knobs.current = event.button === 0 && on !== false && on?.getAttribute('aria-checked') === 'true';
        if (!knobs.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        hand.current = { x: event.clientX, at: stop, moved: false };
      }}
      onPointerMove={(event) => {
        const held = hand.current;
        if (!held || going || (!held.moved && Math.abs(event.clientX - held.x) < TAKES)) return;
        const pitch = event.currentTarget.clientHeight * 0.96667;
        const at = Math.min(STOP_NAMES.length - 1, Math.max(0, stop + (event.clientX - held.x) / pitch));
        hand.current = { ...held, at, moved: true };
        paintDay(event.currentTarget, standAt(at));
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onClickCapture={(event) => {
        if (event.detail > 0 && knobs.current) event.stopPropagation();
      }}
    >
      {size === 'small' ? glass : <Near31 nearing={nearing}>{glass}</Near31>}
      <div data-day-stops="">
        {STOP_NAMES.map((name, i) => (
          <Tooltip
            key={name}
            content={`${name}: ${list?.find((colour) => colour.id === SWITCH_STOPS[i])?.name ?? ''}`}
            side="bottom"
          >
            <button
              type="button"
              role="radio"
              aria-checked={i === stop}
              aria-label={name}
              tabIndex={radioTabIndex(i === stop, i, stop >= 0)}
              onClick={() => {
                if (i === stop) onDone?.();
                else go(i, onDone);
              }}
            />
          </Tooltip>
        ))}
      </div>
    </div>
  );
}

/** The top bar's: the pill from that width; below it its knob alone, which opens the pill over the bar until it is done. */
export function HeaderDaySwitch({ wideFrom }: { wideFrom: number }) {
  const wide = useMediaQuery(`(min-width: ${String(wideFrom)}px)`);
  return wide ? <DaySwitch size="small" /> : <RoundDaySwitch />;
}

function RoundDaySwitch() {
  const { rest, dark } = useDay();
  const [open, setOpen] = useState(false);
  // Opened by the keyboard, it takes the keyboard; by the mouse, the arrows stay the show's.
  const byKey = useRef(false);
  const whole = useRef<HTMLSpanElement>(null);
  const key = useRef<HTMLButtonElement>(null);
  const close = () => {
    // The keyboard goes back to the key if it is still in the pill.
    if (whole.current?.contains(document.activeElement)) key.current?.focus();
    setOpen(false);
  };
  useLayoutEffect(() => {
    if (key.current && rest >= 0) paintDay(key.current, standAt(rest));
  }, [rest]);
  useEffect(() => {
    if (!open) return;
    if (byKey.current) whole.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
    return onPagePress((target) => {
      if (target instanceof Node && !whole.current?.contains(target)) setOpen(false);
    });
  }, [open]);
  return (
    <span
      ref={whole}
      data-day-small=""
      onKeyDown={(event) => {
        if (!open || event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Tooltip content="Time of day" describes={false} side="bottom" shows={!open}>
        <button
          ref={key}
          type="button"
          aria-label={`Time of day: ${STOP_NAMES[rest] ?? 'another colour'}`}
          aria-expanded={open}
          data-day-key=""
          data-testid="day-key"
          onClick={(event) => {
            void nearDay();
            byKey.current = event.detail === 0;
            setOpen(!open);
          }}
        >
          <DayKey key={rest} stop={rest} dark={dark} />
        </button>
      </Tooltip>
      {open && <DaySwitch size="small" onDone={close} />}
    </span>
  );
}

/** Appearance's own: the large one, each stop's name under it, and the colour it is. */
export function DayChoice() {
  const { stop } = useDay();
  const view = useAppearance((state) => state.view);
  const shown = view?.list.find((colour) => colour.id === view.shown);
  return (
    <section aria-label="Time of day" className="space-y-2" data-testid="appearance-day">
      <div className="mx-auto w-fit">
        <DaySwitch size="large" />
        <div className="mx-auto mt-2 grid w-[94%] grid-cols-4 text-center text-sm" aria-hidden="true">
          {STOP_NAMES.map((name, i) => (
            <span key={name} className={i === stop ? 'font-bold text-fg' : 'text-muted'}>
              {name}
            </span>
          ))}
        </div>
      </div>
      <p className="mx-auto w-fit text-center text-xs text-muted">
        {stop < 0 && shown
          ? `${shown.name} is chosen now. One press takes you to any time of the day.`
          : (shown?.name ?? '')}
        {view?.choice === FOLLOW && ' Drashti follows the computer’s dark or light setting.'}
      </p>
    </section>
  );
}
