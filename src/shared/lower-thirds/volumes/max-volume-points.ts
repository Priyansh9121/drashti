/**
 * A point-field volume's beads at one moment (the Max GPU contract's VolumePoints29: its points, their lagged trail
 * and their fixed-seed emitter), in the volume's own units about its anchor. Pure: a seek of time, with no clock,
 * DOM, GPU or randomness. The kernel adapter (max-template-volume.ts) turns these into the kernel's beads.
 */
import type { TemplateVolume29, VolumePointState29 } from '../templates/lower-third-template-types';
import { ltGpuChannel29, ltGpuPointAt29 } from '../motion/light/gpu';

export type VolumePointsPhase29 = 'in' | 'out' | 'hold' | 'takeover';

/** A point field at one moment. */
export interface VolumePointsAt29 {
  readonly phase: VolumePointsPhase29;
  /** in, out, takeover: ms into the phase. hold: ms since landing (each volume's loop clock). */
  readonly ms: number;
  /** in, out, takeover: the phase's length in ms (0: the phase is a cut, every place its end). Unused in hold. */
  readonly lengthMs: number;
  /** Reduced motion: the landed field (none for out), its trail on its points, no particles. */
  readonly reduced?: boolean;
  /** Takeover with `morph` keys: the paired outgoing volume, already in this volume's frame and units. */
  readonly previous?: TemplateVolume29;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The volume's loop position at ms since landing (as max-template-volume.ts volumeLoopProgress29). */
function loopProgress(volume: TemplateVolume29, ms: number): number {
  const { periodMs, activeFraction } = volume.liveLoop;
  if (!(periodMs > 0) || !(activeFraction > 0) || !Number.isFinite(ms)) return 1;
  const into = ((ms % periodMs) + periodMs) % periodMs;
  return clamp(into / (periodMs * activeFraction), 0, 1);
}

/** The phase's keys, its p at time t (ms, as VolumePointsAt29.ms) and the point track it seeks. */
function phaseAt(volume: TemplateVolume29, phase: VolumePointsPhase29, t: number, lengthMs: number) {
  const progress = lengthMs > 0 ? clamp(t / lengthMs, 0, 1) : 1;
  if (phase === 'in') return { keys: volume.assembly, p: progress, track: 'assembly' } as const;
  if (phase === 'out') return { keys: volume.exit, p: progress, track: 'exit' } as const;
  if (phase === 'takeover')
    return { keys: volume.takeover.keyframes, p: progress, track: 'takeover' } as const;
  const loop = volume.liveLoop;
  // Only an active part loops; every other volume holds its loop's first key (as the kernel adapter's poses).
  return {
    keys: loop.keyframes,
    p: loop.activePartOnly ? loopProgress(volume, t) : 0,
    track: 'liveLoop',
  } as const;
}

const mix = (a: VolumePointState29, b: VolumePointState29, u: number): VolumePointState29 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
  a[3] + (b[3] - a[3]) * u,
  a[4] + (b[4] - a[4]) * u,
];

/** The step from this volume's anchor to the previous one's, in x and y (units; the previous is in this frame). */
const anchorStep = (volume: TemplateVolume29, previous: TemplateVolume29): readonly [number, number] => [
  previous.position[0] - volume.position[0],
  previous.position[1] - volume.position[1],
];

/**
 * Point i's state at time t of the phase: its track sought at the phase's `points` channel, else its rest. In a
 * takeover with `morph` keys it blends, by the morph at t itself, from the outgoing place in this volume's frame:
 * the paired previous volume's point (i mod n) where that point is now (on its own takeover track at the same
 * `points` progress, or at rest without one; this point itself when the previous has no points), plus the step
 * between the two anchors. So every place, a lagged trail point or a particle's birth included, is
 * mix(previous anchor + previous point, anchor + point) at its own moment: gold-sparks' emitter rides the old
 * underline while the bounds morph, and its trail is where the emitter was, anchor included. (The kernel adapter
 * leaves such a field's node unmoved.)
 */
export function volumePointAt29(
  volume: TemplateVolume29,
  index: number,
  phase: VolumePointsPhase29,
  t: number,
  lengthMs: number,
  previous?: TemplateVolume29,
): VolumePointState29 | undefined {
  const point = volume.points?.points[index];
  if (!point) return undefined;
  const { keys, p, track } = phaseAt(volume, phase, t, lengthMs);
  const u = ltGpuChannel29(keys, 'points', p);
  const own = point[track];
  let state = (u !== undefined && own && own.length > 0 ? ltGpuPointAt29(own, u) : undefined) ?? point.rest;
  const morph = phase === 'takeover' ? ltGpuChannel29(keys, 'morph', p) : undefined;
  if (morph !== undefined && previous) {
    const others = previous.points?.points;
    const from = others && others.length > 0 ? others[index % others.length] : undefined;
    const theirs = from?.takeover;
    const now = u !== undefined && theirs && theirs.length > 0 ? ltGpuPointAt29(theirs, u) : undefined;
    const there = now ?? from?.rest ?? state;
    const [dx, dy] = anchorStep(volume, previous);
    state = mix([there[0] + dx, there[1] + dy, there[2], there[3], there[4]], state, clamp(morph, 0, 1));
  }
  return state;
}

/** A fixed-seed share in [0, 1) for (seed, point, particle, axis): the kernel's integer hash, no Math.random. */
function share(seed: number, point: number, particle: number, axis: number): number {
  let n =
    (seed ^ Math.imul(point + 1, 0x45d9f3b) ^ Math.imul(particle + 1, 0x27d4eb2d) ^ (axis * 0x165667b1)) >>>
    0;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
}

/**
 * Every bead of a point field now, as [x, y, z, size, opacity]: x, y, z in units about the anchor, size in units
 * across (the point's size x the volume's depth), opacity 0..1. Per point, oldest first: its live particles, its trail
 * (deepest lag first), then the point itself when drawPoints. Each place is kept inside the field's box (path[0],
 * path[1]) and the list to segmentsMax beads.
 *
 * - Trail point k is the point's place (k + 1) * lagMs earlier in the phase (held at the phase's start, or in hold at
 *   the loop period's start), moved by its offset; its size and opacity are the point's present ones times its own.
 * - The emitter: each point is a source. A particle is born every lifeMs / count ms with its source's state then and
 *   lives lifeMs, drifting linearly to its own seeded offset inside +/-spread, its size and opacity going linearly to
 *   `end` shares of its birth ones. In in, out and takeover only particles born since the phase began exist. In hold
 *   time wraps on the loop period: births are spaced so a whole number fit the period (the nearest to lifeMs / count),
 *   so particles born before a wrap live on and the loop is seamless.
 */
export function volumeBeads29(volume: TemplateVolume29, at: VolumePointsAt29): VolumePointState29[] {
  const field = volume.points;
  if (!field || (at.reduced && at.phase === 'out')) return [];
  const phase = at.reduced ? 'in' : at.phase;
  const lengthMs = Number.isFinite(at.lengthMs) ? Math.max(0, at.lengthMs) : 0;
  const t = at.reduced ? lengthMs : Number.isFinite(at.ms) ? Math.max(0, at.ms) : 0;
  const period = phase === 'hold' ? volume.liveLoop.periodMs : 0;
  const start = period > 0 ? Math.floor(t / period) * period : 0;
  const previous = phase === 'takeover' ? at.previous : undefined;
  const state = (index: number, when: number) =>
    volumePointAt29(volume, index, phase, when, lengthMs, previous);
  const out: VolumePointState29[] = [];
  const { trail, emitter } = field;
  field.points.forEach((_point, index) => {
    const head = state(index, t);
    if (!head) return;
    if (emitter && !at.reduced) {
      const interval = emitter.lifeMs / emitter.count;
      const slots = period > 0 ? Math.max(1, Math.round(period / interval)) : 0;
      const step = slots > 0 ? period / slots : interval;
      const last = Math.floor(t / step);
      let first = Math.max(Math.floor((t - emitter.lifeMs) / step) + 1, last - emitter.count + 1);
      if (slots === 0) first = Math.max(0, first);
      for (let j = first; j <= last; j++) {
        const born = j * step;
        const age = t - born;
        if (age < 0 || age >= emitter.lifeMs) continue;
        const birth = state(index, born);
        if (!birth) continue;
        const id = slots > 0 ? ((j % slots) + slots) % slots : j;
        const f = age / emitter.lifeMs;
        const drift = (axis: 0 | 1 | 2) =>
          (share(emitter.seed, index, id, axis) * 2 - 1) * emitter.spread[axis] * f;
        out.push([
          birth[0] + drift(0),
          birth[1] + drift(1),
          birth[2] + drift(2),
          birth[3] * (1 + (emitter.end[0] - 1) * f),
          birth[4] * (1 + (emitter.end[1] - 1) * f),
        ]);
      }
    }
    if (trail) {
      for (let k = trail.points.length - 1; k >= 0; k--) {
        const own = trail.points[k];
        const then = at.reduced ? head : state(index, Math.max(start, t - (k + 1) * trail.lagMs));
        if (!own || !then) continue;
        out.push([
          then[0] + own.offset[0],
          then[1] + own.offset[1],
          then[2] + own.offset[2],
          head[3] * own.size,
          head[4] * own.opacity,
        ]);
      }
    }
    if (field.drawPoints) out.push(head);
  });
  // The field's box; in a takeover from a previous volume, also the previous field's box (or this one's) at the old
  // anchor, where the outgoing places are.
  const corners = [...volume.path.slice(0, 2)];
  if (previous) {
    const [dx, dy] = anchorStep(volume, previous);
    const theirs =
      previous.geometry === 'point-field' && previous.path.length >= 2 ? previous.path : volume.path;
    for (const [x, y, z] of theirs.slice(0, 2)) corners.push([x + dx, y + dy, z]);
  }
  const ends = corners.length >= 2;
  const low = ends ? [0, 1, 2].map((axis) => Math.min(...corners.map((c) => c[axis] ?? 0))) : [];
  const high = ends ? [0, 1, 2].map((axis) => Math.max(...corners.map((c) => c[axis] ?? 0))) : [];
  const kept = (axis: 0 | 1 | 2, value: number) =>
    clamp(value, low[axis] ?? -Infinity, high[axis] ?? Infinity) + 0;
  return out
    .slice(0, volume.segmentsMax)
    .map(([x, y, z, size, opacity]) => [
      kept(0, x),
      kept(1, y),
      kept(2, z),
      Math.max(0, size * volume.depth),
      clamp(opacity, 0, 1),
    ]);
}
