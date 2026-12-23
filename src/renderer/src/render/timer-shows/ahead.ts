import type { TimerState } from '../../../../shared/timers';
import type { ShowFrame } from './frame';
import { type Shown, showMoment } from './moment';

/*
 * What an animated timer needs before it goes up (alpha.31): a show makes its pictures in the first frame that has them,
 * some 70 to 200 ms, which would hold the hall's screen as the timer goes up. These are the moments that have them.
 */

/** What has just gone up moves, loads or is about to play for this long at the most. */
export const QUIET_MS = 3000;
/** What moves in the show or may at any moment, but for a video: one frame of these pictures would hold it. */
const MOVING = [
  '[data-transition]',
  'canvas[data-timer-show]',
  '[data-testid="lower-third"]',
  '[data-testid="lower-third-layer"]',
  '[data-layer="pip"]',
].join();

/** When the show last changed on this page, by the engine's clock; and how long ago that is. */
let changedAt = -Infinity;
export const showChanged = (now: number): void => {
  changedAt = now;
};
export const sinceChange = (now: number): number => now - changedAt;

/** Whether the show on this page stands still, `since` its last change (ms). */
export const showStands = (
  page: Pick<Document, 'querySelector' | 'querySelectorAll'>,
  since: number,
): boolean =>
  Math.abs(since) >= QUIET_MS &&
  page.querySelector(MOVING) === null &&
  !Array.from(page.querySelectorAll('video')).some((v) => !v.paused && !v.ended);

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
