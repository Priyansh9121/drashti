import { WARMING_STALE_MS } from '../../../src/main/outputs/watch/heartbeat';

/** How long a lower third may take to be gone from a screen after its out, on any computer with a graphics chip. */
export const LT_GONE_MS = 10_000;

/** Main's warming allowance (heartbeat.ts), the longest that wait may take with no graphics chip. */
export const LT_GONE_NO_CHIP_MS = WARMING_STALE_MS;

/** A computer's graphics chip as chipOf (webgl-reading.ts) reads it; undefined before it is read. */
export type Chip = 'yes' | 'no' | 'unknown' | undefined;

/**
 * The wait for a lower third to be gone from each screen after its out (flash.ts lowerThirdRun). With no graphics
 * chip only (a software GPU, as on CI's Windows runners), it waits up to Main's warming allowance: a renderer there can
 * freeze for more than 10 s and answer no query at all (j2w's flash-29-calm:19, "Received: undefined"; GA29h's
 * flash-29-lower-thirds:14 at 44.6 s). The lead's ruling, 17 Dec. Everywhere else, strict.
 */
export function ltGoneWaitMs(chip: Chip): number {
  return chip === 'no' ? LT_GONE_NO_CHIP_MS : LT_GONE_MS;
}

/**
 * The P_EVIDENCE line for a wait past LT_GONE_MS, which only passes with no chip; null for a wait within it.
 * `where` is the spec and its line, `label` the run.
 */
export function ltStallLine(
  where: string,
  label: string,
  surface: string,
  chip: Chip,
  ms: number,
): string | null {
  if (ms <= LT_GONE_MS) return null;
  return `P_EVIDENCE_V1 LT-STALL ${where} ${label} on the ${surface}: gone ${String(ms)} ms after its out (over ${String(LT_GONE_MS)}), chip ${String(chip)}`;
}

/** How long lowerThirdRun waits, before each lower third, for each screen to have drawn and be still (drewAndStill). */
export const LT_DRAWN_BEFORE_MS = 20_000;

/**
 * Whether a screen has drawn and is still (O72): its last screencast frame came (ms; null, none ever did) at least
 * `stillMs` before `nowMs`. What lowerThirdRun waits for before each lower third, up to LT_DRAWN_BEFORE_MS: a renderer
 * stalled from its start sends no frame at all, and its recording then has nothing to judge (GA29l's Windows
 * flash-29-calm:39, "no frame was recorded" on the hall and the stream). Black counts: a lower third is drawn over black.
 */
export function drewAndStill(lastFrameMs: number | null, nowMs: number, stillMs: number): boolean {
  return lastFrameMs !== null && nowMs - lastFrameMs >= stillMs;
}

/**
 * The P_EVIDENCE line for a gone wait that ended with no answer from its page at all (O72, evidence only; GA29l's
 * Windows flash-29-reduced:68, "Received: undefined" through Main's whole warming allowance): a renderer frozen, told
 * apart from a lower third left on its screen. `lastFrameAgoMs`: how long ago its last screencast frame came (null:
 * none ever did).
 */
export function ltNoAnswerLine(
  where: string,
  label: string,
  surface: string,
  chip: Chip,
  waitedMs: number,
  lastFrameAgoMs: number | null,
): string {
  const frame = lastFrameAgoMs === null ? 'no frame ever' : `its last frame ${String(lastFrameAgoMs)} ms ago`;
  return `P_EVIDENCE_V1 LT-STALL ${where} ${label} on the ${surface}: no answer ${String(waitedMs)} ms after its out, ${frame}, chip ${String(chip)}`;
}
