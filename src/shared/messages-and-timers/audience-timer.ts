import {
  AUDIENCE_TIMER_SIZE,
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  digitsOf,
  showOf,
  spotOf,
  START_COUNTDOWN_LOOK,
  START_COUNTDOWN_NAME,
} from './timer-look';
import { contrastRatio, over, WORDS_CONTRAST_AIM } from '../words/contrast';
import type { AudienceTimerLayer, EngineState } from '../engine/state';
import type { ClockStyle } from '../words/format';
import type { Size } from '../screens/scaling';
import { durationAs, FLASH_FOR_MS, FLASH_STEP_MS } from '../stage/stage-timer';
import { fileStartedAt } from './wall-clock';
import {
  countsDown,
  formatTimer,
  timeAt,
  type TimerDefinition,
  type TimerFields,
  type TimerState,
  timerValue,
  zeroAt,
} from './timers';

/*
 * Timers for the audience (Session 55, Part 15): one of the library's timers (a clock, a countdown, a countdown to a
 * time, a count up) on the hall's screens, full screen or in a corner, over the wallpaper or over what is up, with a
 * label above it ("Activity ends in", placeholder words), a ring or a bar of the time left, a warning colour and a
 * flash near the end, and what it does at zero: it stays, shows a message, shows the wallpaper, or goes by itself.
 * Each timer keeps its own look in the library; one at a time is up (the engine's `layers.timer`), started, paused,
 * reset, shown and hidden from Timers, the Stage screen panel and the phone. Countdown to the start (Q) is one of
 * these: the sabha's time, a countdown over the wallpaper on the audience and the stage, gone by itself at zero.
 * Every frame is a pure function of the timer, its look and the engine's time, so every screen draws the same.
 */

/** The timer Countdown to the start makes or changes: a countdown to the sabha's time, with its look. */
export function startCountdownFields(time: string): TimerFields {
  return {
    name: START_COUNTDOWN_NAME,
    kind: 'countdown_to_time',
    durationMs: 0,
    targetTime: time,
    allowsOverrun: false,
    look: START_COUNTDOWN_LOOK,
  };
}

/**
 * Whether the sabha's time ("19:30") has already come at `now` (the computer's local time): a countdown to it would go
 * at once, so Countdown to the start says so instead.
 */
export const startTimeGone = (time: string, now: number): boolean => (timeAt(time, now) ?? now) <= now;

/** A timer's look: its own, or the default. */
export const lookOf = (t: Pick<TimerDefinition, 'look'> | undefined): AudienceTimerLook =>
  t?.look ?? DEFAULT_TIMER_LOOK;

/** The time's size as a share of the picture's height: a quarter full screen, a tenth in a corner, stepped; as large as it was made where it was put by hand. */
export function timeSize(look: Pick<AudienceTimerLook, 'place' | 'size' | 'at'>, height: number): number {
  if (look.place === 'free') return Math.round(height * 0.1 * spotOf(look).scale);
  const base = look.place === 'full' ? 0.24 : 0.1;
  const step = Math.min(AUDIENCE_TIMER_SIZE.max, Math.max(AUDIENCE_TIMER_SIZE.min, Math.round(look.size)));
  return Math.round(height * base * 1.2 ** step);
}

/** What stands behind a label or a message over an animation (render/timer/AudienceTimer.tsx, Calm). */
export const SHOW_CALM = '#030612';
/**
 * How strong that is for words in `color`: no darker than they need to be read at 7 to 1 over plain white, brighter than
 * any show. A colour too dark for that in any case has the strength a label in its usual colour has.
 */
export function calmStrength(color: string): number {
  for (let strength = 60; strength <= 92; strength += 2)
    if (contrastRatio(color, over(SHOW_CALM, strength / 100, '#ffffff')) >= WORDS_CONTRAST_AIM + 0.4)
      return strength / 100;
  return 0.78;
}

/** An animation in a corner: this much of the picture's width at its standard size, as wide as 16 by 9. */
const SHOW_CORNER = 0.26;
/** An animation's place in the picture: the whole of it full screen, else a panel for its corner. */
export function showSize(look: Pick<AudienceTimerLook, 'place' | 'size' | 'at'>, canvas: Size): Size {
  if (look.place === 'full') return canvas;
  const times =
    look.place === 'free'
      ? spotOf(look).scale
      : timeSize(look, canvas.height) / timeSize({ ...look, size: 0 }, canvas.height);
  const width = Math.round(canvas.width * SHOW_CORNER * times);
  return { width, height: Math.round((width * 9) / 16) };
}

/**
 * The share of the time left (1 at the start, 0 at zero), for a ring or a bar: a countdown's from its length; a
 * countdown to a time's from when it was shown (`shownAt`) to its time; null for a count up or a clock, which have
 * no end, and for a countdown to no time.
 */
export function timeLeftShare(t: TimerState, now: number, shownAt: number): number | null {
  if (!countsDown(t)) return null;
  const left = timerValue({ ...t, allowsOverrun: true }, now);
  let whole: number;
  if (t.kind === 'countdown') whole = t.durationMs;
  else {
    const zero = zeroAt(t, now);
    if (zero === null) return null;
    whole = zero - shownAt;
  }
  if (whole <= 0) return 0;
  return Math.min(1, Math.max(0, left / whole));
}

/** Whether a countdown is at or past zero at `now` (never a count up or a clock). */
export function atOrPastZero(t: TimerState, now: number): boolean {
  if (!countsDown(t)) return false;
  const zero = zeroAt(t, now);
  if (zero !== null) return now >= zero;
  // A countdown paused, or never started: its own time left.
  return t.kind === 'countdown' && t.durationMs - t.elapsedMs <= 0;
}

/** The colour of the time (and its ring or bar) at `now`: the warning's from its time left, else its own. */
export function timeColor(look: AudienceTimerLook, t: TimerState, now: number): string {
  if (!countsDown(t) || !look.warn) return look.color;
  return timerValue(t, now) <= look.warn.fromMs ? look.warn.color : look.color;
}

/**
 * Whether the time is dimmed for its flash at `now`: near the end (from its warning's time left, else the last 10
 * seconds) and for 10 seconds from zero, on the engine clock's even seconds, a second each (one swing of light a
 * second, within the flash rules, shared/stream/flash.ts). Never a count up, a clock, a paused countdown, or a look
 * without its flash.
 */
export function timerDimmed(look: AudienceTimerLook, t: TimerState, now: number): boolean {
  if (!look.flash || !countsDown(t)) return false;
  const zero = zeroAt(t, now);
  if (zero === null) return false;
  const near = look.warn?.fromMs ?? FLASH_FOR_MS;
  const from = Math.ceil((zero - near) / FLASH_STEP_MS) * FLASH_STEP_MS;
  const until = Math.ceil(zero / FLASH_STEP_MS) * FLASH_STEP_MS + FLASH_FOR_MS;
  return now >= from && now < until && Math.floor(now / FLASH_STEP_MS) % 2 === 0;
}

/** What the timer draws at `now`: its time, its message at zero, the wallpaper alone, or nothing (gone). */
export type AudienceTimerShows = 'time' | 'message' | 'wallpaper' | 'gone';

export function audienceTimerShows(look: AudienceTimerLook, t: TimerState, now: number): AudienceTimerShows {
  if (look.atZero === 'stay' || !atOrPastZero(t, now)) return 'time';
  return look.atZero === 'message' ? 'message' : look.atZero;
}

/** The time as the look writes it: a clock as the clock style does, a length in the look's format. */
export function audienceTimerText(
  look: AudienceTimerLook,
  t: TimerState,
  now: number,
  style: ClockStyle | null | undefined,
): string {
  if (t.kind === 'clock' || look.format === 'auto') return formatTimer(t, now, style);
  return durationAs(timerValue(t, now), look.format, t.kind !== 'countup');
}

/** The last of a countdown drawn in dots: this long before zero its seconds stand alone (alpha.31). */
export const LAUNCH_MS = 10_000;
/** How long past zero a timer that goes by itself keeps its 1: longer than the engine's word and its fade take. */
const LAUNCH_OUT_MS = 1000;

/**
 * The second standing alone and large at `now` (10, 9, 8 ... 1), or null: only a countdown drawn in dots, full screen,
 * in its last ten seconds once it has begun (paused there, its second stays). One that goes by itself at zero keeps
 * its 1 while it fades out; any other does at zero what its look says.
 */
export function launchSecond(look: AudienceTimerLook, t: TimerState, now: number): number | null {
  if (digitsOf(look) !== 'dots' || look.place !== 'full' || !countsDown(t)) return null;
  if (t.kind === 'countdown' && t.startedAt === null && t.elapsedMs === 0) return null;
  if (t.kind === 'countdown_to_time' && t.targetTime === null) return null;
  const left = timerValue({ ...t, allowsOverrun: true }, now);
  if (left > LAUNCH_MS) return null;
  if (left > 0) return Math.ceil(left / 1000);
  return look.atZero === 'gone' && zeroAt(t, now) !== null && left > -LAUNCH_OUT_MS ? 1 : null;
}

/**
 * When the engine takes a timer up off by itself (its look goes by itself at zero), by the engine's clock: its
 * zero, for a running countdown or a countdown to a time; null when it never does.
 */
export function goesAt(look: AudienceTimerLook, t: TimerState, now: number): number | null {
  if (look.atZero !== 'gone' || !countsDown(t)) return null;
  return zeroAt(t, now);
}

/** How long a timer for the audience fades in and out (ms): the same on every screen, from the engine's times. */
export const AUDIENCE_TIMER_FADE_MS = 400;

/** How long an animation's end at zero plays (ms). */
export const SHOW_END_MS = 3200;

/** Whether a timer taken off at `at` went by itself, at its own zero, with an animation up: its end plays on. */
export function playsItsEnd(t: TimerState | undefined, at: number): boolean {
  if (!t) return false;
  const look = lookOf(t);
  return showOf(look) !== null && goesAt(look, t, at) === at;
}

/**
 * When a timer just taken off fades out, by the engine's clock: as it is hidden, or, where an animation's end plays on,
 * as that is over. The end never keeps anything from the hall: it gives way as a slide, a slide's click, a background, a
 * box or a lower third goes up.
 */
export function timerFadesAt(
  state: Pick<EngineState, 'layers' | 'timers'>,
  off: { layer: AudienceTimerLayer; at: number },
): number {
  if (
    !playsItsEnd(
      state.timers.find((t) => t.id === off.layer.timerId),
      off.at,
    )
  )
    return off.at;
  const { slide, background, pip, lowerThird } = state.layers;
  const came = [
    slide?.shownAt,
    slide?.stepAt,
    background && background.kind !== 'color' ? fileStartedAt(background.startedAt) : undefined,
    pip?.shownAt,
    pip?.changed?.at,
    lowerThird?.shownAt,
  ].filter((at): at is number => at !== undefined && at >= off.at);
  return Math.min(off.at + SHOW_END_MS - AUDIENCE_TIMER_FADE_MS, ...came);
}
