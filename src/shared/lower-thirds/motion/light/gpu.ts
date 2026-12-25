/**
 * The Max GPU contract's helpers, for the items that build volumes and the kernel that draws them. Pure: no DOM,
 * clock, GPU or randomness.
 *
 * ONE unit space for every TemplateVolume29 (documented on VolumeKeyframe29 in lower-third-template-types.ts):
 * 1 unit = 100 px of the reference frame, origin at the frame's centre, +x right, +y up, +z toward the viewer. For a
 * band the frame is the band in authored 1080p px, so it scales with the band: 1 unit = 100 * box.px band px. A
 * template's frame is its 1280 x 720 scene (ltGpuSpace29({ width: 1280, height: 720, px: 1 })).
 */
import type {
  Point2D29,
  TemplateVolume29,
  VolumeKeyframe29,
  VolumePointState29,
} from '../../templates/lower-third-template-types';
import { ORNAMENT_VOLUME_PROFILES } from '../../volumes/max-ornament';
import { ltSample29, type LtBox29, type LtKey29 } from '../kit/contract';

/** Reference-frame px in one unit. */
export const LT_GPU_PX_PER_UNIT_29 = 100;
/** The thinnest section, thickness or bead the kernel draws: 0.5 reference px (its own minimum). */
export const LT_GPU_SECTION_MIN_29 = 0.005;
/**
 * The furthest a volume may reach in z, either way (units): its anchor's z, its keys' z, its path's (or points') z,
 * half its section and its fold. The kernel's camera draws at least this deep, so nothing within it is clipped.
 */
export const LT_GPU_DEPTH_MAX_29 = 8;

/** A band's (or a template frame's) unit space. */
export interface LtGpuSpace29 {
  /** The reference frame in authored 1080p px. */
  readonly width: number;
  readonly height: number;
  /** Band px in one unit (100 * box.px). */
  readonly bandPxPerUnit: number;
  /** The frame's half extents in units: x runs -halfWidth..halfWidth, y -halfHeight..halfHeight. */
  readonly halfWidth: number;
  readonly halfHeight: number;
  /**
   * The space's origin in band px (the band's centre). For ctx.from it is in the incoming band's px, offset by the
   * outgoing band's x/y, so ltGpuShift29 can move previous volumes into this band's space.
   */
  readonly centre: Point2D29;
}

/** The ONE unit space of a measured band (ctx.box or ctx.from), or of a template frame ({ width, height, px: 1 }). */
export function ltGpuSpace29(box: Pick<LtBox29, 'width' | 'height' | 'px' | 'x' | 'y'>): LtGpuSpace29 {
  const px = box.px > 0 && Number.isFinite(box.px) ? box.px : 1;
  const width = box.width / px;
  const height = box.height / px;
  return {
    width,
    height,
    bandPxPerUnit: LT_GPU_PX_PER_UNIT_29 * px,
    halfWidth: width / (2 * LT_GPU_PX_PER_UNIT_29),
    halfHeight: height / (2 * LT_GPU_PX_PER_UNIT_29),
    centre: [(box.x ?? 0) + box.width / 2, (box.y ?? 0) + box.height / 2],
  };
}

/** Band px (y down, measured like the band's own rects) -> units (y up). */
export function ltGpuPoint29(space: LtGpuSpace29, x: number, y: number): Point2D29 {
  const k = space.bandPxPerUnit;
  const [cx, cy] = space.centre;
  const [ux, uy] = [(x - cx) / k, (cy - y) / k];
  return [ux + 0, uy + 0];
}

/** Band fractions (0..1 from the band's own top-left, y down: the JSON parts' x/y/width/height) -> units. */
export function ltGpuFraction29(space: LtGpuSpace29, fx: number, fy: number): Point2D29 {
  const ux = (fx - 0.5) * 2 * space.halfWidth;
  const uy = (0.5 - fy) * 2 * space.halfHeight;
  return [ux + 0, uy + 0];
}

/** Authored 1080p px (a length, radius, depth or thickness) -> units. */
export function ltGpuLength29(px1080: number): number {
  return px1080 / LT_GPU_PX_PER_UNIT_29;
}

/** Units in `to` from its origin to `from`'s origin: add it to a previous volume's position to move it into `to`. */
export function ltGpuShift29(from: LtGpuSpace29, to: LtGpuSpace29): Point2D29 {
  const k = to.bandPxPerUnit;
  const [sx, sy] = [(from.centre[0] - to.centre[0]) / k, (to.centre[1] - from.centre[1]) / k];
  return [sx + 0, sy + 0];
}

/** Every channel a keyframe may give (p apart). */
export type LtGpuChannel29 = Exclude<keyof VolumeKeyframe29, 'p'>;

/** Each channel's rest value: what an unkeyed channel reads (VolumeKeyframe29's doc). */
export const LT_GPU_REST_29: Readonly<Record<Exclude<LtGpuChannel29, 'points' | 'morph'>, number>> = {
  z: 0,
  rotateX: 0,
  rotateY: 0,
  rotateZ: 0,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  opacity: 1,
  sweep: 1,
  skewX: 0,
  skewY: 0,
  twist: 0,
  twistAt: 0.5,
  twistWidth: 0,
  fold: 0,
  foldPhase: 0,
  foldFlatten: 0,
  foldStack: 0,
  gapAt: 0.5,
  gapLength: 0,
  lightOpacity: 0,
  lightAt: 0.5,
  lightWidth: 1,
};

/**
 * One channel of a key list at p: keyed only where a keyframe gives it, held outside its own keys, exact at them,
 * ltEase29 between them. Unkeyed: its rest value, or undefined for `points` and `morph` (which have none).
 */
export function ltGpuChannel29(
  keys: readonly VolumeKeyframe29[],
  channel: LtGpuChannel29,
  p: number,
): number | undefined {
  const own: LtKey29[] = [];
  for (const key of keys) {
    const value = key[channel];
    if (typeof value === 'number') own.push({ atMs: key.p, value });
  }
  if (own.length > 0) return ltSample29(own, p);
  return channel === 'points' || channel === 'morph' ? undefined : LT_GPU_REST_29[channel];
}

/** A point's state at progress u along its track: equally spaced states, straight lines between them. */
export function ltGpuPointAt29(
  track: readonly VolumePointState29[],
  u: number,
): VolumePointState29 | undefined {
  const last = track.length - 1;
  if (last < 1) return track[0];
  const at = Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0)) * last;
  const i = Math.min(last - 1, Math.floor(at));
  const a = track[i];
  const b = track[i + 1];
  if (!a || !b) return track[0];
  const t = at - i;
  const mix = (n: 0 | 1 | 2 | 3 | 4) => a[n] + (b[n] - a[n]) * t;
  return [mix(0), mix(1), mix(2), mix(3), mix(4)];
}

const ID = /^[a-z0-9][a-z0-9-]{0,95}$/u;
/** Channels a key may hold, and their allowed range. */
const RANGES: Readonly<Record<LtGpuChannel29, readonly [number, number]>> = {
  z: [-20, 20],
  rotateX: [-360, 360],
  rotateY: [-360, 360],
  rotateZ: [-360, 360],
  scaleX: [0, 2],
  scaleY: [0, 2],
  scaleZ: [0, 2],
  opacity: [0, 1],
  sweep: [0, 1],
  skewX: [-4, 4],
  skewY: [-4, 4],
  twist: [-720, 720],
  twistAt: [-4, 5],
  twistWidth: [0, 4],
  fold: [0, 4],
  foldPhase: [-64, 64],
  foldFlatten: [0, 1],
  foldStack: [0, 1],
  gapAt: [-4, 5],
  gapLength: [0, 1],
  lightOpacity: [0, 1],
  lightAt: [-4, 5],
  lightWidth: [0, 4],
  points: [0, 1],
  morph: [0, 1],
};
const CHANNELS = Object.keys(RANGES) as LtGpuChannel29[];
const SWEPT_ONLY = new Set<LtGpuChannel29>([
  'sweep',
  'twist',
  'twistAt',
  'twistWidth',
  'fold',
  'foldPhase',
  'foldFlatten',
  'foldStack',
  'gapAt',
  'gapLength',
  'lightOpacity',
  'lightAt',
  'lightWidth',
]);
const FOLD = new Set<LtGpuChannel29>(['fold', 'foldPhase', 'foldFlatten', 'foldStack']);
const LIGHT = new Set<LtGpuChannel29>(['lightOpacity', 'lightAt', 'lightWidth']);

const finite = (...values: unknown[]) => values.every((v) => typeof v === 'number' && Number.isFinite(v));
const point3 = (value: unknown) =>
  Array.isArray(value) && value.length === 3 && finite(...(value as unknown[]));

/**
 * What the GPU contract refuses in a volume list (the kernel draws such a list as the Pro flat twin). Empty =
 * conforms. Checks structure, ranges and which channels a geometry may carry, not the look.
 */
export function ltGpuProblems29(volumes: readonly TemplateVolume29[]): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const volume of volumes) {
    const at = `volume ${volume.id}`;
    if (!ID.test(volume.id)) out.push(`${at}: bad id`);
    if (ids.has(volume.id)) out.push(`${at}: duplicate id`);
    ids.add(volume.id);
    const swept = volume.geometry === 'swept-profile';
    const field = volume.geometry === 'point-field';
    if (!['swept-profile', 'chamfered-solid', 'point-field'].includes(volume.geometry))
      out.push(`${at}: unknown geometry`);
    if (!ORNAMENT_VOLUME_PROFILES.some((name) => name === volume.profile))
      out.push(`${at}: profile not in the kernel’s words`);
    if (field && volume.profile === 'open-rectangular-channel') out.push(`${at}: a bead cannot be a channel`);
    if (!point3(volume.position)) out.push(`${at}: bad position`);
    if (volume.path.length < 2 || volume.path.length > 64 || !volume.path.every(point3))
      out.push(`${at}: path needs 2..64 finite points`);
    if (!finite(volume.depth) || volume.depth < LT_GPU_SECTION_MIN_29)
      out.push(`${at}: depth under the kernel’s thinnest section`);
    if (
      !Number.isInteger(volume.segmentsMax) ||
      volume.segmentsMax < 1 ||
      volume.segmentsMax > (field ? 512 : 64)
    )
      out.push(`${at}: bad segmentsMax`);
    const { roughness, metalness, colourRole } = volume.material;
    if (!finite(roughness, metalness) || roughness < 0 || roughness > 1 || metalness < 0 || metalness > 1)
      out.push(`${at}: roughness and metalness are 0..1`);
    if (!['accent', 'text', 'ground'].includes(colourRole)) out.push(`${at}: bad colourRole`);
    if (
      volume.thickness !== undefined &&
      (!swept || !finite(volume.thickness) || volume.thickness < LT_GPU_SECTION_MIN_29)
    )
      out.push(`${at}: thickness is a swept profile’s, at least the kernel’s thinnest section`);
    if (volume.contour) {
      const [a, b] = volume.contour.span;
      if (!swept || !finite(a, b) || a === b) out.push(`${at}: contour needs a swept profile and a span`);
    }
    if (volume.light && !swept) out.push(`${at}: light needs a swept profile`);
    if (volume.light?.facing !== undefined) {
      const facing = volume.light.facing;
      if (!finite(facing) || Math.abs(facing) >= 90)
        out.push(`${at}: light.facing is a turn under 90 degrees`);
    }
    if (volume.fold) {
      const { panels, panelsPerFold, sections } = volume.fold;
      if (
        !swept ||
        ![panels, panelsPerFold, sections].every((n) => Number.isInteger(n) && n >= 1) ||
        panels > 64 ||
        panels % sections !== 0
      )
        out.push(`${at}: fold needs a swept profile, 1..64 panels and whole sections`);
    }
    if (volume.view) {
      const view = volume.view;
      if (view.kind === 'perspective' && (!finite(view.focal, ...view.vanish) || view.focal <= 0))
        out.push(`${at}: perspective needs focal > 0 and a vanishing point`);
      if (view.kind === 'oblique' && !finite(...view.perZ)) out.push(`${at}: oblique needs perZ`);
    }
    if (field !== (volume.points !== undefined))
      out.push(`${at}: points belong to a point field, and it needs them`);
    if (volume.points) out.push(...pointProblems(volume, at));
    const lists: readonly (readonly [string, readonly VolumeKeyframe29[]])[] = [
      ['assembly', volume.assembly],
      ['exit', volume.exit],
      ['takeover', volume.takeover.keyframes],
      ['liveLoop', volume.liveLoop.keyframes],
    ];
    const reach = depthReach(volume, lists);
    if (!(reach <= LT_GPU_DEPTH_MAX_29))
      out.push(`${at}: reaches ${String(reach)} units in z, past the camera`);
    if (volume.view?.kind === 'perspective' && !(reach < volume.view.focal))
      out.push(`${at}: reaches the perspective’s eye (z ${String(reach)} >= focal)`);
    for (const [name, keys] of lists) {
      if (keys.length === 0) out.push(`${at}.${name}: no keyframes`);
      let last = -Infinity;
      keys.forEach((key, i) => {
        const where = `${at}.${name}[${String(i)}]`;
        if (!finite(key.p) || key.p < 0 || key.p > 1 || key.p < last)
          out.push(`${where}: p must rise through 0..1`);
        last = key.p;
        for (const channel of CHANNELS) {
          const value = key[channel];
          if (value === undefined) continue;
          const [low, high] = RANGES[channel];
          if (!finite(value) || value < low || value > high) out.push(`${where}.${channel} out of range`);
          if (SWEPT_ONLY.has(channel) && !swept) out.push(`${where}.${channel} needs a swept profile`);
          if (FOLD.has(channel) && !volume.fold) out.push(`${where}.${channel} needs fold`);
          if (LIGHT.has(channel) && !volume.light) out.push(`${where}.${channel} needs light`);
          if (channel === 'points' && !field) out.push(`${where}.points needs a point field`);
          if (channel === 'morph' && name !== 'takeover')
            out.push(`${where}.morph is for takeover keys only`);
        }
      });
    }
  }
  return out;
}

/** How far a volume's authored z reaches either way (units), turns aside. */
function depthReach(
  volume: TemplateVolume29,
  lists: readonly (readonly [string, readonly VolumeKeyframe29[]])[],
): number {
  const most = (values: readonly number[]) => values.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const keys = most(lists.flatMap(([, list]) => list.map((key) => key.z ?? 0)));
  const fold = most(lists.flatMap(([, list]) => list.map((key) => key.fold ?? 0)));
  const field = volume.points;
  const local = field
    ? most(
        field.points.flatMap((point) =>
          [
            point.rest,
            ...(point.assembly ?? []),
            ...(point.exit ?? []),
            ...(point.takeover ?? []),
            ...(point.liveLoop ?? []),
          ].map((state) => state[2]),
        ),
      ) +
      most((field.trail?.points ?? []).map((trail) => trail.offset[2])) +
      Math.abs(field.emitter?.spread[2] ?? 0)
    : most(volume.path.map((point) => point[2])) + fold;
  const section = Math.max(volume.depth, volume.thickness ?? 0) / 2;
  return Math.abs(volume.position[2]) + keys + local + section;
}

function pointProblems(volume: TemplateVolume29, at: string): string[] {
  const out: string[] = [];
  const field = volume.points;
  if (!field) return out;
  // Read as data: a declared tuple is not a check.
  const state = (value: VolumePointState29) =>
    (value as readonly unknown[]).length === 5 &&
    finite(...value) &&
    value[3] >= 0 &&
    value[4] >= 0 &&
    value[4] <= 1;
  if (field.points.length === 0) out.push(`${at}: a point field needs points`);
  field.points.forEach((point, i) => {
    const where = `${at}.points[${String(i)}]`;
    if (!state(point.rest)) out.push(`${where}.rest is not a state`);
    for (const phase of ['assembly', 'exit', 'takeover', 'liveLoop'] as const) {
      const track = point[phase];
      if (track && (track.length === 0 || !track.every(state))) out.push(`${where}.${phase} is not a track`);
    }
  });
  const trail = field.trail;
  if (trail) {
    if (!finite(trail.lagMs) || trail.lagMs <= 0) out.push(`${at}: trail.lagMs must be > 0`);
    if (trail.points.length < 1 || trail.points.length > 32) out.push(`${at}: trail needs 1..32 points`);
    for (const p of trail.points)
      if (!point3(p.offset) || !finite(p.size, p.opacity) || p.size < 0 || p.opacity < 0 || p.opacity > 1)
        out.push(`${at}: bad trail point`);
  }
  const emitter = field.emitter;
  if (emitter) {
    const [size, opacity] = emitter.end;
    if (
      !Number.isInteger(emitter.seed) ||
      emitter.seed < 0 ||
      !Number.isInteger(emitter.count) ||
      emitter.count < 1 ||
      emitter.count > 256 ||
      !finite(emitter.lifeMs) ||
      emitter.lifeMs <= 0 ||
      !point3(emitter.spread) ||
      !finite(size, opacity) ||
      size < 0 ||
      opacity < 0 ||
      opacity > 1
    )
      out.push(`${at}: bad emitter`);
  }
  const beads =
    field.points.length * ((field.drawPoints ? 1 : 0) + (trail?.points.length ?? 0) + (emitter?.count ?? 0));
  if (beads > volume.segmentsMax) out.push(`${at}: up to ${String(beads)} beads, over segmentsMax`);
  return out;
}
