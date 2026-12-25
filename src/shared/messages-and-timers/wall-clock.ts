/*
 * The time of day against the show's time (alpha.31). A page draws the show by a time nobody sets (shared/engine/
 * moments.ts, PageTime), so the computer's clock set while the show runs moves nothing on it; what shows the time of day
 * itself, a clock and a countdown to 19:30, adds how far the clock has been set. In Main the two are one: 0.
 */
let ahead = 0;

/** How far the time of day is ahead of the show's time here (ms). */
export const wallAhead = (): number => ahead;

/**
 * When a file playing (a background, a sound) started, by the show's time here. Its `startedAt` is what it is known by,
 * so it stays Main's own moment on a page (moments.ts); a slide's, the box's and every other moment are moved already.
 */
export const fileStartedAt = (startedAt: number): number => startedAt - ahead;

/** A page's own word only (renderer/src/render/timer/clock.ts). */
export function setWallAhead(ms: number): void {
  ahead = ms;
}

/** Off by this much or more (ms), a clock may be wrong and not only its word late: a step is no smaller (clock-step.ts). */
const OFF_MS = 1000;
/** With no clock known to have been set: a word less late than this (ms) was only held up by a busy computer. */
const HELD_UP_MS = 5000;
/** Put right for now already, it is known better: a word that came sooner than the one it was told by says by how much. */
const FINER_MS = 60;
/** Two words sent this far apart (ms) and late by the same to SAME_MS were not late: the clock is off. */
const APART_MS = 5000;
const SAME_MS = 200;

/**
 * On Windows, how far a clock kept by the engine's words is off for certain, whatever those before made of it: 0 while a
 * word may only have come late.
 */
export class SurelyOff {
  /** Whether a clock has been set since this began, seen here or said by the engine. */
  set = false;
  private first: { off: number; at: number } | null = null;

  /** A word sent at `at`, `off` ms late by the clock asked about; `put`: that clock is put right for now already. */
  told(off: number, at: number, put: boolean): number {
    const first = this.first;
    this.first = null;
    // No word comes before it was sent.
    if (off <= -(put ? FINER_MS : OFF_MS)) return off;
    if (off < (this.set ? OFF_MS : HELD_UP_MS)) return 0;
    if (first === null || Math.abs(off - first.off) >= SAME_MS) this.first = { off, at };
    else if (at - first.at < APART_MS) this.first = first;
    else return Math.min(off, first.off);
    return 0;
  }
}
