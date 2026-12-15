/**
 * Helpers the point-field items (gold-sparks, particles-gl) share to build their TemplateVolume29 lists from their own
 * verbatim tracks. Pure: no DOM, clock, GPU or randomness.
 *
 * Keys: an authored track becomes ONE channel's keys verbatim (p = atMs / the phase's length). A channel is keyed only
 * where its own track has a key (gpu.ts reads keys per channel), so two tracks of one phase never bend each other.
 * z and opacity are on every key (the type requires them): give them as constants, or give opacity a track only when
 * every other track of that list has its keys at the same times (ltGpuKeys29 refuses otherwise).
 */
import type {
  Point3D29,
  VolumeKeyframe29,
  VolumePoint29,
  VolumePointState29,
  VolumeTrail29,
} from '../lower-third-template-types-29';
import { ltSample29, type LtKey29 } from './contract';

/** Units to 1e-4 (0.01 authored px), never -0. */
export function ltGpuRound29(n: number): number {
  const r = Math.round(n * 10000) / 10000;
  return Object.is(r, -0) ? 0 : r;
}
/** Phase fractions to 1e-6 (a thousandth would move an eased key by up to 1 px). */
const roundP = (n: number) => {
  const r = Math.round(n * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
};

/** One keyed channel: a verbatim track, optionally mapped (e.g. 1 - value), or a constant on every key. */
export type LtGpuSource29 =
  | number
  | readonly LtKey29[]
  | { readonly track: readonly LtKey29[]; readonly map: (value: number) => number };

type Optional = Exclude<keyof VolumeKeyframe29, 'p' | 'z' | 'opacity'>;
type Key = { -readonly [K in keyof VolumeKeyframe29]: VolumeKeyframe29[K] };

const isTrack = (source: LtGpuSource29): source is readonly LtKey29[] => Array.isArray(source);
const trackOf = (source: LtGpuSource29 | undefined): readonly LtKey29[] | undefined =>
  source === undefined || typeof source === 'number' ? undefined : isTrack(source) ? source : source.track;
const mapOf = (source: LtGpuSource29): ((value: number) => number) =>
  typeof source === 'number' || isTrack(source) ? (value) => value : source.map;

/**
 * A key list from verbatim tracks. Keys sit at every authored time of every track, plus p = 0 (each channel holds
 * its first value there, as ltSample29 holds before a first key). A track's channel is given only at its own times
 * (and at p = 0 when it holds there); a constant is given on every key.
 */
export function ltGpuKeys29(
  durationMs: number,
  channels: { readonly z?: number; readonly opacity?: LtGpuSource29 } & Partial<
    Readonly<Record<Optional, LtGpuSource29>>
  >,
): VolumeKeyframe29[] {
  const entries = Object.entries(channels) as [keyof VolumeKeyframe29, LtGpuSource29 | undefined][];
  const times = new Set<number>([0]);
  for (const [, source] of entries) for (const key of trackOf(source) ?? []) times.add(key.atMs);
  const opacityTrack = trackOf(channels.opacity);
  if (opacityTrack)
    for (const at of times)
      if (at > 0 && !opacityTrack.some((key) => key.atMs === at))
        throw new Error(`opacity has no key at ${String(at)} ms: give it as a constant or align the tracks`);
  return [...times]
    .sort((a, b) => a - b)
    .map((at) => {
      const key: Key = { p: roundP(at / durationMs), z: channels.z ?? 0, opacity: 1 };
      for (const [channel, source] of entries) {
        if (source === undefined || channel === 'z') continue;
        if (typeof source === 'number') {
          key[channel] = source;
          continue;
        }
        const track = trackOf(source) ?? [];
        const own = track.find((k) => k.atMs === at);
        const first = track[0];
        // p = 0 before the track's first key: its held first value.
        const value = own ? own.value : at === 0 && first ? first.value : undefined;
        if (value !== undefined) key[channel] = mapOf(source)(value);
      }
      return key;
    });
}

/** n equally spaced states of a curve over its track progress u = 0..1 (an item's curve, sampled finely enough). */
export function ltGpuTrack29(n: number, state: (u: number) => VolumePointState29): VolumePointState29[] {
  return Array.from({ length: n }, (_, j) => ltGpuState29(state(n > 1 ? j / (n - 1) : 0)));
}

/** A state with every value rounded (units to 1e-4, size and opacity to 1e-4, opacity clamped to 0..1). */
export function ltGpuState29([x, y, z, size, opacity]: VolumePointState29): VolumePointState29 {
  return [
    ltGpuRound29(x),
    ltGpuRound29(y),
    ltGpuRound29(z),
    ltGpuRound29(Math.max(0, size)),
    ltGpuRound29(Math.min(1, Math.max(0, opacity))),
  ];
}

/**
 * The box (two opposite corners, relative to the anchor) every point, trail point and bead stays inside: its points'
 * states over every phase, moved by the trail's offsets, padded by the widest bead's radius.
 */
export function ltGpuFieldBox29(
  points: readonly VolumePoint29[],
  trail: VolumeTrail29 | undefined,
  depth: number,
): readonly [Point3D29, Point3D29] {
  const states = points.flatMap((point) => [
    point.rest,
    ...(point.assembly ?? []),
    ...(point.exit ?? []),
    ...(point.takeover ?? []),
    ...(point.liveLoop ?? []),
  ]);
  const offsets: readonly Point3D29[] = [[0, 0, 0], ...(trail?.points.map((p) => p.offset) ?? [])];
  const size = Math.max(...states.map((s) => s[3]), ...(trail?.points.map((p) => p.size) ?? []));
  const pad = (depth * size) / 2;
  const low = [0, 1, 2].map(
    (axis) =>
      Math.min(...states.map((s) => s[axis] ?? 0)) + Math.min(...offsets.map((o) => o[axis] ?? 0)) - pad,
  );
  const high = [0, 1, 2].map(
    (axis) =>
      Math.max(...states.map((s) => s[axis] ?? 0)) + Math.max(...offsets.map((o) => o[axis] ?? 0)) + pad,
  );
  const corner = (c: number[]): Point3D29 => [
    ltGpuRound29(c[0] ?? 0),
    ltGpuRound29(c[1] ?? 0),
    ltGpuRound29(c[2] ?? 0),
  ];
  return [corner(low), corner(high)];
}

/**
 * The time (ms) at which a monotone track reaches `value`, inside its first and last keys (bisection on ltSample29).
 * For a curve driven by one track whose state also depends on another track of the same phase.
 */
export function ltGpuTimeOf29(track: readonly LtKey29[], value: number): number {
  const first = track[0];
  const last = track[track.length - 1];
  if (!first || !last) return 0;
  const rising = last.value >= first.value;
  let low = first.atMs;
  let high = last.atMs;
  for (let i = 0; i < 48; i++) {
    const mid = (low + high) / 2;
    const at = ltSample29(track, mid);
    if (rising ? at < value : at > value) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}
