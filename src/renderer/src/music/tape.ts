import type { BarNow } from '../markers/playing-rows';

/*
 * The sums of the player's picture (alpha.31, PlayerPicture.tsx): how much tape is on each of the cassette's two hubs, how
 * fast each turns, and where the record's arm stands. All from how much of the song has been played.
 */

/** A hub with no tape left on it, and with all of it (units of the window's own drawing, 176 wide). */
export const TAPE = { bare: 14, full: 33 } as const;

/** How many steps a song is drawn in: the tape and the arm move on by one, not at every quarter of a second. */
const STEPS = 60;

/** How much of the song has been played, 0 to 1 in steps; 0 while its length is not known. */
export function playedShare({ atMs, durationMs, startMs, endMs }: Omit<BarNow, 'ended'>): number {
  const end = endMs ?? durationMs;
  if (durationMs === null || end === null || end <= startMs) return 0;
  const share = Math.min(1, Math.max(0, (atMs - startMs) / (end - startMs)));
  return Math.round(share * STEPS) / STEPS;
}

/** The tape wound on each hub, as its radius: it goes from the left one to the right one, and none is lost on the way. */
export function rollsAt(share: number): { left: number; right: number } {
  const { bare, full } = TAPE;
  const wound = (part: number) => Math.sqrt(bare ** 2 + part * (full ** 2 - bare ** 2));
  return { left: wound(1 - share), right: wound(share) };
}

/** How fast a hub turns beside a bare one: the tape runs at one speed, so the fuller the hub, the slower. */
export const turnRate = (radius: number): number => TAPE.bare / radius;

/** The record's arm, in degrees from its rest: over the first groove as a song begins, near the middle as it ends. */
export const ARM = { first: 24, last: 42 } as const;
export const armAt = (share: number): number => ARM.first + share * (ARM.last - ARM.first);
