import type { LowerThirdTemplate } from './lower-third-templates';
import type { LowerThirdInput, LowerThirdLook } from './lower-thirds';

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

export interface VolumeKeyframe29 {
  readonly p: number;
  readonly z: number;
  readonly rotateY?: number;
  readonly rotateX?: number;
  readonly rotateZ?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly scaleZ?: number;
  readonly opacity: number;
}
export interface TemplateVolume29 {
  readonly id: string;
  readonly sourceNode: string;
  readonly geometry: 'swept-profile' | 'chamfered-solid';
  readonly profile: string;
  readonly position: Point3D29;
  readonly path: readonly Point3D29[];
  readonly depth: number;
  readonly segmentsMax: number;
  readonly material: {
    readonly roughness: number;
    readonly metalness: number;
    readonly colourRole: 'accent';
  };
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
