import { fadeReferenceEnd } from '../../../tests/e2e/sweep-position';
import { CROSSFADE_GO_LEAD_MS } from '../../shared/video-cue';

/** Retain the fade and its reference. `wait` must poll recording coverage, including when wall time is already past. */
export async function finishFadeObservation(
  fade: { at: number; durationMs: number },
  now: () => number,
  wait: (ms: number) => Promise<void>,
): Promise<number> {
  const end = fadeReferenceEnd(fade);
  if (!Number.isFinite(end) || !Number.isFinite(fade.at) || !(fade.durationMs > 0))
    throw new Error('No complete crossfade window to observe');
  const remaining = end - now();
  if (!Number.isFinite(remaining)) throw new Error('No observation clock');
  await wait(Math.max(0, Math.ceil(remaining)));
  const finishedAt = now();
  if (!Number.isFinite(finishedAt) || finishedAt < end)
    throw new Error('The observation ended before the actual crossfade reference');
  return finishedAt;
}

/*
 * S5's crossfade rounds (tests/e2e/video-cue-cost.spec.ts): the spec lets the outgoing sound settle, then asks Next,
 * whose press blends a second later (QA23-FADE-9). The engine commits a playlist's own crossfade CROSSFADE_GO_LEAD_MS
 * before its moment (show-engine.ts scheduleVideoCue): a Next that reaches it after then finds no cue, and the round
 * measures the engine's own fade, or none. On CI's two-core Windows (AMD EPYC 7763), with the wait ending at that
 * commit, rounds whose wait ran to its end lost the race 6 of 12, rounds that settled 1 of 51 (3 Dec 2026,
 * reports/n-avfade27b-s5-other-misses.md). So the wait ends NEXT_MARGIN_MS before it: the slowest seen from the wait's
 * end to the engine taking Next was 1.26 s (the wait's last read 305 ms over, a Next taken 951 ms after it was asked).
 */

/** How long before the engine commits the playlist's own crossfade a round's settle wait ends (ms). */
export const NEXT_MARGIN_MS = 2000;

/** When a round's settle wait ends, the playlist's own crossfade being at `automaticAt` (the engine's clock, ms). */
export function settleBy(automaticAt: number): number {
  return automaticAt - CROSSFADE_GO_LEAD_MS - NEXT_MARGIN_MS;
}

/** A press blends a second after it: a Next asked later than this before its round's fade did not make it (ms). */
const PRESS_LEAD_MS = 900;

/**
 * Why a round's crossfade is not the one its Next made, or null when it is. A press blends a second after it, and
 * before the playlist's own moment (show-engine.ts goVideoCue); the engine's own crossfade begins at that moment.
 */
export function notNextsOwnFade(round: {
  askedAt: number;
  fadeAt: number | null;
  automaticAt: number | null;
}): string | null {
  const { askedAt, fadeAt, automaticAt } = round;
  if (fadeAt === null) return `no crossfade after Next (asked at ${String(askedAt)})`;
  if (!(askedAt - fadeAt <= -PRESS_LEAD_MS))
    return `Next was asked ${String(askedAt - fadeAt)} ms from the fade’s start, not a press’s second before it (at most -${String(PRESS_LEAD_MS)}): the engine’s own crossfade`;
  if (automaticAt === null || !(fadeAt < automaticAt))
    return `the fade begins at ${String(fadeAt)}, the playlist’s own moment ${String(automaticAt)} or after: the engine’s own crossfade, not Next’s`;
  return null;
}

/**
 * Why the playlist's automatic crossfade is not yet cued and ready for a round's Next, or null when it is
 * (S5: the spec's round precondition). Only then does the round's settle wait have a moment to end before
 * (settleBy), and Next a cue to blend into (show-engine.ts `case 'next'`).
 */
export function automaticCueNotReady(
  cue:
    | {
        automatic?: { at: number; durationMs: number } | undefined;
        required: string[];
        ready: string[];
        error?: string | undefined;
      }
    | null
    | undefined,
): string | null {
  if (!cue) return 'no cue';
  if (!cue.automatic) return 'a cue, but not the playlist’s automatic crossfade';
  if (!(cue.automatic.durationMs > 0)) return 'an automatic cue with no crossfade length';
  if (cue.error) return `the automatic cue failed: ${cue.error}`;
  const preparing = cue.required.filter((page) => !cue.ready.includes(page));
  if (preparing.length) return `the automatic cue is still preparing on ${preparing.join(', ')}`;
  return null;
}

/*
 * The outgoing sound settled for a crossfade round (S5): playing, not seeking, at rate 1 (no speed correction under
 * way) and within SETTLED_WITHIN_S of its clock, held SETTLED_FOR_MS on end: the second before the ask that the heard
 * anchor reads (tests/e2e/sweep-position.ts heardFades). One reading within 0.05 s was not enough: on CI's two-core
 * Windows (AMD EPYC 9V45, run 47015976925) the page met it at -37 ms while the correction (rate 1.08) still closed,
 * 0.76 s after the outgoing began, and the anchor's second held its start: both sounds read 45-55 ms off from the ask.
 */

/** How near its clock the outgoing sound must be (s; the fade's own strict bound is 0.1 s). */
export const SETTLED_WITHIN_S = 0.05;
/** How long it must stay so, at rate 1, before the round's Next (ms). */
export const SETTLED_FOR_MS = 1000;

/** One reading of the outgoing sound on the stream sound page: when (ms), how far from its clock (s), its rate. */
export interface SettleReading {
  t: number;
  offsetS: number;
  rate: number;
  seeking: boolean;
  paused: boolean;
}

/** A watch on the outgoing sound's readings, in order (null: no player): true once it is settled. */
export function settleWatch(): (reading: SettleReading | null) => boolean {
  const held: { since: number | null } = { since: null };
  return (r) => {
    if (r === null || r.seeking || r.paused || r.rate !== 1 || !(Math.abs(r.offsetS) < SETTLED_WITHIN_S)) {
      held.since = null;
      return false;
    }
    held.since ??= r.t;
    return r.t - held.since >= SETTLED_FOR_MS;
  };
}
