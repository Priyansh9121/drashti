/**
 * Shared pure helpers for the two maxc Max items (beam-gl, gold-thread): flat-twin projection, SVG attribute
 * formatting, the Calm crossfade, a takeover's reading-ground place, and their GPU volumes' keys (built per band in
 * gpu.ts's ONE unit space by each item's gpuFor). No DOM, clock or randomness.
 */
import { reviewedLowerThird, type ReviewedPoseFrame } from '../lower-third-29';
import type { VolumeKeyframe29 } from '../lower-third-template-types-29';
import { ltSample29, type LtKey29, type LtMotionContext29 } from './contract';
import { LT_GPU_REST_29, type LtGpuChannel29 } from './gpu';

/** Same material numbers as the template-source Max volumes. */
export const LT_MAXC_MATERIAL_29 = { roughness: 0.42, metalness: 0.35, colourRole: 'accent' } as const;
export const LT_MAXC_SEGMENTS_MAX_29 = 24;

export type LtPoint29 = readonly [number, number];

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** JSON keyframes, verbatim: [[atMs, value], ...]. */
export function ltKeys29(...pairs: readonly (readonly [number, number])[]): LtKey29[] {
  return pairs.map(([atMs, value]) => ({ atMs, value }));
}

const n = (x: number): string => {
  const v = Math.round(x * 100) / 100;
  return String(Object.is(v, -0) ? 0 : v);
};
/** SVG polygon points. */
export function ltPoints29(points: readonly LtPoint29[]): string {
  return points.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
}
/** One SVG path of closed polygons (fills) or open polylines (strokes). Empty input draws nothing. */
export function ltPath29(shapes: readonly (readonly LtPoint29[])[], close = true): string {
  const parts: string[] = [];
  for (const shape of shapes) {
    if (shape.length < 2) continue;
    parts.push(
      shape.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${n(x)} ${n(y)}`).join(' ') + (close ? ' Z' : ''),
    );
  }
  return parts.length > 0 ? parts.join(' ') : 'M0 0';
}

/** One-point perspective: a point at depth scale k (= focal / (focal + z)) moves toward the vanishing point. */
export function ltPerspective29(point: LtPoint29, vanish: LtPoint29, k: number): LtPoint29 {
  return [vanish[0] + (point[0] - vanish[0]) * k, vanish[1] + (point[1] - vanish[1]) * k];
}
export function ltDepthK29(focal: number, depth: number): number {
  return focal / (focal + Math.max(0, depth));
}

/**
 * A takeover's reading ground where the outgoing band is drawn: the reviewed item's landed panel (which these items
 * leave to the reviewed pose) moved by ctx.from's top-left in authored px (band px / px), easing to its own place as
 * `morph` goes 0 -> 1. Empty with no offset, so a takeover from this band's own place keeps its native exactly as it
 * was (the panel left to the reviewed pose).
 */
export function ltFromPanel29(
  id: string,
  ctx: LtMotionContext29,
  morph: number,
): Pick<ReviewedPoseFrame, 'panel'> {
  const px = ctx.box.px > 0 ? ctx.box.px : 1;
  const away = 1 - clamp01(morph);
  const x = ((ctx.from?.x ?? 0) / px) * away;
  const y = ((ctx.from?.y ?? 0) / px) * away;
  if (x === 0 && y === 0) return {};
  const panel = reviewedLowerThird(id)?.pose(1).panel ?? {};
  return {
    panel: {
      ...panel,
      ...(x === 0 ? {} : { x: (panel.x ?? 0) + x }),
      ...(y === 0 ? {} : { y: (panel.y ?? 0) + y }),
    },
  };
}

/** Calm crossfade over the item's Calm length, from the JSON's own numbers: 0 at 0 ms, 1 at `lengthMs`. */
export function ltCalmFade29(ms: number, lengthMs: number): number {
  return ltSample29(ltKeys29([0, 0], [lengthMs, 1]), ms);
}

/** One channel of a phase for ltGpuKeys29: JSON keys ([atMs, value], ltKeys29), or one value held through the phase. */
export type LtGpuTrack29 = readonly LtKey29[] | number;

/** A track with every value mapped (a linear map keeps its eased curve exactly). */
export function ltMapKeys29(keys: readonly LtKey29[], map: (value: number) => number): LtKey29[] {
  return keys.map(({ atMs, value }) => ({ atMs, value: map(value) }));
}

/** A track read at other times (ltSample29): its values there, eased between them anew. */
export function ltKeysAt29(keys: readonly LtKey29[], times: readonly number[]): LtKey29[] {
  return times.map((atMs) => ({ atMs, value: ltSample29(keys, atMs) }));
}

/**
 * A phase's VolumeKeyframe29 list from per-channel tracks (gpu.ts reads keys per channel). Each optional channel is
 * keyed at its own JSON times only, so ltGpuChannel29 reads it exactly as ltSample29 reads its track; a held value
 * is keyed once, at p 0. z and opacity, which every key must give, are sampled at every key time: exact as long as no
 * other channel's key falls inside one of their eased segments (a key there would bend their curve; the items' tests
 * hold them to the flat twin). p = atMs / lengthMs.
 */
export function ltGpuKeys29(
  lengthMs: number,
  tracks: Readonly<Partial<Record<LtGpuChannel29, LtGpuTrack29>>>,
): VolumeKeyframe29[] {
  const own = new Map<LtGpuChannel29, readonly LtKey29[]>();
  for (const [channel, track] of Object.entries(tracks) as [LtGpuChannel29, LtGpuTrack29 | undefined][])
    if (track !== undefined)
      own.set(channel, typeof track === 'number' ? [{ atMs: 0, value: track }] : track);
  const times = new Set<number>([0, lengthMs]);
  for (const keys of own.values()) for (const key of keys) times.add(key.atMs);
  const required = (channel: 'z' | 'opacity', at: number) => {
    const keys = own.get(channel);
    return keys ? ltSample29(keys, at) : LT_GPU_REST_29[channel];
  };
  return [...times]
    .sort((a, b) => a - b)
    .map((at) => {
      const key: { -readonly [K in keyof VolumeKeyframe29]: VolumeKeyframe29[K] } = {
        p: at / lengthMs,
        z: required('z', at),
        opacity: required('opacity', at),
      };
      for (const [channel, keys] of own) {
        if (channel === 'z' || channel === 'opacity') continue;
        const hit = keys.find((k) => k.atMs === at);
        if (hit) key[channel] = hit.value;
      }
      return key;
    });
}
