import { lowerThirdFadeEase } from './lower-third-29-frame';
import { REWORK_DESIGNS_RW3_29 } from './lower-third-rework-data-29-rw3';
import type { ReworkDesign29, ReworkPhase29, ReworkTrack29 } from './lower-third-rework-types-29-rw3';

/** Pure seek sampler for the authored reworks (word-cascade-settle, letter-drop, type-both, ticker-in, swap-slide). */
export const REWORK_IDS_RW3_29 = REWORK_DESIGNS_RW3_29.map((design) => design.id);

export function reworkDesignRw3(id: string): ReworkDesign29 | null {
  return REWORK_DESIGNS_RW3_29.find((design) => design.id === id) ?? null;
}

/** Value at `ms`: held before the first and after the last keyframe, alpha28 ease-out inside each segment. */
export function sampleReworkTrack29(track: ReworkTrack29, ms: number): number {
  const frames = track.keyframes;
  const first = frames[0],
    last = frames.at(-1);
  if (!first || !last || !Number.isFinite(ms)) return Number.NaN;
  if (ms <= first[0]) return first[1];
  if (ms >= last[0]) return last[1];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1],
      b = frames[i];
    if (!a || !b || ms > b[0]) continue;
    const span = b[0] - a[0];
    return span <= 0 ? b[1] : a[1] + (b[1] - a[1]) * lowerThirdFadeEase((ms - a[0]) / span);
  }
  return last[1];
}

/** Calm and Reduced come from the design: Calm uses its own lengths and moves no ornament; Reduced constructs nothing. */
export type ReworkMode29 = 'full' | 'calm' | 'reduced';

export function reworkPhaseLengthMs(
  design: ReworkDesign29,
  phase: ReworkPhase29,
  mode: ReworkMode29,
): number {
  if (mode === 'calm' && phase === 'in') return design.calm.inMs;
  if (mode === 'calm' && phase === 'out') return design.calm.outMs;
  if (mode === 'calm' && phase === 'takeover') return design.calm.handoverMs;
  if (mode === 'reduced' && phase !== 'in' && phase !== 'out') return 0;
  return design[phase].durationMs;
}

const WORD_FACES = new Set(['name', 'role', 'from.words', 'to.words']);

/**
 * Sample every authored track at `ms` into `"<target>|<property>" -> value`.
 * Calm keeps only the word-face tracks (time-scaled to the Calm length); Reduced yields no tracks.
 * Loop is empty under Calm/Reduced; the Calm loop is the authored ornament opacity only (see design.calm).
 */
export function reworkSnapshot29(
  design: ReworkDesign29,
  phase: ReworkPhase29,
  ms: number,
  mode: ReworkMode29 = 'full',
): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  if (mode === 'reduced' || (mode === 'calm' && phase === 'loop')) return out;
  const authored = design[phase].durationMs;
  const length = reworkPhaseLengthMs(design, phase, mode);
  const at = mode === 'calm' && authored > 0 ? (ms * authored) / length : ms;
  for (const track of design[phase].tracks) {
    if (mode === 'calm' && !WORD_FACES.has(track.target)) continue;
    out.set(`${track.target}|${track.property}`, sampleReworkTrack29(track, at));
  }
  return out;
}

/** "p1[*word]", "p0+p1", "to.p0[*word]" -> bare part ids. Shared/word faces return []. */
export function reworkPartIds(target: string): string[] {
  return (
    target.startsWith('to.') || target.startsWith('from.') ? target.replace(/^(to|from)\./u, '') : target
  )
    .split('+')
    .map((part) => /^(p\d+)/u.exec(part)?.[1] ?? '')
    .filter(Boolean);
}
