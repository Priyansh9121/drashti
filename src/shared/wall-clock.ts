/*
 * The time of day against the show's time (alpha.31). A page draws the show by a time nobody sets (shared/engine/
 * moments.ts, PageTime), so the computer's clock set while the show runs moves nothing on it; what shows the time of day
 * itself, a clock and a countdown to 19:30, adds how far the clock has been set. In Main the two are one: 0.
 */
let ahead = 0;

/** How far the time of day is ahead of the show's time here (ms). */
export const wallAhead = (): number => ahead;

/** A page's own word only (renderer/src/render/clock.ts). */
export function setWallAhead(ms: number): void {
  ahead = ms;
}
