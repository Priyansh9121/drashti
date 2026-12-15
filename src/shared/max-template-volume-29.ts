/**
 * The Max "final boss" layer of an alpha.29 lower third: its authored TemplateVolume29 scene graph, adapted to the ONE
 * real-3D kernel (max-ornament.ts, drawn by render/max-ornament-three.ts). Pure: no DOM, clock, GPU or randomness.
 *
 * - The adapter only translates units: a volume's position and XYZ path (100 source px per unit, origin at the centre of
 *   the authored frame, y up) become the kernel's source px (y down); its depth becomes the profile's section; its
 *   segmentsMax, roughness, metalness and accent colour role pass through. The camera is the data's fixed
 *   orthographic one, so the volumes stay in register with the 2D layout. No second engine.
 * - The per-frame pose is a seek of the authored keyframes (p -> value, ltEase29 inside each segment): assembly for
 *   in, exit for out (never reversed assembly), the takeover remap from the previous volume anchors, and the live loop.
 * - Words are never an input. The fallback decision says when the automatic Pro version (the vector plane) shows.
 */
import type { LowerThirdTier } from './lower-third-choreographies';
import type { Movement } from './looks';
import { ltEase29 } from './lt-motion-29/contract';
import { ltGpuChannel29, ltGpuProblems29 } from './lt-motion-29/gpu';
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
import type { TemplateGpu29, TemplateVolume29, VolumeKeyframe29 } from './lower-third-template-types-29';
import { volumeBeads29 } from './max-volume-points-29';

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
  readonly seed: number;
  readonly triangleBudget?: number;
}

const finite = (...values: number[]) => values.every(Number.isFinite);

/**
 * The contract's blocks and channels the kernel does not draw yet. A volume that uses one would draw something else,
 * so the spec is null and the item shows its Pro flat twin. (A morph moves a solid's anchor and a point field's points;
 * a swept profile's path is not drawn yet.)
 */
const NOT_YET: readonly string[] = [
  'thickness',
  'contour',
  'light',
  'fold',
  'view',
  'sweep',
  'skewX',
  'skewY',
  'twist',
  'twistAt',
  'twistWidth',
  'foldPhase',
  'foldFlatten',
  'foldStack',
  'gapAt',
  'gapLength',
  'lightOpacity',
  'lightAt',
  'lightWidth',
];
const notYetDrawn = (volume: TemplateVolume29) => {
  const used = (record: object) =>
    NOT_YET.some((name) => (record as Readonly<Record<string, unknown>>)[name] !== undefined) ||
    (volume.geometry === 'swept-profile' && 'morph' in record);
  return (
    used(volume) ||
    [volume.assembly, volume.exit, volume.takeover.keyframes, volume.liveLoop.keyframes].some((keys) =>
      keys.some(used),
    )
  );
};
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * TemplateVolume29[] -> the kernel's own spec, validated by the GPU contract (ltGpuProblems29) and the kernel; null
 * when either would refuse it. A point field becomes the kernel's 'points' node: its profile the bead, its depth the
 * bead's diameter, its path the box its beads stay in and its segmentsMax the most beads.
 */
export function maxVolumeSpec29(
  id: string,
  volumes: readonly TemplateVolume29[],
  { reference, accent, colours, seed, triangleBudget }: MaxVolumeSpecOptions29,
): MaxOrnamentSpec | null {
  if (volumes.length === 0 || !finite(reference.width, reference.height)) return null;
  if (ltGpuProblems29(volumes).length > 0 || volumes.some(notYetDrawn)) return null;
  const k = MAX_VOLUME_PX_PER_UNIT_29;
  const [cx, cy] = [reference.width / 2, reference.height / 2];
  const role = (name: TemplateVolume29['material']['colourRole']) =>
    name === 'accent' ? accent : colours?.[name];
  const nodes: OrnamentNode[] = [];
  for (const volume of volumes) {
    const [x, y] = volume.position;
    const fill = role(volume.material.colourRole);
    if (fill === undefined) return null;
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
      });
      continue;
    }
    const profile = ORNAMENT_VOLUME_PROFILES.find((name) => name === volume.profile);
    if (!profile) return null;
    nodes.push({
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
  /** The whole layer's opacity (the clock's alpha). Default 1. */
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

/** The authored keyframe pose of one volume at this moment (before the kernel's unit conversion). */
export function volumePose29(volume: TemplateVolume29, at: MaxVolumeAt29): VolumePose29 {
  const landed = volume.assembly[volume.assembly.length - 1];
  if (at.reduced) {
    if (at.phase === 'out') return { ...REST, opacity: 0 };
    return sampleVolumeKeys29(landed ? [landed] : [], 1);
  }
  if (at.phase === 'in') return sampleVolumeKeys29(volume.assembly, at.p);
  if (at.phase === 'out') return sampleVolumeKeys29(volume.exit, at.p);
  if (at.phase === 'takeover') return sampleVolumeKeys29(volume.takeover.keyframes, at.p);
  const loop = volume.liveLoop;
  // Only an active part loops; every other volume holds its loop's first (resting) key.
  if (!loop.activePartOnly) return sampleVolumeKeys29(loop.keyframes, 0);
  return sampleVolumeKeys29(
    loop.keyframes,
    at.loopMs === undefined ? at.p : volumeLoopProgress29(volume, at.loopMs),
  );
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
    const from = stay > 0 ? pair : undefined;
    // Continuous anchor remap: each incoming volume starts at the previous volume's anchor and travels to its own.
    const dx = from ? (from.position[0] - volume.position[0]) * unit * stay : 0;
    const dy = from ? (from.position[1] - volume.position[1]) * unit * stay : 0;
    const beads =
      volume.geometry === 'point-field'
        ? {
            beads: volumeBeads29(volume, {
              phase: at.phase,
              ms: at.phase === 'hold' ? (at.loopMs ?? 0) : (at.ms ?? p * (at.lengthMs ?? 0)),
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
      z: clamp(pose.z * unit, -2, 2),
      rx: turn(pose.rotateX),
      ry: turn(pose.rotateY),
      rz: turn(pose.rotateZ),
      scale: 1,
      sx: clamp(pose.scaleX, 0, 2),
      sy: clamp(pose.scaleY, 0, 2),
      sz: clamp(pose.scaleZ, 0, 2),
      opacity: clamp(pose.opacity * alpha, 0, 1),
      ...beads,
    };
  });
  return { nodes, camera: [0, 0, 4], light: [...MAX_VOLUME_LIGHT_29] };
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
