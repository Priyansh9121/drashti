/**
 * Shared pieces of the two Max ribbon reworks, ribbon-gl (a twisting strip) and ribbon-wave (a folding sheet):
 * verbatim-key helpers, the flat twins' perspective projection, and the builder of their GPU volume keyframes
 * (gpuKeys29: every channel on its own authored keys, decision D5-B).
 * Pure: no DOM, clock or Math.random.
 */
import type { VolumeKeyframe29 } from '../lower-third-template-types-29';
import type { LtInk29, LtKey29, LtMotionContext29 } from './contract';
import { LT_GPU_REST_29, type LtGpuChannel29 } from './gpu';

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
/** One coordinate as the flat twins write it: rounded to 3 decimals, never -0. */
export const num29 = (n: number): string => String(round3(n));
export const points29 = (pts: readonly (readonly [number, number])[]): string =>
  pts.map(([x, y]) => `${num29(x)},${num29(y)}`).join(' ');
export const pathOf29 = (pts: readonly (readonly [number, number])[]): string =>
  pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${num29(x)} ${num29(y)}`).join(' ');

/**
 * Where a takeover's reading ground (the native panel) stands, in authored px (band px / px): at morph 0 the outgoing
 * band's place (ctx.from's top-left in this band's pixels), easing to its own (no offset) at 1. Only the keys that are
 * not 0, so a takeover from this band's own place keeps the panel exactly as it was.
 */
export function fromPlace29(
  ctx: LtMotionContext29,
  morph: number,
): { readonly x?: number; readonly y?: number } {
  const px = ctx.box.px > 0 ? ctx.box.px : 1;
  const away = 1 - clamp29(morph);
  const x = round3(((ctx.from?.x ?? 0) / px) * away);
  const y = round3(((ctx.from?.y ?? 0) / px) * away);
  return { ...(x === 0 ? {} : { x }), ...(y === 0 ? {} : { y }) };
}

/** The ornament ceiling: 1 in Bold, the item's authored Calm maximum in Calm. Reading grounds are never capped. */
export function ceiling29(ctx: LtMotionContext29, calmMax: number): number {
  return ctx.movement === 'calm' ? calmMax : 1;
}

/** The inks are the look's; these items name which one each node takes. */
export type MaxbInks29 = Readonly<Record<string, LtInk29>>;

/** GPU unit values are rounded to 6 decimals (1e-4 authored px), never -0. */
export function round6(n: number): number {
  const v = Math.round(n * 1e6) / 1e6;
  return Object.is(v, -0) ? 0 : v;
}

/** One channel of a GPU key list: an authored track (ms keys), through an AFFINE unit change when given. */
export interface GpuTrack29 {
  readonly keys: readonly LtKey29[];
  /** Must be affine (a * v + b), so easing the mapped keys is exactly mapping the eased track. */
  readonly map?: (value: number) => number;
}
/** The channels a phase keys: a track, or a constant (keyed once, at p 0, and held after it). */
export type GpuChannels29 = Partial<Record<Exclude<LtGpuChannel29, 'points'>, GpuTrack29 | number>>;

/**
 * One phase's keys, written the authored way for the kernel's per-channel reading (gpu.ts ltGpuChannel29): each
 * channel only at its own authored key times, so the kernel holds it outside them, is exact at them and eases
 * (ltEase29) between them, exactly as ltSample29 reads the track. A constant is keyed once, at p 0; a constant at
 * its channel's rest value (LT_GPU_REST_29: z 0, opacity 1, ...) is left out, as the kernel reads it anyway. p is
 * atMs / durationMs, unrounded.
 */
export function gpuKeys29(durationMs: number, channels: GpuChannels29): VolumeKeyframe29[] {
  const entries = (Object.entries(channels) as [keyof GpuChannels29, GpuTrack29 | number][]).filter(
    ([name, channel]) => name === 'morph' || channel !== LT_GPU_REST_29[name],
  );
  const times = new Set<number>();
  for (const [, channel] of entries)
    if (typeof channel === 'number') times.add(0);
    else for (const key of channel.keys) times.add(key.atMs);
  if (times.size === 0) times.add(0);
  return [...times]
    .filter((ms) => ms >= 0 && ms <= durationMs)
    .sort((a, b) => a - b)
    .map((ms): VolumeKeyframe29 => {
      const key: { p: number } & { [C in keyof GpuChannels29]?: number } = { p: ms / durationMs };
      for (const [name, channel] of entries) {
        if (typeof channel === 'number') {
          if (ms === 0) key[name] = channel;
          continue;
        }
        const own = channel.keys.find((k) => k.atMs === ms);
        if (own) key[name] = channel.map ? channel.map(own.value) : own.value;
      }
      return key;
    });
}
