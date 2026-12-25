import { privatePhoneBadge30 } from '../drawing/unread-motion';
import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import { useLayoutEffect, useRef } from 'react';
import { CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { consolePointerMotion30, useConsoleMotion30 } from '../buttons/use-console-motion';
import './roll-number.css';

/** A digit's way in, the wait between two digits, and how fast the old one is gone (alpha.31, the owner's twenty, 2). */
export const NUMBER_POP31 = { inMs: 300, apart: 35, outMs: 130 } as const;

export function numberRollFrames30(from: number, to: number, enabled: boolean): Keyframe[] | null {
  return !enabled || from === to
    ? null
    : [
        {
          transform: `translateY(${to > from ? 100 : -100}%) scale(.5)`,
          opacity: 0,
          filter: 'blur(3px)',
        },
        { transform: 'none', opacity: 1, filter: 'blur(0px)' },
      ];
}

/** The number's figures and its commas, each with what stood in its place before, counted from the right (9 to 10). */
export function rollFigures31(from: number, to: number): { now: string; was: string }[] {
  const now = to.toLocaleString('en');
  const was = from.toLocaleString('en');
  const long = Math.max(now.length, was.length);
  return Array.from({ length: long }, (_, i) => ({
    now: now.at(i - long) ?? '',
    was: was.at(i - long) ?? '',
  })).map((figure, i) => ({
    now: i < long - now.length ? '' : figure.now,
    was: i < long - was.length ? '' : figure.was,
  }));
}

/**
 * A number whose changed figures pop in one after another. The real number always stands in its place at its new width;
 * while it changes, its figures are drawn over it (as generated content, so the text is never said or found twice), and
 * all of that is taken away again as the last one lands.
 */
export function RollNumber30({ value, phone = false }: { value: number; phone?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  const enabled = useConsoleMotion30();
  const running = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    const before = last.current;
    last.current = value;
    // As it comes, or at rest: nothing to put right. A list brings its numbers by the hundred, and a style written on
    // each made every picture beside them measure the window again (alpha.31).
    if (!host || (before === value && !running.current)) return;
    const frames = numberRollFrames30(
      before,
      value,
      // A shared count can live on a row that operates the show. Its real value updates without any roll there.
      !host.closest('[data-show-control], [data-a11y-picture], body.output') &&
        ((enabled && consolePointerMotion30()) || (phone && privatePhoneBadge30(host.ownerDocument))),
    );
    running.current?.();
    // Something is flying into this row (motion/cards/fly.ts): its count changes to the eye as that lands.
    const lands = Number(host.closest<HTMLElement>('[data-lands31]')?.dataset['lands31'] ?? 0);
    const wait = Math.max(0, Math.min(lands - performance.now(), 1500));
    if (frames)
      running.current = popFigures(host, before, value, frames, wait, () => (running.current = null));
  }, [value, enabled, phone]);
  useLayoutEffect(() => () => running.current?.(), []);
  return (
    <span
      ref={ref}
      data-roll-number30=""
      style={{
        position: 'relative',
        display: 'inline-block',
        verticalAlign: 'bottom',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span style={{ display: 'block' }}>{value.toLocaleString('en')}</span>
    </span>
  );
}

/** Draws the change over `host`; what it returns ends it at once. */
function popFigures(
  host: HTMLElement,
  from: number,
  to: number,
  frames: Keyframe[],
  wait: number,
  done: () => void,
) {
  const over = host.ownerDocument.createElement('span');
  over.setAttribute('aria-hidden', 'true');
  over.dataset['rollFigures31'] = '';
  const moves: Animation[] = [];
  const figure = (text: string, old: boolean) => {
    const node = host.ownerDocument.createElement('i');
    node.dataset[old ? 'rollOld30' : 'rollNew31'] = text;
    return node;
  };
  host.append(over);
  host.dataset['rolling31'] = '';
  let nth = 0;
  for (const { now, was } of rollFigures31(from, to)) {
    const place = host.ownerDocument.createElement('span');
    over.append(place);
    // What goes keeps no room of its own: the number has its new width from the first frame.
    if (now) place.append(figure(now, false));
    if (now === was) continue;
    const delay = wait + nth++ * NUMBER_POP31.apart;
    if (now)
      moves.push(
        (place.firstElementChild as HTMLElement).animate(frames, {
          duration: NUMBER_POP31.inMs,
          delay,
          easing: CONSOLE_OUT30,
          fill: 'backwards',
        }),
      );
    if (was) {
      const old = figure(was, true);
      place.append(old);
      moves.push(
        old.animate(
          [
            { transform: 'none', opacity: 1, filter: 'blur(0px)' },
            { transform: `translateY(${to > from ? -45 : 45}%) scale(.8)`, opacity: 0, filter: 'blur(2px)' },
          ],
          { duration: NUMBER_POP31.outMs, delay, easing: CONSOLE_OUT30, fill: 'both' },
        ),
      );
    }
  }
  let over31 = false;
  const end = () => {
    if (over31) return;
    over31 = true;
    for (const move of moves) move.cancel();
    over.remove();
    delete host.dataset['rolling31'];
    done();
  };
  for (const move of moves) {
    trackConsoleAnimation30(move);
    move.oncancel = end;
  }
  void Promise.allSettled(moves.map((move) => move.finished)).then(end);
  return end;
}
