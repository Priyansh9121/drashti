/*
 * One whose drawing is not ready as it is shown (nobody came to its row first, ahead.ts) comes whole all the same, a
 * moment late: LATE_MS after its press, always as late, so that the hall and the stream have the same picture; and a
 * little quicker, so that it stands when it would have. A name that comes a blink later nobody notices, a plate that
 * jumps in half-way everybody does. Not ready even then, it stands plainly for as long as it is up, and is not changed
 * for its drawing before everyone's eyes.
 */

/** How late it comes, and how long its plain plate takes to be there if it must (ms). */
export const LATE_MS = 400;
export const PLAIN_MS = 250;

export type Coming = 'in time' | 'late' | 'plain';

/** How it comes, as far as it was known (null: not yet), when its drawing `waits` or not so long after its press. */
export const comingAfter = (was: Coming | null, waits: boolean, elapsed: number): Coming =>
  waits && was !== 'in time' && elapsed >= LATE_MS ? 'plain' : (was ?? (waits ? 'late' : 'in time'));

/** The moment of its coming, `inMs` long, that is seen so long after its press (ms). */
export const momentOf = (how: Coming | null, elapsed: number, inMs: number): number =>
  how === 'late' ? (Math.max(0, elapsed - LATE_MS) * inMs) / (inMs - LATE_MS) : elapsed;
