import type { TimerState } from '../../../../shared/timers';
import type { ShowFrame } from './frame';
import { type Shown, showMoment } from './moment';

/*
 * What an animated timer needs before it goes up (alpha.31): a show makes its pictures in the first frame that has them,
 * some 70 to 200 ms, which would hold the hall's screen as the timer goes up. These are the moments that have them.
 */

/** Its time with other digits, until each of the ten has stood in one: a digit is a picture of its own. */
function everyDigit(f: ShowFrame): ShowFrame[] {
  const there = f.text.match(/\d/gu)?.length ?? 0;
  if (there === 0) return [f];
  let digit = 0;
  return Array.from({ length: Math.ceil(10 / there) }, () => {
    const text = f.text.replace(/\d/gu, () => String(digit++ % 10));
    return { ...f, text, was: text };
  });
}

/**
 * One moment for all the pictures of each part of a timer: its end, each of its last ten seconds, its last minute, and
 * the time it goes up with, which comes last, so that no store has let it go when it is wanted.
 */
export function framesAhead(shown: Omit<Shown, 'shownAt'>, now: number, w: number, h: number): ShowFrame[] {
  const at = showMoment({ ...shown, shownAt: now }, now, w, h);
  if (at.left === null) return everyDigit(at);
  const { kind, durationMs } = shown.timer;
  const whole = Math.max(60_000, kind === 'countdown' ? durationMs : 600_000);
  const timer: TimerState = {
    ...shown.timer,
    kind: 'countdown',
    targetTime: null,
    durationMs: whole,
    elapsedMs: 0,
    startedAt: 0,
  };
  const to = (left: number) => showMoment({ ...shown, timer, shownAt: 0 }, whole - left, w, h);
  return [
    to(-300),
    ...Array.from({ length: 10 }, (_, i) => to(i * 1000 + 500)),
    ...everyDigit(to(45_000)),
    ...everyDigit(at),
  ];
}
