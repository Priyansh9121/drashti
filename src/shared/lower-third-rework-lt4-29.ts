import { REWORK_LT4_ITEMS_29 } from './lower-third-rework-lt4-data-29';
import type { ReworkItem29, ReworkPhase29, ReworkTrack29 } from './lower-third-rework-lt4-types-29';
import type { PaintPose29 } from './lower-third-template-types-29';

export { REWORK_LT4_ITEMS_29 } from './lower-third-rework-lt4-data-29';
export type { ReworkItem29, ReworkPhase29 } from './lower-third-rework-lt4-types-29';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Same curve as lowerThirdFadeEase (alpha28 --ease-out); duplicated because lower-third-29-frame imports this module's provider. A test pins equality. */
export const reworkEase29 = (x: number) => {
  if (x <= 0 || x >= 1) return clamp01(x);
  const X = (t: number) => ((0.73 * t - 0.42) * t + 0.69) * t;
  const dX = (t: number) => (2.19 * t - 0.84) * t + 0.69;
  let t = x;
  for (let i = 0; i < 6; i++) t -= (X(t) - x) / dX(t);
  return 1 - (1 - clamp01(t)) ** 3;
};

const BY_ID = new Map(REWORK_LT4_ITEMS_29.map((item) => [item.id, item]));
export function reworkItem29(id: string): ReworkItem29 | undefined {
  return BY_ID.get(id);
}

/** Values per target and authored property. Words carry only opacity; no word ever moves. */
export type ReworkValues29 = ReadonlyMap<string, Readonly<Record<string, number>>>;

/** Interpolate one authored track at ms with the alpha28 ease-out between keys; hold before the first and after the last key. */
export function sampleReworkTrack29(track: ReworkTrack29, ms: number): number {
  const keys = track.keys;
  const first = keys[0],
    last = keys[keys.length - 1];
  if (!first || !last || !Number.isFinite(ms)) return Number.NaN;
  if (ms <= first[0]) return first[1];
  if (ms >= last[0]) return last[1];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1],
      b = keys[i];
    if (!a || !b || ms > b[0]) continue;
    const span = b[0] - a[0];
    return span > 0 ? a[1] + (b[1] - a[1]) * reworkEase29((ms - a[0]) / span) : b[1];
  }
  return last[1];
}

/** "to.p2+p3" means to.p2 and to.p3: later members inherit the first member's prefix. */
export function reworkTargets29(target: string): string[] {
  const [first = '', ...rest] = target.split('+');
  const dot = first.lastIndexOf('.');
  const prefix = dot < 0 ? '' : first.split('.').slice(0, -1).join('.') + '.';
  return [first, ...rest.map((id) => (id.includes('.') ? id : prefix + id))];
}

export interface ReworkOptions29 {
  movement: 'normal' | 'calm';
  reduced: boolean;
}

/** Pure seek: every target/property at the given time of a phase. Reduced = no tracks (landed, cut); calm = crossfade only. */
export function reworkFrame29(
  item: ReworkItem29,
  phase: ReworkPhase29,
  ms: number,
  options: ReworkOptions29,
): ReworkValues29 {
  const values = new Map<string, Record<string, number>>();
  if (options.reduced) return values;
  const data = item.phases[phase];
  let time = ms;
  const tracks: readonly ReworkTrack29[] = data.tracks;
  if (options.movement === 'calm') {
    if (phase === 'takeover') return values;
    if (phase === 'loop') time = ms * (data.durationMs / item.calm.loopPeriodMs);
    else {
      // Calm: words crossfade over the calm length; ornament construction is skipped.
      const length = phase === 'in' ? item.calm.inMs : item.calm.outMs;
      const fade = reworkEase29(Math.min(1, Math.max(0, ms / length)));
      const opacity = phase === 'in' ? fade : 1 - fade;
      for (const target of ['name', 'role']) values.set(target, { opacity });
      return values;
    }
  }
  for (const track of tracks) {
    for (const target of reworkTargets29(track.target)) {
      const row = values.get(target) ?? {};
      row[track.property] = sampleReworkTrack29(track, time);
      values.set(target, row);
    }
  }
  return values;
}

/** Authored properties the existing paint core already paints, with their PaintPose29 channel. */
export const REWORK_PAINT_CHANNELS_29: Readonly<Record<string, keyof PaintPose29>> = Object.freeze({
  opacity: 'opacity',
  scaleX: 'scaleX',
  scaleY: 'scaleY',
  rotateZdeg: 'rotateZ',
  translateYpx: 'y',
  drawProgress: 'strokeProgress',
  highlightProgress: 'lightProgress',
  dashProgress: 'lightProgress',
  pointProgress: 'lightProgress',
});
/** Authored properties with NO paint channel yet: the next developer must paint these (see report). */
export const REWORK_UNPAINTED_CHANNELS_29: readonly string[] = Object.freeze([
  'rotateXdeg',
  'facetProgress',
  'segmentErase',
  'flattenToEdges',
  'unzipProgress',
  'boundsMorph',
  'connectorMorph',
  'polygonMorph',
  'pointMorph',
  'pointOpacity',
]);

/** Map one target's authored values onto PaintPose29; unmapped properties are returned separately, never invented. */
export function reworkPaintPose29(row: Readonly<Record<string, number>>): {
  pose: PaintPose29;
  extra: Readonly<Record<string, number>>;
} {
  const pose: Record<string, number> = {};
  const extra: Record<string, number> = {};
  for (const [property, value] of Object.entries(row)) {
    const channel = REWORK_PAINT_CHANNELS_29[property];
    if (channel) pose[channel] = value;
    else extra[property] = value;
  }
  return { pose, extra };
}

/** rotateXdeg as a paint transform string (perspective hinge); the one extra channel expressible without new geometry. */
export function reworkRotateXTransform29(deg: number): string {
  return deg ? `perspective(1200px) rotateX(${String(Math.round(deg * 1e4) / 1e4)}deg)` : '';
}
