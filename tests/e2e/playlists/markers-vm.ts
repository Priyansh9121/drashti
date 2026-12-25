/*
 * markers.spec.ts's end point, played once (:279), apart from the spec so a unit test can read it
 * (tests/rules/e2e-tools/e2e-markers-vm.test.ts).
 */

/** A frame on a 60 Hz screen: an end point is held within two of them. */
export const FRAME_60 = 1 / 60;

/**
 * render/video/playback.ts's CHECK_MS: how often each copy is checked, the end-point stop's backstop. Pinned here, not read
 * from playback.ts (a renderer module the test process does not load); the unit fails if playback.ts's value changes.
 */
export const PLAYBACK_CHECK_MS = 250;

/**
 * The furthest a copy may play past an end point (s): two frames at 60 Hz. On CI's virtual Mac alone (O68, the lead's
 * ruling of 17 Dec 2026, class 2, on the owner's list), the stop's own promise there: its timer (playback.ts armHold),
 * starved, can come late while the video's frames go on being presented off the page's thread (GA29k: the first
 * screen showed 2.2 s against 2.137), and check() holds it within one check period, so a check period more.
 */
export function pastEndBound(end: number, vm: boolean): number {
  return end + (vm ? PLAYBACK_CHECK_MS / 1000 : 0) + 2 * FRAME_60;
}
