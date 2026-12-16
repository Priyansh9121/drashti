/**
 * Shared by the two rw2b reworks (glint-twice, word-cascade-fade): reads the transcribed JSON keyframes from the
 * rw2 data files and samples them through ltSample29 (the alpha28 ease-out), never through rw2's linear sampler.
 */
import type { ReworkDesign29 } from '../lt-rework-tracks-29';
import type { LtKey29, LtMotionContext29, LtMotionPhase29 } from './contract';
import { ltLoopMs29, ltSample29 } from './contract';

/** The JSON's calm lengths (calm.inMs / outMs / handoverMs), ms. */
export const RW2B_CALM_IN_MS = 250;
export const RW2B_CALM_OUT_MS = 180;
export const RW2B_CALM_TAKEOVER_MS = 250;
/** calm.loopPeriodMs over the bold loop period. */
export const RW2B_CALM_LOOP_MS = 24000;
/** calm.maxOrnamentOpacity. */
export const RW2B_CALM_MAX_ORNAMENT_OPACITY = 0.1;

type DesignPhase = 'in' | 'out' | 'takeover' | 'loop';
const designPhase = (phase: LtMotionPhase29): DesignPhase => (phase === 'still' ? 'loop' : phase);

export function rw2bKeys(
  design: ReworkDesign29,
  phase: LtMotionPhase29,
  target: string,
  property: string,
): readonly LtKey29[] {
  const track = design[designPhase(phase)].tracks.find((t) => t.target === target && t.property === property);
  if (!track) throw new Error(`${design.id}: no ${phase} track ${target}.${property}`);
  return track.keys;
}

/** The value of one authored track at the clock ms. */
export function rw2bValue(
  design: ReworkDesign29,
  phase: LtMotionPhase29,
  target: string,
  property: string,
  clockMs: number,
): number {
  return ltSample29(rw2bKeys(design, phase, target, property), clockMs);
}

/**
 * ms into a phase -> ms on the authored (bold) timeline. Bold: the identity (loop wrapped on the bold period).
 * Calm: the phase runs over its calm length (250 in / 180 out / 250 takeover; the loop over 24000), the same
 * keyframes stretched onto it.
 */
export function rw2bClock(
  design: ReworkDesign29,
  phase: LtMotionPhase29,
  ms: number,
  ctx: LtMotionContext29,
): number {
  const plan = design[designPhase(phase)];
  if (phase === 'still') {
    const m = ctx.movement === 'calm' ? ms * (plan.durationMs / RW2B_CALM_LOOP_MS) : ms;
    return ltLoopMs29(m, plan.durationMs);
  }
  if (ctx.movement !== 'calm') return ms;
  const calm = phase === 'in' ? RW2B_CALM_IN_MS : phase === 'out' ? RW2B_CALM_OUT_MS : RW2B_CALM_TAKEOVER_MS;
  return (ms * plan.durationMs) / calm;
}

/** Calm ornaments never exceed maxOrnamentOpacity. */
export const rw2bOrnament = (opacity: number, ctx: LtMotionContext29): number =>
  ctx.movement === 'calm' ? Math.min(opacity, RW2B_CALM_MAX_ORNAMENT_OPACITY) : opacity;

export const rw2bNum = (n: number): number => Math.round(n * 1000) / 1000;

export interface Rw2bAway {
  readonly x: number;
  readonly y: number;
}
/**
 * A takeover's offset toward the outgoing band (ctx.from x/y, a lift glide included), in band px: all of it while the
 * item's morph is 0, none once it reaches 1. No from, or one at 0, 0: no offset.
 */
export function rw2bAway(ctx: LtMotionContext29, morph: number): Rw2bAway {
  const k = 1 - Math.min(1, Math.max(0, morph));
  return { x: (ctx.from?.x ?? 0) * k, y: (ctx.from?.y ?? 0) * k };
}
/** A rest place (x, y) moved by a takeover offset: only the axes that move, so no offset adds no key. */
export function rw2bMoved(at: Rw2bAway, away: Rw2bAway): { x?: number; y?: number } {
  return { ...(away.x !== 0 && { x: at.x + away.x }), ...(away.y !== 0 && { y: at.y + away.y }) };
}

/**
 * A takeover's native face that stands for the outgoing band at the start: its pose x/y (authored px: band px / px)
 * at the outgoing band's place (ctx.from x/y, a lift glide included), easing to its own place (0) as morph goes 0 -> 1.
 * Only the non-zero ones are given, so a takeover from a band at 0, 0 keeps its pose as it was.
 */
export function rw2bFromPlace(ctx: LtMotionContext29, morph: number): { x?: number; y?: number } {
  const away = rw2bAway(ctx, morph);
  const x = rw2bNum(away.x / ctx.box.px);
  const y = rw2bNum(away.y / ctx.box.px);
  return { ...(x !== 0 && { x }), ...(y !== 0 && { y }) };
}
