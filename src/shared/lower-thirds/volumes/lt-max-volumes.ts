/**
 * The Max reviewed-48 items' GPU volumes on a measured band (shared/lt-motion-29: gold-sparks, particles-gl, ribbon-gl,
 * ribbon-wave, beam-gl, gold-thread), in the ONE convention maxk's adapter reads (max-template-volume.ts): 100
 * authored 1080p px a unit, origin at the band's centre, y up, path relative to the anchor, scale about the anchor.
 * Pure: no DOM, clock, GPU or randomness.
 *
 * An item that builds its volumes per band (gpuFor, in the GPU contract's one unit space, lower-thirds/motion/light/gpu.ts) is
 * drawn from gpuFor(box) as it is: kernel-ready, every channel its own. Only an item without one falls back to its
 * static `gpu`, placed here; each builder wrote that in its own space, so it is never drawn as it is:
 * - maxc (beam-gl, gold-thread) and sc-maxg3's D5-B (gold-sparks, particles-gl) export a builder per band (gpuFor),
 *   already in this convention;
 * - an item authored on a reference band (maxa's D5-A, none now) is scaled to the band per axis, a sweep (drawProgress
 *   as scaleX) anchored at path[0];
 * - maxb (ribbon-gl, ribbon-wave) wrote MAXB_GPU_SPACE_29 (x band widths, y band heights, z authored px / 1080).
 * Then every keyframe list is read per channel (a channel absent at a key is not keyed there, as maxc writes them;
 * maxk's sampler would read it as rest) and each profile is named in the kernel's own words.
 */
import type { LowerThirdTier } from '../designs/lower-third-choreographies';
import type { TemplateVolume29, VolumeKeyframe29 } from '../templates/lower-third-template-types';
import type { Movement } from '../../controls/looks';
import { beamGlGpu29 } from '../motion/light/beam-gl';
import { ltSample29, type LtBox29, type LtMotion29, type LtNode29 } from '../motion/kit/contract';
import { goldSparksGpuFor29 } from '../motion/light/gold-sparks';
import { goldThreadGpu29 } from '../motion/light/gold-thread';
import { ltGpuShift29, ltGpuSpace29 } from '../motion/light/gpu';
import { particlesGlGpuFor29 } from '../motion/light/particles-gl';
import { ORNAMENT_VOLUME_PROFILES, type OrnamentVolumeProfile } from './max-ornament';

/** Authored 1080p px in one volume unit (the template convention, MAX_VOLUME_PX_PER_UNIT_29). */
const PX_PER_UNIT = 100;
/** MAXB_GPU_SPACE_29's z (and depth): authored 1080p px / 1080. */
const MAXB_Z_PX = 1080;

type Point3 = readonly [number, number, number];

/** How an item's static `gpu` is placed on a band. */
type Space29 =
  /** Built per band by the item itself, in the template convention. */
  | { readonly kind: 'built'; readonly build: (box: LtBox29) => readonly TemplateVolume29[] }
  /** Authored on a reference band (scene px, 100 a unit, centred, y up); `sweep`: scaleX grows from path[0]. */
  | { readonly kind: 'reference'; readonly width: number; readonly height: number; readonly sweep: boolean }
  /** MAXB_GPU_SPACE_29. */
  | { readonly kind: 'band-normalised' };

/** Each Max item's space, from its builder's report. Any other item with `gpu` is read as built on the band. */
export const LT_MAX_VOLUME_SPACES_29: Readonly<Record<string, Space29>> = {
  'beam-gl': { kind: 'built', build: beamGlGpu29 },
  'gold-thread': { kind: 'built', build: goldThreadGpu29 },
  'gold-sparks': { kind: 'built', build: goldSparksGpuFor29 },
  'particles-gl': { kind: 'built', build: particlesGlGpuFor29 },
  'ribbon-gl': { kind: 'band-normalised' },
  'ribbon-wave': { kind: 'band-normalised' },
};

/**
 * A builder's own profile words, in the kernel's (max-ornament.ts ORNAMENT_VOLUME_PROFILES), which refuses any other.
 * Not in the data (owner look): beam-gl's sheared cross-section is a flat band facing the viewer, gold-thread's
 * shallow rail a rounded rail, and its back plane a flat solid (a solid's profile only opens a channel).
 */
export const LT_MAX_PROFILES_29: Readonly<Record<string, OrnamentVolumeProfile>> = {
  'sheared-cross-section': 'flat-ribbon',
  'shallow-rail': 'rounded-rail',
  'background-depth plane': 'flat-ribbon',
};

export function ltKernelProfile29(profile: string): string {
  const own = ORNAMENT_VOLUME_PROFILES.find((name) => name === profile);
  if (own) return own;
  return LT_MAX_PROFILES_29[(profile.split(':')[0] ?? '').trim()] ?? profile;
}

const CHANNELS = ['z', 'rotateX', 'rotateY', 'rotateZ', 'scaleX', 'scaleY', 'scaleZ', 'opacity'] as const;
type Channel = (typeof CHANNELS)[number];

/**
 * One phase's keys with every channel keyed at every key: a channel's value at a key is ltSample29 of its OWN keys (its
 * authored value at its own keys, held outside them, eased between them). A channel keyed nowhere stays absent (rest).
 * A list keyed in full is returned with the same values.
 */
export function ltVolumeKeysPerChannel29(keys: readonly VolumeKeyframe29[]): VolumeKeyframe29[] {
  const times = [...new Set(keys.map((key) => key.p))].sort((a, b) => a - b);
  const own = (channel: Channel) =>
    keys.flatMap((key) => {
      const value = key[channel];
      return typeof value === 'number' ? [{ atMs: key.p, value }] : [];
    });
  const tracks = CHANNELS.map((channel) => [channel, own(channel)] as const).filter(
    ([, track]) => track.length > 0,
  );
  return times.map((p) => {
    const key: Record<string, number> = { p, z: 0, opacity: 1 };
    for (const [channel, track] of tracks) key[channel] = ltSample29(track, p);
    return key as unknown as VolumeKeyframe29;
  });
}

const scalePoint = ([x, y, z]: Point3, sx: number, sy: number, sz: number): Point3 => [
  x * sx,
  y * sy,
  z * sz,
];

function placed(
  volume: TemplateVolume29,
  sx: number,
  sy: number,
  sz: number,
  depth: number,
  keyZ: number,
  sweep: boolean,
): TemplateVolume29 {
  let position = scalePoint(volume.position, sx, sy, sz);
  let path = volume.path.map((point) => scalePoint(point, sx, sy, sz));
  // A sweep (drawProgress as scaleX) grows from where the path starts: the anchor moves there, the path follows it.
  const start = path[0];
  if (sweep && start) {
    position = [position[0] + start[0], position[1] + start[1], position[2] + start[2]];
    path = path.map(([x, y, z]) => [x - start[0], y - start[1], z - start[2]] as const);
  }
  const keys = (list: readonly VolumeKeyframe29[]) =>
    // A key without z rests at 0 (the GPU contract's rest), which scales to 0.
    keyZ === 1 ? list : list.map((key) => ({ ...key, z: (key.z ?? 0) * keyZ }));
  return {
    ...volume,
    position,
    path,
    depth: volume.depth * depth,
    assembly: keys(volume.assembly),
    exit: keys(volume.exit),
    takeover: { ...volume.takeover, keyframes: keys(volume.takeover.keyframes) },
    liveLoop: { ...volume.liveLoop, keyframes: keys(volume.liveLoop.keyframes) },
  };
}

/** The most points the kernel keeps in a volume's path (readMaxOrnament refuses more). */
export const LT_KERNEL_PATH_MAX_29 = 64;
/** A point this close (in volume units, 0.01 authored px) to the line through its neighbours adds nothing. */
const COLLINEAR = 1e-4;

/**
 * A path the kernel will take: past its point limit, the points that sit on the straight line between their kept
 * neighbours are dropped (ribbon-wave's sheet outline has a point at every panel, half of them midway along a fold's
 * straight run). The shape is the same: the kernel's slab is the outline's corners, lifted to the path's z near each.
 * Unchanged when it already fits; still over the limit (no straight runs) is the caller's to refuse.
 */
export function ltKernelPath29(path: readonly Point3[]): readonly Point3[] {
  if (path.length <= LT_KERNEL_PATH_MAX_29) return path;
  const first = path[0];
  if (!first) return path;
  const kept: Point3[] = [first];
  for (let i = 1; i + 1 < path.length; i++) {
    const a = kept[kept.length - 1] ?? first;
    const b = path[i];
    const c = path[i + 1];
    if (!b || !c) continue;
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const length = ac[0] ** 2 + ac[1] ** 2 + ac[2] ** 2;
    const t = length > 0 ? (ab[0] * ac[0] + ab[1] * ac[1] + ab[2] * ac[2]) / length : -1;
    const off = Math.hypot(ab[0] - t * ac[0], ab[1] - t * ac[1], ab[2] - t * ac[2]);
    if (!(t > 0 && t < 1 && off <= COLLINEAR)) kept.push(b);
  }
  const last = path[path.length - 1];
  if (last) kept.push(last);
  return kept;
}

/** The kernel reads every channel at every key, only its own profile words, and at most 64 path points. */
function kernelReady(volume: TemplateVolume29): TemplateVolume29 {
  return {
    ...volume,
    profile: ltKernelProfile29(volume.profile),
    path: ltKernelPath29(volume.path),
    assembly: ltVolumeKeysPerChannel29(volume.assembly),
    exit: ltVolumeKeysPerChannel29(volume.exit),
    takeover: { ...volume.takeover, keyframes: ltVolumeKeysPerChannel29(volume.takeover.keyframes) },
    liveLoop: { ...volume.liveLoop, keyframes: ltVolumeKeysPerChannel29(volume.liveLoop.keyframes) },
  };
}

export interface LtBandVolumes29 {
  readonly volumes: readonly TemplateVolume29[];
  /** The band in authored 1080p px: the frame the volumes are placed in (maxk's `reference`). */
  readonly reference: { readonly width: number; readonly height: number };
}

/** Whether an item has GPU volumes: built per band (gpuFor), or static (gpu). */
export function ltHasVolumes29(motion: LtMotion29 | null | undefined): boolean {
  return (
    motion !== null && motion !== undefined && (motion.gpuFor !== undefined || (motion.gpu?.length ?? 0) > 0)
  );
}

/**
 * A Max item's volumes on this measured band, ready for maxk's adapter; null where it has none (or no band). An item's
 * own gpuFor(box) first, in the band's one unit space (ltGpuSpace29, the same frame as `reference`); else its static
 * `gpu`, placed on the band here (the fallback).
 */
export function ltBandVolumes29(motion: LtMotion29, box: LtBox29): LtBandVolumes29 | null {
  if (!(box.px > 0) || !(box.width > 0) || !(box.height > 0)) return null;
  if (motion.gpuFor) {
    const built = motion.gpuFor(box);
    if (built.length === 0) return null;
    const space = ltGpuSpace29(box);
    return { volumes: built, reference: { width: space.width, height: space.height } };
  }
  const gpu = motion.gpu;
  if (!gpu || gpu.length === 0) return null;
  const width = box.width / box.px;
  const height = box.height / box.px;
  const space = LT_MAX_VOLUME_SPACES_29[motion.id];
  let volumes: readonly TemplateVolume29[];
  if (!space) volumes = gpu;
  else if (space.kind === 'built') volumes = space.build(box);
  else if (space.kind === 'reference') {
    // The reference band's x and y stretch to this band's; depth is a part's height, so it follows y.
    const sx = width / space.width;
    const sy = height / space.height;
    volumes = gpu.map((volume) => placed(volume, sx, sy, 1, sy, 1, space.sweep));
  } else {
    const z = MAXB_Z_PX / PX_PER_UNIT;
    volumes = gpu.map((volume) => placed(volume, width / PX_PER_UNIT, height / PX_PER_UNIT, z, z, z, false));
  }
  return { volumes: volumes.map(kernelReady), reference: { width, height } };
}

/** A flat-twin node that draws a part's light (its id names it: p0-light, p0-light-2). */
const LIGHT_NODE = /(?:^|-)light(?:-|$)/u;

/**
 * Whether a volume stands in for this flat-twin node while the GPU draws: a node of a volume's own source part. Its
 * dots only where that part's volume is a point field (which draws them as beads), and its lights only where that
 * part's volume has a light block (which draws the light); otherwise they keep drawing over the volume.
 */
export function ltVolumeReplaces29(
  node: LtNode29,
  sources: ReadonlySet<string>,
  drawn: { readonly lit?: ReadonlySet<string>; readonly points?: ReadonlySet<string> } = {},
): boolean {
  if (!sources.has(node.part)) return false;
  if (node.kind === 'dot') return drawn.points?.has(node.part) === true;
  if (LIGHT_NODE.test(node.id)) return drawn.lit?.has(node.part) === true;
  return true;
}

/** The flat-twin node ids the volumes stand in for, in scene order. */
export function ltVolumeReplacedNodes29(
  nodes: readonly LtNode29[],
  volumes: readonly TemplateVolume29[],
): string[] {
  const sources = new Set(volumes.map((volume) => volume.sourceNode));
  const lit = new Set(
    volumes.filter((volume) => volume.light !== undefined).map((volume) => volume.sourceNode),
  );
  const points = new Set(
    volumes.filter((volume) => volume.geometry === 'point-field').map((volume) => volume.sourceNode),
  );
  return nodes.filter((node) => ltVolumeReplaces29(node, sources, { lit, points })).map((node) => node.id);
}

/**
 * A takeover's previous volumes for the kernel's remap: the outgoing item's own volumes on the outgoing band
 * (ctx.from, in the incoming band's px), moved into the incoming band's unit space (ltGpuShift29). Null where the
 * outgoing item has none.
 */
export function ltPreviousVolumes29(
  outgoing: LtMotion29,
  from: LtBox29,
  box: LtBox29,
): readonly TemplateVolume29[] | null {
  const band = ltBandVolumes29(outgoing, from);
  if (!band) return null;
  const [dx, dy] = ltGpuShift29(ltGpuSpace29(from), ltGpuSpace29(box));
  if (dx === 0 && dy === 0) return band.volumes;
  return band.volumes.map((volume) => ({
    ...volume,
    position: [volume.position[0] + dx, volume.position[1] + dy, volume.position[2]] as const,
  }));
}

/** A colour as the kernel takes it (#rrggbb, lower case), from #rgb or #rrggbb; undefined for anything else. */
export function ltKernelColour29(value: string | null | undefined): string | undefined {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/iu.exec(value?.trim() ?? '')?.[1]?.toLowerCase();
  if (!hex) return undefined;
  return hex.length === 3 ? `#${hex.replace(/./gu, (digit) => digit + digit)}` : `#${hex}`;
}

/** A look's colour roles in the kernel's words: its accent, text and reading ground (the band, without its alpha). */
export interface LtVolumeColours29 {
  readonly accent?: string;
  readonly text?: string;
  readonly ground?: string;
}
export function ltVolumeColours29(
  look: {
    readonly accent?: string | undefined;
    readonly text: string;
    readonly band: string;
  },
  accent: string,
): LtVolumeColours29 {
  const [own, text, ground] = [
    ltKernelColour29(look.accent ?? accent),
    ltKernelColour29(look.text),
    ltKernelColour29(look.band),
  ];
  return {
    ...(own === undefined ? {} : { accent: own }),
    ...(text === undefined ? {} : { text }),
    ...(ground === undefined ? {} : { ground }),
  };
}

/**
 * A takeover's outgoing look's inks (sc-ltv2's LtTakeoverShare29.fromInks, ltLookInks29: its ground with its alpha,
 * accent and text) in the kernel's words: the ground without its alpha, as a look's own (ltVolumeColours29). The
 * same outgoing colours the flat twin's fromGround, fromAccent and fromText fade from. Null: not known.
 */
export function ltFromInkColours29(
  inks: { readonly ground: string; readonly accent: string; readonly text: string } | null | undefined,
): LtVolumeColours29 | null {
  if (!inks) return null;
  // hexAlpha's "#rrggbbaa" (or a short band's "#rgbaa"): its colour, without how solid it is.
  const opaque = /^\s*#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?\s*$/iu.exec(inks.ground)?.[1];
  const [accent, text, ground] = [
    ltKernelColour29(inks.accent),
    ltKernelColour29(inks.text),
    ltKernelColour29(opaque === undefined ? undefined : `#${opaque}`),
  ];
  return {
    ...(accent === undefined ? {} : { accent }),
    ...(text === undefined ? {} : { text }),
    ...(ground === undefined ? {} : { ground }),
  };
}

/**
 * Whether an item replaces its reviewed item's own GPU shader (gl) and vector ornament (lottie) outright: a Max item
 * (it has volumes, drawn by the shared kernel, with its flat twin as the Pro version) drawing the reviewed item's own
 * id in, out and still. Its frames set gl { p: 0 } and lottie 0 throughout (a test pins it), so the old paths are
 * never built for it.
 */
export function ltReplacesReviewedOrnament29(
  motion: LtMotion29 | null | undefined,
  reviewedId: string | undefined,
): boolean {
  return (
    motion !== null &&
    motion !== undefined &&
    motion.id === reviewedId &&
    ltHasVolumes29(motion) &&
    (['in', 'out', 'still'] as const).every((phase) => motion.owns.includes(phase))
  );
}

/** color-mix(in srgb, from <share>, own): each sRGB channel from x share + own x (1 - share), as #rrggbb. */
export function ltMixColour29(from: string, own: string, share: number): string {
  const s = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  const mixed = [0, 1, 2].map((i) => Math.round(channel(from, i) * s + channel(own, i) * (1 - s)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

type Role29 = TemplateVolume29['material']['colourRole'];

/**
 * Where a volume's colours come from in a takeover that starts in the outgoing look: the flat-twin nodes of its own
 * part, whose outgoing-look share (the frame's fromInk) the twin fades, its surface following the part's nodes and its
 * light the part's light nodes (none: the light is the incoming item's own). A node a scene paints in an outgoing ink
 * (fromGround, fromAccent, fromText) is wholly the outgoing look's.
 */
export interface LtVolumeInkSource29 {
  readonly id: string;
  readonly role: Role29;
  readonly light?: Role29;
  readonly surface: readonly string[];
  readonly lights: readonly string[];
}
const OUTGOING_INK = /^from(?:Ground|Accent|Text)$/u;
export function ltVolumeInkSources29(
  nodes: readonly LtNode29[],
  volumes: readonly TemplateVolume29[],
): { readonly sources: readonly LtVolumeInkSource29[]; readonly outgoing: ReadonlySet<string> } {
  const sources = volumes.map((volume) => {
    const own = nodes.filter((node) => node.part === volume.sourceNode);
    return {
      id: volume.id,
      role: volume.material.colourRole,
      ...(volume.light ? { light: volume.light.colourRole } : {}),
      surface: own.filter((node) => !LIGHT_NODE.test(node.id)).map((node) => node.id),
      lights: own.filter((node) => LIGHT_NODE.test(node.id)).map((node) => node.id),
    };
  });
  const outgoing = new Set(
    nodes
      .filter((node) => OUTGOING_INK.test(node.fill ?? '') || OUTGOING_INK.test(node.stroke ?? ''))
      .map((node) => node.id),
  );
  return { sources, outgoing };
}

/**
 * Each volume's colours this takeover frame, where its part starts in the outgoing look: its role's outgoing colour
 * mixed into its own by the part's share (the largest of its nodes'), as the twin mixes them. A volume whose share is
 * 0, or whose role has no colour in either look, keeps its own (absent from the map).
 */
export function ltVolumeInks29(
  sources: readonly LtVolumeInkSource29[],
  share: (node: string) => number,
  own: LtVolumeColours29,
  from: LtVolumeColours29,
): Map<string, { fill?: string; glow?: string }> {
  const inks = new Map<string, { fill?: string; glow?: string }>();
  const most = (ids: readonly string[]) => ids.reduce((top, id) => Math.max(top, share(id)), 0);
  const mix = (role: Role29, s: number) => {
    const [a, b] = [from[role], own[role]];
    return s > 0 && a !== undefined && b !== undefined && a !== b ? ltMixColour29(a, b, s) : undefined;
  };
  for (const source of sources) {
    const fill = mix(source.role, most(source.surface));
    const glow = source.light ? mix(source.light, most(source.lights)) : undefined;
    if (fill === undefined && glow === undefined) continue;
    inks.set(source.id, {
      ...(fill === undefined ? {} : { fill }),
      ...(glow === undefined ? {} : { glow }),
    });
  }
  return inks;
}

export type LtVolumeReason29 =
  'drawn' | 'not-max' | 'no-volumes' | 'operator' | 'hidden' | 'no-gpu' | 'reduced' | 'calm' | 'failed';

/**
 * Whether a reviewed-48 Max item's volumes draw, or its Pro flat twin (the same words either way), in the order
 * maxVolumeRoute29 decides a template's: the tier, volumes, the operator window, hidden, no chip, reduced (or a held
 * preview), Calm, then a kernel failure for this drawing.
 */
export function ltVolumeRoute29(input: {
  readonly volumes: boolean;
  readonly tier: LowerThirdTier;
  readonly movement: Movement;
  readonly reduced: boolean;
  readonly chip: boolean;
  readonly scope: 'output' | 'preview' | 'operator';
  readonly visible: boolean;
  readonly failed: boolean;
}): { readonly mode: 'max' | 'pro'; readonly reason: LtVolumeReason29 } {
  const pro = (reason: LtVolumeReason29) => ({ mode: 'pro' as const, reason });
  if (input.tier !== 'max') return pro('not-max');
  if (!input.volumes) return pro('no-volumes');
  if (input.scope === 'operator') return pro('operator');
  if (!input.visible) return pro('hidden');
  if (!input.chip) return pro('no-gpu');
  if (input.reduced) return pro('reduced');
  if (input.movement !== 'bold') return pro('calm');
  if (input.failed) return pro('failed');
  return { mode: 'max', reason: 'drawn' };
}
