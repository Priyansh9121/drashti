/**
 * Shared helpers for the rw2a items (corner-close, underline-dual, glint-edge): the pinned JSON keyframes (held as
 * data by lt-rework-*-29.ts, transcribed verbatim) sampled through ltSample29, the calm and reduced clocks, and the
 * native pose every item writes. Pure: no DOM, no clock, no randomness.
 */
import type { ReviewedPoseFrame } from '../lower-third-29';
import { ltDashNum29 } from '../lt-dash-29';
import type { ReworkDesign29, ReworkTrack29 } from '../lt-rework-tracks-29';
import { ltLoopMs29, ltSample29, type LtMotionContext29, type LtMotionPhase29 } from './contract';

export type RwPhase = 'in' | 'out' | 'takeover' | 'loop';

/** Calm ornament ceiling (JSON calm.maxOrnamentOpacity) and the calm lengths (calm.inMs / outMs / handoverMs). */
export const CALM_MAX_ORNAMENT_29 = 0.1;
export const CALM_IN_MS_29 = 250;
export const CALM_OUT_MS_29 = 180;
export const CALM_TAKEOVER_MS_29 = 250;
export const CALM_LOOP_MS_29 = 24000;

export interface RwClock29 {
  readonly phase: RwPhase;
  /** ms on the authored (bold) timeline of the phase. */
  readonly at: number;
  readonly calm: boolean;
  /** Reduced still: the landed ornament, no loop. */
  readonly noLoop: boolean;
}

function phaseOf(design: ReworkDesign29, phase: RwPhase) {
  return design[phase];
}

/** Maps the view's (phase, ms) onto the authored timeline: calm compresses to 250/180/250, reduced lands or cuts. */
export function rwClock29(
  design: ReworkDesign29,
  phase: LtMotionPhase29,
  ms: number,
  ctx: LtMotionContext29,
): RwClock29 {
  const calm = ctx.movement === 'calm';
  const name: RwPhase = phase === 'still' ? 'loop' : phase;
  const len = phaseOf(design, name).durationMs;
  if (phase === 'still') {
    if (ctx.reduced) return { phase: name, at: 0, calm, noLoop: true };
    const wrapped = calm ? ltLoopMs29(ms, CALM_LOOP_MS_29) * (len / CALM_LOOP_MS_29) : ltLoopMs29(ms, len);
    return { phase: name, at: wrapped, calm, noLoop: false };
  }
  if (ctx.reduced) return { phase: name, at: len, calm, noLoop: false };
  if (!calm) return { phase: name, at: ms, calm, noLoop: false };
  const calmLen = phase === 'in' ? CALM_IN_MS_29 : phase === 'out' ? CALM_OUT_MS_29 : CALM_TAKEOVER_MS_29;
  return { phase: name, at: ms * (len / calmLen), calm, noLoop: false };
}

export function rwTrack29(
  design: ReworkDesign29,
  phase: RwPhase,
  target: string,
  property: string,
): ReworkTrack29 {
  const found = phaseOf(design, phase).tracks.find((t) => t.target === target && t.property === property);
  if (!found) throw new Error(`${design.id} ${phase} has no ${target}.${property}`);
  return found;
}
/** One authored track sampled with the shared alpha28 ease-out. */
export function rwValue29(
  design: ReworkDesign29,
  phase: RwPhase,
  target: string,
  property: string,
  at: number,
): number {
  return ltSample29(rwTrack29(design, phase, target, property).keys, at);
}
export function rwHas29(design: ReworkDesign29, phase: RwPhase, target: string, property: string): boolean {
  return phaseOf(design, phase).tracks.some((t) => t.target === target && t.property === property);
}

/** Ornament opacity, held under the calm ceiling. */
export function rwCap29(clock: RwClock29, value: number): number {
  return clock.calm ? Math.min(CALM_MAX_ORNAMENT_29, value) : value;
}

export interface RwWords29 {
  readonly name: number;
  readonly role: number;
  readonly from: number;
}
/** The words' opacity for the phase: name/role tracks (in/out), to.words/from.words (takeover), landed (still). */
export function rwWords29(design: ReworkDesign29, clock: RwClock29): RwWords29 {
  if (clock.phase === 'loop') return { name: 1, role: 1, from: 0 };
  if (clock.phase === 'takeover') {
    const to = rwValue29(design, 'takeover', 'to.words', 'opacity', clock.at);
    return { name: to, role: to, from: rwValue29(design, 'takeover', 'from.words', 'opacity', clock.at) };
  }
  return {
    name: rwValue29(design, clock.phase, 'name', 'opacity', clock.at),
    role: rwValue29(design, clock.phase, 'role', 'opacity', clock.at),
    from: 0,
  };
}

/** The native faces: the item's parts replace the reviewed accent/flare (op 0); the words follow their tracks. */
export function rwNative29(words: RwWords29): ReviewedPoseFrame {
  return { accent: { op: 0 }, flare: { op: 0 }, name: { op: words.name }, role: { op: words.role } };
}

/** SVG path text for a polyline, same format as pathMorph29. */
const num = (v: number) => String(Math.round(v * 1000) / 1000);
export function rwPathText29(points: readonly (readonly [number, number])[]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(y)}`).join(' ');
}

/** pathLength=1 stroke visible from 0 to p. */
export function rwDraw29(p: number): { dashArray: string; dashOffset: number } {
  const v = Math.min(1, Math.max(0, p));
  return { dashArray: `${ltDashNum29(v)} 1`, dashOffset: 0 };
}
/** pathLength=1 stroke visible from e to 1 (drains from the start). */
export function rwErase29(e: number): { dashArray: string; dashOffset: number } {
  const v = Math.min(1, Math.max(0, e));
  return { dashArray: `0 ${ltDashNum29(v)} ${ltDashNum29(1 - v)} 1`, dashOffset: 0 };
}
