/**
 * How far a lower third's words may move between two frames the hall screen drew, while a hide fades a handover out
 * (ui29-lt-takeover-screen.spec.ts, hidden 200 ms into a handover).
 */

/** The hide's fade, on the engine's clock. */
export const HIDE_FADE_MS = 180;

/** The most the words move in a step drawn on time. */
export const WORDS_STEP = 0.3;

/** A step the screen took more than two frames to draw. */
export const isStall = (stepMs: number, frameMs: number): boolean => stepMs > 2 * frameMs;

/**
 * The most the words may move in a step `stepMs` long: 0.3 on time; across a stall, the fade's own share of it and 0.3
 * more (the lead's ruling of 16 Dec 2026: such a step was noted and not judged, so a snap there passed).
 */
export const wordsStepLimit = (stepMs: number, frameMs: number): number =>
  isStall(stepMs, frameMs) ? WORDS_STEP + stepMs / HIDE_FADE_MS : WORDS_STEP;
