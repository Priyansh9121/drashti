import { lowerThirdTakeoverFrame } from '../../src/shared/lower-third-live';

/**
 * How far a lower third's words may move between two frames the hall screen drew, while a hide fades a handover out
 * (ui29-lt-takeover-screen.spec.ts, hidden 200 ms into a handover), or while the one taken over goes; and how whole the
 * one taken over is at a handover's start.
 */

/** The hide's fade, on the engine's clock. */
export const HIDE_FADE_MS = 180;

/** The most the words move in a step drawn on time. */
export const WORDS_STEP = 0.3;

/** A step the screen took more than two frames to draw. */
export const isStall = (stepMs: number, frameMs: number): boolean => stepMs > 2 * frameMs;

/**
 * The most the words may move in a step `stepMs` long: 0.3 on time; across a stall, the fade's own share of it and 0.3
 * more (the lead's ruling of 16 Dec 2026: such a step was noted and not judged, so a snap there passed). `goingMs`: how
 * long the words take to go (the hide's fade, or the handover's going for the one taken over).
 */
export const wordsStepLimit = (stepMs: number, frameMs: number, goingMs = HIDE_FADE_MS): number =>
  isStall(stepMs, frameMs) ? WORDS_STEP + stepMs / goingMs : WORDS_STEP;

/**
 * When the words of the one taken over go in a general handover `ms` long, from its start on the engine's clock
 * (lowerThirdTakeoverFrame): Calm's (250 ms) from the start, over all of it; Bold's over its last 55%.
 */
export const wordsGoing = (ms: number): { from: number; ms: number } =>
  ms === 250 ? { from: 0, ms } : { from: 0.45 * ms, ms: 0.55 * ms };

/** A step between two frames a screen drew: when it began (the engine's clock), how long it took, how far words moved. */
export interface WordsStep {
  at: number;
  ms: number;
  move: number;
}

/** The steps between the frames seen: each frame's performance time `t`, clock time `now` and the words then. */
export const wordsSteps = (seen: readonly { t: number; now: number; words: number }[]): WordsStep[] =>
  seen.slice(1).map((f, i) => {
    const was = seen[i] ?? f;
    return { at: was.now, ms: f.t - was.t, move: Math.abs(f.words - was.words) };
  });

/** The stalls among `steps` that overlap `from` to `to` on the engine's clock. */
export const stallsOver = (
  steps: readonly WordsStep[],
  from: number,
  to: number,
  frameMs: number,
): WordsStep[] => steps.filter((s) => isStall(s.ms, frameMs) && s.at < to && s.at + s.ms > from);

/** The steps that move the words further than their time allows, for words that take `goingMs` to go. */
export const stepsOver = (steps: readonly WordsStep[], frameMs: number, goingMs: number): WordsStep[] =>
  steps.filter((s) => s.move > wordsStepLimit(s.ms, frameMs, goingMs));

/** How late a screen may get the Take and still have A's words judged at the handover's start. */
export const LATE_MS = 120;

/**
 * How whole A's words must be on the first frame of a handover `ms` long that reached the screen `late` ms after its
 * start (the lead's ruling of 16 Dec 2026). A screen that got the Take late draws only the rest of the handover, so
 * that frame shows A's words as far gone as the handover is by then: Calm's go from the start, under 0.9 by 48 ms.
 * Within 48 ms: over 0.9. To 120 ms: at least what the clock leaves of them (`left`), less 0.05; a frame is stamped at or
 * after it is drawn, so no further gone. Later than that: null, the Take itself came too late.
 */
export const wholeAtStart = (
  late: number,
  ms: number,
): { min: number; over: boolean; left: number } | null => {
  if (late > LATE_MS) return null;
  if (late <= 48) return { min: 0.9, over: true, left: 1 };
  const left = lowerThirdTakeoverFrame(late, { tier: 'max', movement: ms === 250 ? 'calm' : 'bold' }).from
    .words;
  return { min: left - 0.05, over: false, left };
};

/** Whether A's words at a handover's first frame meet `bar` (wholeAtStart). */
export const meetsWholeAtStart = (words: number, bar: { min: number; over: boolean }): boolean =>
  bar.over ? words > bar.min : words >= bar.min;

/** How long after a handover's end a screen may still draw it: two frames (the stamp's own lag). */
export const OVER_BY_MS = 34;

/**
 * The frames that drew a handover (each frame's clock time `now`) after its end `end` on the engine's clock, past
 * OVER_BY_MS: in ms after the end. A screen that got the Take with under 50 ms left draws only what is left of it,
 * as many frames as fit (3 or 4 at 60 Hz), never past its end.
 */
export const drawnPastEnd = (both: readonly { now: number }[], end: number): number[] =>
  both.filter((f) => f.now > end + OVER_BY_MS).map((f) => f.now - end);
