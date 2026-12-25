import type { LowerThirdTemplate } from './lower-third-templates';
import type { LowerThirdInput, LowerThirdLook } from '../lower-thirds';

/** Pending feature IDs occupy the existing saved fields; this type does not extend their allowlists. */
export interface TemplateInput29 extends Omit<LowerThirdInput, 'animation' | 'look'> {
  animation: string;
  look: Omit<LowerThirdLook, 'style'> & { style: string };
}

export interface TemplateCatalogueEntry29 extends Omit<LowerThirdTemplate, 'input'> {
  input: TemplateInput29;
}
export type TemplateCatalogueSource29 = Omit<TemplateCatalogueEntry29, 'tier'>;

export type Point2D29 = readonly [number, number];
export type Point3D29 = readonly [number, number, number];

interface ScenePaint29 {
  readonly id: string;
  readonly role: 'integrated-structural-paint' | 'opaque-reading-ground' | 'placeholder-words';
  readonly fill: string;
  readonly opacity: number;
  readonly ariaHidden?: boolean;
  readonly scoreRole?: string;
}

export interface SceneRect29 extends ScenePaint29 {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius?: number;
}

export interface ScenePath29 extends ScenePaint29 {
  readonly kind: 'polyline' | 'polygon';
  readonly points: readonly Point2D29[];
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

export interface SceneEllipse29 extends ScenePaint29 {
  readonly kind: 'ellipse';
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

/** A dynamic native word slot. No source word, image, glyph or logo asset is baked into a scene. */
export interface SceneWords29 extends ScenePaint29 {
  readonly kind: 'text';
  readonly slot: 0 | 1 | 2;
  readonly ground: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly font: string;
  readonly weight: number;
  readonly align: 'left' | 'centre' | 'right';
  readonly casing: 'as-typed';
  readonly clip: 'none';
  readonly holdTransform: 'none';
}

export type SceneNode29 = SceneRect29 | ScenePath29 | SceneEllipse29 | SceneWords29;
export interface TemplateScene29 {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly SceneNode29[];
}

/** Numeric paint channels only. None changes DOM layout or the position of a native word slot. */
export type PaintPose29 = Readonly<
  Partial<
    Record<
      | 'x'
      | 'y'
      | 'scaleX'
      | 'scaleY'
      | 'rotateZ'
      | 'opacity'
      | 'strokeProgress'
      | 'aperture'
      | 'lightProgress',
      number
    >
  >
>;
export interface PaintKeyframe29 {
  readonly p: number;
  readonly pose: PaintPose29;
}
export interface PaintTrack29 {
  readonly target: string;
  readonly operation: string;
  readonly easing: string;
  readonly keyframes: readonly PaintKeyframe29[];
  readonly from?: 'previous-reading-and-structure-anchors';
}

export interface WholeFade29 {
  readonly kind: 'whole-fade';
  readonly ms: number;
}
export interface TrackedPhase29 {
  readonly kind: 'custom-tracks';
  readonly ms: number;
  readonly idea: string;
  readonly tracks: readonly PaintTrack29[];
}
export interface LoopPlan29 {
  readonly periodMs: number;
  readonly activeFraction: number;
  readonly kind: string;
  readonly words: 'static';
  readonly idea: string;
  readonly tracks: readonly PaintTrack29[];
}
export interface TakeoverPlan29 {
  readonly kind: string;
  readonly ms: number;
  readonly idea: string;
  readonly tracks: readonly PaintTrack29[];
  readonly oldWordsFade: { readonly start: number; readonly end: number };
  readonly readingGrounds: string;
}
export interface TemplateMotion29 {
  readonly outputPolicy: string;
  readonly sourceId: null;
  readonly runtimeId: null;
  readonly runtimeBinding: string;
  readonly wordsReadableByMs: number;
  readonly maxWordTravelAt1080p: 0;
  readonly calm: {
    readonly inMs: 250;
    readonly outMs: 180;
    readonly loop: string | null;
    readonly takeover: string | null;
  };
  readonly reduced: { readonly loop: null; readonly takeover: 'cut' };
  readonly operatorReducedPreview: {
    readonly tracks: readonly never[];
    readonly factoryCalls: 0;
    readonly rafCalls: 0;
    readonly frame: 'landed';
  };
  readonly plan: {
    readonly in: WholeFade29 | TrackedPhase29;
    readonly out: WholeFade29 | TrackedPhase29;
    readonly loop: LoopPlan29 | null;
    readonly takeover: TakeoverPlan29 | null;
    readonly structuralSignature?: string;
  };
}

/*
 * Max GPU volumes: ONE unit space for every TemplateVolume29 (the 80 Max templates and the reviewed-48 Max items).
 * - 1 unit is 100 px of the volume's reference frame. A template's frame is its authored scene (1280 x 720). An
 *   LtMotion29 item's frame is its measured band in authored 1080p px (box.width / box.px by box.height / box.px), so
 *   1 unit = 100 * box.px band px: `ltGpuSpace29(box)` (lower-thirds/motion/light/gpu.ts) gives that space for a band, and an
 *   item builds its volumes per band with `LtMotion29.gpuFor(box)`.
 * - The origin is the frame's centre. +x is right, +y up, +z toward the viewer.
 * - `position` is the volume's anchor. Its path, point states, trail offsets and emitter spread are relative to it;
 *   its turns, scales and skews act about it. An item's anchor z is its resting depth (the keys' z adds to it); the
 *   80 templates' anchor z is not drawn (their reviewed layer never drew it, and keeps that look).
 * - Places along a path (sweep, twist, fold) are fractions of the path's arc length from path[0]. Gap and light
 *   places are in the volume's contour (`contour`; by default the path itself, 0..1).
 * - Limits the kernel can draw (gpu.ts): a section, thickness or bead at least LT_GPU_SECTION_MIN_29 (0.005 units,
 *   0.5 px); a volume's z (anchor + keys + its own z + half its section + its fold) within +/-LT_GPU_DEPTH_MAX_29
 *   (8 units, 800 px), and nearer than a perspective's focal; `profile` one of the kernel's words (max-ornament.ts
 *   ORNAMENT_VOLUME_PROFILES). A rectangular rail is a 'flat-ribbon' with a `thickness`; a sheared section is one
 *   with skewX.
 *
 * Keys (every list: assembly, exit, takeover, liveLoop): p rises from 0 to 1 through the phase (the loop: through its
 * active part). Each channel is keyed only at the keyframes that give it: it holds before its first key and after
 * its last, is exactly its authored value at its own keys and eases (ltEase29) between them. A channel no keyframe
 * of the list gives is at rest: 0 for z, turns, skews, twist, twistWidth, fold, foldPhase, foldFlatten, foldStack,
 * gapLength and lightOpacity; 0.5 for twistAt, gapAt and lightAt; 1 for scales, opacity, sweep and lightWidth. An
 * unkeyed `points` leaves each point at rest; an unkeyed `morph` is the template takeover (see morph). The 80
 * templates key every channel they use at every key, so this reading and "absent at a key = rest" agree on them.
 */
export interface VolumeKeyframe29 {
  readonly p: number;
  /** Units toward the viewer, added to the anchor's z. Unkeyed: 0 (at the anchor). */
  readonly z?: number;
  /** Degrees about the anchor (the kernel clamps a turn to +/-180). */
  readonly rotateY?: number;
  readonly rotateX?: number;
  readonly rotateZ?: number;
  /** Factors about the anchor (the kernel clamps each to 0..2). */
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly scaleZ?: number;
  /** 0..1. Unkeyed: 1. */
  readonly opacity?: number;

  /** Swept profile: the drawn part of the path, [0, sweep] of its arc length from path[0], capped at its head. 0..1. */
  readonly sweep?: number;
  /** Shear about the anchor, in the volume's own units before its turns: x += skewX * y. (beam-gl's skewed axis.) */
  readonly skewX?: number;
  /** Shear about the anchor: y += skewY * x. */
  readonly skewY?: number;
  /**
   * Swept profile: a twist about the path's tangent, in degrees, at place s along the DRAWN part (0 at path[0], 1 at
   * the sweep head). twistWidth > 0: a travelling pulse, twist * bump((s - twistAt) / twistWidth), bump(v) =
   * (1 + cos(pi v)) / 2 for |v| < 1, else 0 (twistAt may lie outside 0..1, so a pulse can enter and leave). Otherwise
   * a helicoid, twist * s. For a path running +x, a positive angle turns the profile's +y edge toward -z.
   */
  readonly twist?: number;
  readonly twistAt?: number;
  readonly twistWidth?: number;
  /** Swept profile with `fold`: the corrugation's depth in units (see VolumeFold29). */
  readonly fold?: number;
  /** The corrugation's phase, in folds: it travels along the path as this changes. */
  readonly foldPhase?: number;
  /** 0 = every section folded, 1 = flat; sections flatten one after another from path[0]. */
  readonly foldFlatten?: number;
  /** 0 = open, 1 = fan-folded flat onto the first panel. */
  readonly foldStack?: number;
  /** Swept profile: a gap cut from the drawn part, centred at gapAt, gapLength long (contour units). 0..1. */
  readonly gapAt?: number;
  readonly gapLength?: number;
  /**
   * Swept profile with `light`: a lit slice centred at lightAt, lightWidth long (contour units; it may run past the
   * ends and is clipped to what is drawn), painted over the volume in light.colourRole at lightOpacity (0..1).
   * Absent lightAt and lightWidth: 0.5 and 1, the whole contour.
   */
  readonly lightOpacity?: number;
  readonly lightAt?: number;
  readonly lightWidth?: number;
  /** Point field: progress along each point's track for this phase (0 = its first state, 1 = its last). 0..1. */
  readonly points?: number;
  /**
   * Takeover keys only: 0 = the previous volume's anchor, path and point states, 1 = this volume's own; the kernel
   * blends them (anchors and points always; a swept profile's path when both have as many points). The previous volume is the
   * outgoing item's volume with the same id, else previous[i mod n], moved into this band's space. Absent on every
   * key: the template behaviour, the anchor alone travels on ltEase29(p).
   */
  readonly morph?: number;
}

/** One point of a point field: [x, y, z] relative to the anchor (units), its size (x the bead) and opacity (0..1). */
export type VolumePointState29 = readonly [x: number, y: number, z: number, size: number, opacity: number];

/** One point and its per-phase tracks (per-point position over time). */
export interface VolumePoint29 {
  /** Its landed place: every phase without a track of its own, and every phase whose keys do not give `points`. */
  readonly rest: VolumePointState29;
  /**
   * Per phase, its track: states equally spaced along the phase's `points` channel, straight lines between them (an
   * item samples its own curve finely enough). A track of one state holds it.
   */
  readonly assembly?: readonly VolumePointState29[];
  readonly exit?: readonly VolumePointState29[];
  readonly takeover?: readonly VolumePointState29[];
  readonly liveLoop?: readonly VolumePointState29[];
}

/** Trailing points behind every point of the field (gold-sparks' depth trail). */
export interface VolumeTrail29 {
  /**
   * Trail point i (0-based) is where its head was (i + 1) * lagMs earlier in the same phase (held at the phase's, or
   * the loop period's, start), moved by its offset; its size and opacity are the head's present ones times its own.
   */
  readonly lagMs: number;
  readonly points: readonly {
    readonly offset: Point3D29;
    readonly size: number;
    readonly opacity: number;
  }[];
}

/**
 * A fixed-seed emitter: every point of the field is a source. Pure: a particle's state is a seek of time. In in, out
 * and takeover only particles born since the phase began exist; in the live loop time wraps on the period, so
 * particles born before the wrap live on.
 */
export interface VolumeEmitter29 {
  readonly seed: number;
  /** Particles alive per source at most: one is born every lifeMs / count ms, at its source's place and state. */
  readonly count: number;
  readonly lifeMs: number;
  /** Over its life a particle drifts by its own seeded offset inside +/-spread (units). */
  readonly spread: Point3D29;
  /** Its size and opacity at the end of its life, as shares of its birth ones (linear over the life). */
  readonly end: readonly [size: number, opacity: number];
}

/**
 * A point field (geometry 'point-field'): instanced beads of the volume's `profile` ('rounded-rail' a round bead,
 * 'flat-ribbon' a flat disc facing the viewer), `depth` across at size 1, drawn with its material.
 */
export interface VolumePoints29 {
  readonly points: readonly VolumePoint29[];
  /** false: the points only lead their trail or feed their emitter, and are not drawn themselves. */
  readonly drawPoints: boolean;
  readonly trail?: VolumeTrail29;
  readonly emitter?: VolumeEmitter29;
}

/**
 * A swept profile folded as an inextensible chain of equal panels along its path (ribbon-wave's corrugated sheet).
 * Hinge j (0..panels) has depth d_j = fold * share(section(j)) * tri(j / panelsPerFold + foldPhase), where section(j)
 * = min(sections - 1, floor(j * sections / panels)), share(k) = 1 - clamp(sections * foldFlatten - k, 0, 1) and
 * tri(t) = 1 - |2 frac(t) - 1|. Panel j (length L = path length / panels) turns out of the plane by
 * asin(clamp((d_{j+1} - d_j) / L, -1, 1)), plus, for the fan, 0 (j even), +180 * foldStack degrees (j % 4 = 1) or
 * -180 * foldStack (j % 4 = 3). It runs L cos(turn) along the path and L sin(turn) toward the viewer; the chain
 * starts at path[0] at depth d_0.
 */
export interface VolumeFold29 {
  readonly panels: number;
  /** Panels from ridge to ridge: the corrugation's period. */
  readonly panelsPerFold: number;
  /** Transverse sections, flattening in order from path[0] (foldFlatten). */
  readonly sections: number;
}

/** How a volume's lit slice is painted (the light channels on its keys). */
export interface VolumeLight29 {
  readonly colourRole: 'text' | 'accent' | 'ground';
  /** hard: full lightOpacity across the slice; soft: a raised cosine falling to 0 at its ends. */
  readonly edge: 'hard' | 'soft';
  /**
   * Degrees about the path's tangent. Present: only faces turned toward the viewer are lit, by
   * max(0, cos(turn - facing)) / cos(facing), turn being the twist there (ribbon-gl's lit faces). Absent: unweighted.
   */
  readonly facing?: number;
}

/**
 * How depth reaches the screen. Absent: the fixed orthographic camera, where z shows only through light and
 * occlusion. Applied after every other transform to the volume's positions in the frame's units (not the anchor's);
 * z itself is unchanged for depth order and light.
 */
export type VolumeView29 =
  /** One-point perspective: (x, y, z) draws at vanish + ((x, y) - vanish) * focal / (focal - z). focal > 0, units. */
  | { readonly kind: 'perspective'; readonly focal: number; readonly vanish: Point2D29 }
  /** Oblique: (x, y, z) draws at (x, y) + perZ * z (ribbon-wave's fold depth seen as height). */
  | { readonly kind: 'oblique'; readonly perZ: Point2D29 };

export interface TemplateVolume29 {
  readonly id: string;
  readonly sourceNode: string;
  /**
   * 'point-field': `points` is drawn instead of a profile; `profile` is the bead, `depth` its diameter at size 1,
   * `path` two opposite corners of the box (relative to the anchor) that every point, trail point and particle stays
   * inside, and `segmentsMax` the most beads it draws at once (points, trail points and live particles).
   */
  readonly geometry: 'swept-profile' | 'chamfered-solid' | 'point-field';
  readonly profile: string;
  readonly position: Point3D29;
  readonly path: readonly Point3D29[];
  /** Units: a swept profile's width across its path, a solid's thickness, a bead's diameter. */
  readonly depth: number;
  readonly segmentsMax: number;
  readonly material: {
    readonly roughness: number;
    readonly metalness: number;
    /** The look's colour the volume takes. The 80 templates are all accent. */
    readonly colourRole: 'accent' | 'text' | 'ground';
  };
  /** Swept profile: units toward the viewer (a ribbon's thickness, a channel's depth). Absent: the kernel's share. */
  readonly thickness?: number;
  /**
   * The stretch of the item's shared contour this volume's path covers: path[0] sits at span[0] and its end at
   * span[1] (span[0] > span[1] runs it backwards). Gap and light places are in contour units, so several volumes
   * (gold-thread's rail arms) share one gap and one circulating light. closed: places wrap modulo 1, so a value past
   * 1 travels on across the seam. Absent: the path itself, [0, 1], open.
   */
  readonly contour?: { readonly span: readonly [number, number]; readonly closed: boolean };
  /** The lit slice's paint. Light channels draw only on a swept profile that has it. */
  readonly light?: VolumeLight29;
  /** The fold chain. Fold channels act only on a swept profile that has it. */
  readonly fold?: VolumeFold29;
  readonly view?: VolumeView29;
  /** geometry 'point-field' only (and then required). */
  readonly points?: VolumePoints29;
  readonly assembly: readonly VolumeKeyframe29[];
  readonly exit: readonly VolumeKeyframe29[];
  readonly takeover: {
    readonly kind: 'continuous-volume-anchor-remap';
    readonly mechanism: string;
    readonly from: 'previous-volume-anchors';
    readonly keyframes: readonly VolumeKeyframe29[];
  };
  readonly liveLoop: {
    readonly periodMs: number;
    readonly activeFraction: number;
    readonly activePartOnly: boolean;
    readonly wordsAffected: false;
    readonly keyframes: readonly VolumeKeyframe29[];
  };
}
export interface TemplateGpu29 {
  readonly library: 'three';
  readonly required: true;
  readonly fallback: 'automatic-pro-version';
  readonly fallbackTier: 'pro';
  readonly fallbackPlan: string;
  readonly fallbackChangesWords: false;
  readonly activeOperatorPreviewsMax: 1;
  readonly textInGpu: false;
  readonly disposeOnClose: true;
  readonly fixedSeed: number;
  readonly construction: string;
  readonly wordsProtectedByOpaque2DFloors: true;
  readonly drawBehindAllReadingGrounds: true;
  readonly textures: readonly never[];
  readonly bakedSymbols: false;
  readonly triangleBudget: 18000;
  readonly lightsMax: 2;
  readonly sharedRendererOnly: true;
  readonly camera: string;
  readonly maxPerf: string;
  readonly phaseContract: string;
  readonly sceneGraph: readonly TemplateVolume29[];
}

/** Source DATA only. Tier always comes from resolveLowerThirdTier, never a parallel scene inventory. */
export interface TemplateSource29 {
  readonly id: string;
  readonly scene: TemplateScene29;
  readonly motion: TemplateMotion29;
  readonly gpu: TemplateGpu29 | null;
  readonly provenance: {
    readonly batch: 'LT-TEMPLATES-29.json' | 'LT-TEMPLATES-29-MORE.json';
    readonly proposalSha256: string;
  };
}
export interface TemplateDesign29 extends TemplateSource29 {
  readonly template: TemplateCatalogueEntry29;
}
