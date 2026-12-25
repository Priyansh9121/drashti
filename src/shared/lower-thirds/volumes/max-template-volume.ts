/**
 * The Max "final boss" layer of an alpha.29 lower third: its authored TemplateVolume29 scene graph, adapted to the ONE
 * real-3D kernel (max-ornament.ts, drawn by render/lower-third/max/max-ornament-three.ts). Pure: no DOM, clock, GPU or randomness.
 *
 * - The adapter only translates units: a volume's position and XYZ path (100 source px per unit, origin at the centre of
 *   the authored frame, y up) become the kernel's source px (y down); its depth becomes the profile's section; its
 *   segmentsMax, roughness, metalness and accent colour role pass through. The camera is the data's fixed
 *   orthographic one, so the volumes stay in register with the 2D layout. No second engine.
 * - The per-frame pose is a seek of the authored keyframes (p -> value, ltEase29 inside each segment): assembly for
 *   in, exit for out (never reversed assembly), the takeover remap from the previous volume anchors, and the live loop.
 * - Words are never an input. The fallback decision says when the automatic Pro version (the vector plane) shows.
 */
import type { LowerThirdTier } from '../designs/lower-third-choreographies';
import type { Movement } from '../../controls/looks';
import { ltEase29 } from '../motion/kit/contract';
import { LT_GPU_DEPTH_MAX_29, LT_GPU_REST_29, ltGpuChannel29, ltGpuProblems29 } from '../motion/light/gpu';
import {
  ORNAMENT_BEADS,
  ORNAMENT_VOLUME_PROFILES,
  ornamentUnit,
  readMaxOrnament,
  type MaxOrnamentMotion,
  type MaxOrnamentSpec,
  type OrnamentFrame,
  type OrnamentNode,
  type OrnamentPose,
} from './max-ornament';
import type {
  TemplateGpu29,
  TemplateVolume29,
  VolumeKeyframe29,
} from '../templates/lower-third-template-types';
import { volumeBeads29 } from './max-volume-points';

/** Source px per TemplateVolume29 unit (the data's own scale: a volume's path x 100 is its source node's box). */
export const MAX_VOLUME_PX_PER_UNIT_29 = 100;
/** The kernel's rest key light [x, y, z, intensity] (max-ornament.ts at rest). Not in the template data. */
export const MAX_VOLUME_LIGHT_29 = [1.4, 1.8, 3, 2.2] as const;
/**
 * The kernel's spec needs one of its six motions; a template never uses it (every frame is its own authored seek).
 * Not in the template data.
 */
export const MAX_VOLUME_KERNEL_MOTION_29: MaxOrnamentMotion = 'beam-gl';
/** The kernel's lights: one ambient and one key (max-ornament-three.ts). */
export const MAX_VOLUME_KERNEL_LIGHTS_29 = 2;

export type MaxVolumePhase29 = 'in' | 'out' | 'hold' | 'takeover';

export interface MaxVolumeFrameOf29 {
  /** The authored frame the volumes are placed in, in source px (a template's scene: 1280 x 720). */
  readonly width: number;
  readonly height: number;
}

export interface MaxVolumeSpecOptions29 {
  readonly reference: MaxVolumeFrameOf29;
  /** The colour of the accent role (the layer's own accent), #rrggbb. */
  readonly accent: string;
  /**
   * The colours of the text and ground roles, #rrggbb. A volume (or its light) whose role has no colour here is not
   * drawn: the spec is null and the item shows its Pro flat twin.
   */
  readonly colours?: { readonly text?: string; readonly ground?: string };
  /**
   * Draw each volume's anchor z (position[2]) as its resting depth: an LtMotion29 item's volumes and the Max templates'
   * layer both do (its templateVolumeSpec29). Off: every anchor at z 0, as the template layer drew before B143.
   */
  readonly anchorDepth?: boolean;
  readonly seed: number;
  readonly triangleBudget?: number;
}

const finite = (...values: number[]) => values.every(Number.isFinite);

/** Key channels drawn by rebuilding or moving the volume every frame (the kernel's live nodes). */
const LIVE_CHANNELS = [
  'sweep',
  'skewX',
  'skewY',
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
] as const;

/**
 * Whether a volume is one of the kernel's live nodes: it keys a live channel (or, a swept profile, a takeover morph of
 * its path), or has a contour, light, fold or view. The 80 templates have none of these, so they draw as before.
 */
export function isLiveVolume29(volume: TemplateVolume29): boolean {
  if (volume.geometry === 'point-field') return false;
  if (volume.contour || volume.light || volume.fold || volume.view) return true;
  const lists = [volume.assembly, volume.exit, volume.takeover.keyframes, volume.liveLoop.keyframes];
  return lists.some((keys) =>
    keys.some(
      (key) =>
        LIVE_CHANNELS.some((name) => key[name] !== undefined) ||
        (volume.geometry === 'swept-profile' && key.morph !== undefined),
    ),
  );
}
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * TemplateVolume29[] -> the kernel's own spec, validated by the GPU contract (ltGpuProblems29) and the kernel; null
 * when either would refuse it. A point field becomes the kernel's 'points' node: its profile the bead, its depth the
 * bead's diameter, its path the box its beads stay in and its segmentsMax the most beads.
 */
export function maxVolumeSpec29(
  id: string,
  volumes: readonly TemplateVolume29[],
  { reference, accent, colours, anchorDepth, seed, triangleBudget }: MaxVolumeSpecOptions29,
): MaxOrnamentSpec | null {
  if (volumes.length === 0 || !finite(reference.width, reference.height)) return null;
  if (ltGpuProblems29(volumes).length > 0) return null;
  const k = MAX_VOLUME_PX_PER_UNIT_29;
  const [cx, cy] = [reference.width / 2, reference.height / 2];
  const role = (name: TemplateVolume29['material']['colourRole']) =>
    name === 'accent' ? accent : colours?.[name];
  const nodes: OrnamentNode[] = [];
  for (const volume of volumes) {
    const [x, y, z] = volume.position;
    const fill = role(volume.material.colourRole);
    if (fill === undefined) return null;
    const lifted = anchorDepth && z !== 0 ? { lift: z * k } : {};
    const view = volume.view
      ? {
          view:
            volume.view.kind === 'perspective'
              ? {
                  kind: 'perspective' as const,
                  focal: volume.view.focal * k,
                  vanish: [cx + volume.view.vanish[0] * k, cy - volume.view.vanish[1] * k] as const,
                }
              : { kind: 'oblique' as const, perZ: [volume.view.perZ[0], -volume.view.perZ[1]] as const },
        }
      : {};
    if (volume.geometry === 'point-field') {
      const bead = ORNAMENT_BEADS.find((name) => name === volume.profile);
      const [low, high] = volume.path;
      if (!bead || !low || !high) return null;
      nodes.push({
        id: volume.id,
        kind: 'points',
        bead,
        anchor: [cx + x * k, cy - y * k],
        box: [
          [low[0] * k, -low[1] * k, low[2] * k],
          [high[0] * k, -high[1] * k, high[2] * k],
        ],
        section: volume.depth * k,
        count: volume.segmentsMax,
        roughness: volume.material.roughness,
        metalness: volume.material.metalness,
        fill,
        stroke: 'none',
        strokeWidth: 0,
        opacity: 1,
        ...lifted,
        ...view,
      });
      continue;
    }
    const profile = ORNAMENT_VOLUME_PROFILES.find((name) => name === volume.profile);
    if (!profile) return null;
    const light = volume.light;
    const glow = light ? role(light.colourRole) : undefined;
    if (light && glow === undefined) return null;
    nodes.push({
      ...(volume.thickness === undefined ? {} : { thickness: volume.thickness * k }),
      ...(volume.contour ? { contour: { span: volume.contour.span, closed: volume.contour.closed } } : {}),
      ...(light && glow !== undefined
        ? {
            light: {
              colour: glow,
              edge: light.edge,
              ...(light.facing === undefined ? {} : { facing: (light.facing * Math.PI) / 180 }),
            },
          }
        : {}),
      ...(volume.fold ? { fold: volume.fold } : {}),
      ...(isLiveVolume29(volume) ? { live: true } : {}),
      ...view,
      id: volume.id,
      kind: 'volume',
      geometry: volume.geometry,
      profile,
      anchor: [cx + x * k, cy - y * k],
      path: volume.path.map(([px, py, pz]) => [px * k, -py * k, pz * k] as const),
      section: volume.depth * k,
      segments: volume.segmentsMax,
      roughness: volume.material.roughness,
      metalness: volume.material.metalness,
      fill,
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
      ...lifted,
    });
  }
  return readMaxOrnament({
    id,
    seed,
    motion: MAX_VOLUME_KERNEL_MOTION_29,
    material: 'metal',
    bounds: { x: 0, y: 0, width: reference.width, height: reference.height },
    nodes,
    camera: 'fixed-orthographic',
    ...(triangleBudget === undefined ? {} : { triangleBudget }),
    // The contract's depth bound: the camera draws every z a volume's keys may reach.
    zReach: LT_GPU_DEPTH_MAX_29 * k,
  });
}

type Channel = 'z' | 'rotateX' | 'rotateY' | 'rotateZ' | 'scaleX' | 'scaleY' | 'scaleZ' | 'opacity';
export type VolumePose29 = Readonly<Record<Channel, number>>;
const REST: Readonly<Record<Channel, number>> = {
  z: 0,
  rotateX: 0,
  rotateY: 0,
  rotateZ: 0,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  opacity: 1,
};
const CHANNELS = Object.keys(REST) as Channel[];
const value = (key: VolumeKeyframe29, channel: Channel) => key[channel] ?? REST[channel];

/**
 * Seek authored keyframes at p: held before the first and after the last, the authored value exactly at a key, and
 * ltEase29 inside each segment. An absent channel is at rest (no turn, scale 1).
 */
export function sampleVolumeKeys29(keys: readonly VolumeKeyframe29[], p: number): VolumePose29 {
  const first = keys[0];
  if (!first || !Number.isFinite(p)) return { ...REST, opacity: 0 };
  const pose = (a: VolumeKeyframe29, b: VolumeKeyframe29, u: number) =>
    Object.fromEntries(
      CHANNELS.map((c) => [c, value(a, c) + (value(b, c) - value(a, c)) * u] as const),
    ) as VolumePose29;
  if (p <= first.p) return pose(first, first, 0);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1],
      b = keys[i];
    if (!a || !b) continue;
    if (p === b.p) return pose(b, b, 0);
    if (p < b.p) {
      const span = b.p - a.p;
      return span > 0 ? pose(a, b, ltEase29((p - a.p) / span)) : pose(b, b, 0);
    }
  }
  const last = keys[keys.length - 1] ?? first;
  return pose(last, last, 0);
}

/** A volume's own loop position: ms since it landed -> p through the active part of its period (1 at rest). */
export function volumeLoopProgress29(volume: TemplateVolume29, ms: number): number {
  const { periodMs, activeFraction } = volume.liveLoop;
  if (!(periodMs > 0) || !(activeFraction > 0) || !Number.isFinite(ms)) return 1;
  const into = ((ms % periodMs) + periodMs) % periodMs;
  return clamp(into / (periodMs * activeFraction), 0, 1);
}

export interface MaxVolumeAt29 {
  readonly phase: MaxVolumePhase29;
  /** Progress through in, out or takeover (0..1); in hold, the loop's progress when loopMs is absent. */
  readonly p: number;
  /** Hold: ms since landing, so each volume seeks its own loop period. */
  readonly loopMs?: number;
  /**
   * The whole layer's opacity (the clock's alpha), multiplied into each volume's. Default 1. The templates' layer
   * leaves it at 1: its scene root's CSS opacity already fades the canvas (templateVolumeFrame29).
   */
  readonly alpha?: number;
  /** Reduced motion: the landed frame (gone for out), no loop, takeover a cut. */
  readonly reduced?: boolean;
  /**
   * Takeover: the outgoing volumes, whose anchors the incoming ones remap from, in this frame's units (an item's
   * previous volumes are moved into its band's space first: ltGpuShift29). Paired by index (i mod n); with `morph`
   * keys, by the same id first.
   */
  readonly previous?: readonly TemplateVolume29[];
  /** in, out, takeover: ms into the phase, for a point field's trail and particles. Default p x lengthMs. */
  readonly ms?: number;
  /** in, out, takeover: the phase's length in ms. Without it a point field's trail sits on its points. */
  readonly lengthMs?: number;
}

/**
 * The key list one volume seeks at this moment and where (null: gone, a Reduced out). Reduced is the landed assembly;
 * in hold only an active part loops, and every other volume holds its loop's first (resting) key.
 */
export function volumeKeysAt29(
  volume: TemplateVolume29,
  at: MaxVolumeAt29,
): { readonly keys: readonly VolumeKeyframe29[]; readonly p: number } | null {
  if (at.reduced) return at.phase === 'out' ? null : { keys: volume.assembly, p: 1 };
  if (at.phase === 'in') return { keys: volume.assembly, p: at.p };
  if (at.phase === 'out') return { keys: volume.exit, p: at.p };
  if (at.phase === 'takeover') return { keys: volume.takeover.keyframes, p: at.p };
  const loop = volume.liveLoop;
  if (!loop.activePartOnly) return { keys: loop.keyframes, p: 0 };
  return {
    keys: loop.keyframes,
    p: at.loopMs === undefined ? at.p : volumeLoopProgress29(volume, at.loopMs),
  };
}

/**
 * The authored keyframe pose of one volume at this moment (before the kernel's unit conversion). Each channel is read
 * on its own keys (the GPU contract's reading: ltGpuChannel29), at rest where no key gives it; on the templates, whose
 * key lists never mix channel sets, this is sampleVolumeKeys29 exactly.
 */
export function volumePose29(volume: TemplateVolume29, at: MaxVolumeAt29): VolumePose29 {
  const seek = volumeKeysAt29(volume, at);
  if (!seek || seek.keys.length === 0 || !Number.isFinite(seek.p)) return { ...REST, opacity: 0 };
  return Object.fromEntries(
    CHANNELS.map(
      (channel) => [channel, ltGpuChannel29(seek.keys, channel, seek.p) ?? REST[channel]] as const,
    ),
  ) as VolumePose29;
}

/**
 * The kernel frame for every volume of the spec (built by maxVolumeSpec29 from the same volumes) at this moment. The
 * camera is fixed; turns are the authored degrees in radians; z is authored units in the kernel's world units.
 */
export function maxVolumeFrame29(
  spec: MaxOrnamentSpec,
  volumes: readonly TemplateVolume29[],
  at: MaxVolumeAt29,
): OrnamentFrame {
  const unit = ornamentUnit(spec.bounds) * MAX_VOLUME_PX_PER_UNIT_29;
  // The contract's depth bound in world units (never under the kernel's old 2), all of which the camera draws.
  const deepest = Math.max(2, LT_GPU_DEPTH_MAX_29 * unit);
  const alpha = clamp(at.alpha ?? 1, 0, 1);
  const turn = (degrees: number) => clamp((degrees * Math.PI) / 180, -Math.PI, Math.PI);
  const previous =
    at.phase === 'takeover' && !at.reduced && (at.previous?.length ?? 0) > 0 ? at.previous : undefined;
  const p = clamp(at.p, 0, 1);
  const nodes = volumes.map((volume, i): OrnamentPose => {
    const pose = volumePose29(volume, at);
    // With `morph` keys the takeover blends by them, from the outgoing volume of the same id; else the template's.
    const morph = previous ? ltGpuChannel29(volume.takeover.keyframes, 'morph', p) : undefined;
    const pair = previous
      ? ((morph === undefined ? undefined : previous.find((other) => other.id === volume.id)) ??
        previous[i % previous.length])
      : undefined;
    const stay = pair ? 1 - (morph === undefined ? ltEase29(p) : clamp(morph, 0, 1)) : 0;
    // A point field with morph keys carries the remap in each bead, at that bead's own moment (max-volume-points.ts):
    // its node stays on its own anchor.
    const beadsMove = volume.geometry === 'point-field' && morph !== undefined;
    const from = stay > 0 && !beadsMove ? pair : undefined;
    // Continuous anchor remap: each incoming volume starts at the previous volume's anchor and travels to its own.
    const dx = from ? (from.position[0] - volume.position[0]) * unit * stay : 0;
    const dy = from ? (from.position[1] - volume.position[1]) * unit * stay : 0;
    const beads =
      volume.geometry === 'point-field'
        ? {
            beads: volumeBeads29(volume, {
              phase: at.phase,
              ms:
                at.phase === 'hold'
                  ? (at.loopMs ?? p * volume.liveLoop.periodMs)
                  : (at.ms ?? p * (at.lengthMs ?? 0)),
              lengthMs: at.lengthMs ?? 0,
              ...(at.reduced ? { reduced: true } : {}),
              ...(pair && morph !== undefined ? { previous: pair } : {}),
            }).map(
              ([x, y, z, size, opacity]) => [x * unit, y * unit, z * unit, size * unit, opacity] as const,
            ),
          }
        : {};
    return {
      id: volume.id,
      x: clamp(dx, -1, 1),
      y: clamp(dy, -1, 1),
      z: clamp(pose.z * unit, -deepest, deepest),
      rx: turn(pose.rotateX),
      ry: turn(pose.rotateY),
      rz: turn(pose.rotateZ),
      scale: 1,
      sx: clamp(pose.scaleX, 0, 2),
      sy: clamp(pose.scaleY, 0, 2),
      sz: clamp(pose.scaleZ, 0, 2),
      opacity: clamp(pose.opacity * alpha, 0, 1),
      ...beads,
      ...(isLiveVolume29(volume) || volume.geometry === 'point-field'
        ? liveChannels29(volume, at, unit, morph === undefined ? undefined : pair, morph)
        : {}),
    };
  });
  return { nodes, camera: [0, 0, 4], light: [...MAX_VOLUME_LIGHT_29] };
}

/**
 * A live volume's channels now, in the kernel's measures: each read on its own keys (at rest where none gives it),
 * turns in radians, the fold's depth in world units; with a takeover's morph, its path blended from the paired
 * previous volume's (when both have as many points), in world units about its anchor.
 */
function liveChannels29(
  volume: TemplateVolume29,
  at: MaxVolumeAt29,
  unit: number,
  pair: TemplateVolume29 | undefined,
  morph: number | undefined,
): Partial<OrnamentPose> {
  const seek = volumeKeysAt29(volume, at);
  if (!seek) return {};
  const read = (name: (typeof LIVE_CHANNELS)[number]) =>
    ltGpuChannel29(seek.keys, name, seek.p) ?? LT_GPU_REST_29[name];
  const share = (name: (typeof LIVE_CHANNELS)[number]) => clamp(read(name), 0, 1);
  const out: Partial<OrnamentPose> = { skewX: read('skewX'), skewY: read('skewY') };
  if (volume.geometry !== 'swept-profile') return out;
  Object.assign(out, {
    sweep: share('sweep'),
    twist: (read('twist') * Math.PI) / 180,
    twistAt: read('twistAt'),
    twistWidth: read('twistWidth'),
    fold: read('fold') * unit,
    foldPhase: read('foldPhase'),
    foldFlatten: share('foldFlatten'),
    foldStack: share('foldStack'),
    gapAt: read('gapAt'),
    gapLength: share('gapLength'),
    lightOpacity: share('lightOpacity'),
    lightAt: read('lightAt'),
    lightWidth: read('lightWidth'),
  });
  if (pair && morph !== undefined && pair.path.length === volume.path.length) {
    const u = clamp(morph, 0, 1);
    out.path = volume.path.map((point, i) => {
      const from = pair.path[i] ?? point;
      return [0, 1, 2].map(
        (axis) => ((from[axis] ?? 0) + ((point[axis] ?? 0) - (from[axis] ?? 0)) * u) * unit,
      ) as [number, number, number];
    });
  }
  return out;
}

export type MaxVolumeReason29 =
  | 'drawn'
  | 'not-max'
  | 'no-volumes'
  | 'contract'
  | 'operator'
  | 'hidden'
  | 'no-gpu'
  | 'reduced'
  | 'calm'
  | 'failed';
export interface MaxVolumeRoute29 {
  readonly mode: 'max' | 'pro';
  readonly reason: MaxVolumeReason29;
}

/** The parts of a template's GPU contract the kernel and this layer rely on (anything else: the Pro version). */
export function maxVolumeContractHolds29(gpu: TemplateGpu29): boolean {
  // Read from the data itself: its declared type is not a check.
  const data = gpu as unknown as Readonly<Record<string, unknown>>;
  const is = (key: keyof TemplateGpu29, expected: unknown) => data[key] === expected;
  const count = (key: keyof TemplateGpu29) => (typeof data[key] === 'number' ? data[key] : Number.NaN);
  const textures = data['textures'];
  return (
    is('library', 'three') &&
    is('fallback', 'automatic-pro-version') &&
    is('fallbackTier', 'pro') &&
    is('fallbackChangesWords', false) &&
    is('textInGpu', false) &&
    is('drawBehindAllReadingGrounds', true) &&
    is('wordsProtectedByOpaque2DFloors', true) &&
    is('sharedRendererOnly', true) &&
    is('activeOperatorPreviewsMax', 1) &&
    is('disposeOnClose', true) &&
    is('bakedSymbols', false) &&
    Array.isArray(textures) &&
    textures.length === 0 &&
    count('lightsMax') >= MAX_VOLUME_KERNEL_LIGHTS_29 &&
    Number.isInteger(count('fixedSeed')) &&
    count('fixedSeed') >= 0 &&
    count('triangleBudget') > 0
  );
}

/**
 * Whether the GPU volumes draw, or the automatic Pro version (what renders without them). The words are the same
 * either way (fallbackChangesWords false). Calm: a template's Calm policy is whole fades (250/180 ms), "one subtle
 * paint-only opacity pass" and a "simultaneous whole crossfade", none of which moves a volume, so Calm is Pro.
 */
export function maxVolumeRoute29(input: {
  readonly gpu: TemplateGpu29 | null | undefined;
  readonly tier: LowerThirdTier;
  readonly movement: Movement;
  readonly reduced: boolean;
  /** The output can draw with a graphics chip (data-chip yes). */
  readonly chip: boolean;
  readonly scope: 'output' | 'preview' | 'operator';
  readonly visible: boolean;
  /** The kernel failed (construction, shader, lost context) for this drawing. */
  readonly failed: boolean;
}): MaxVolumeRoute29 {
  const pro = (reason: MaxVolumeReason29): MaxVolumeRoute29 => ({ mode: 'pro', reason });
  if (input.tier !== 'max') return pro('not-max');
  if (!input.gpu || input.gpu.sceneGraph.length === 0) return pro('no-volumes');
  if (!maxVolumeContractHolds29(input.gpu)) return pro('contract');
  if (input.scope === 'operator') return pro('operator');
  if (!input.visible) return pro('hidden');
  if (!input.chip) return pro('no-gpu');
  if (input.reduced) return pro('reduced');
  if (input.movement !== 'bold') return pro('calm');
  if (input.failed) return pro('failed');
  return { mode: 'max', reason: 'drawn' };
}
