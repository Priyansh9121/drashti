/**
 * Shared pieces of the two Max ribbon reworks, ribbon-gl (a twisting strip) and ribbon-wave (a folding sheet):
 * verbatim-key helpers, the flat twins' perspective projection, and the builder of their GPU volume keyframes.
 * Pure: no DOM, clock or Math.random.
 */
import type { VolumeKeyframe29 } from '../lower-third-template-types-29';
import { ltSample29, type LtInk29, type LtKey29, type LtMotionContext29 } from './contract';

export const keys29 = (pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** Paint is rounded to 3 decimals (stable, pure output), never -0. */
export function round3(n: number): number {
  const v = Math.round(n * 1000) / 1000;
  return Object.is(v, -0) ? 0 : v;
}
export const lerp29 = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp29 = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
export const rad29 = (deg: number): number => (deg * Math.PI) / 180;

/** A raised-cosine pulse: 1 at v = 0, 0 for |v| >= 1 (compact, so nothing outside its width moves). */
export function bump29(v: number): number {
  return Math.abs(v) >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * v);
}
/** The centre of a pulse of half-width hw: just before the start at progress 0, just past the end at 1. */
export function pulseCentre29(progress: number, hw: number): number {
  return -hw + progress * (1 + 2 * hw);
}
/** A triangle wave: 0 at whole numbers, 1 halfway between (flat facets between quarter samples). */
export function tri29(t: number): number {
  const f = t - Math.floor(t);
  return 1 - Math.abs(2 * f - 1);
}

/** A perspective about (cx, cy), viewing distance d in band pixels; z is toward the viewer. */
export interface Persp29 {
  readonly cx: number;
  readonly cy: number;
  readonly d: number;
}
export function project29(p: Persp29, x: number, y: number, z: number): readonly [number, number] {
  const s = p.d / Math.max(1e-6, p.d - z);
  return [p.cx + (x - p.cx) * s, p.cy + (y - p.cy) * s];
}
export const points29 = (pts: readonly (readonly [number, number])[]): string =>
  pts.map(([x, y]) => `${String(round3(x))},${String(round3(y))}`).join(' ');
export const pathOf29 = (pts: readonly (readonly [number, number])[]): string =>
  pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${String(round3(x))} ${String(round3(y))}`).join(' ');

/** The ornament ceiling: 1 in Bold, the item's authored Calm maximum in Calm. Reading grounds are never capped. */
export function ceiling29(ctx: LtMotionContext29, calmMax: number): number {
  return ctx.movement === 'calm' ? calmMax : 1;
}

/** The inks are the look's; these items name which one each node takes. */
export type MaxbInks29 = Readonly<Record<string, LtInk29>>;

/**
 * The space of these items' GPU volumes (TemplateVolume29 declares none; the template source's volumes use a
 * 1280x720 scene at 100px a unit). Here: the JSON's normalised native band, recentred. x in band widths (0 = band
 * centre, +x right), y in band heights (0 = band centre, +y up), z in authored 1080p pixels / 1080 (+z toward the
 * viewer). position is each part's anchor; path is relative to it; scale channels scale about the anchor.
 */
export const MAXB_GPU_SPACE_29 =
  'band-normalised-centred: x band widths, y band heights (y up), z authored-1080p-px/1080; position = anchor';
/** Authored 1080p pixels -> GPU z units (MAXB_GPU_SPACE_29). */
export const gpuZ29 = (px1080: number): number => round6(px1080 / 1080);
export function round6(n: number): number {
  const v = Math.round(n * 1e6) / 1e6;
  return Object.is(v, -0) ? 0 : v;
}

export interface VolumeChannel29 {
  readonly keys: readonly LtKey29[];
  /** A unit mapping (e.g. foldDepthPx / 18 -> scaleZ). Identity when absent. */
  readonly map?: (value: number) => number;
}
export type VolumeChannels29 = Partial<
  Record<'scaleX' | 'scaleZ' | 'rotateX' | 'opacity', VolumeChannel29 | number>
>;

/**
 * One phase's VolumeKeyframe29 list from verbatim tracks. A keyframe stands at p = atMs / durationMs for every
 * authored key of every channel, plus 0 and 1. Each channel's value at a keyframe is ltSample29 of its OWN track:
 * exactly its authored value at its own keys, held outside them, and the shared ease-out sample at another
 * channel's key (TemplateVolume29 has one key list per phase, not one per channel). A number is a constant channel.
 * z is the volume's constant depth (none of these tracks moves a whole part in z); opacity defaults to 1. `at` adds
 * authored key times of tracks that have no channel (so the kernel keys the part on the item's own beats).
 */
export function volumeKeys29(
  durationMs: number,
  z: number,
  channels: VolumeChannels29,
  at: readonly LtKey29[] = [],
): VolumeKeyframe29[] {
  const times = new Set<number>([0, durationMs, ...at.map((key) => key.atMs)]);
  for (const channel of Object.values(channels))
    if (typeof channel === 'object') for (const key of channel.keys) times.add(key.atMs);
  const value = (channel: VolumeChannel29 | number | undefined, ms: number): number | undefined => {
    if (channel === undefined) return undefined;
    if (typeof channel === 'number') return round6(channel);
    const v = ltSample29(channel.keys, ms);
    return round6(channel.map ? channel.map(v) : v);
  };
  return [...times]
    .filter((ms) => ms >= 0 && ms <= durationMs)
    .sort((a, b) => a - b)
    .map((ms) => {
      const scaleX = value(channels.scaleX, ms);
      const scaleZ = value(channels.scaleZ, ms);
      const rotateX = value(channels.rotateX, ms);
      return {
        p: round6(ms / durationMs),
        z,
        ...(rotateX === undefined ? {} : { rotateX }),
        ...(scaleX === undefined ? {} : { scaleX }),
        ...(scaleZ === undefined ? {} : { scaleZ }),
        opacity: value(channels.opacity, ms) ?? 1,
      };
    });
}
