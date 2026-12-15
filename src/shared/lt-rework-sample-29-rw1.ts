import { lowerThirdFadeEase } from './lower-third-29-frame';
import { LT_REWORK_DATA_29_RW1 } from './lt-rework-data-29-rw1';
import type { LtReworkItem29, LtReworkTrack29 } from './lt-rework-types-29-rw1';

export type LtReworkPhaseName29 = 'in' | 'out' | 'takeover' | 'loop';
export type LtReworkMovement29 = 'standard' | 'calm' | 'reduced';
/** target (verbatim from the authored JSON, e.g. "p1[*]", "name", "to.words") -> property -> value. */
export type LtReworkValues29 = ReadonlyMap<string, Readonly<Record<string, number>>>;

export const LT_REWORK_IDS_29_RW1 = [
  'hairline-type',
  'tab-stack',
  'split-stagger',
  'sidebar-push',
  'sidebar-glint',
] as const;

export function ltReworkItem29(id: string): LtReworkItem29 | undefined {
  return Object.hasOwn(LT_REWORK_DATA_29_RW1, id) ? LT_REWORK_DATA_29_RW1[id] : undefined;
}

/**
 * One authored track at a phase-local time. Keyframes interpolate with the alpha28 ease-out per segment
 * (reviewRenderContract.tracks); before the first keyframe the first value holds, after the last the last holds.
 */
export function sampleReworkTrack29(track: LtReworkTrack29, tMs: number): number {
  const frames = track.keyframes;
  const first = frames[0],
    last = frames.at(-1);
  if (!first || !last || !Number.isFinite(tMs)) return Number.NaN;
  if (tMs <= first.atMs) return first.value;
  if (tMs >= last.atMs) return last.value;
  for (let i = 1; i < frames.length; i++) {
    const right = frames[i],
      left = frames[i - 1];
    if (!right || !left || tMs > right.atMs) continue;
    if (tMs === right.atMs) return right.value;
    const span = right.atMs - left.atMs;
    const e = span > 0 ? lowerThirdFadeEase((tMs - left.atMs) / span) : 1;
    return left.value + (right.value - left.value) * e;
  }
  return last.value;
}

/** Phase length for a movement mode. Calm shortens in/out to the authored calm lengths; takeover/loop keep theirs. */
export function reworkPhaseLength29(
  item: LtReworkItem29,
  phase: LtReworkPhaseName29,
  movement: LtReworkMovement29 = 'standard',
): number {
  if (movement === 'calm' && phase === 'in') return item.calm.inMs;
  if (movement === 'calm' && phase === 'out') return item.calm.outMs;
  if (movement === 'calm' && phase === 'takeover') return item.calm.handoverMs;
  if (movement === 'calm' && phase === 'loop') return item.calm.loopPeriodMs;
  return item[phase].durationMs;
}

/**
 * Every authored track of one phase at time tMs. Calm rescales the authored timeline onto the calm length (same
 * values, shorter run); reduced has no construct and no loop: in/out/takeover return their landed or final frame
 * and loop returns its first frame, so a reduced screen is still and never starts a clock.
 */
export function sampleReworkPhase29(
  item: LtReworkItem29,
  phase: LtReworkPhaseName29,
  tMs: number,
  movement: LtReworkMovement29 = 'standard',
): LtReworkValues29 {
  const authored = item[phase].durationMs;
  let local = tMs;
  if (movement === 'reduced') local = phase === 'loop' ? 0 : authored;
  else if (movement === 'calm') local = (tMs * authored) / reworkPhaseLength29(item, phase, 'calm');
  if (phase === 'loop') local = ((local % authored) + authored) % authored;
  else local = Math.min(authored, Math.max(0, local));
  const out = new Map<string, Record<string, number>>();
  for (const track of item[phase].tracks) {
    const entry = out.get(track.target) ?? {};
    entry[track.property] = sampleReworkTrack29(track, local);
    out.set(track.target, entry);
  }
  return out;
}
