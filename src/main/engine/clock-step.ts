/*
 * The computer's clock set to another time while the show runs (alpha.31): by hand, or by itself as a computer whose
 * battery is flat, or that also starts another system, finds the right time on the network minutes into a sabha.
 * Everything up keeps the moment it went up by that clock, so an hour back took a running countdown and the messages off
 * the screens for the hour and stood the video on its first frame, and an hour on ended them all at once.
 *
 * So the step is measured against a clock nobody can set, and every moment the show keeps is moved by as much
 * (show-engine.ts, lookAtClock): a countdown, a video, the music, a message's time up and a slide moving on by itself
 * go on as they were. What shows the time of day itself, a clock and a countdown to 19:30, goes by the new time.
 */
import { slideShowing } from '../../shared/picture-look';

/** A step this long or longer (ms) is a clock that was set; a shorter one is a network's small correction. */
export const CLOCK_STEP_MS = 1000;
/** How often the clock is looked at between changes (ms): the screens draw the wrong time for as long at most. */
export const CLOCK_LOOK_MS = 200;

export class ClockSteps {
  private apart: number;
  private asleep = false;

  constructor(
    private readonly wall: () => number = Date.now,
    private readonly steady: () => number = () => Number(process.hrtime.bigint()) / 1e6,
  ) {
    this.apart = wall() - steady();
  }

  /** How far the clock was set since this was last asked: 0 when it was not. */
  take(): number {
    const apart = this.wall() - this.steady();
    const by = Math.round(apart - this.apart);
    this.apart = apart;
    return this.asleep || Math.abs(by) < CLOCK_STEP_MS ? 0 : by;
  }

  /** The computer goes to sleep: the show's time goes on meanwhile, as before, whether the steady clock's does or not. */
  sleeps(): void {
    this.asleep = true;
  }

  wakes(): void {
    this.take();
    this.asleep = false;
  }
}

/** What holds a moment by the computer's clock, in the show's state and in what Back, Oops and Put it back keep. */
const MOMENTS: ReadonlySet<string> = new Set([
  'at',
  'pausedAt',
  'shownAt',
  'since',
  'standardBandOff',
  'startedAt',
  'stepAt',
  'until',
]);
/** Smaller numbers under those names are lengths and places, never moments: this is in 1973. */
const FIRST_MOMENT = 1e11;

const isMoment = (key: string, value: unknown): value is number =>
  MOMENTS.has(key) && typeof value === 'number' && value > FIRST_MOMENT;

/**
 * Moves every moment in what it is given by `by` ms. A file playing and a video input keep the moment they started, by
 * which every page knows them, so nothing is loaded again: a file is told instead that it was at its start point then
 * (its `seek`). Called again it gives the same object for the same one, so what the engine compares stays comparable.
 */
export function momentsMovedBy(by: number): <T>(value: T) => T {
  const done = new WeakMap<object, unknown>();
  /** A live zoom's word for the slide it is of, by when that came on (shared/picture-look.ts); a background's stays. */
  const showing = (word: string): string => {
    const shownAt = /^slide:(\d+)$/u.exec(word)?.[1];
    return shownAt === undefined ? word : slideShowing(Number(shownAt) + by);
  };
  const move = (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) return value;
    const before = done.get(value);
    if (before !== undefined) return before;
    let out: unknown = value;
    if (Array.isArray(value)) {
      const moved = value.map(move);
      if (moved.some((v, i) => v !== value[i])) out = moved;
    } else {
      const from = value as Record<string, unknown>;
      const plays = 'mediaId' in from || 'inputId' in from;
      const to: Record<string, unknown> = {};
      for (const [key, v] of Object.entries(from))
        if (isMoment(key, v)) to[key] = plays && key === 'startedAt' ? v : v + by;
        else to[key] = key === 'showing' && typeof v === 'string' ? showing(v) : move(v);
      const { startedAt, clip } = from;
      const running = 'mediaId' in from && from['media'] !== 'image' && from['pausedAtMs'] === undefined;
      if (running && isMoment('startedAt', startedAt) && !from['seek'])
        to['seek'] = { at: startedAt + by, toMs: (clip as { startMs?: number } | undefined)?.startMs ?? 0 };
      if (Object.keys(to).some((key) => to[key] !== from[key])) out = to;
    }
    done.set(value, out);
    return out;
  };
  return <T>(value: T): T => move(value) as T;
}
