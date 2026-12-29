/*
 * The window's larger movements at half their time (alpha.32, the owner: "shorten the bold movements for older and non
 * faster laptops"): the same movements, over sooner. On an Intel Mac, while the computer is held back (both are Main's
 * word: <html data-brisk>, main/system/strain.ts), and on any computer whose own movements were seen to stutter.
 *
 * What is seen here is only how a movement went that was played anyway, and one alone says nothing, for a capable
 * computer may be busy for a moment. The look itself never changes by it.
 */

/** What part of its time a movement takes then. */
const PART = 0.5;
/** A frame longer than this (ms) is late: two were lost, at 60 a second. */
const LATE_MS = 40;
/** A movement stuttered when more than this part of its time went by in late frames. */
const STUTTERS = 0.3;
/** So many of the last SEEN movements stuttered: this computer does not keep up. It stays so until Drashti starts again. */
const OFTEN = 3;
const SEEN = 4;

let last: boolean[] = [];
let felt = false;

/** A movement was played: how long each of its frames took. Its first is its press's own and is left out. */
export function movementSeen31(frames: readonly number[]): void {
  const own = frames.slice(1);
  const whole = own.reduce((sum, ms) => sum + ms, 0);
  // Ended at once, by a press or something going live: nothing to judge.
  if (whole < 100) return;
  const late = own.reduce((sum, ms) => sum + (ms > LATE_MS ? ms : 0), 0);
  last = [...last, late / whole > STUTTERS].slice(-SEEN);
  if (last.filter(Boolean).length >= OFTEN) felt = true;
}

/** The page, where there is one: a test's may have no root. */
interface Root {
  documentElement?: { dataset?: DOMStringMap };
}
/** This computer is a slow one, or held back. */
export const brisk31 = (): boolean =>
  felt || (globalThis as { document?: Root }).document?.documentElement?.dataset?.['brisk'] === 'true';

/** How long a movement of `ms` takes on this computer now. */
export const paced31 = (ms: number): number => (brisk31() ? ms * PART : ms);

/** Tests: as at a new start. */
export function forgetMovements31(): void {
  last = [];
  felt = false;
}
