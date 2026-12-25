import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { FOLLOW } from '../../../../shared/appearance/colours/appearances';
import { STOP_NAMES, SWITCH_STOPS } from '../../../../shared/appearance/switches/switch-stops';
import { nearing31 } from '../lists/in-sight';
import { Near31 } from '../Near';
import { onPagePress } from '../buttons/page-press';
import { onePress, radioKeys, radioTabIndex } from '../buttons/radio';
import { Tooltip } from '../panels/Tooltip';
import { answering31 } from '../../motion/answers/answers';
import { useAppearance } from '../../appearance/appearance-store';
import { DAY_WIDE } from '../../operator/top-bar/top-bar-fold';
import { DayGlass, DayKey } from './DayGlass';
import { beadStand, paintDay, standAt, standing } from './day-look';
import { nearDay, stopOf, turnTo } from './day-turn';
import './day-switch.css';

/*
 * The sun switch (alpha.31, the owner's four colours in one toggle): Sunrise, Day, Dusk and Night in one pill of glass,
 * with one knob that slides between them. A press on a stop goes there, one on the knob goes one on (in the top bar it
 * closes the pill), and the knob can be taken along; for the keyboard and a screen reader it is a group of four choices. With another colour chosen no stop is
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

/** In the top bar a name comes only for a hand that rests: it lies over what is under the bar. */
const STILL_MS = 1000;
/** From where a hand that has moved this far takes the knob along. */
const TAKES = 4;

/** `onSame`: what a press on the stop that is on does, in place of going one on. */
export function DaySwitch({ size, onSame }: { size: 'small' | 'large'; onSame?: () => void }) {
  const { stop, rest, dark, going } = useDay();
  const list = useAppearance((state) => state.view?.list);
  const pill = useRef<HTMLDivElement>(null);
  const hand = useRef<{ x: number; at: number; moved: boolean } | null>(null);
  // The press now ending was the knob's: its click is no stop's.
  const knobs = useRef(false);
  // A hand or the keyboard has been near: all four stops are drawn, to go to any at once.
  const [near, setNear] = useState(size === 'small');
  const settle = useCallback(() => {
    if (pill.current) paintDay(pill.current, rest < 0 ? beadStand(dark) : standAt(rest));
  }, [rest, dark]);
  useLayoutEffect(() => {
    if (!going) settle();
  }, [going, settle]);
  // On the way it stays where it is going.
  const paint = useCallback(() => {
    const now = pill.current && standing(pill.current);
    if (going && pill.current && now) paintDay(pill.current, now);
    else settle();
  }, [going, settle]);
  const glass = <DayGlass stop={rest} dark={dark} whole={near || going} size={size} paint={paint} />;
  const go = (to: number) => {
    if (pill.current) void turnTo(to, pill.current);
  };
  const release = (event: PointerEvent) => {
    const held = hand.current;
    hand.current = null;
    if (!held) return;
    if (event.type === 'pointercancel') settle();
    else if (!held.moved && onSame) onSame();
    else go(held.moved ? Math.round(held.at) : (stop + 1) % STOP_NAMES.length);
  };
  return (
    <div
      ref={pill}
      role="radiogroup"
      aria-label="Time of day"
      data-day-switch=""
      data-day-size={size}
      data-testid="day-switch"
      onPointerEnter={(event) => {
        setNear(true);
        void nearDay(event.currentTarget);
      }}
      onFocus={() => {
        setNear(true);
      }}
      onKeyDown={(event) => {
        onePress(
          radioKeys(STOP_NAMES, STOP_NAMES[stop] ?? 'Sunrise', (name) => {
            go(STOP_NAMES.indexOf(name));
          }),
        )(event);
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
            after={size === 'small' ? STILL_MS : undefined}
          >
            <button
              type="button"
              role="radio"
              aria-checked={i === stop}
              aria-label={name}
              tabIndex={radioTabIndex(i === stop, i, stop >= 0)}
              onClick={() => {
                if (i === stop) onSame?.();
                else go(i);
              }}
            />
          </Tooltip>
        ))}
      </div>
    </div>
  );
}

/** So long after the hand has left it the bar's pill closes, in ms: time to come back to it. */
const LEFT_MS = 800;
/** A second press of a double one, on the pill that has just come under the hand, chooses nothing. */
const TWICE_MS = 500;
/** The bar's movement comes with the hand too. */
const nearBar = () => import('./day-bar');

/**
 * The top bar's: at rest a round key with the sign of the colour that is on. Pressed, it opens to the left into the pill,
 * and the keys before it make room (day-bar.ts): nothing ever lies over them. It stays open for as long as the hand is on
 * it, to try one after the other.
 */
export function HeaderDaySwitch() {
  const { rest } = useDay();
  const going = useAppearance((state) => state.going !== null);
  const [open, setOpen] = useState(false);
  // It is to close, as soon as nothing under a hand would move with it.
  const [shuts, setShuts] = useState(false);
  // Opened by the keyboard, it has the keyboard; by the mouse, the arrows stay the show's.
  const byKey = useRef(false);
  const opened = useRef(0);
  const left = useRef<ReturnType<typeof setTimeout>>(undefined);
  const whole = useRef<HTMLSpanElement>(null);
  const key = useRef<HTMLButtonElement>(null);
  const stop = useRef(rest);
  useLayoutEffect(() => {
    stop.current = rest;
    if (key.current && rest >= 0) paintDay(key.current, standAt(rest));
  }, [rest]);

  const grow = async (event: MouseEvent) => {
    byKey.current = event.detail === 0;
    const moves = answering31();
    const { openDay } = await nearBar();
    if (!whole.current) return;
    opened.current = performance.now();
    const draw = () => {
      flushSync(() => {
        setOpen(true);
      });
    };
    const there = openDay(whole.current, { stop: rest, moves, draw });
    if (byKey.current) whole.current.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
    await there;
  };
  useEffect(() => {
    const at = whole.current;
    if (!shuts || going || !at) return;
    const ends = new AbortController();
    let closing = false;
    const shut = async () => {
      const moves = answering31();
      const { shutDay } = await nearBar();
      if (ends.signal.aborted) return;
      closing = true;
      const draw = () => {
        closing = false;
        // The hand that left it before it closed has nothing more to close.
        clearTimeout(left.current);
        // The keyboard goes back to the key, if it is still in the pill.
        const had = at.querySelector('[data-day-switch]')?.contains(document.activeElement);
        flushSync(() => {
          setOpen(false);
          setShuts(false);
        });
        if (had) key.current?.focus();
      };
      await shutDay(at, { stop: stop.current, moves, draw });
    };
    // Never a key away from under the hand that is about to press it.
    const keys = at.closest('[data-top-group]')?.querySelector('[data-top-keys]');
    if (keys?.matches(':hover'))
      keys.addEventListener('pointerleave', () => void shut(), { once: true, signal: ends.signal });
    else void shut();
    return () => {
      ends.abort();
      // The hand is back on it before it has closed.
      if (closing)
        void nearBar().then(({ openDay }) =>
          openDay(at, { stop: stop.current, moves: true, draw: () => undefined }),
        );
    };
  }, [shuts, going]);
  useEffect(() => {
    if (!open) return;
    const away = onPagePress((target) => {
      if (target instanceof Node && !whole.current?.contains(target)) setShuts(true);
    });
    // Opened by the mouse the keyboard is somewhere else.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // This Esc is the switch's: the show's own (Repeat slides stops) does not hear it too.
      event.preventDefault();
      setShuts(true);
    };
    addEventListener('keydown', escape, true);
    return () => {
      away();
      removeEventListener('keydown', escape, true);
    };
  }, [open]);
  useLayoutEffect(() => {
    const group = whole.current?.closest('[data-top-group]');
    return () => {
      clearTimeout(left.current);
      group?.removeAttribute(DAY_WIDE);
    };
  }, []);
  return (
    <span
      ref={whole}
      data-day-small=""
      onKeyDown={(event) => {
        if (open ? event.key !== 'Escape' : !event.key.startsWith('Arrow')) return;
        event.preventDefault();
        event.stopPropagation();
        if (!open) key.current?.click();
      }}
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setShuts(true);
      }}
      onPointerEnter={() => {
        void nearDay();
        void nearBar();
        clearTimeout(left.current);
        setShuts(false);
      }}
      onPointerLeave={() => {
        clearTimeout(left.current);
        if (open && !byKey.current)
          left.current = setTimeout(() => {
            setShuts(true);
          }, LEFT_MS);
      }}
      onClickCapture={(event) => {
        if (open && event.detail > 1 && performance.now() - opened.current < TWICE_MS)
          event.stopPropagation();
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
          // The mouse leaves the keyboard where it is: the arrows are the show's.
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={(event) => void grow(event)}
        >
          <DayKey key={rest} stop={rest} />
        </button>
      </Tooltip>
      {open && (
        <span data-day-grows="">
          <span>
            <DaySwitch
              size="small"
              onSame={() => {
                if (performance.now() - opened.current >= TWICE_MS) setShuts(true);
              }}
            />
          </span>
        </span>
      )}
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
      {/* Two lines' room always: the colours below stay where they are whichever is chosen. */}
      <p className="mx-auto min-h-[2lh] w-fit text-center text-xs text-muted">
        {stop < 0 && shown
          ? `${shown.name} is chosen now. One press takes you to any time of the day.`
          : (shown?.name ?? '')}
        {view?.choice === FOLLOW && ' Drashti follows the computer’s dark or light setting.'}
      </p>
    </section>
  );
}
