import {
  audienceTimerShows,
  audienceTimerText,
  timeColor,
  timeLeftShare,
} from '../../../../shared/messages-and-timers/audience-timer';
import type { ClockStyle } from '../../../../shared/words/format';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
} from '../../../../shared/messages-and-timers/timer-look';
import {
  changedAt,
  countsDown,
  type TimerState,
  timerValue,
  zeroAt,
} from '../../../../shared/messages-and-timers/timers';
import { fontFamilyFor } from '../letters/fonts';
import { CORNER_NUMBERS, END_MS, type ShowFrame } from './frame';

/*
 * The moment an animated timer draws (alpha.31), from the timer, its look and the engine's time: a pure function, so
 * every screen has the same one, and the dialog's small pictures are the hall's own.
 */

/** A moment that stands: a time long since changed, nothing on its way, the end over. */
export const standing = (f: ShowFrame): ShowFrame => ({
  ...f,
  since: Infinity,
  t: 0,
  past: f.past === null ? null : END_MS,
});

/**
 * What a drawing that stands is drawn again for: the time, its warning and its end, and (`rests`) that the last one still
 * moved. One that comes to stand half-way through a movement would else stay so: a burst frozen under a message at zero.
 */
export const drawnFor = (f: ShowFrame, rests: boolean): string =>
  `${String(rests)}|${f.text}|${String(f.warn)}|${String(f.past === null)}`;

/** What is seen of a timer, and since when. */
export interface Shown {
  look: AudienceTimerLook;
  timer: TimerState;
  shownAt: number;
  style: ClockStyle | null | undefined;
}

/** A clock's hours and minutes alone, however this computer writes them: "7:05" of "7:05 PM", and of "७:०५ PM". */
function hoursAndMinutes(text: string): string {
  const [hours, minutes] = text.replace(/\p{Nd}/gu, plainDigit).match(/\d+/gu) ?? [];
  return hours !== undefined && minutes !== undefined ? `${hours}:${minutes}` : text;
}
/** A digit of any script as 0 to 9, which the drawings have places and pictures for: each script's ten stand in a row. */
function plainDigit(digit: string): string {
  const at = digit.codePointAt(0) ?? 0;
  let value = 0;
  while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(at - value - 1))) value++;
  return String(value);
}

/** A colour the operator chose; null for the one every new look has, which leaves an animation its own. */
const chosen = (color: string | undefined, usual: string | undefined): string | null =>
  color === undefined || color === usual ? null : color;

export function showMoment(
  { look, timer, shownAt, style }: Shown,
  now: number,
  w: number,
  h: number,
): ShowFrame {
  const written = (when: number): string => {
    const text = audienceTimerText(look, timer, when, style);
    return timer.kind === 'clock' ? hoursAndMinutes(text) : text;
  };
  const zero = zeroAt(timer, now);
  // One that does not stay at zero never counts on below it while its end plays.
  const at = zero !== null && look.atZero !== 'stay' ? Math.min(now, zero) : now;
  const text = written(at);
  // One started on a whole second has shown its first number since then, but has not changed: no number went before it.
  const turned = changedAt(timer, at);
  const was = turned === null ? text : written(turned - 1);
  const changed = was === text ? null : turned;
  // A clock, a count up, and a countdown to no time have no end.
  const ends = countsDown(timer) && (timer.kind === 'countdown' || timer.targetTime !== null);
  const left = ends ? timerValue({ ...timer, allowsOverrun: true }, now) : null;
  // Its end, by its zero; paused past it, or with nothing to count, that is over.
  // One of no length has its zero before it was started, on a page whose clock is a little behind: its end begins then.
  const past =
    left === null || left > 0 ? null : zero === null ? END_MS : Math.min(END_MS, Math.max(0, now - zero));
  const shows = audienceTimerShows(look, timer, now);
  const full = look.place === 'full';
  const labelled = look.label.trim() !== '';
  const tall = full ? 0.46 * 1.12 ** look.size : CORNER_NUMBERS;
  const warned = timeColor(look, timer, now) === look.warn?.color;
  return {
    w,
    h,
    numbers: {
      x: w * 0.08,
      y: h * Math.max(labelled ? 0.26 : 0.18, 0.5 + (labelled ? 0.04 : 0) - tall / 2),
      w: w * 0.84,
      h: h * Math.min(tall, 0.66),
    },
    // By this very time, not the page's last drawing: 0:00 stands only for one that stays at zero. Under a message, and
    // where the timer goes or leaves the wallpaper, its finished scene stands without it.
    text: shows === 'time' ? text : '',
    was,
    since: changed === null ? Infinity : now - changed,
    left,
    counted: timer.kind === 'countup' ? timerValue(timer, now) : null,
    share: timeLeftShare(timer, now, shownAt) ?? 1,
    t: Math.max(0, now - shownAt),
    past,
    message: shows === 'message',
    color: chosen(look.color, DEFAULT_TIMER_LOOK.color),
    warn: warned ? chosen(look.warn?.color, DEFAULT_TIMER_LOOK.warn?.color) : null,
    font: fontFamilyFor(look.font, null),
  };
}
