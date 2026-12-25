/**
 * Shared plumbing for the rw4 reworks (swap-cross, plate-slant, plate-drop): authored keys come from the
 * transcribed JSON data (lower-third-rework-lt4-data.ts), are sampled ONLY with ltSample29, and every item
 * is described by one pure `state(phase, ms)` plus one pure `nodes(state)`. This module owns words, the
 * native reading ground, calm, reduced and the scene derived from the landed state.
 */
import type { ReworkItem29, ReworkLt4Phase29 } from '../../rework/lower-third-rework-lt4-types';
import { reworkItem29, reworkTargets29 } from '../../rework/lower-third-rework-lt4';
import {
  ltEase29,
  ltLoopMs29,
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtInk29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
  type LtNodePaint29,
  type LtRect29,
} from './contract';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

/** Not in the JSON: the thinnest an authored hairline is allowed to render, in 1080p px (a part height of 0.008 would otherwise be ~1.7px). */
export const RW4_LINE_MIN_PX = 1;
/** Not in the JSON: the perspective-free flat twin needs a stroke width for polygon outlines and open paths, in 1080p px. */
export const RW4_OUTLINE_PX = 2;

/** One overlay node as an item describes it: static look plus the paint of one frame. */
export interface Rw4Node {
  readonly id: string;
  readonly part: string;
  readonly kind: LtNode29['kind'];
  readonly fill?: LtInk29;
  readonly stroke?: LtInk29;
  readonly strokeWidth?: number;
  readonly paint: LtNodePaint29;
}

export type Rw4Phase = 'in' | 'out' | 'takeover' | 'loop';

/** Sampling of authored tracks of one item: the JSON's keys through the one shared sampler. */
export type Rw4Sampler = (
  phase: Rw4Phase,
  target: string,
  property: string,
  ms: number,
  fallback: number,
) => number;

export function rw4Keys(
  item: ReworkItem29,
  phase: ReworkLt4Phase29,
  target: string,
  property: string,
): LtKey29[] {
  for (const track of item.phases[phase].tracks) {
    if (track.property !== property) continue;
    if (!reworkTargets29(track.target).includes(target)) continue;
    return track.keys.map(([atMs, value]) => ({ atMs, value }));
  }
  return [];
}

export function rw4Sampler(item: ReworkItem29): Rw4Sampler {
  return (phase, target, property, ms, fallback) => {
    const keys = rw4Keys(item, phase, target, property);
    return keys.length === 0 ? fallback : ltSample29(keys, ms);
  };
}

/**
 * A part's authored normalised rect mapped onto the band, in band pixels. An outgoing band (ctx.from) carries its
 * place in x, y (the incoming band's pixels), so its parts stand where it is drawn; ctx.box has none (0, 0).
 */
export function rw4PartRect(item: ReworkItem29, id: string, box: LtBox29): LtRect29 {
  const p = item.parts.find((part) => part.id === id);
  if (!p) throw new Error(`rw4: ${item.id} has no part ${id}`);
  return {
    x: p.x * box.width + (box.x ?? 0),
    y: p.y * box.height + (box.y ?? 0),
    width: p.width * box.width,
    height: p.height * box.height,
  };
}

export type Pt = readonly [number, number];
export const rw4Num = (n: number) => Math.round(n * 1e6) / 1e6;
export const rw4Points = (pts: readonly Pt[]) => pts.map((q) => `${rw4Num(q[0])},${rw4Num(q[1])}`).join(' ');

export function rw4Rotate(pts: readonly Pt[], deg: number, about: Pt): Pt[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, y]): Pt => {
    const dx = x - about[0];
    const dy = y - about[1];
    return [about[0] + dx * c - dy * s, about[1] + dx * s + dy * c];
  });
}

/**
 * Takeover: how far a part of this item's own still stands from its place toward the outgoing band's (ctx.from x, y),
 * band pixels: all of it at morph 0, none at 1. It is [0, 0] with no ctx.from or one at 0, 0.
 */
export function rw4FromOffset(ctx: LtMotionContext29, morph: number): Pt {
  const k = 1 - Math.min(1, Math.max(0, morph));
  return [(ctx.from?.x ?? 0) * k, (ctx.from?.y ?? 0) * k];
}

/** A rect moved by an offset (its size as it is). */
export const rw4Moved = (r: LtRect29, [dx, dy]: Pt): LtRect29 => ({ ...r, x: r.x + dx, y: r.y + dy });

export const rw4RectPts = (r: LtRect29): Pt[] => [
  [r.x, r.y],
  [r.x + r.width, r.y],
  [r.x + r.width, r.y + r.height],
  [r.x, r.y + r.height],
];

/** Hairline thickness of a line part, band pixels. */
export const rw4LineWidth = (heightNorm: number, box: LtBox29) =>
  Math.max(heightNorm * box.height, RW4_LINE_MIN_PX * box.px);

export interface Rw4Spec<S> {
  readonly id: string;
  /** Pure: the whole ornament state at ms of an authored phase. 'loop' ms is already wrapped into 0..loop length. */
  state(phase: Rw4Phase, ms: number, ctx: LtMotionContext29, v: Rw4Sampler, item: ReworkItem29): S;
  /** Pure: every node of the item for a state (all nodes, every frame; opacity always present). */
  nodes(state: S, ctx: LtMotionContext29, item: ReworkItem29): readonly Rw4Node[];
}

const toFrame = (n: Rw4Node): LtNodeFrame29 => ({ id: n.id, ...n.paint });
const withOpacity = (nodes: readonly Rw4Node[], f: (o: number) => number): LtNodeFrame29[] =>
  nodes.map((n) => ({ id: n.id, ...n.paint, opacity: f(n.paint.opacity ?? 1) }));

export function buildRw4Motion<S>(spec: Rw4Spec<S>): LtMotion29 {
  const item = reworkItem29(spec.id);
  if (!item) throw new Error(`rw4: no authored data for ${spec.id}`);
  const v = rw4Sampler(item);
  const cap = item.calm.maxOrnamentOpacity;
  const loopMs = item.phases.loop.durationMs;
  const landed = (ctx: LtMotionContext29) => spec.state('loop', 0, ctx, v, item);
  const slots = (name: number, role: number, panel: number) => ({
    panel: { op: panel },
    accent: { op: 0 },
    flare: { op: 0 },
    name: { op: name },
    role: { op: role },
  });

  return {
    id: item.id,
    kind: 'rework',
    sha256: item.sha256,
    owns: ['in', 'out', 'still', 'takeover'],
    inMs: item.phases.in.durationMs,
    outMs: item.phases.out.durationMs,
    takeoverMs: item.phases.takeover.durationMs,
    loopMs,
    scene(ctx) {
      return spec.nodes(landed(ctx), ctx, item).map((n): LtNode29 => {
        const base = { id: n.id, part: n.part, kind: n.kind, rest: n.paint };
        return {
          ...base,
          ...(n.fill ? { fill: n.fill } : {}),
          ...(n.stroke ? { stroke: n.stroke } : {}),
          ...(n.strokeWidth !== undefined ? { strokeWidth: n.strokeWidth } : {}),
        };
      });
    },
    frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
      const atLanded = () => spec.nodes(landed(ctx), ctx, item);
      if (ctx.reduced) {
        // landed frame; no loop; takeover is a cut; out holds then cuts
        if (phase === 'takeover')
          return { native: slots(1, 1, 1), nodes: atLanded().map(toFrame), fromWords: 0 };
        if (phase === 'out' && ms >= item.phases.out.durationMs)
          return { native: slots(0, 0, 0), nodes: withOpacity(atLanded(), () => 0) };
        return { native: slots(1, 1, 1), nodes: atLanded().map(toFrame) };
      }
      if (ctx.movement === 'calm') {
        // approved lengths, words crossfade, ornament not constructed: landed geometry, at most maxOrnamentOpacity
        const length =
          phase === 'out' ? item.calm.outMs : phase === 'in' ? item.calm.inMs : item.calm.handoverMs;
        const fade = phase === 'still' ? 1 : ltEase29(ms / length);
        const k = phase === 'out' ? 1 - fade : fade;
        const nodes =
          phase === 'still'
            ? spec.nodes(
                spec.state(
                  'loop',
                  ltLoopMs29(ms, item.calm.loopPeriodMs) * (loopMs / item.calm.loopPeriodMs),
                  ctx,
                  v,
                  item,
                ),
                ctx,
                item,
              )
            : atLanded();
        const frameNodes = withOpacity(nodes, (o) => Math.min(o, cap) * (phase === 'takeover' ? 1 : k));
        return phase === 'takeover'
          ? { native: slots(k, k, k), nodes: frameNodes, fromWords: 1 - k }
          : { native: slots(k, k, k), nodes: frameNodes };
      }
      if (phase === 'still') {
        const t = ltLoopMs29(ms, loopMs);
        return {
          native: slots(1, 1, 1),
          nodes: spec.nodes(spec.state('loop', t, ctx, v, item), ctx, item).map(toFrame),
        };
      }
      if (phase === 'in') {
        const name = v('in', 'name', 'opacity', ms, 1);
        const role = v('in', 'role', 'opacity', ms, 1);
        return {
          native: slots(name, role, Math.max(name, role)),
          nodes: spec.nodes(spec.state('in', ms, ctx, v, item), ctx, item).map(toFrame),
        };
      }
      if (phase === 'out') {
        const name = v('out', 'name', 'opacity', ms, 1);
        const role = v('out', 'role', 'opacity', ms, 1);
        return {
          native: slots(name, role, Math.max(name, role)),
          nodes: spec.nodes(spec.state('out', ms, ctx, v, item), ctx, item).map(toFrame),
        };
      }
      const to = v('takeover', 'to.words', 'opacity', ms, 1);
      return {
        native: slots(to, to, to),
        nodes: spec.nodes(spec.state('takeover', ms, ctx, v, item), ctx, item).map(toFrame),
        fromWords: v('takeover', 'from.words', 'opacity', ms, 0),
      };
    },
  };
}

export function registerRw4<S>(spec: Rw4Spec<S>): LtMotion29 {
  // Its out starts from the live loop pose when taken mid-loop (out-from-loop.ts).
  const motion = ltOutFromLoop29(buildRw4Motion(spec));
  registerLtMotion29(motion);
  return motion;
}
