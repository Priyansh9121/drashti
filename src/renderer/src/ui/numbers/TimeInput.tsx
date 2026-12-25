import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { CONSOLE_MOTION30 } from '../../motion/console/console-motion';
import { cx } from '../drawing/cx';
import { FieldContext } from '../panels/Field';
import { ChevronDown, ChevronUp } from '../drawing/icons';
import { stillHeld } from '../lists/still-held';
import type { TimeOfDay, TimePart } from './time-wheel';
import {
  partWords,
  quarterOn,
  readTime,
  rowOn,
  rowsApart,
  stepTime,
  typedKey,
  typeTime,
  writeTime,
} from './time-wheel';
import './time-input.css';
import { consolePointerMotion30 } from '../buttons/use-console-motion';

const NAMES: Record<TimePart, string> = { hour: 'Hours', minute: 'Minutes', half: 'AM or PM' };
const TOPS: Record<TimePart, number> = { hour: 23, minute: 59, half: 1 };
const NOON: TimeOfDay = { h: 12, m: 0 };
/** The rows a drum has: the one that is chosen, and what comes round its edge on either side. */
const ROWS = [-2, -1, 0, 1, 2] as const;
/** How far the hand drags one row, how far round the drum the next one lies, and how round the drum is. */
const ROW_PX = 18;
const ROW_TURN = 0.86;
const DRUM_PX = 19;

type Turned = Record<TimePart, number>;

/** A row on the drum, `at` rows from its front: further round it lies flatter, and fainter. */
function rowAt(at: number): CSSProperties {
  const turn = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, at * ROW_TURN));
  const front = Math.cos(turn);
  return {
    transform: `translateY(${(Math.sin(turn) * DRUM_PX).toFixed(2)}px) scaleY(${front.toFixed(3)})`,
    opacity: Number((front ** 2).toFixed(3)),
  };
}

/** The clock face's hands, with the drums half-way too. */
const handsAt = ({ h, m }: TimeOfDay, off: Turned) => {
  const minutes = m - off.minute * 5;
  return { hour: ((h % 12) - off.hour + minutes / 60) * 30, minute: minutes * 6 };
};
const STILL: Turned = { hour: 0, minute: 0, half: 0 };

/** A movement that begins now: `draw` has what is left of it, 1 to 0, slow as it comes to rest. What it returns stops it. */
function runOut(draw: (left: number) => void): () => void {
  const began = performance.now();
  let frame = 0;
  const step = (now: number) => {
    const left = (1 - Math.min(1, Math.max(0, now - began) / CONSOLE_MOTION30.move)) ** 3;
    draw(left);
    if (left > 0) frame = requestAnimationFrame(step);
  };
  step(began);
  return () => cancelAnimationFrame(frame);
}

/**
 * Whether this computer says 1 PM or 13: asked of the browser's own time field, which goes by the computer's settings, a
 * Mac's "24-hour time" too, where the language alone does not. Its AM and PM, if it has them, are made very wide.
 */
let twelve: boolean | undefined;
function twelveHours(): boolean {
  // Drawn with no page to ask on, it has all three drums. On a page it knows before its first picture, so its width stays.
  if (typeof document === 'undefined' || !('createElement' in document)) return true;
  if (twelve === undefined) {
    const own = document.createElement('input');
    own.type = 'time';
    own.dataset['timeAsk'] = '';
    document.body.append(own);
    twelve = own.offsetWidth > 1000;
    own.remove();
  }
  return twelve;
}

/**
 * A time of day ("19:30", as everywhere in Drashti): hours, minutes, and AM or PM where the computer has them, on three
 * drums in one window, and a small clock that goes with them. Typed straight in, "730p" is half past seven in the
 * evening. The arrow keys turn a drum, the wheel does once the field is in use (a page scrolled over it changes
 * nothing), and a drag does at any time; its two arrows go by a quarter of an hour. `onDone`: Enter, or the keyboard
 * leaving it.
 */
export function TimeInput({
  value,
  onChange,
  onDone,
  className,
  ...own
}: {
  value: string;
  onChange: (value: string) => void;
  onDone?: () => void;
  className?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}) {
  const field = useContext(FieldContext);
  const [by12] = useState(twelveHours);
  const parts: readonly TimePart[] = by12 ? ['hour', 'minute', 'half'] : ['hour', 'minute'];
  const root = useRef<HTMLSpanElement>(null);
  const time = readTime(value) ?? NOON;
  /** The time the drums stand at or turn to, and how many rows each still has to go. */
  const goal = useRef(time);
  const off = useRef<Turned>({ ...STILL });
  const stop = useRef<() => void>(undefined);
  const typed = useRef<{ from: TimeOfDay; keys: string; part: TimePart; whole: boolean } | null>(null);
  const held = useRef<{ part: TimePart; y: number; from: number; turned: boolean } | null>(null);
  const wheeled = useRef({ sum: 0, at: 0 });

  const draw = () => {
    const node = root.current;
    if (!node) return;
    node.toggleAttribute(
      'data-turning',
      parts.some((part) => off.current[part] !== 0),
    );
    for (const part of parts) {
      const rows = node.querySelectorAll<HTMLElement>(`[data-time-drum='${part}'] > i`);
      const near = -Math.round(off.current[part]);
      ROWS.forEach((row, i) => {
        const line = rows[i];
        const there = rowOn(goal.current, part, row + near);
        if (!line) return;
        Object.assign(line.style, rowAt(row + near + off.current[part]));
        line.dataset['row'] = there ? partWords(there, part, by12) : '';
      });
    }
    const hands = handsAt(goal.current, off.current);
    for (const hand of ['hour', 'minute'] as const)
      node
        .querySelector<SVGElement>(`[data-hand='${hand}']`)
        ?.style.setProperty('rotate', `${hands[hand].toFixed(2)}deg`);
  };
  /** The rows that are left run out, and slow as they come to rest. */
  const settle = () => {
    stop.current?.();
    const from = { ...off.current };
    if (consolePointerMotion30())
      stop.current = runOut((left) => {
        for (const part of parts) off.current[part] = from[part] * left;
        draw();
      });
    else {
      off.current = { ...STILL };
      draw();
    }
  };
  useLayoutEffect(() => {
    goal.current = time;
    // Drawn over what this render wrote, while they turn.
    if (root.current?.hasAttribute('data-turning')) draw();
  });
  useEffect(() => () => stop.current?.(), []);

  const say = (next: TimeOfDay) => {
    goal.current = next;
    if (writeTime(next) !== value) onChange(writeTime(next));
  };
  /** To another time by hand: each drum rolls there, `rows` for the one that was turned. */
  const turnTo = (next: TimeOfDay, way: 1 | -1, rows: Partial<Turned> = {}) => {
    typed.current = null;
    for (const part of parts) off.current[part] += rows[part] ?? rowsApart(goal.current, next, part, way);
    say(next);
    settle();
  };
  const turnBy = (part: TimePart, rows: number) => {
    const next = rowOn(goal.current, part, rows);
    if (next) turnTo(next, rows > 0 ? 1 : -1, { [part]: rows });
    else settle();
  };
  const take = (part: TimePart) => {
    root.current?.querySelector<HTMLInputElement>(`[data-time-drum='${part}'] > input`)?.focus({
      preventScroll: true,
    });
  };
  const inUse = () => root.current?.contains(document.activeElement) ?? false;

  /** What is typed is there at once, and the keyboard goes on to the next drum by itself. */
  const type = (key: string, on: TimePart) => {
    const letter = typedKey(key);
    if (letter === null) return;
    const half = letter === 'a' || letter === 'p';
    let now = typed.current;
    if (!now || (now.whole && !half))
      now = { from: goal.current, keys: '', part: on === 'half' ? 'hour' : on, whole: false };
    read(now, (half ? now.keys.replace(/[ap]$/u, '') : now.keys) + letter);
  };
  const read = (now: NonNullable<typeof typed.current>, keys: string) => {
    const said = typeTime(now.from, keys, now.part, by12);
    if (!said) return;
    typed.current = keys ? { ...now, keys, whole: said.whole } : null;
    say(said.time);
    take(keys ? said.next : now.part);
  };
  const onKeyDown = (e: KeyboardEvent, part: TimePart) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Tab') typed.current = null;
    if (e.key === 'Enter') onDone?.();
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    const to = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (by) {
      typed.current = null;
      say(stepTime(goal.current, part, by));
    } else if (to) {
      typed.current = null;
      take(parts[parts.indexOf(part) + to] ?? part);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      if (typed.current) read(typed.current, typed.current.keys.replace(/.$/u, ''));
    } else if (e.key.length === 1) type(e.key, part);
    else return;
    e.preventDefault();
  };

  const letGo = () => {
    const was = held.current;
    held.current = null;
    if (was?.turned) turnBy(was.part, -Math.round(off.current[was.part]));
  };
  const onPointerDown = (e: PointerEvent<HTMLElement>, part: TimePart) => {
    if (e.button !== 0) return;
    typed.current = null;
    stop.current?.();
    const { top, height } = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - top) / height;
    // Beside the one that is chosen, a press takes the next one there. Only once the field is in use: the first press
    // may be no more than the way in.
    if (part === 'half') turnBy(part, goal.current.h < 12 ? 1 : -1);
    else if (inUse() && (y < 0.28 || y > 0.72)) turnBy(part, y < 0.5 ? -1 : 1);
    else {
      e.currentTarget.setPointerCapture(e.pointerId);
      held.current = { part, y: e.clientY, from: off.current[part], turned: false };
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    const now = held.current;
    if (!now || !stillHeld(e, letGo)) return;
    const by = e.clientY - now.y;
    now.turned ||= Math.abs(by) > 3;
    if (!now.turned) return;
    off.current[now.part] = now.from + by / ROW_PX;
    draw();
  };

  useEffect(() => {
    const node = root.current;
    const wheel = (e: WheelEvent) => {
      if (!inUse() || e.deltaY === 0) return;
      e.preventDefault();
      const sum = e.timeStamp - wheeled.current.at > 200 ? 0 : wheeled.current.sum;
      wheeled.current = { sum: sum + e.deltaY, at: e.timeStamp };
      if (Math.abs(wheeled.current.sum) < 30) return;
      const on = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-time-drum]') : null;
      turnBy((on?.dataset['timeDrum'] as TimePart | undefined) ?? 'minute', e.deltaY > 0 ? 1 : -1);
      wheeled.current.sum = 0;
    };
    // The page must not scroll with it, which React's own listener may not say.
    node?.addEventListener('wheel', wheel, { passive: false });
    return () => node?.removeEventListener('wheel', wheel);
  });

  const hands = handsAt(time, STILL);
  return (
    <span
      ref={root}
      role="group"
      aria-labelledby={own['aria-label'] ? undefined : field?.labelId}
      aria-describedby={field?.describedBy}
      {...own}
      data-field-box=""
      data-time-field=""
      className={cx(
        'inline-flex h-10 w-max items-stretch rounded-md border border-field bg-panel-2 text-fg hover:border-muted',
        className,
      )}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        typed.current = null;
        onDone?.();
      }}
    >
      <svg viewBox="0 0 32 32" aria-hidden="true" data-time-face="">
        <circle cx="16" cy="16" r="14" />
        {[0, 90, 180, 270].map((deg) => (
          <path key={deg} d="M16 4.5v2.5" style={{ rotate: `${String(deg)}deg` }} />
        ))}
        <path data-hand="hour" d="M16 17.5V10" style={{ rotate: `${hands.hour.toFixed(2)}deg` }} />
        <path data-hand="minute" d="M16 18V6.5" style={{ rotate: `${hands.minute.toFixed(2)}deg` }} />
      </svg>
      <span data-time-drums="">
        {parts.map((part) => {
          const says = partWords(time, part, by12);
          return (
            <span
              key={part}
              data-time-drum={part}
              onPointerDown={(e) => onPointerDown(e, part)}
              onPointerMove={onPointerMove}
              onPointerUp={letGo}
              onPointerCancel={letGo}
            >
              <input
                id={part === 'hour' ? field?.id : undefined}
                data-testid={own['data-testid'] && `${own['data-testid']}-${part}`}
                role="spinbutton"
                inputMode={part === 'half' ? 'text' : 'numeric'}
                autoComplete="off"
                aria-label={NAMES[part]}
                aria-valuemin={0}
                aria-valuemax={TOPS[part]}
                aria-valuenow={part === 'hour' ? time.h : part === 'minute' ? time.m : time.h < 12 ? 0 : 1}
                aria-valuetext={part === 'hour' && by12 ? `${says} ${partWords(time, 'half', true)}` : says}
                className="bg-transparent"
                value={says}
                onKeyDown={(e) => onKeyDown(e, part)}
                onChange={(e) => {
                  // Pasted, dictated, or made by an input method: read as if it were typed.
                  const { data } = e.nativeEvent as InputEvent;
                  if (!data) typed.current = null;
                  for (const key of data ?? e.target.value) type(key, data ? part : 'hour');
                }}
              />
              {ROWS.map((row) => {
                const there = rowOn(time, part, row);
                return (
                  <i
                    key={row}
                    aria-hidden="true"
                    data-row={there ? partWords(there, part, by12) : ''}
                    style={rowAt(row)}
                  />
                );
              })}
            </span>
          );
        })}
      </span>
      <span data-time-quarters="">
        {([-1, 1] as const).map((way) => (
          <button
            key={way}
            type="button"
            tabIndex={-1}
            aria-label={way > 0 ? 'A quarter of an hour later' : 'A quarter of an hour earlier'}
            onPointerDown={(e) => {
              // The keyboard stays with the drums, so a time can be typed right after.
              e.preventDefault();
              if (!inUse()) take('minute');
            }}
            onClick={() => turnTo(quarterOn(goal.current, way), way)}
          >
            {way > 0 ? (
              <ChevronUp size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
          </button>
        ))}
      </span>
    </span>
  );
}
