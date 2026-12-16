/**
 * Shared helpers for the three rw3a lower-third motions (word-cascade-settle, letter-drop, type-both).
 * Pure: no DOM, no clock, no random. Keyframes come from the transcribed rw3 data (verbatim JSON); every sample goes
 * through ltSample29 (never the rw3 sampler).
 */
import { reworkDesignRw3 } from '../lower-third-rework-29-rw3';
import type { ReworkPhase29 } from '../lower-third-rework-types-29-rw3';
import { reviewedLowerThird, type ReviewedPoseFrame } from '../lower-third-29';
import {
  ltSample29,
  type LtBox29,
  type LtKey29,
  type LtLineBox29,
  type LtMotionContext29,
  type LtRect29,
} from './contract';

/** The item's own sha256 from the pinned JSON (carried by the transcribed rw3 data). */
export function shaOf(id: string): string {
  const design = reworkDesignRw3(id);
  if (!design) throw new Error(`${id}: no rw3 design`);
  return design.sha256;
}

/** Calm lengths the owner approved (250 in / 180 out); the calm handover is 250 as well. */
export const CALM_IN_MS_29 = 250;
export const CALM_OUT_MS_29 = 180;
export const CALM_TAKEOVER_MS_29 = 250;

/** Not in the JSON: how a line box's height relates to its em (used only for the 0.35em matra padding). */
export const LINE_HEIGHT_PER_EM_29 = 1.2;
/** Not in the JSON: corner radius of a round cell, in 1080p px. */
export const CELL_RADIUS_PX_29 = 10;
/** Not in the JSON: hairline edge drawn with an accent stroke on a ground cell so it reads on the panel, 1080p px. */
export const CELL_EDGE_PX_29 = 1;
/** Not in the JSON: length of the travelling highlight dash as a fraction of its contour. */
export const HIGHLIGHT_DASH_29 = 0.14;
/** The painter's peak highlight opacity (paintHighlight29); the authored loop opacity track is the peak we show. */
export const HIGHLIGHT_PEAK_29 = 0.85;
/** Not in the JSON: dash count and drop of dashDetach (rw3 painter defaults, drop in 1080p px). */
export const DASH_COUNT_29 = 5;
export const DASH_DROP_PX_29 = 6;
/** Not in the JSON: press depth of pressProgress, 1080p px (rw3 painter default). */
export const PRESS_DEPTH_PX_29 = 8;

export type Mode29 = 'full' | 'calm' | 'reduced';
export function modeOf(ctx: LtMotionContext29): Mode29 {
  return ctx.reduced ? 'reduced' : ctx.movement === 'calm' ? 'calm' : 'full';
}

export function keysOf(id: string, phase: ReworkPhase29, target: string, property: string): LtKey29[] {
  const design = reworkDesignRw3(id);
  const track = design?.[phase].tracks.find((t) => t.target === target && t.property === property);
  if (!track) throw new Error(`${id}: no ${phase} track ${target}|${property}`);
  return track.keyframes.map(([atMs, value]) => ({ atMs, value }));
}
export const at = (keys: readonly LtKey29[], ms: number): number => ltSample29(keys, ms);

/** Calm plays the word-face tracks time-scaled onto its own length; bold plays the authored time. */
export function authoredMs(mode: Mode29, ms: number, authoredLen: number, calmLen: number): number {
  return mode === 'calm' ? (ms * authoredLen) / calmLen : ms;
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Takeover: a part drawn for the outgoing band starts where that band is drawn (ctx.from x/y: its top-left in this
 * band's pixels, a lift glide included) and eases to its own place with the item's morph value (0: the outgoing
 * place, 1: its own). A ctx.from at 0, 0 (or none) gives no shift.
 */
export function liftOf(ctx: LtMotionContext29, morph: number): { x: number; y: number } {
  const k = 1 - clamp01(morph);
  return { x: k * (ctx.from?.x ?? 0), y: k * (ctx.from?.y ?? 0) };
}

/**
 * Takeover: the reviewed item's own panel (its landed pose, which a frame without the slot keeps) is drawn from the
 * start, so it stands where the outgoing band is drawn, shifted by the lift (band px; a native face's x/y are authored
 * px: band px / px). Only a non-zero shift sets the slot, so a takeover from this band's own place returns the faces
 * exactly as they were.
 */
export function panelAt(
  id: string,
  native: ReviewedPoseFrame,
  lift: { x: number; y: number },
  px: number,
): ReviewedPoseFrame {
  const dx = lift.x / px;
  const dy = lift.y / px;
  const panel = reviewedLowerThird(id)?.pose(1).panel;
  if (!panel || !((panel.op ?? 1) > 0) || (dx === 0 && dy === 0)) return native;
  return {
    ...native,
    panel: {
      ...panel,
      ...(dx !== 0 && { x: (panel.x ?? 0) + dx }),
      ...(dy !== 0 && { y: (panel.y ?? 0) + dy }),
    },
  };
}

/** Native frame: words move only through name/role opacity; the reviewed per-unit poses are made identity. */
export function nativeOf(nameOp: number, roleOp: number): ReviewedPoseFrame {
  return {
    accent: { op: 0 },
    flare: { op: 0 },
    name: { op: nameOp },
    role: { op: roleOp },
    nu: () => ({ op: 1 }),
    ru: () => ({ op: 1 }),
  };
}

export const emOf = (line: LtLineBox29 | undefined): number =>
  line ? line.rect.height / LINE_HEIGHT_PER_EM_29 : 0;

/**
 * Pad each run by 0.35em, never past half the gap to its neighbour (clusters that touch stay touching) or the band.
 * The band's edges are its own: an outgoing band (ctx.from) carries its place in x, and its runs already stand there.
 */
export function padRuns(
  runs: readonly LtRect29[],
  em: number,
  band: Pick<LtBox29, 'x' | 'width'>,
  pad = 0.35,
): LtRect29[] {
  const x0 = band.x ?? 0;
  return runs.map((r, i) => {
    const prev = runs[i - 1];
    const next = runs[i + 1];
    const room = (gap: number | undefined, edge: number) => (gap === undefined ? edge : Math.max(0, gap / 2));
    const left = Math.min(pad * em, room(prev ? r.x - (prev.x + prev.width) : undefined, r.x - x0));
    const right = Math.min(
      pad * em,
      room(next ? next.x - (r.x + r.width) : undefined, Math.max(0, x0 + band.width - (r.x + r.width))),
    );
    return { x: r.x - left, y: r.y, width: r.width + left + right, height: r.height };
  });
}

export const centreX = (r: LtRect29) => r.x + r.width / 2;

/** A rounded-rect outline as one closed path, starting at the top-left (for pathLength=1 highlights). */
export function outline(r: LtRect29, radius: number): string {
  const k = Math.max(0, Math.min(radius, r.width / 2, r.height / 2));
  const { x, y, width: w, height: h } = r;
  if (k === 0) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  return (
    `M${x + k} ${y}H${x + w - k}A${k} ${k} 0 0 1 ${x + w} ${y + k}V${y + h - k}` +
    `A${k} ${k} 0 0 1 ${x + w - k} ${y + h}H${x + k}A${k} ${k} 0 0 1 ${x} ${y + h - k}V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z`
  );
}

export const translateOf = (x: number, y: number) => `translate(${x}px, ${y}px)`;

/** The on-air highlight dash for a progress value already run through the painter. */
export const highlightDash = `${HIGHLIGHT_DASH_29} ${1 - HIGHLIGHT_DASH_29}`;

export const lineCount = (box: LtBox29) => box.lines.length;
