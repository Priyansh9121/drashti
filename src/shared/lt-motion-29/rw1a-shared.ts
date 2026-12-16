/**
 * Shared pieces for the three alpha.29 rework motions built by M29-RW1A (hairline-type, tab-stack, split-stagger).
 * Keyframes come verbatim from the pinned JSON (through rw1's transcribed data); EVERY sample goes through ltSample29.
 */
import { LT_REWORK_DATA_29_RW1, LT_REWORK_SOURCE_SHA256_29 } from '../lt-rework-data-29-rw1';
import type { LtReworkPart29, LtReworkItem29 } from '../lt-rework-types-29-rw1';
import { reviewedLowerThird, type ReviewedPose, type ReviewedPoseFrame } from '../lower-third-29';
import {
  ltLoopMs29,
  ltSample29,
  type LtBox29,
  type LtKey29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
  type LtRect29,
} from './contract';

export const RW1A_SHA256 = LT_REWORK_SOURCE_SHA256_29;
export type Rw1aPhase = 'in' | 'out' | 'takeover' | 'loop';

/** Calm (the approved 250 / 180 lengths, the item's own calm rule): max ornament opacity and the calm loop period. */
export const RW1A_CALM = {
  inMs: 250,
  outMs: 180,
  takeoverMs: 250,
  maxOrnamentOpacity: 0.1,
  loopMs: 24000,
} as const;

export function rw1aItem(id: string): LtReworkItem29 {
  const item = LT_REWORK_DATA_29_RW1[id];
  if (!item) throw new Error(`rw1a: no rework data for ${id}`);
  return item;
}

export function rw1aPart(id: string, partId: string): LtReworkPart29 {
  const part = rw1aItem(id).parts.find((p) => p.id === partId);
  if (!part) throw new Error(`rw1a: ${id} has no part ${partId}`);
  return part;
}

/** The authored keyframes of one track, verbatim. */
export function rw1aKeys(id: string, phase: Rw1aPhase, target: string, property: string): readonly LtKey29[] {
  const track = rw1aItem(id)[phase].tracks.find((t) => t.target === target && t.property === property);
  if (!track) throw new Error(`rw1a: ${id} ${phase} has no track ${target}.${property}`);
  return track.keyframes;
}

/** One sampled authored value (ltSample29: held outside the keys, exact at a key, the shared ease-out between). */
export function rw1aValue(
  id: string,
  phase: Rw1aPhase,
  target: string,
  property: string,
  ms: number,
): number {
  return ltSample29(rw1aKeys(id, phase, target, property), ms);
}

export function rw1aLengths(id: string): { inMs: number; outMs: number; takeoverMs: number; loopMs: number } {
  const item = rw1aItem(id);
  return {
    inMs: item.in.durationMs,
    outMs: item.out.durationMs,
    takeoverMs: item.takeover.durationMs,
    loopMs: item.loop.durationMs,
  };
}

export interface Rw1aTime {
  readonly calm: boolean;
  /** Time on the authored (bold) timeline. */
  readonly ms: number;
}

/** Calm plays the authored timeline compressed into the approved calm length; bold plays it as authored. */
export function rw1aTime(id: string, phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): Rw1aTime {
  const calm = ctx.movement === 'calm';
  const len = rw1aLengths(id);
  if (!calm) return { calm, ms: phase === 'still' ? ltLoopMs29(ms, len.loopMs) : ms };
  if (phase === 'in') return { calm, ms: (ms * len.inMs) / RW1A_CALM.inMs };
  if (phase === 'out') return { calm, ms: (ms * len.outMs) / RW1A_CALM.outMs };
  if (phase === 'takeover') return { calm, ms: (ms * len.takeoverMs) / RW1A_CALM.takeoverMs };
  return { calm, ms: (ltLoopMs29(ms, RW1A_CALM.loopMs) * len.loopMs) / RW1A_CALM.loopMs };
}

/** The item's calm rule caps every ornament's opacity. */
export const rw1aCap = (op: number, calm: boolean): number =>
  calm ? Math.min(op, RW1A_CALM.maxOrnamentOpacity) : op;

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function lerpRect(a: LtRect29, b: LtRect29, t: number): LtRect29 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    width: lerp(a.width, b.width, t),
    height: lerp(a.height, b.height, t),
  };
}

/** A shift in band pixels. */
export interface Rw1aLift {
  readonly x: number;
  readonly y: number;
}

/**
 * Takeover: a part drawn for the outgoing band starts where that band is drawn (ctx.from x/y: its top-left in this
 * band's pixels, a lift glide included) and eases to its own place with the item's morph value (0: the outgoing
 * place, 1: its own). Every other phase, and a ctx.from at 0, 0, gives no shift.
 */
export function rw1aLift(phase: Rw1aPhase | 'landed', ctx: LtMotionContext29, morph: number): Rw1aLift {
  if (phase !== 'takeover') return { x: 0, y: 0 };
  const k = 1 - clamp01(morph);
  return { x: k * (ctx.from?.x ?? 0), y: k * (ctx.from?.y ?? 0) };
}

export const liftRect = (r: LtRect29, d: Rw1aLift): LtRect29 => ({ ...r, x: r.x + d.x, y: r.y + d.y });

/**
 * Takeover: the reviewed item's own panel (its landed pose, which a frame without the slot keeps) is drawn from the
 * start, so it stands where the outgoing band is drawn, shifted by the lift (band px; a native face's x/y are authored
 * px: band px / px). Only a non-zero shift sets the slot (undefined otherwise), so a takeover from this band's own
 * place keeps the faces exactly as they were.
 */
export function rw1aPanelAt(id: string, d: Rw1aLift, px: number): ReviewedPose | undefined {
  const dx = d.x / px;
  const dy = d.y / px;
  const panel = reviewedLowerThird(id)?.pose(1).panel;
  if (!panel || !((panel.op ?? 1) > 0) || (dx === 0 && dy === 0)) return undefined;
  return {
    ...panel,
    ...(dx !== 0 && { x: (panel.x ?? 0) + dx }),
    ...(dy !== 0 && { y: (panel.y ?? 0) + dy }),
  };
}

/**
 * An authored part's normalised rect, mapped onto the band in band pixels. An outgoing band (ctx.from) carries its
 * place in x, y (its top-left in this band's pixels), so its parts stand where it is drawn.
 */
export function partRect(part: LtReworkPart29, box: LtBox29): LtRect29 {
  return {
    x: (box.x ?? 0) + part.x * box.width,
    y: (box.y ?? 0) + part.y * box.height,
    width: part.width * box.width,
    height: part.height * box.height,
  };
}

/** A line part: stroke width (never thinner than one authored pixel) and its centre line y. */
export function lineGeometry(
  part: LtReworkPart29,
  box: LtBox29,
): { x1: number; x2: number; y: number; sw: number } {
  const r = partRect(part, box);
  const sw = Math.max(box.px, r.height);
  return { x1: r.x, x2: r.x + r.width, y: r.y + r.height / 2, sw };
}

/** Rect paint scaled in Y about a fractional origin (0 = top, 1 = bottom) of its own height. */
export function scaleYRect(r: LtRect29, sy: number, originY: number): LtRect29 {
  const h = r.height * sy;
  return { x: r.x, y: r.y + (r.height - h) * originY, width: r.width, height: h };
}

export const rectPaint = (r: LtRect29) => ({ x: r.x, y: r.y, width: r.width, height: Math.max(0, r.height) });

/** Native faces: this item's parts replace the reviewed accent and flare, so both go to 0; the words move only here. */
export function rw1aNative(name?: number, role?: number): ReviewedPoseFrame {
  return {
    accent: { op: 0 },
    flare: { op: 0 },
    ...(name === undefined ? {} : { name: { op: name } }),
    ...(role === undefined ? {} : { role: { op: role } }),
  };
}

/** Name / role opacity from the authored in / out word tracks. */
export function rw1aWords(id: string, phase: 'in' | 'out', ms: number): ReviewedPoseFrame {
  return rw1aNative(rw1aValue(id, phase, 'name', 'opacity', ms), rw1aValue(id, phase, 'role', 'opacity', ms));
}

export function rw1aTakeoverWords(id: string, ms: number): LtMotionFrame29 {
  const to = rw1aValue(id, 'takeover', 'to.words', 'opacity', ms);
  return { native: rw1aNative(to, to), fromWords: rw1aValue(id, 'takeover', 'from.words', 'opacity', ms) };
}

/** The authored takeover track whose value is the item's morph (0: the outgoing place, 1: its own). */
export interface Rw1aMorphTrack {
  readonly target: string;
  readonly property: string;
}

/**
 * Compose a motion's frame from its node painter. A takeover's native panel starts where the outgoing band is drawn
 * (ctx.from x/y) and eases home with the item's morph track (the one its painter moves the outgoing parts with).
 */
export function rw1aFrame(
  id: string,
  phase: LtMotionPhase29,
  ms: number,
  ctx: LtMotionContext29,
  paint: (phase: Rw1aPhase | 'landed', t: Rw1aTime, ctx: LtMotionContext29) => readonly LtNodeFrame29[],
  morph: Rw1aMorphTrack,
): LtMotionFrame29 {
  const t = rw1aTime(id, phase, ms, ctx);
  if (phase === 'in') {
    if (ctx.reduced) return { native: rw1aNative(1, 1), nodes: paint('landed', t, ctx) };
    return { native: rw1aWords(id, 'in', t.ms), nodes: paint('in', t, ctx) };
  }
  if (phase === 'out') return { native: rw1aWords(id, 'out', t.ms), nodes: paint('out', t, ctx) };
  if (phase === 'takeover') {
    if (ctx.reduced) return { native: rw1aNative(1, 1), nodes: paint('landed', t, ctx), fromWords: 0 };
    const words = rw1aTakeoverWords(id, t.ms);
    const v = rw1aValue(id, 'takeover', morph.target, morph.property, t.ms);
    const panel = rw1aPanelAt(id, rw1aLift('takeover', ctx, v), ctx.box.px);
    return {
      ...words,
      ...(panel && { native: { ...words.native, panel } }),
      nodes: paint('takeover', t, ctx),
    };
  }
  return { native: rw1aNative(), nodes: paint(ctx.reduced ? 'landed' : 'loop', t, ctx) };
}

export type Rw1aNodeScene = (ctx: LtMotionContext29) => readonly LtNode29[];
