import { AuthoredLowerThird30 } from './fit/authored-lower-third';
export { authoredAhead30 } from './fit/authored-lower-third';
import { useFilms } from './films-load';
import {
  designForStyle30,
  fallbackNameChangeClock30,
} from '../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { NativeVectorOrnament29 } from './max/native-vector-ornament';
import { isTemplateStyle29 } from '../../../../shared/lower-thirds/templates/lower-third-template-registration';
import { TemplateLowerThird29, templateFrameAt29, templatePhase29 } from './template/template-lower-third';
import type { TemplateSceneFrame29 } from '../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import { vectorOrnament29 } from '../../../../shared/lower-thirds/templates/lower-third-vector-ornaments';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import type * as Films from './films/FilmLowerThird';
import { flushSync } from 'react-dom';
import type { LowerThirdLayer, LowerThirdTakeover } from '../../../../shared/engine/state';
import { drawnTakeover29, heldUnder29 } from './lower-third-takeover-chain';
import { outAnimationOf, unitCount } from './lower-third-units';
import type {
  AnimationFrame,
  LowerThirdAnimation,
} from '../../../../shared/lower-thirds/designs/lower-third-animations';
import {
  animationById,
  cutIntoUnits as cut,
  REST,
} from '../../../../shared/lower-thirds/designs/lower-third-animations';
import { flareCss } from '../../../../shared/lower-thirds/designs/lower-third-choreographies';
import { MAX_LIGHTS } from '../../../../shared/lower-thirds/designs/lower-third-max';
import { letGoWhenGone } from './max/gpu-release';
import { maxLightAllowed } from './max/max-light-allowed';
import { LIGHT_CLIPS, MAX_LIGHT_CLIPS, paintLight } from './max/max-light';
import {
  type Css,
  DEFAULT_ACCENT,
  type LowerThirdMotion,
  motionAt,
  motionIsFill,
  motionPieces,
  motionWordsInks,
  motionWordsShare,
  groundUnder,
  paintedLook29,
  type StyleDrawing,
  styleDrawing,
} from '../../../../shared/lower-thirds/templates/lower-third-styles';
import { type LowerThirdLook, showsOn } from '../../../../shared/lower-thirds/lower-thirds';
import { shownLines } from '../../../../shared/lower-thirds/lower-third-words';
import {
  type BandLayer29,
  lookFill29,
  stackedWordsShares29,
  type WordsOrnament29,
} from '../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { mediaUrl } from '../../../../shared/video-and-sound/media';
import { useMediaAttempt } from '../video/media-attempts';
import { PreviewPicture, usePreviewsOnly } from '../slide/previews';
import type { Size } from '../../../../shared/screens/scaling';
import type { Movement } from '../../../../shared/controls/looks';
import {
  lowerThirdLiveFrame,
  lowerThirdLiveLength,
  lowerThirdLiveTier,
  lowerThirdTakeoverFrame,
  lowerThirdTakeoverFromFaces,
  lowerThirdTakeoverLength,
  LIVE_ORNAMENT_PEAK,
  lowerThirdTakeoverGeometry,
  type LowerThirdLiveOptions,
} from '../../../../shared/lower-thirds/lifecycle/lower-third-live';
import {
  readReviewedPaintTargets,
  paintReviewedWords,
  reviewedRoleInk,
  type ReviewedPaintTargets,
} from './lower-third-29-paint';
import { createReviewedOrnamentHost, type ReviewedOrnamentHost } from './lower-third-ornament';
import { clockHeld, engineNow, onClockJump } from '../timer/clock';
import { onFontArrival } from '../letters/font-arrivals';
import { fontFamilyFor } from '../letters/fonts';
import { paintLowerThirdPose } from './lower-third-paint';
import { liftGlideOffset, liftGlideTransform, useBandGlide, useLiftGlide } from '../transition/lift-glide';
import { detectLang } from '../../../../shared/words/text-runs';
import { textLang } from '../letters/lang';
import './lower-third.css';
import { useReviewedEnvironment } from './lower-third-environment';
import { resolveLowerThirdTier } from '../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { lowerThirdLengthAnimation29 } from '../../../../shared/lower-thirds/templates/lower-third-template-length';
import { mergeReviewedNative29 } from '../../../../shared/lower-thirds/lower-third-frame';
// Registers every alpha.29 lower-third motion (the view's one import of the registry).
import { ltMotion29 } from '../../../../shared/lower-thirds/motion/kit';
import {
  ltOutContext29,
  type LtBox29,
  type LtInk29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtRect29,
} from '../../../../shared/lower-thirds/motion/kit/contract';
import {
  LtMotionOverlay29,
  createLtTakeoverShare29,
  ltBandOrigin29,
  ltFontArrivals29,
  ltFromInkStyle29,
  ltMotionAt29,
  ltOrnamentRuns29,
  ltTakeoverContext29,
  ltTakeoverFromWords29,
  forgetLtPaint29,
  ltDrawnAs29,
  ltOwnPaints29,
  measureLtBox29,
  paintLtFrame29,
  paintLtGroundCuts29,
  paintLtLogoHole29,
  paintLtNativeInks29,
  readLtMotionTargets29,
  sameLtBox29,
  type LtMotionTargets29,
  type LtTakeoverShare29,
  type LtWordsCap29,
} from './motion/lt-motion-overlay-29';
import { inkFrom29, inkReach29, paddedInk29, useWordsInk29, wordsInkMask29 } from './motion/words-ink';
import { ltPaintedPanel29 } from './motion/lt-painted-panel';
import { ltReplacesReviewedOrnament29 } from '../../../../shared/lower-thirds/volumes/lt-max-volumes';
import {
  LT_NO_PLATE_29,
  ltFromPlateCut29,
  ltGroundKept29,
  ltGroundOnce29,
  ltGroundOnceOn29,
  ltPlateLook29,
  type LtGroundOnce29,
  type LtPlateLook29,
} from '../../../../shared/lower-thirds/motion/ground/ground-once';
import { useLtMotionVolume29, type LtVolumeLayer29 } from './motion/lt-motion-volume';
import { ltLineClip29 } from './motion/lt-line-clip';

/*
 * A lower third from the Lower Thirds panel (Session 44, shared/lower-thirds/lower-thirds.ts), on the picture it is for: the
 * hall's screens, the stream (and a key and fill pair) or both. It comes in from when it went up and goes out
 * from when it was hidden, each frame worked out from the engine's clock by its animation
 * (shared/lower-thirds/designs/lower-third-animations.ts), so every screen, key and fill and the stream draw the same frame; only
 * opacity, transform and clip-path move (and a blur, the studio's blurs). Clear all takes it off at once; Black-out
 * and the Logo cover it, as they cover the slide. The editor's preview draws the same, on the window's own clock.
 * Each drawing works out what it draws from the engine's time (Session 51), the moment its in or out is over too,
 * whatever frames its window gets.
 *
 * The Lower Thirds studio (Session 55, Part 16): the style its words sit in (shared/lower-thirds/templates/lower-third-styles.ts), drawn as
 * a shape behind the band (or behind each line), a moving background inside it, its pieces moved frame by frame by
 * the time since it went up while it is up, a font of the studio's, and an out of its own, played backwards. One
 * made before the studio is a box with no moving background, going out the way it came: drawn as before.
 *
 * A logo (alpha.28): the library's picture, whole, in a square as tall as the words at the start of the band, the
 * words beside it. One <img> (never a CSS background), moved with the panel, or on its own beat (Pro and Max).
 */

type FilmProps30 = ComponentProps<(typeof Films)['FilmLowerThird']>;
type Phase = 'in' | 'still' | 'out' | 'gone';
interface Run {
  layer: LowerThirdLayer | null;
  phase: Phase;
  start: number;
}

/** What to draw at `now`: one up (coming in, or still), one going (out), or nothing. */
function runFor(
  layer: LowerThirdLayer | null,
  off: { layer: LowerThirdLayer; at: number } | null,
  place: 'hall' | 'stream',
  now: number,
  options: LowerThirdLiveOptions,
): Run {
  if (layer && showsOn(layer.where, place)) {
    const a = animationById(layer.animation);
    const { units } = cut(shownLines(layer.lines), a);
    const phase = now - layer.shownAt >= liveLength29(layer, a, 'in', units, options) ? 'still' : 'in';
    return { layer, phase, start: layer.shownAt };
  }
  if (off && showsOn(off.layer.where, place)) {
    const a = outAnimationOf(off.layer);
    const { units } = cut(shownLines(off.layer.lines), a);
    if (now - off.at < liveLength29(off.layer, a, 'out', units, options))
      return { layer: off.layer, phase: 'out', start: off.at };
  }
  return { layer: null, phase: 'gone', start: 0 };
}

/** What an in or out's length is worked out from: the saved look, animation and out. */
type SavedTiming29 = Pick<LowerThirdLayer, 'look' | 'animation' | 'outAnimation'>;

/**
 * The reviewed item's alpha.29 motion (shared/lt-motion-29) for this layer, where the tier policy draws motion: never
 * for an alpha28 drawing or a Standard tier (those keep exactly their native drawing), nor for an alpha.29 template's
 * style (it draws its own authored scene, never the overlay, at its own plan's lengths: liveLength29).
 */
function layerMotion29(
  layer: SavedTiming29 | null | undefined,
  tier: LowerThirdLiveOptions['tier'],
  drawing: LowerThirdLiveOptions['drawing'],
): LtMotion29 | null {
  if (!layer || drawing === 'alpha28' || tier === 'standard' || isTemplateStyle29(layer.look.style))
    return null;
  const id = animationById(layer.animation).reviewed?.id;
  return id ? (ltMotion29(id) ?? null) : null;
}

/** Whether the item draws this phase. A lower third saved with an out of its own keeps that out. */
function motionOwns29(motion: LtMotion29, layer: SavedTiming29, phase: 'in' | 'out'): boolean {
  if (phase === 'out' && layer.outAnimation !== undefined && layer.outAnimation !== layer.animation)
    return false;
  return motion.owns.includes(phase);
}

/**
 * An in or out's length: the item's own in Bold where it draws it; Calm keeps 250/180, Reduced none. An alpha.29
 * template's are its own plan's, whatever it is saved with: its scene runs that plan (finding 9). The studio's preview
 * times its rounds by this same length (StudioPreview.previewPhaseLength, D145).
 */
export function liveLength29(
  layer: SavedTiming29,
  animation: LowerThirdAnimation,
  phase: 'in' | 'out',
  units: number,
  options: LowerThirdLiveOptions,
): number {
  const authored30 = designForStyle30(layer.look.style);
  if (authored30)
    return options.reduced ? 0 : phase === 'in' ? authored30.inMs : (authored30.outMs ?? authored30.inMs);
  const timed = isTemplateStyle29(layer.look.style) ? lowerThirdLengthAnimation29(layer, phase) : animation;
  const base = lowerThirdLiveLength(timed, phase, units, options);
  if (options.reduced || options.movement === 'calm') return base;
  const motion = layerMotion29(layer, options.tier, options.drawing);
  if (!motion || !motionOwns29(motion, layer, phase)) return base;
  return phase === 'in' ? motion.inMs : motion.outMs;
}

/** A takeover's length: the incoming item's own in Bold where it draws its takeover. */
function takeoverLength29(
  incoming: LowerThirdLayer | null,
  options: LowerThirdLiveOptions,
  drawing: LowerThirdLiveOptions['drawing'],
): number {
  const authored30 = designForStyle30(incoming?.look.style);
  if (authored30)
    return options.reduced ? 0 : (authored30.nextMs ?? fallbackNameChangeClock30(authored30, 0).durationMs);
  const base = lowerThirdTakeoverLength(options);
  if (base === 0 || options.movement === 'calm') return base;
  const motion = layerMotion29(incoming, options.tier, drawing);
  return motion?.owns.includes('takeover') ? motion.takeoverMs : base;
}

/** What the frame loop needs of the shown item's motion: the item, its measured context, a takeover's share. */
interface Live29 {
  motion: LtMotion29;
  ctx: LtMotionContext29;
  /** Its scene's nodes (scene(ctx)): what a change of phase paints back to rest (paintLtFrame29). */
  scene: readonly LtNode29[];
  /** A Max item's GPU volumes (lt-motion-volume.tsx), painted with its overlay. */
  volume: { readonly current: LtVolumeLayer29 | null };
  /** Its look's plate (ground-once.ts): one solid fill or not, its corners and border. */
  plate: LtPlateLook29;
  /** Its reviewed item's still frame, as last painted: the landed poses a takeover's frame lays its own on. */
  still?: AnimationFrame;
}

/** How a lower third is drawn: what it is doing, its animation, how many units its words have, and its length. */
interface Drawing {
  phase: Phase;
  animation: LowerThirdAnimation;
  units: number;
  length: number;
  motion: LowerThirdMotion;
  /** When it went up (its moving background's time starts then). */
  shownAt: number;
  movement: Movement;
  tier: LowerThirdLiveOptions['tier'];
  reduced: boolean;
  drawing: LowerThirdLiveOptions['drawing'];
  replacement?: Replacement | undefined;
  glide: ReturnType<typeof useBandGlide>;
  /** The layer drawn (an alpha.29 motion keys on its saved animation and out). */
  layer: LowerThirdLayer | null;
  /** The shown item's alpha.29 motion, read each frame (its context changes with the band's measure). */
  live29: { readonly current: Live29 | null };
  /** The takeover's length, where this one is in one. */
  takeoverMs: number;
}

interface Replacement {
  role: 'from' | 'to';
  previousLines?: readonly string[];
  authored30?: boolean;
  at: number;
  tier: LowerThirdLiveOptions['tier'];
  onEnd?: () => void;
  /** Its length, decided once for both pictures (the incoming item's own takeover length where it draws one). */
  ms?: number;
  /** The incoming item draws the takeover (alpha.29): what both pictures share of it. */
  share29?: LtTakeoverShare29 | undefined;
}

interface PaintPart {
  element: HTMLElement;
  index: number;
}

interface PaintTargets {
  root: HTMLDivElement;
  band: HTMLDivElement;
  units: PaintPart[];
  accent: HTMLElement | null;
  panel: HTMLElement | null;
  /** The panel's own shape (its fill), for a takeover that draws it in the outgoing look's ground. */
  panelShape: HTMLElement | null;
  flare: HTMLElement | null;
  /** The logo's square (alpha.28). */
  logo: HTMLElement | null;
  /** A Max template's light clips (alpha.28): in, out and loop. */
  light: HTMLVideoElement[];
  lines: PaintPart[];
  pieces: PaintPart[];
  piecesPerPanel: number;
  reviewed: ReviewedPaintTargets | null;
  ornament: ReviewedOrnamentHost | null;
  liveRay: HTMLElement | null;
  liveOrnament: HTMLElement | null;
  wordFaces: HTMLElement[];
  gpuFace: HTMLElement | null;
  vectorPaths: { element: SVGPathElement; index: number }[];
  /** An alpha.29 motion's overlay and its retained nodes. */
  motion29: LtMotionTargets29 | null;
}

function indexedParts(root: HTMLElement, attribute: string): PaintPart[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[' + attribute + ']'), (element) => ({
    element,
    index: Number(element.getAttribute(attribute)),
  }));
}

/** Read the elements once when React commits their layout. Each animation frame uses those same elements. */
function readPaintTargets(
  root: HTMLDivElement,
  band: HTMLDivElement,
  motion: LowerThirdMotion,
  designed: boolean,
): PaintTargets {
  const pieces = motion === 'none' ? [] : indexedParts(root, 'data-lt-piece');
  return {
    root,
    band,
    units: indexedParts(band, 'data-lt-unit'),
    accent: band.querySelector<HTMLElement>('[data-lt-accent]'),
    panel: designed ? band.querySelector<HTMLElement>('[data-lt-design-panel]') : null,
    panelShape: designed ? band.querySelector<HTMLElement>('[data-lt-design-panel] > [data-lt-shape]') : null,
    flare: designed ? band.querySelector<HTMLElement>('[data-lt-flare]') : null,
    logo: designed ? band.querySelector<HTMLElement>('[data-lt-logo]') : null,
    light: designed ? Array.from(band.querySelectorAll<HTMLVideoElement>('video[data-lt-light-clip]')) : [],
    lines: designed ? indexedParts(band, 'data-lt-design-line') : [],
    pieces,
    piecesPerPanel: pieces.filter(({ element }) => element.dataset['ltPanel'] === '0').length,
    reviewed: readReviewedPaintTargets(band),
    ornament: null,
    vectorPaths: Array.from(band.querySelectorAll<SVGPathElement>('[data-lt-vector-path]'), (element) => ({
      element,
      index: Number(element.dataset['ltVectorPath']),
    })),
    liveRay: band.querySelector('[data-lt-live-ray]'),
    liveOrnament: band.querySelector('[data-lt-live-ornament]'),
    wordFaces: Array.from(band.querySelectorAll('[data-lt-word-face]')),
    gpuFace: band.querySelector('[data-lt-gpu-face]'),
    motion29: readLtMotionTargets29(band),
  };
}

/** Move the background at t milliseconds since the lower third went up. */
function paintMotion(
  { root, pieces, piecesPerPanel }: PaintTargets,
  motion: LowerThirdMotion,
  t: number,
): void {
  if (motion === 'none') return;
  const at = String(Math.round(t));
  if (root.dataset['ltMotionAt'] !== at) root.dataset['ltMotionAt'] = at;
  const poses = motionAt(motion, t, piecesPerPanel);
  for (const { element, index } of pieces) {
    const pose = poses[index];
    if (!pose) continue;
    if (element.style.transform !== pose.transform) element.style.transform = pose.transform;
    const opacity = pose.opacity >= 0.9995 ? '' : String(Math.round(pose.opacity * 1000) / 1000);
    if (element.style.opacity !== opacity) element.style.opacity = opacity;
  }
}

function paintDesign({ accent, panel, flare, logo, lines }: PaintTargets, frame?: AnimationFrame): void {
  if (accent) paintLowerThirdPose(accent.style, frame?.accent ?? REST);
  if (panel) paintLowerThirdPose(panel.style, frame?.panel ?? REST);
  if (flare) paintLowerThirdPose(flare.style, frame?.flare ?? REST);
  // The logo pops on its own beat (alpha.28's Pro and Max), or moves with its panel.
  if (logo) paintLowerThirdPose(logo.style, frame?.logo ?? frame?.panel ?? REST);
  // A choreography's lines' blocks may move apart from their words (alpha.28); a design's move with them.
  for (const { element, index } of lines)
    paintLowerThirdPose(element.style, (frame?.line ?? frame?.unit)?.(index) ?? REST);
}

/** Paint a whole frame: the band, a design's parts and the words. */
function paintFrame(
  targets: PaintTargets,
  animation: LowerThirdAnimation,
  frame: AnimationFrame,
  forceDesign = false,
): void {
  paintLowerThirdPose(targets.band.style, frame.box);
  if (animation.composition || forceDesign) paintDesign(targets, frame);
  if (targets.reviewed) paintReviewedWords(targets.reviewed, frame);
  targets.ornament?.draw(frame.reviewed?.parts.gl);
  const kind = animation.reviewed?.lottie;
  const vector = kind ? vectorOrnament29(kind, frame.reviewed?.parts.lottie ?? 0) : null;
  for (const { element, index } of targets.vectorPaths) {
    element.style.strokeDashoffset = String(1 - (vector?.paths[index]?.progress ?? 0));
    element.style.opacity = String(vector?.paths[index]?.opacity ?? 1);
  }
  for (const { element, index } of targets.units)
    paintLowerThirdPose(element.style, frame.unit(index, targets.reviewed?.contexts.get(element)));
}

/**
 * Paint the band, words and background for the current engine frame, and a Max template's light (alpha.28): its clip
 * for this part where one is ready, its flare (its Pro version) where none is. Held: the clip stands at its frame.
 */
function paintBand(targets: PaintTargets, drawing: Drawing, t: number, now: number, held = false): void {
  paintBandParts(targets, drawing, t, now);
  if (targets.light.length === 0) return;
  const { phase, animation, units, shownAt, movement, tier, reduced, drawing: policyDrawing } = drawing;
  const light = animation.choreography?.light;
  const clip = !light ? null : phase === 'in' || phase === 'out' ? phase : phase === 'still' ? 'loop' : null;
  const ms =
    clip === 'loop'
      ? now -
        shownAt -
        lowerThirdLiveLength(animation, 'in', units, { movement, tier, reduced, drawing: policyDrawing })
      : t;
  // Landed by a takeover before its in's length (alpha.29): its loop clip waits at its first frame, never seeked back
  // to it each frame as it plays (a cold decoder stalled the screen for most of a second).
  const showing = light
    ? paintLight(targets.light, light, clip, Math.max(0, ms), shownAt, held || ms < 0)
    : false;
  if (!light)
    for (const video of targets.light) {
      video.style.opacity = '0';
      if (!video.paused) video.pause();
    }
  if (showing && targets.flare) targets.flare.style.opacity = '0';
}

/**
 * A frame whose panel clip (band percentages) is moved into each line's own box (ltLineClip29), for a look whose
 * lines each carry a ground of their own (fill 'lines': [data-lt-design-line], inset 0 in its [data-lt-line], whose
 * box the measured band has).
 */
function lineClipped(frame: AnimationFrame, box: LtBox29): AnimationFrame {
  if (!frame.line) return frame;
  const line = (i: number) => frame.line?.(i) ?? REST;
  return {
    ...frame,
    line: (i: number) => {
      const pose = line(i);
      const rect = box.lines[i]?.rect;
      return rect && pose.clip ? { ...pose, clip: ltLineClip29(pose.clip, rect, box) } : pose;
    },
  };
}

/** This frame's grounds laid once (ground-once.ts): from the overlay's own paint, the plate's pose and its look. */
function groundOnce(
  targets: PaintTargets,
  overlay: LtMotionTargets29,
  own: Live29,
  phase: LtMotionPhase29,
  base: AnimationFrame,
  frame: LtMotionFrame29,
  taking: boolean,
): LtGroundOnce29 | null {
  const paints = ltOwnPaints29(overlay, ltDrawnAs29(own.motion.id, own.ctx), phase);
  if (!paints) return null;
  // Anything drawn on the plate under the overlay (a moving background's pieces, a light, an ornament): not flat.
  const drawnOn =
    targets.pieces.length > 0 ||
    targets.light.length > 0 ||
    targets.liveOrnament !== null ||
    targets.liveRay !== null ||
    targets.vectorPaths.length > 0;
  const look = drawnOn ? { ...own.plate, flat: false } : own.plate;
  return ltGroundOnce29({
    box: own.ctx.box,
    scene: own.scene,
    paint: (id) => paints.get(id),
    // Its fill is mixed with the outgoing look's only in a takeover it draws (paintLtNativeInks29).
    plate: targets.panel
      ? { pose: base.panel ?? REST, ink: taking ? (frame.nativeFromInk?.panel ?? 0) : 0 }
      : undefined,
    look,
    kept: ltGroundKept29(own.motion.id),
    oneInk: !taking,
  });
}

/** A reviewed item's WebGL face's stacking in its band: over its own grounds. */
const GPU_FACE_Z = 1;

/**
 * An outgoing band's own ornaments while an item draws its own takeover over it (`under`, A178): stacked with its
 * ground, under the incoming band's (the pair shares one stacking then, the outgoing band first). Its accent and flare
 * where its panel does not carry them, and its WebGL face, drawn at 1 over its own grounds: left there, an outgoing
 * ribbon-gl or beam-gl (Max, Bold) drew over the incoming plate until it faded (sc-rvmaxk-2's review of the LT merge,
 * F1). Its overlay takes the same stacking where it is painted.
 *
 * Every part's stacking is written every frame, as the overlay's is: a Take back to this item while it is replaced keeps
 * this same element (one keyed list), and a part left at 0 drew under its own grounds for the rest of its time up. The
 * face drew under its own overlay (sc-review-2, F1-a); a reviewed item's accent and flare, 2 in lower-third.css,
 * under its WebGL face and overlay, hidden where its ground is opaque (F1-b). Unlowered, the accent and flare carry no
 * stacking of their own (their markup sets none), so '' gives them back the stylesheet's.
 */
export function stackOutgoingOrnaments29(
  targets: {
    accent: HTMLElement | null;
    flare: HTMLElement | null;
    gpuFace: HTMLElement | null;
    panel: HTMLElement | null;
  },
  under: string,
): void {
  const face = targets.gpuFace;
  const z = under || String(GPU_FACE_Z);
  if (face && !targets.panel?.contains(face) && face.style.zIndex !== z) face.style.zIndex = z;
  for (const part of [targets.accent, targets.flare]) {
    if (!part || targets.panel?.contains(part)) continue;
    if (part.style.zIndex !== under) part.style.zIndex = under;
  }
}

/** The outgoing plate's cut under the incoming band's grounds at `ms` into the takeover (ground-once.ts). */
function fromPlateCut(
  share: LtTakeoverShare29,
  ms: number,
  now: number,
  pose: AnimationFrame['box'],
): string | undefined {
  const from = share.context(now)?.from;
  if (!from) return undefined;
  return ltFromPlateCut29(share.covers(ms, now), from, pose);
}

function paintBandParts(
  targets: PaintTargets,
  {
    phase,
    animation,
    units,
    length,
    motion,
    shownAt,
    movement,
    tier,
    reduced,
    drawing,
    replacement,
    glide,
    layer,
    live29,
    takeoverMs,
  }: Drawing,
  t: number,
  now: number,
): void {
  const { root } = targets;
  const moving = phase === 'in' || phase === 'out';
  const at = moving ? String(Math.round(Math.min(t, length))) : '';
  if (root.dataset['ltAt'] !== at) root.dataset['ltAt'] = at;
  if (phase === 'gone' || !layer) return;
  paintMotion(
    targets,
    motion,
    reduced || (drawing !== 'alpha28' && (tier === 'standard' || movement === 'calm')) ? 0 : now - shownAt,
  );
  const options = { movement, tier, reduced, drawing };
  const landedAt = shownAt + liveLength29(layer, animation, 'in', units, options);
  const into = phase === 'still' ? now - landedAt : t;
  // An alpha.29 motion (shared/lt-motion-29): the item's own frame for the phases it draws, this same frame loop.
  const own = live29.current;
  const takingAt = replacement?.role === 'to' && replacement.share29 ? replacement.at : undefined;
  const owned =
    own && !(phase === 'out' && !motionOwns29(own.motion, layer, 'out'))
      ? ltMotionAt29(own.motion, {
          phase,
          t,
          sinceLanding: into,
          takeover: takingAt === undefined ? undefined : now - takingAt,
        })
      : null;
  // The reviewed item's own pose under it, at the same share of its own (approved) in or out.
  const reviewedLength =
    phase === 'in' || phase === 'out' ? lowerThirdLiveLength(animation, phase, units, options) : 0;
  const reviewedAt = owned && length > 0 && reviewedLength > 0 ? (into * reviewedLength) / length : into;
  const live = lowerThirdLiveFrame(animation, phase, reviewedAt, units, options);
  // A takeover's incoming frame: the share's, computed once a moment for both pictures (sc-perf E086).
  const shared =
    owned?.phase === 'takeover' && replacement?.share29?.motion === own?.motion
      ? replacement?.share29
      : undefined;
  const ownFrame =
    own && owned
      ? (shared?.frame(owned.ms, now) ??
        own.motion.frame(
          owned.phase,
          owned.ms,
          owned.phase === 'takeover' && replacement?.share29
            ? (ltTakeoverContext29(replacement.share29, now) ?? own.ctx)
            : owned.phase === 'out'
              ? // The still ms its out began at (t is the out's own ms): the out starts from that loop pose.
                ltOutContext29(own.ctx, now - t - landedAt)
              : own.ctx,
        ))
      : null;
  const merged = ownFrame ? mergeReviewedNative29(live.frame, ownFrame.native) : live.frame;
  // An item's own panel clip on a look drawn line by line (no panel of its own): each line's ground is cut where the
  // band's panel would be (sweep A246). A reviewed item's own poses keep their clips as approved.
  const base =
    own && ownFrame?.native?.panel?.cl !== undefined && !targets.panel && targets.lines.length > 0
      ? lineClipped(merged, own.ctx.box)
      : merged;
  const generic = lowerThirdTakeoverLength({ ...options, tier: replacement?.tier ?? tier });
  const transfer = replacement
    ? lowerThirdTakeoverFrame(
        // The general faces over an item's own (other) takeover length; otherwise exactly as before.
        takeoverMs > 0 && generic > 0 && takeoverMs !== generic
          ? ((now - replacement.at) * generic) / takeoverMs
          : now - replacement.at,
        { ...options, tier: replacement.tier },
      )
    : null;
  const generalFaces = replacement && transfer ? transfer[replacement.role] : null;
  // The incoming item draws its own takeover (its words, plate and parts); the outgoing words follow its fromWords.
  const fromWords =
    replacement?.role === 'from' && replacement.share29
      ? ltTakeoverFromWords29(replacement.share29, now - replacement.at, now)
      : undefined;
  const faces = !generalFaces
    ? null
    : owned?.phase === 'takeover'
      ? { plate: 1, ornament: 1, words: 1 }
      : fromWords !== undefined
        ? lowerThirdTakeoverFromFaces(generalFaces, fromWords)
        : generalFaces;
  // The outgoing band's ornaments (its overlay, accent, flare and WebGL face), while an item draws its own takeover over
  // it: with its ground, under the incoming one (the pair shares one stacking then; its words stay above). The overlay's
  // and the WebGL face's stacking are written every frame (stackOutgoingOrnaments29).
  const under = faces && replacement?.role === 'from' && replacement.share29 ? '0' : '';
  const shift = faces ? liftGlideOffset(glide, now) : 0;
  const offset = liftGlideTransform(shift);
  if (faces) root.dataset['ltReplacementGlide'] = String(shift);
  const fade = (pose: AnimationFrame['box'] | undefined, alpha: number, transform = '') => ({
    ...(pose ?? REST),
    opacity: (pose?.opacity ?? 1) * alpha,
    transform: [pose?.transform ?? '', transform].filter(Boolean).join(' '),
  });
  const project =
    faces && replacement?.role === 'to' && movement === 'bold' && owned?.phase !== 'takeover'
      ? `translate(calc(var(--lt-take-x, 0px) * ${String(1 - faces.plate)}), calc(var(--lt-take-y, 0px) * ${String(1 - faces.plate)})) scale(calc(1 + (var(--lt-take-sx, 1) - 1) * ${String(1 - faces.plate)}), calc(1 + (var(--lt-take-sy, 1) - 1) * ${String(1 - faces.plate)}))`
      : '';
  const groundAlpha = faces?.plate ?? 1;
  const frame = faces
    ? {
        ...base,
        box: REST,
        panel: fade(base.panel, groundAlpha, [project, offset].filter(Boolean).join(' ')),
        line: (i: number) =>
          fade(base.line?.(i) ?? base.panel, groundAlpha, [project, offset].filter(Boolean).join(' ')),
        accent: fade(base.accent, faces.ornament),
        flare: fade(base.flare, faces.ornament),
        logo: fade(base.logo ?? base.panel, faces.words, offset),
      }
    : base;
  if (own && phase === 'still') own.still = live.frame;
  const overlay = targets.motion29;
  // A change of item, phase, movement or reduced paints its nodes back to rest first; an out starts from what is on
  // screen. A phase the item does not draw hides the overlay, and the next one it draws starts afresh (finding 4, A188).
  // Its nodes are painted before the band's faces: the plate's cut below reads them.
  if (overlay) {
    if (ownFrame && own && owned)
      paintLtFrame29(overlay, ownFrame, {
        as: ltDrawnAs29(own.motion.id, own.ctx),
        phase: owned.phase,
        nodes: own.scene,
      });
    else forgetLtPaint29(overlay);
  }
  // A reading ground laid once (ground-once.ts): where the overlay is drawn whole with the band (its own phases, or a
  // takeover it draws), Bold's in, out and takeover, and the items the owner chose to ground once at rest.
  const once: LtGroundOnce29 | null =
    overlay &&
    own &&
    owned &&
    ownFrame &&
    (faces === null || owned.phase === 'takeover') &&
    ltGroundOnceOn29(own.motion.id, owned.phase, own.ctx.movement, own.ctx.reduced)
      ? groundOnce(targets, overlay, own, owned.phase, base, ownFrame, faces !== null)
      : null;
  // The outgoing band's plate in a Bold takeover its successor draws: cut away under the incoming band's grounds.
  const fromCut =
    replacement?.role === 'from' &&
    replacement.share29 &&
    faces &&
    movement === 'bold' &&
    !reduced &&
    targets.panel
      ? fromPlateCut(replacement.share29, now - replacement.at, now, base.panel ?? REST)
      : undefined;
  const plateClip = once?.plate ?? fromCut;
  paintFrame(
    targets,
    animation,
    plateClip === undefined ? frame : { ...frame, panel: { ...(frame.panel ?? REST), clip: plateClip } },
    faces !== null,
  );
  if (overlay) {
    // Each ground node's cut, every frame (each back to its own where none).
    paintLtGroundCuts29(overlay, once?.nodes ?? null);
    // Drawn only in the phases the item owns (its scene stands for the reviewed item's own parts there); an outgoing
    // one's overlay goes with its ground.
    const alpha = ownFrame ? (faces?.plate ?? 1) : 0;
    const opacity = alpha === 1 ? '' : String(alpha);
    if (overlay.svg.style.opacity !== opacity) overlay.svg.style.opacity = opacity;
    // Its stacking: over the reading grounds (OVERLAY's 1), or under the incoming ground (above).
    const svg = (overlay.svg as SVGSVGElement).style;
    const z = under || '1';
    if (svg.zIndex !== z) svg.zIndex = z;
    // Compared first, as the opacity is (sc-perf E088).
    const transform = faces && offset ? offset : '';
    if (overlay.svg.style.transform !== transform) overlay.svg.style.transform = transform;
    // The logo cut takes the logo's pose (as paintDesign poses it; the overlay already carries the glide's offset).
    if (targets.logo)
      paintLtLogoHole29(
        overlay,
        faces
          ? fade(base.logo ?? base.panel, faces.words)
          : animation.composition
            ? (frame.logo ?? frame.panel ?? REST)
            : REST,
      );
  }
  // A Max item's GPU volumes: this same moment, going with the overlay (its plate's alpha and move).
  own?.volume.current?.paint({
    owned: ownFrame ? owned : null,
    overlay,
    alpha: ownFrame ? (faces?.plate ?? 1) : 0,
    transform: faces && offset ? offset : '',
    nodes: ownFrame?.nodes,
  });
  if (!faces && !animation.composition && targets.accent) paintLowerThirdPose(targets.accent.style, REST);
  // An incoming item's native faces standing for the outgoing band's parts: in the outgoing look's colour (B107).
  paintLtNativeInks29(targets, faces && replacement?.role === 'to' ? ownFrame?.nativeFromInk : undefined);
  // Only what changed is written (sc-pout, A228): most frames change none of these.
  const wordOpacity = faces ? String(faces.words) : '';
  for (const word of targets.wordFaces) {
    if (word.style.opacity !== wordOpacity) word.style.opacity = wordOpacity;
    if (word.style.transform !== offset) word.style.transform = offset;
  }
  const zIndex = faces ? '0' : '';
  for (const part of [targets.panel, ...targets.lines.map((line) => line.element)]) {
    if (!part) continue;
    if (faces && part.style.transformOrigin !== '0 0') part.style.transformOrigin = '0 0';
    if (part.style.zIndex !== zIndex) part.style.zIndex = zIndex;
  }
  for (const part of [targets.accent, targets.flare]) {
    if (!part || targets.panel?.contains(part)) continue;
    if (faces && offset) part.style.transform = [part.style.transform, offset].filter(Boolean).join(' ');
  }
  stackOutgoingOrnaments29(targets, under);
  if (targets.gpuFace) {
    const opacity = faces ? String(faces.ornament) : '';
    if (targets.gpuFace.style.opacity !== opacity) targets.gpuFace.style.opacity = opacity;
    if (targets.gpuFace.style.transform !== offset) targets.gpuFace.style.transform = offset;
  }
  if (targets.liveOrnament) {
    const opacity = String((live.ornament?.opacity ?? 0) * (faces ? faces.ornament : 1));
    const transform = faces ? offset : '';
    if (targets.liveOrnament.style.opacity !== opacity) targets.liveOrnament.style.opacity = opacity;
    if (targets.liveOrnament.style.transform !== transform) targets.liveOrnament.style.transform = transform;
  }
  if (targets.liveRay)
    targets.liveRay.style.transform = `translateX(${String(-100 + 600 * (live.ornament?.progress ?? 0))}%)`;
}

/** A box's edges in pixels: top, right, bottom, left. */
type Edges = readonly [number, number, number, number];

/** How much of their strength the pieces keep over the words' box (under 1), and where the box is in the shape. */
interface WordsCap {
  readonly share: number;
  readonly inset: Edges;
}

/** The edges a CSS padding gives (px lengths, or 0), as `padding` spreads one to four of them round a box. */
function pxEdges(padding: unknown): Edges {
  const given =
    typeof padding === 'number'
      ? [padding]
      : typeof padding === 'string'
        ? padding
            .trim()
            .split(/\s+/u)
            .map((v) => parseFloat(v))
        : [];
  const [top = 0, right = top, bottom = top, left = right] = given.map((v) => (Number.isFinite(v) ? v : 0));
  return [top, right, bottom, left];
}

/**
 * The words' box in a shape that covers what they are set in (the band, or a line), inside that one's `padding`: the
 * pieces lie inside the shape's own border, so the box is that much nearer their edges. It reaches as far past the
 * padding as the words' glyphs are inked past it (`reach`, words-ink.ts: Gujarati and Hindi vowel signs). Null where
 * the pieces keep all their strength (`share` 1): then nothing is added, and the shape draws exactly as before.
 */
function wordsCap(
  share: number,
  padding: Edges,
  border: unknown,
  reach: Edges = [0, 0, 0, 0],
): WordsCap | null {
  if (!(share < 1)) return null;
  const edge = typeof border === 'string' ? parseFloat(border) || 0 : 0;
  const [top, right, bottom, left] = padding.map((p, i) => Math.max(0, p - edge - (reach[i] ?? 0)));
  return { share, inset: [top ?? 0, right ?? 0, bottom ?? 0, left ?? 0] };
}

/** A box's inside, `padding` in from its edges. */
const inside = (box: LtRect29, [top, right, bottom, left]: Edges) => ({
  top: box.y + top,
  right: box.x + box.width - right,
  bottom: box.y + box.height - bottom,
  left: box.x + left,
});

/** The Pro and Max live ray at its brightest: white this solid at its middle (the ray's gradient, below). */
const LIVE_RAY_LIGHT = 0.4;

/**
 * An alpha.29 item's native face's colour, at its most solid (lower-third.css): its lights' own, or the accent. A
 * face of no kind draws nothing.
 */
const FACE_LIGHTS: Readonly<Record<string, BandLayer29>> = {
  glint: { colour: '#fff6e2', alpha: 0.55 },
  'glint-v': { colour: '#ffffff', alpha: 0.95 },
  'glint-under': { colour: '#fffaec', alpha: 0.95 },
};

/** The native vector ornament's stroke (native-vector-ornament.tsx: rgb(76.1% 63.5% 42.4%)). */
const VECTOR_INK = '#c2a26c';

const px = (n: number): string => `${String(Math.round(n * 100) / 100)}px`;

/**
 * The pieces' own layer, every piece at its full strength outside the words' box and `share` of it over the box: a whole
 * mask, less `1 - share` of it over the box. The layer is masked as one, so pieces meeting there never add up past it.
 */
function wordsCapCss({ share, inset: [top, right, bottom, left] }: WordsCap): CSSProperties {
  const veil = `rgba(0, 0, 0, ${String(Math.round((1 - share) * 10000) / 10000)})`;
  return {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    maskImage: `linear-gradient(#000, #000), linear-gradient(${veil}, ${veil})`,
    maskSize: `100% 100%, max(0px, calc(100% - ${px(left + right)})) max(0px, calc(100% - ${px(top + bottom)}))`,
    maskPosition: `0 0, ${px(left)} ${px(top)}`,
    maskRepeat: 'no-repeat',
    maskComposite: 'subtract, add',
  };
}

/**
 * A shape of colour (the band's, or a line's), with the moving background's pieces inside it (and a flare). Light or
 * the second colour passing behind the words keeps only `words.share` of its strength over their box (alpha.29).
 */
function Shape({
  css,
  pieces,
  index,
  words,
  children,
}: {
  css: Css;
  pieces: Css[];
  index: number;
  words?: WordsCap | null;
  children?: ReactNode;
}) {
  const drawn = pieces.map((piece, i) => (
    <div
      key={i}
      data-lt-piece={i}
      data-lt-panel={index}
      style={{ ...(piece as CSSProperties), pointerEvents: 'none' }}
    />
  ));
  return (
    <div
      aria-hidden="true"
      data-lt-shape=""
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...(css as CSSProperties) }}
    >
      {words && drawn.length > 0 ? (
        <div data-lt-words-cap={String(words.share)} style={wordsCapCss(words)}>
          {drawn}
        </div>
      ) : (
        drawn
      )}
      {children}
    </div>
  );
}

/**
 * A Max light's strip (1920 x 360) over its band: the band's width, and 2.4 times its height, centred on it, so its
 * light may glow above and below it (tools/lt-blender/lt_common.py).
 */
const LIGHT_BOX: CSSProperties = {
  position: 'absolute',
  left: 0,
  right: 0,
  top: '50%',
  height: '240%',
  transform: 'translateY(-50%)',
  pointerEvents: 'none',
};
/** The old picture anchor's geometry, retained as a neutral empty slot; bundled emblem artwork is never drawn. */
const LIGHT_EMBLEM: CSSProperties = {
  position: 'absolute',
  left: 0,
  bottom: '100%',
  height: '120%',
  aspectRatio: '1 / 1',
  transform: 'translateX(-12%)',
  pointerEvents: 'none',
};
const LIGHT_VIDEO: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'fill',
  opacity: 0,
};

/** One with a story of its own (films/): a piece of its own, nothing drawn until it is there. */
function Film30(props: FilmProps30) {
  const films = useFilms(props);
  return films && <films.FilmLowerThird {...props} />;
}

/** A lower third's logo (alpha.28): the library's picture, whole; a phone fetches it as it fetches every picture. */
function LogoPicture({ media }: { media: string }) {
  const attempt = useMediaAttempt(media);
  const previews = usePreviewsOnly();
  const style: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'contain',
  };
  if (previews) return <PreviewPicture mediaId={media} style={style} waitingColor="transparent" />;
  return <img src={mediaUrl(media, attempt)} alt="" draggable={false} style={style} />;
}

function designRule(look: LowerThirdLook, style: StyleDrawing, size: number): Css {
  const right = look.align === 'right';
  const centre = look.align === 'centre';
  return {
    position: 'absolute',
    bottom: style.style === 'underline' ? 0 : -size * 0.14,
    left: centre ? (style.fullWidth ? '42%' : '23%') : right ? 'auto' : 0,
    right: right ? 0 : 'auto',
    width: style.fullWidth ? '16%' : centre ? '54%' : '72%',
    height: Math.max(1, size * 0.055),
    borderRadius: 999,
    background: look.accent ?? DEFAULT_ACCENT,
  };
}

function LowerThirdPicture({
  layer,
  off,
  canvas,
  place,
  lift = 0,
  bandSince,
  bandOff,
  frozenAt,
  movement: requestedMovement = 'bold',
  preview = false,
  played = false,
  reduced = false,
  replacement,
  covered = false,
}: {
  layer: LowerThirdLayer | null;
  /** The one just hidden, and when (state.lowerThirdOff): its out plays from then. */
  off: { layer: LowerThirdLayer; at: number } | null;
  canvas: Size;
  /** Which picture this is: a hall screen, or the stream (a key and fill pair is the stream's). */
  place: 'hall' | 'stream';
  /**
   * Canvas pixels kept clear at the bottom: the lower third sits at its own height, or just on them when they reach
   * higher (alpha.27, ui-output12: the standard messages' band was drawn over its lower part).
   */
  lift?: number;
  /**
   * When the standard messages' band went up (the engine's clock), while it is: one on air before then moves up to
   * `lift` as the band comes in (render/transition/lift-glide.ts). Left out: no move.
   */
  bandSince?: number | undefined;
  /**
   * When the standard messages' band went (the engine's clock, state.standardBandOff), while none is up: one on air
   * then moves back down from where it was drawn then (render/transition/lift-glide.ts). Left out: no move.
   */
  bandOff?: number | undefined;
  /** A template thumbnail paints one frame at this clock time. */
  frozenAt?: number | undefined;
  /** Existing output Look/Movement; the operator Motion setting is never a producer. */
  movement?: Movement;
  /** The existing studio/transition preview surface; never a producer for audience output. */
  preview?: boolean;
  /** A preview the operator asked to play (a template's Play preview): it plays under Reduce motion. */
  played?: boolean;
  /** Explicit output comfort only. The operator's MotionChoice is not a producer for this flag. */
  reduced?: boolean;
  replacement?: Replacement | undefined;
  /** Under Black-out's or the Wallpaper's opaque cover on this screen (Scene): a still one's loop waits (sc-pout). */
  covered?: boolean;
}) {
  const candidate = layer ?? off?.layer;
  const candidateAnimation = candidate
    ? animationById(layer ? candidate.animation : (candidate.outAnimation ?? candidate.animation))
    : null;
  const environment = useReviewedEnvironment(candidateAnimation !== null, preview, requestedMovement, played);
  const movement = environment.movement;
  const { tier, drawing } = resolveLowerThirdTier(candidate);
  // Drawn again when the clock jumps (a test holding it, the warm-up, a node's or a phone's clock set) and at the
  // frame its in or out is over (below). Every drawing, whatever asked for it, draws what the engine's time says now.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(
    () => (frozenAt === undefined && !environment.frozen && !reduced ? onClockJump(redraw) : undefined),
    [frozenAt, environment.frozen, reduced],
  );
  const held = frozenAt !== undefined || clockHeld() || environment.frozen || reduced;
  const settled =
    candidate && candidateAnimation
      ? (layer ? candidate.shownAt : (off?.at ?? candidate.shownAt)) +
        liveLength29(
          candidate,
          candidateAnimation,
          layer ? 'in' : 'out',
          unitCount(candidate.lines, candidateAnimation),
          { movement, tier, reduced, drawing },
        )
      : 0;
  const now = environment.frozen ? settled : (frozenAt ?? engineNow());
  const replacementOptions = {
    movement,
    tier: replacement?.tier ?? tier,
    reduced: reduced || environment.frozen,
    drawing,
  };
  const takeoverMs = replacementOptions.reduced
    ? 0
    : (replacement?.ms ?? lowerThirdTakeoverLength(replacementOptions));
  const replacing =
    replacement !== undefined && now - replacement.at < takeoverMs && !replacementOptions.reduced;
  const run: Run =
    replacement && layer && showsOn(layer.where, place)
      ? replacement.role === 'from' && !replacing
        ? { layer: null, phase: 'gone', start: replacement.at }
        : { layer, phase: 'still', start: layer.shownAt }
      : runFor(layer, off, place, now, { movement, tier, reduced, drawing });
  // The words and look follow the layer (one changed while up keeps its time).
  const shown = run.layer;
  const { phase, start } = run;
  // Going out: its own out (the studio's), or its in played backwards.
  const animation = shown && phase === 'out' ? outAnimationOf(shown) : animationById(shown?.animation ?? '');
  const { pieces, units } = cut(shownLines(shown?.lines ?? []), animation);
  const composing = animation.composition !== undefined;
  const reviewed = animation.reviewed ?? (shown ? animationById(shown.animation).reviewed : undefined);
  const reviewedRest = reviewed?.pose(1);
  const nativeDesigned =
    composing ||
    (phase === 'out' && shown !== null && animationById(shown.animation).composition !== undefined);
  const designed = nativeDesigned || replacing;
  const bandRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // An alpha.29 template's paint for each later frame (template-lower-third.tsx), fed by the frame loop below.
  const authored30Idle = useRef(false);
  /** One that says false has come to rest: no later frame differs. */
  const authored30Paint = useRef<((elapsed: number) => unknown) | null>(null);
  const onAuthored30Painter = useCallback((paint: ((elapsed: number) => unknown) | null, idle = false) => {
    authored30Paint.current = paint;
    authored30Idle.current = idle;
  }, []);
  const templatePaint = useRef<((frame: TemplateSceneFrame29) => boolean) | null>(null);
  const onTemplatePainter = useCallback((paint: ((frame: TemplateSceneFrame29) => boolean) | null) => {
    templatePaint.current = paint;
  }, []);
  const templateStyle = shown && isTemplateStyle29(shown.look.style) ? shown.look.style : null;
  const targetsRef = useRef<PaintTargets | null>(null);
  const ornamentCanvas = useRef<HTMLCanvasElement>(null);
  const ornamentBinding = useRef<{
    host: ReviewedOrnamentHost;
    canvas: HTMLCanvasElement;
    key: string;
  } | null>(null);
  const [canvasGeneration, renewCanvas] = useReducer((n: number) => n + 1, 0);
  const length =
    shown && (phase === 'in' || phase === 'out')
      ? liveLength29(shown, animation, phase, units, { movement, tier, reduced, drawing })
      : 0;
  // An alpha.29 motion (shared/lt-motion-29): its overlay over the band, measured at commit and on resize only.
  const motion29 = layerMotion29(shown, tier, drawing);
  const share29 = replacement?.share29;
  const measures29 = motion29 !== null || (replacement?.role === 'from' && share29 !== undefined);
  const [box29, setBox29] = useState<LtBox29 | null>(null);
  const reduced29 = reduced || environment.frozen;
  // scene(ctx) is pure and small; it is drawn again whenever the measure (words, look, size) or the movement changes.
  const ctx29: LtMotionContext29 | null =
    motion29 && box29 ? { box: box29, movement, reduced: reduced29 } : null;
  const scene29 = motion29 && ctx29 ? motion29.scene(ctx29) : null;
  // How solid the band's panel is painted at rest (a reviewed item's pose may hold it at 0.85 or 0.9; 0 where it paints
  // none): the band's floor and the caps over its words take the ground as painted (lt-painted-panel.ts).
  const painted29 = ltPaintedPanel29(reviewedRest, motion29, ctx29, scene29);
  // A Max item's GPU volumes on the band (its flat twin is the Pro version), painted by the frame loop below.
  const volume29 = useLtMotionVolume29({
    motion: motion29,
    tier,
    box: box29,
    scene: scene29,
    scope: environment.scope,
    visible: environment.visible,
    chip: environment.gpu,
    movement,
    reduced: reduced29 || frozenAt !== undefined,
    accent: shown?.look.accent ?? DEFAULT_ACCENT,
    look: shown?.look ?? null,
    takeover: replacement && share29 ? { role: replacement.role, share: share29 } : null,
  });
  const live29 = useRef<Live29 | null>(null);
  // Its look's plate, where a ground laid once needs it (ground-once.ts): the panel's own shape as the look draws it.
  const look29Plate = shown?.look;
  const style29 = look29Plate ? styleDrawing(look29Plate, (canvas.height * look29Plate.size) / 100) : null;
  // A sweep's colour is its moving pieces: its panel's own fill is transparent (panelCss, below).
  const sweep29 = motionIsFill(reviewed && movement === 'calm' ? 'none' : (look29Plate?.motion ?? 'none'));
  const plate29 =
    look29Plate && style29 && motion29
      ? ltPlateLook29(
          style29.fill,
          sweep29 ? { ...style29.shape, background: 'transparent' } : style29.shape,
          lookFill29(look29Plate.band, look29Plate.bandOpacity, look29Plate.text),
          style29.accent !== null,
        )
      : LT_NO_PLATE_29;
  useLayoutEffect(() => {
    live29.current =
      motion29 && ctx29 && scene29
        ? { motion: motion29, ctx: ctx29, scene: scene29, volume: volume29.layer, plate: plate29 }
        : null;
    if (replacement?.role === 'to' && share29) {
      share29.setCtx(ctx29);
      // Its grounds, for the outgoing picture's plate cut (ground-once.ts).
      share29.setGround(
        motion29 && ctx29 && scene29
          ? {
              scene: scene29,
              paints: () => {
                const overlay = targetsRef.current?.motion29;
                return overlay ? ltOwnPaints29(overlay, ltDrawnAs29(motion29.id, ctx29), 'takeover') : null;
              },
              plate: (native) => {
                const still = live29.current?.still;
                return still ? (mergeReviewedNative29(still, native).panel ?? REST) : null;
              },
              // A look drawn line by line (or words alone) has no plate: plate29 says so.
              look: plate29,
              kept: ltGroundKept29(motion29.id),
            }
          : null,
      );
    }
  });
  const px29 = canvas.height / 1080;
  const words29 = shown ? shownLines(shown.lines).join('\n') : '';
  const look29 = shown?.look;
  const logo29 = shown?.logo?.media;
  const role29 = replacement?.role;
  const gone29 = phase === 'gone';
  // Measured again when a lift moves the band with no change of size: a takeover's two origins follow it.
  useLayoutEffect(() => {
    const band = bandRef.current;
    if (!measures29 || !band) return;
    const measure = () => {
      const next = measureLtBox29(band, px29);
      if (role29 === 'from' && share29) share29.setFrom(next, ltBandOrigin29(band));
      if (role29 === 'to' && share29) share29.setTo(ltBandOrigin29(band));
      setBox29((previous) => (sameLtBox29(previous, next) ? previous : next));
    };
    measure();
    // Measured again when a face of its words' font arrives, which may move them without resizing the band (R03).
    const unheard = onFontArrival(ltFontArrivals29(look29?.font ?? null), measure);
    if (typeof ResizeObserver !== 'function') return unheard;
    const observer = new ResizeObserver(measure);
    observer.observe(band);
    return () => {
      unheard();
      observer.disconnect();
    };
  }, [measures29, px29, words29, look29, logo29, canvas.width, gone29, share29, role29, motion29, lift]);
  // Where the words are inked (E158), for a band whose ornaments may pass behind them: a moving background, an alpha.29
  // item's faces and motion, or the Pro and Max live ray.
  const ink29 = useWordsInk29(
    bandRef,
    shown !== null &&
      !gone29 &&
      !isTemplateStyle29(shown.look.style) &&
      (tier !== 'standard' || reviewed !== undefined || (shown.look.motion ?? 'none') !== 'none'),
    `${words29}|${String(canvas.width)}x${String(canvas.height)}|${JSON.stringify(look29 ?? null)}|${logo29 ?? ''}|${String(lift)}|${motion29?.id ?? ''}|${reviewed?.id ?? ''}`,
    look29?.font ?? null,
  );
  const motion: LowerThirdMotion = reviewed && movement === 'calm' ? 'none' : (shown?.look.motion ?? 'none');
  const shownAt = shown?.shownAt ?? 0;
  // Clear of the standard band: laid out at its place at once, moved up to it as the band comes in (alpha.27).
  const own = shown ? (canvas.height * shown.look.bottom) / 100 : 0;
  const bottom = Math.max(own, lift);
  // Where it was drawn when the band went: it moves back down from there, from part way up if the band went before it
  // was up (the A wave). Kept from the drawing before: where it was laid out and how it was moving (useBandGlide).
  const glide = useBandGlide({ shown: shown !== null, own, bottom, shownAt, bandSince, bandOff });
  // A takeover's ctx.from carries both bands' lift glides (lt-motion-overlay-29.tsx).
  useLayoutEffect(() => {
    if (share29 && role29) share29.setGlide(role29, glide);
  });
  useLiftGlide(rootRef, environment.frozen || reduced || replacing ? null : glide);
  const ornamentActive = !held && phase !== 'gone' && replacement?.role !== 'from';
  // A Max item draws its volumes and flat twin in place of its reviewed item's own shader and vector ornament.
  const replaces29 = ltReplacesReviewedOrnament29(motion29, reviewed?.id);
  useLayoutEffect(() => {
    const videos = Array.from(
      bandRef.current?.querySelectorAll<HTMLVideoElement>('video[data-lt-light-clip]') ?? [],
    );
    return () => {
      for (const video of videos) if (!video.paused) video.pause();
    };
  }, [shown?.id, candidateAnimation?.choreography?.light, ornamentActive, movement]);
  useLayoutEffect(() => {
    return () => {
      ornamentBinding.current?.host.dispose();
      ornamentBinding.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    const target = ornamentCanvas.current;
    const band = bandRef.current;
    const size = band ? { width: band.clientWidth, height: band.clientHeight } : null;
    const stop = () => {
      if (!ornamentBinding.current) return;
      ornamentBinding.current.host.dispose();
      ornamentBinding.current = null;
      // A disposed WebGL context cannot be reused safely. Renew only the canvas, retaining words and native glide.
      renewCanvas();
    };
    if (
      !target ||
      !size ||
      size.width <= 0 ||
      size.height <= 0 ||
      !reviewed?.gl ||
      replaces29 ||
      !ornamentActive ||
      movement !== 'bold' ||
      !environment.visible ||
      !environment.gpu ||
      environment.frozen
    ) {
      stop();
      return;
    }
    const key = JSON.stringify([shown?.id, shownAt, reviewed.gl, environment.scope]);
    const previous = ornamentBinding.current;
    if (previous && (previous.canvas !== target || previous.key !== key)) {
      stop();
      return;
    }
    if (previous) {
      previous.host.resize(size);
      return;
    }
    const host = createReviewedOrnamentHost(
      {
        canvas: target,
        scope: environment.scope,
        active: true,
        visible: environment.visible,
        gpu: environment.gpu,
        reducedPreview: environment.frozen,
        size,
      },
      reviewed.gl,
    );
    if (host) ornamentBinding.current = { host, canvas: target, key };
  });
  // Frame by frame from the engine's clock, while it moves (and, with a moving background, while it is up). At the
  // frame its in or out is over, drawn again at once, still (or gone), before that frame is shown. Started and
  // stopped as each drawing is put on the page, so no frame paints a move it no longer draws.
  useLayoutEffect(() => {
    // Warm-up and clock jumps paint their fixed frame in the layout effect below.
    if (held) return;
    const moving = phase === 'in' || phase === 'out';
    // Still: frame by frame only for a moving background or a choreography's idle (alpha.28).
    const idle =
      phase === 'still' &&
      (drawing === 'alpha28' ? animation.choreography?.idle !== undefined : tier !== 'standard');
    if (
      !moving &&
      !idle &&
      !replacing &&
      (phase === 'gone' || motion === 'none') &&
      !designForStyle30(shown?.look.style)
    )
      return;
    // Under Black-out or the Wallpaper nobody sees a still one's loop: no frame is asked for (sc-pout). Each frame is
    // the engine's time's, and every drawing paints its moment before it is shown (below), so uncovered it is where it
    // would have been. An in, an out or a takeover runs on (each ends on time), and so does one with light clips
    // (videos keep their time).
    if (covered && !moving && !replacing && !animation.choreography?.light) return;
    if (designForStyle30(shown?.look.style) && !moving && !replacing && !authored30Idle.current) return;
    const draw: Drawing = {
      phase,
      animation,
      units,
      length,
      motion,
      shownAt,
      movement,
      tier,
      reduced,
      drawing,
      replacement: replacing ? replacement : undefined,
      glide,
      layer: shown,
      live29,
      takeoverMs,
    };
    let frame = 0;
    const tick = () => {
      const at = engineNow();
      const t = at - start;
      if (replacing && at - replacement.at >= takeoverMs) {
        flushSync(() => {
          redraw();
          if (replacement.role === 'to') replacement.onEnd?.();
        });
        return;
      }
      if (moving && t >= length) {
        flushSync(redraw);
        return;
      }
      // An alpha.29 template: its own scene's next frame (none until its design has loaded); on while it moves.
      if (templateStyle !== null && phase !== 'gone') {
        const next = templateFrameAt29(templateStyle, templatePhase29(phase, replacing), t, {
          movement,
          tier,
          reduced,
          drawing,
        });
        if (next) templatePaint.current?.(next);
        if (moving || replacing || next?.clock.needsFrame !== false) frame = requestAnimationFrame(tick);
        return;
      }
      if (shown && designForStyle30(shown.look.style)) {
        const more = authored30Paint.current?.(replacing ? at - replacement.at : t);
        if (moving || replacing || more !== false) frame = requestAnimationFrame(tick);
        return;
      }
      const targets = targetsRef.current;
      if (!targets) return;
      // Still, with a moving background: only its pieces move (and a choreography's idle, its parts).
      if (moving || idle || replacing) paintBand(targets, draw, t, at);
      else paintMotion(targets, motion, at - shownAt);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [
    phase,
    start,
    length,
    animation,
    units,
    motion,
    shownAt,
    held,
    movement,
    tier,
    reduced,
    drawing,
    replacing,
    replacement,
    glide,
    templateStyle,
    shown,
    takeoverMs,
    covered,
  ]);
  // After every drawing, before it is shown: as at the moment it was worked out for.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const band = bandRef.current;
    const targets = root && band ? readPaintTargets(root, band, motion, designed) : null;
    if (targets) targets.ornament = ornamentBinding.current?.host ?? null;
    targetsRef.current = targets;
    if (!targets) return;
    // A design keeps its layout when it leaves with a different animation.
    if (designed && !composing) paintDesign(targets);
    paintBand(
      targets,
      {
        phase,
        animation,
        units,
        length,
        motion,
        shownAt,
        movement,
        tier,
        reduced,
        drawing,
        replacement: replacing ? replacement : undefined,
        glide,
        layer: shown,
        live29,
        takeoverMs,
      },
      now - start,
      now,
      held,
    );
  });
  if (!shown || phase === 'gone') return null;
  if (replacement?.role === 'from' && replacement.authored30) return null;
  const authoredDesign30 = designForStyle30(shown.look.style);
  if (authoredDesign30) {
    const drawn = {
      id: authoredDesign30.id,
      layerId: shown.id,
      viewPhase: phase,
      look: shown.look,
      lines: shown.lines,
      phase: replacing ? 'next' : phase === 'still' ? 'rest' : phase,
      previousLines: replacement?.previousLines,
      elapsedMs: replacing ? now - replacement.at : now - start,
      reducedMotion: reduced || environment.frozen,
      onPainter: onAuthored30Painter,
      userLogo: shown.logo ? <LogoPicture media={shown.logo.media} /> : undefined,
    } as const;
    return authoredDesign30.group === 'film' ? (
      <Film30 {...drawn} gpu={environment.gpu} lift={lift} live={!held} />
    ) : (
      <AuthoredLowerThird30 {...drawn} />
    );
  }
  // An alpha.29 template: its own authored scene at the engine's time (template-lower-third.tsx).
  if (isTemplateStyle29(shown.look.style))
    return (
      <TemplateLowerThird29
        shown={shown}
        viewPhase={phase}
        phase={templatePhase29(phase, replacing)}
        elapsedMs={now - start}
        canvas={canvas}
        options={{ movement, tier, reduced: reduced || environment.frozen, drawing }}
        userLogo={shown.logo ? <LogoPicture media={shown.logo.media} /> : undefined}
        onPainter={onTemplatePainter}
      />
    );
  const look = shown.look;
  const size = (canvas.height * look.size) / 100;
  const justify = look.align === 'left' ? 'flex-start' : look.align === 'right' ? 'flex-end' : 'center';
  // The band's fills as solid as its panel needs, painted at rest, to hold its words at the floor (paintedLook29).
  const drawnLook = paintedLook29(look, painted29);
  const style = styleDrawing(drawnLook, size);
  const accent = style.accent ?? (nativeDesigned ? designRule(look, style, size) : null);
  const motionPiecesCss = motionPieces(motion, look);
  // A choreography's flare, inside its panel (alpha.28): light or colour crossing it, or a frame round it.
  const flareKind = animationById(shown.animation).choreography?.flare;
  // A Max template's light, over the panel (alpha.28): never in a thumbnail, nor where a light may not play.
  const lightOf = animationById(shown.animation).choreography?.light;
  const lightEligible =
    !reviewed &&
    designed &&
    frozenAt === undefined &&
    !environment.frozen &&
    !reduced &&
    movement === 'bold' &&
    replacement?.role !== 'from' &&
    environment.scope !== 'operator';
  // The owner removed baked symbols from ALL templates. Keep saved words and the user's separate logo. The
  // neutral old picture anchor has no src, glyph, procedural symbol or graphics context of its own.
  const neutralPictureSlot = lightEligible && lightOf && MAX_LIGHTS[lightOf].shape === 'emblem';
  const light =
    lightEligible && lightOf && MAX_LIGHTS[lightOf].shape === 'strip' && maxLightAllowed() ? lightOf : null;
  const lightClips = light ? MAX_LIGHT_CLIPS[light] : undefined;
  // The sweep is the colour itself: under it, its panel has none of its own.
  const panelCss = (css: Css): Css => (motionIsFill(motion) ? { ...css, background: 'transparent' } : css);
  const side = canvas.width * 0.05;
  // Light or the second colour passing behind the words keeps only as much over their box as leaves them reading
  // (motionWordsShare): the band's words are set inside its padding (an edge-to-edge band's, below), each line's
  // inside its own.
  const showsLiveOrnament = tier !== 'standard' && !reduced && !environment.frozen;
  const showsVector =
    Boolean(reviewed?.lottie) && !replaces29 && movement !== 'calm' && !reduced && !environment.frozen;
  const showsGpu = Boolean(reviewed?.gl) && !reduced && !environment.frozen;
  const bandPadding: Edges = style.fullWidth
    ? [size * 0.3, side + size * 0.6, size * 0.3, side + size * 0.6]
    : pxEdges(style.band['padding']);
  // Each line's glyphs' ink (band pixels; null: none), an authored pixel round it for rounding (E158).
  const inked =
    ink29?.lines.map((line) => (line.ink ? paddedInk29(line.ink, canvas.height / 1080) : null)) ?? [];
  const inkedRects = inked.filter((r): r is LtRect29 => r !== null);
  const bandWords = wordsCap(
    motionWordsShare(motion, look),
    bandPadding,
    style.shape['border'],
    ink29
      ? inkReach29(inked, inside({ x: 0, y: 0, width: ink29.width, height: ink29.height }, bandPadding))
      : undefined,
  );
  // The ornaments passing the words (BAND round 4: D159, E159), in the order drawn, those behind the words first: the
  // moving background (its share settled above), an alpha.29 motion's accent plates, lights and lines (one layer: its
  // runs never lie over one another), the Pro and Max live ray, an item's vector ornament and own shader, and its
  // native faces (under the words where a motion or a takeover raises them, over them where not). Over the words' ink
  // each keeps a share at which, all of them there together, the words read at 4.5:1 over any picture.
  const fromInks = replacing && replacement.role === 'to' ? replacement.share29?.fromInks : undefined;
  const inkColour = (ink: LtInk29): string[] =>
    ink === 'accent'
      ? [look.accent ?? DEFAULT_ACCENT]
      : ink === 'text'
        ? [look.text]
        : ink === 'fromAccent'
          ? [fromInks?.accent ?? look.accent ?? DEFAULT_ACCENT]
          : ink === 'fromText'
            ? [fromInks?.text ?? look.text]
            : [];
  const faces = [reviewedRest?.accent?.kind, reviewedRest?.flare?.kind].flatMap((kind) =>
    kind ? [FACE_LIGHTS[kind] ?? { colour: look.accent ?? DEFAULT_ACCENT, alpha: 1 }] : [],
  );
  const background = motionWordsInks(motion, look);
  const runs29 = motion29 ? ltOrnamentRuns29(scene29) : [];
  const stack: (WordsOrnament29 & {
    readonly of: 'background' | 'overlay' | 'ray' | 'vector' | 'gpu' | 'faces';
  })[] = [
    ...(background
      ? [
          {
            of: 'background' as const,
            ...background,
            // The band's pieces keep the first line's share over every line; a line's own pieces, its own.
            share: inked.map((_, i) =>
              Math.max(motionWordsShare(motion, look), motionWordsShare(motion, look, i)),
            ),
          },
        ]
      : []),
    ...(runs29.length > 0
      ? [{ of: 'overlay' as const, inks: [...new Set(runs29.flat())].flatMap(inkColour), most: 1 }]
      : []),
    ...(showsLiveOrnament
      ? [{ of: 'ray' as const, inks: ['#ffffff'], most: LIVE_RAY_LIGHT * LIVE_ORNAMENT_PEAK, together: true }]
      : []),
    ...(showsVector ? [{ of: 'vector' as const, inks: [VECTOR_INK], most: 1, together: true }] : []),
    ...(showsGpu
      ? [{ of: 'gpu' as const, inks: ['#ffffff', look.accent ?? DEFAULT_ACCENT], most: 1, together: true }]
      : []),
    ...(faces.length > 0
      ? [
          {
            of: 'faces' as const,
            inks: faces.map((face) => face.colour),
            most: 1 - faces.reduce((clear, face) => clear * (1 - face.alpha), 1),
            above: !replacing && !motion29,
            together: true,
          },
        ]
      : []),
  ];
  const stacked = ink29
    ? stackedWordsShares29(
        look.text,
        inked.map((r, i) => (r ? groundUnder(drawnLook, i, painted29) : null)),
        stack,
      )
    : null;
  const shareOf = (of: (typeof stack)[number]['of']): number => {
    const at = stack.findIndex((ornament) => ornament.of === of);
    return at < 0 ? 1 : Math.min(1, ...(stacked?.[at] ?? []));
  };
  const overlayShares = stacked?.[stack.findIndex((ornament) => ornament.of === 'overlay')];
  // A run in no colour of its own (a reading ground's ink only) keeps all of it.
  const overlayCap: LtWordsCap29 | null =
    stacked && overlayShares
      ? {
          lines: inked,
          runs: runs29.map((inks) => (inks.flatMap(inkColour).length > 0 ? overlayShares : [])),
        }
      : null;
  // The live ray is never under the logo either.
  const rayMask = ink29 ? wordsInkMask29(inkedRects, shareOf('ray'), ink29.logo) : undefined;
  const faceShare = shareOf('faces');
  const accentMask = wordsInkMask29(
    inkFrom29(inkedRects, ink29?.accent ?? null),
    ink29?.accent ? faceShare : 1,
  );
  const flareMask = wordsInkMask29(inkFrom29(inkedRects, ink29?.flare ?? null), ink29?.flare ? faceShare : 1);
  const gpuMask = wordsInkMask29(inkedRects, shareOf('gpu'));
  const vectorMask = wordsInkMask29(inkedRects, shareOf('vector'));
  // The logo's square: as tall as the words (the name, then each line 70% of it, 1.25 lines high), at the band's start.
  const logo = shown.logo;
  const slot = size * 1.25 * (1 + 0.7 * Math.max(0, pieces.length - 1));
  return (
    <div
      ref={rootRef}
      data-testid="lower-third-layer"
      data-lt-id={shown.id}
      data-lt-phase={phase}
      data-lt-animation={animation.id}
      data-lt-style={style.style}
      data-lt-motion={motion}
      data-lt-font={look.font}
      data-lt-reviewed={reviewed?.id}
      data-lt-live-tier={tier}
      data-lt-replacement-role={replacing ? replacement.role : undefined}
      style={{
        ...({ '--lt29-pixel': `${String(canvas.height / 1080)}px` } as CSSProperties),
        ...(reviewed
          ? ({
              '--lt29-accent': look.accent ?? DEFAULT_ACCENT,
            } as CSSProperties)
          : {}),
        // An alpha.29 motion's inks (lt-motion-overlay-29.tsx): the reading ground's colour (as solid as the slider
        // says, never under the floor its words read at over any picture) and the words' colour.
        ...(motion29
          ? ({
              '--lt29-ground': lookFill29(look.band, look.bandOpacity, look.text),
              '--lt29-text': look.text,
            } as CSSProperties)
          : {}),
        // The outgoing look's inks for its native faces too, while it draws its own takeover (its overlay has them).
        ...(replacing && replacement.role === 'to' && replacement.share29?.fromInks
          ? ltFromInkStyle29(replacement.share29.fromInks)
          : {}),
        position: 'absolute',
        left: 0,
        right: 0,
        bottom,
        transform:
          liftGlideTransform(
            liftGlideOffset(environment.frozen || reduced || replacing ? null : glide, now),
          ) || undefined,
        display: 'flex',
        justifyContent: justify,
        padding: style.fullWidth ? 0 : `0 ${String(side)}px`,
        pointerEvents: 'none',
        // Its own stacking, kept to itself: the words and logo it raises above its ornaments are never raised above
        // what the screen draws after it (messages, the Wallpaper, black-out). While an item draws its own takeover,
        // the pair shares one stacking (the pair keeps it to itself): the outgoing words stay above the incoming
        // ground until they are gone, and every word above every ground and ornament (sweep A178).
        isolation: replacing && replacement.share29 ? undefined : 'isolate',
      }}
    >
      <div
        ref={bandRef}
        data-lt-band=""
        style={{
          position: 'relative',
          ...(style.fullWidth
            ? { width: '100%', padding: `${String(size * 0.3)}px ${String(side + size * 0.6)}px` }
            : { ...(style.band as CSSProperties), maxWidth: canvas.width * 0.9 }),
          fontSize: size,
          color: look.text,
          fontWeight: look.weight,
          textAlign: look.align === 'centre' ? 'center' : look.align,
          lineHeight: 1.25,
          ...(logo ? { display: 'flex', alignItems: 'center', gap: size * 0.45 } : {}),
        }}
      >
        {/* A Max item's GPU volumes: behind every reading ground (the panel, line grounds, overlay and words). */}
        {volume29.element}
        {style.fill !== 'lines' &&
          (designed ? (
            <div data-lt-design-panel="" style={{ position: 'absolute', inset: 0 }}>
              <Shape css={panelCss(style.shape)} pieces={motionPiecesCss} index={0} words={bandWords}>
                {flareKind && !reviewed && (
                  <div aria-hidden="true" data-lt-flare="" style={flareCss(flareKind, look)} />
                )}
              </Shape>
            </div>
          ) : (
            <Shape css={panelCss(style.shape)} pieces={motionPiecesCss} index={0} words={bandWords} />
          ))}
        {/* Above the reading grounds, below the words and the logo (they stack over it, below). */}
        {motion29 && <LtMotionOverlay29 id={motion29.id} nodes={scene29} from={fromInks} cap={overlayCap} />}
        {light && lightClips && (
          <div
            aria-hidden="true"
            data-lt-light={light}
            data-lt-light-shape={MAX_LIGHTS[light].shape}
            style={LIGHT_BOX}
          >
            {LIGHT_CLIPS.map((clip) => (
              <video
                key={clip}
                ref={letGoWhenGone}
                data-lt-light-clip={clip}
                src={lightClips[clip]}
                muted
                playsInline
                preload="auto"
                loop={clip === 'loop'}
                style={LIGHT_VIDEO}
              />
            ))}
          </div>
        )}
        {neutralPictureSlot && (
          <div
            aria-hidden="true"
            data-lt-light-shape="emblem"
            data-lt-neutral-picture-slot=""
            style={LIGHT_EMBLEM}
          />
        )}
        {showsLiveOrnament && (
          <div
            aria-hidden="true"
            data-lt-live-ornament=""
            style={{
              position: 'absolute',
              inset: 0,
              overflow: 'hidden',
              opacity: 0,
              pointerEvents: 'none',
              ...rayMask,
            }}
          >
            <div
              data-lt-live-ray=""
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: '25%',
                background: 'linear-gradient(105deg, transparent, rgba(255,255,255,.4), transparent)',
              }}
            />
          </div>
        )}
        {reviewed?.lottie &&
          showsVector &&
          (vectorMask ? (
            <div
              aria-hidden="true"
              data-lt29-words-cap=""
              style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none', ...vectorMask }}
            >
              <NativeVectorOrnament29 kind={reviewed.lottie} />
            </div>
          ) : (
            <NativeVectorOrnament29 kind={reviewed.lottie} />
          ))}
        {showsGpu && (
          <div
            aria-hidden="true"
            data-lt-gpu-face=""
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: GPU_FACE_Z, ...gpuMask }}
          >
            <canvas
              key={canvasGeneration}
              ref={ornamentCanvas}
              aria-hidden="true"
              data-lt-reviewed-canvas=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                opacity: 0,
                pointerEvents: 'none',
              }}
            />
          </div>
        )}
        {reviewed ? (
          <>
            <div
              aria-hidden="true"
              data-lt-accent=""
              data-lt-reviewed-accent=""
              data-lt29-kind={reviewedRest?.accent?.kind ?? ''}
              style={accentMask}
            />
            <div
              aria-hidden="true"
              data-lt-flare=""
              data-lt-reviewed-flare=""
              data-lt29-kind={reviewedRest?.flare?.kind ?? ''}
              style={flareMask}
            />
          </>
        ) : (
          accent && <div aria-hidden="true" data-lt-accent="" style={accent} />
        )}
        {logo && (
          <div
            aria-hidden="true"
            data-lt-logo=""
            style={{
              position: 'relative',
              flex: 'none',
              width: slot,
              height: slot,
              // Above every ornament: a motion's overlay (1), and a design's line grounds, which move with their
              // lines and would otherwise pass over it, being drawn after it (BASICS point 12).
              zIndex: replacing ? 3 : motion29 ? 2 : 1,
            }}
          >
            <LogoPicture media={logo.media} />
          </div>
        )}
        <Words logo={logo !== undefined}>
          {pieces.map((line, i) => {
            const text = line.map((p) => p.text).join('');
            const lang = detectLang(text);
            const own = style.line(i);
            // A line on its own block of colour: its words are set inside the block's padding.
            const lineBox = ink29?.lines[i]?.box;
            const lineInk = inked[i] ?? null;
            const lineWords =
              style.fill === 'lines'
                ? wordsCap(
                    motionWordsShare(motion, look, i),
                    pxEdges(own['padding']),
                    0,
                    lineBox && lineInk
                      ? inkReach29([lineInk], inside(lineBox, pxEdges(own['padding'])))
                      : undefined,
                  )
                : null;
            const words = line.map((p, j): ReactNode =>
              p.unit === null ? (
                <span key={j}>{p.text}</span>
              ) : (
                <span
                  key={j}
                  data-lt-unit={p.unit}
                  style={{
                    display: animation.unit === 'line' ? 'block' : 'inline-block',
                    // A long line goes on under itself when it comes in by line, too: 'pre' ran it out of the band. A
                    // word or a letter keeps the room of a space at its end ('break-spaces'); at the end of a line
                    // that room is none ('pre-wrap'), as in words that come in whole.
                    whiteSpace: designed || animation.unit === 'line' ? 'pre-wrap' : 'break-spaces',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {p.text}
                </span>
              ),
            );
            return (
              <div
                key={i}
                data-lt-line=""
                lang={textLang(text)}
                dir="auto"
                style={{
                  position: 'relative',
                  // A design's line keeps its words' box, room and all (below), to itself: the box's margins never
                  // join the next line's, so nothing moves for the room.
                  ...(designed ? { display: 'flow-root' } : {}),
                  fontFamily: fontFamilyFor(look.font, lang),
                  overflowWrap: 'anywhere',
                  fontSize: i === 0 ? size : size * 0.7,
                  ...(style.textShadow ? { textShadow: style.textShadow } : {}),
                  ...(own as CSSProperties),
                  ...(style.fill === 'lines' && (designed || motionIsFill(motion))
                    ? { background: 'transparent' }
                    : {}),
                  ...(designed && style.style === 'underline' ? { borderBottomColor: 'transparent' } : {}),
                }}
              >
                {designed ? (
                  <>
                    {style.fill === 'lines' && (
                      <div data-lt-design-line={i} style={{ position: 'absolute', inset: 0 }}>
                        <Shape
                          css={panelCss({
                            background: own['background'] ?? 'transparent',
                            borderRadius: own['borderRadius'] ?? 0,
                          })}
                          pieces={motionPiecesCss}
                          index={i}
                          words={lineWords}
                        />
                      </div>
                    )}
                    <div
                      data-lt-reviewed-mask={reviewed ? i : undefined}
                      data-lt-word-face=""
                      style={{
                        position: 'relative',
                        // Above every ornament, the next line's ground included (drawn after these words).
                        zIndex: replacing ? 3 : motion29 ? 2 : 1,
                        overflow: 'hidden',
                        // Room past the words, taken back by the margin so nothing moves: their line box is the
                        // Latin font's, and the tops and tails of Gujarati and Hindi vowel signs, and the words
                        // style's dark halo, reach past it.
                        padding: '0.35em',
                        margin: '-0.35em',
                        ...(!composing ? { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } : {}),
                      }}
                    >
                      {reviewed ? (
                        <div
                          data-lt-reviewed-words={i}
                          style={{
                            position: 'relative',
                            display: 'inline-block',
                            zIndex: 1,
                            ...(i > 0 && reviewedRest?.role?.bar
                              ? { color: reviewedRoleInk(look.text, look.accent ?? DEFAULT_ACCENT) }
                              : {}),
                          }}
                        >
                          {i > 0 && reviewedRest?.role?.bar && (
                            <span
                              aria-hidden="true"
                              style={{
                                position: 'absolute',
                                inset: '-0.08em -0.25em',
                                background: look.accent ?? DEFAULT_ACCENT,
                                borderRadius: '0.07em',
                                zIndex: -1,
                              }}
                            />
                          )}
                          {words}
                          {i === 0 && (
                            <span
                              aria-hidden="true"
                              data-lt-reviewed-caret=""
                              style={{
                                position: 'absolute',
                                inset: '10% 0',
                                pointerEvents: 'none',
                                opacity: 0,
                                // Behind the letters it types, as the role bar (BASICS point 12: words above every
                                // ornament); this box is their own stacking context, so it stays above the panel.
                                zIndex: -1,
                              }}
                            >
                              <span
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  top: 0,
                                  bottom: 0,
                                  width: '0.075em',
                                  marginLeft: '0.06em',
                                  background: look.accent ?? DEFAULT_ACCENT,
                                }}
                              />
                            </span>
                          )}
                        </div>
                      ) : (
                        words
                      )}
                    </div>
                  </>
                ) : style.fill === 'lines' ? (
                  <>
                    {/* Each line its own block of colour: the moving background in each, under its words. */}
                    <Shape
                      css={{ borderRadius: own['borderRadius'] ?? 0 }}
                      pieces={motionPiecesCss}
                      index={i}
                      words={lineWords}
                    />
                    <div style={{ position: 'relative' }}>{words}</div>
                  </>
                ) : (
                  words
                )}
              </div>
            );
          })}
        </Words>
      </div>
    </div>
  );
}

export type LowerThirdViewProps = Omit<Parameters<typeof LowerThirdPicture>[0], 'replacement'> & {
  /** Runtime predecessor of the existing Take action; no saved-template or operator-control field. */
  takeover?: LowerThirdTakeover | null;
  /**
   * The Takes into the one up, or the one just hidden (EngineState.lowerThirdTakeovers, most recent first): a rapid
   * Take carries a running handover on, and a hide during one takes both out together.
   */
  takeovers?: readonly LowerThirdTakeover[] | null;
};

/**
 * Hidden while a handover into it runs: both, as they are drawn, go out together in this long a fade (Standard's
 * out), the handover running on under it; then neither.
 */
const PAIR_OUT_MS = 180;

/** Two landed pictures share a single replacement clock. Only their paint grounds change geometry. */
export function LowerThirdView(props: LowerThirdViewProps) {
  const pair = useRef<HTMLDivElement>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const to = props.layer;
  const state = props.takeover;
  // The one a handover is into: the one up, or one hidden while a handover into it ran (below).
  const leaving = to === null ? props.off : null;
  const into = to ?? leaving?.layer ?? null;
  const tier = into ? lowerThirdLiveTier(into) : 'standard';
  const hasInput = to !== null || props.off !== null;
  const environment = useReviewedEnvironment(
    hasInput,
    props.preview ?? false,
    props.movement ?? 'bold',
    props.played ?? false,
  );
  useEffect(
    () =>
      hasInput && props.frozenAt === undefined && !environment.frozen && !props.reduced
        ? onClockJump(redraw)
        : undefined,
    [hasInput, props.frozenAt, environment.frozen, props.reduced],
  );
  // Whether one hands over to another on this screen, and how long a handover into one is here.
  const handsOver = (outgoing: LowerThirdLayer, incoming: LowerThirdLayer) =>
    outgoing.id !== incoming.id &&
    resolveLowerThirdTier(outgoing).drawing !== 'alpha28' &&
    // A template draws its own authored scene: A goes at once and B plays its in (HANDOVER §10b), either way round.
    !isTemplateStyle29(outgoing.look.style) &&
    !isTemplateStyle29(incoming.look.style) &&
    (lowerThirdLiveTier(incoming) !== 'standard' || Boolean(designForStyle30(incoming.look.style))) &&
    !props.reduced &&
    showsOn(incoming.where, props.place) &&
    showsOn(outgoing.where, props.place);
  const lengthOf = (incoming: LowerThirdLayer) =>
    takeoverLength29(
      incoming,
      { movement: environment.movement, tier: lowerThirdLiveTier(incoming), reduced: props.reduced },
      resolveLowerThirdTier(incoming).drawing,
    );
  // The Takes into it: the engine's list where it is this Take's, else the one predecessor (a hide keeps only the list).
  const listed = props.takeovers?.[0]?.toId === into?.id ? props.takeovers : null;
  const chain =
    to !== null && state?.toId === to.id
      ? listed && listed[0]?.at === state.at
        ? listed
        : [state]
      : leaving
        ? listed
        : null;
  const drawn = into && chain ? drawnTakeover29(chain, into, handsOver, lengthOf) : null;
  const eligible = to !== null && drawn !== null;
  // The incoming item draws its own takeover where it owns one (alpha.29); both pictures share its state.
  const toDrawing = into ? resolveLowerThirdTier(into).drawing : undefined;
  const takeoverMs = takeoverLength29(
    into,
    { movement: environment.movement, tier, reduced: props.reduced },
    toDrawing,
  );
  const now = props.frozenAt ?? engineNow();
  // The Movement at the newest Take, kept for its holds: a switch part-way through neither drops one held (Calm to
  // Bold, a template and a tiered one) nor brings back one already gone (sc-trproof's review of 2967c73d3f, finding 3).
  // A Take time that is not finite is none to it: a NaN never equals itself, so the latch below was set again on every
  // draw, a loop React ends only by throwing (sc-review-2's N1).
  const newestAt = chain?.[0]?.at;
  const newestTake = typeof newestAt === 'number' && Number.isFinite(newestAt) ? newestAt : null;
  const [latched, latch] = useState({ at: newestTake, movement: environment.movement });
  if (latched.at !== newestTake) latch({ at: newestTake, movement: environment.movement });
  const holdMovement = latched.at === newestTake ? latched.movement : environment.movement;
  // Where a template takes over or is taken over (no handover: HANDOVER §10b), each one taken stays whole and still
  // under the one that took it until that one's in is over, then goes at once (heldUnder29). Going at once at the Take
  // let the picture behind show through: a flash over a bright one. Calm, either way round: flash-29-calm,
  // lt29-orthogonal-weave 4 swings a second. Bold, template over template: flash-29-bright and flash-29-screens,
  // lt29-open-interval 3, the limit with no margin, on the hall, the stream and a key (the lead's rulings of 16 Dec 2026:
  // a photosensitivity limit outranks the look). Bold keeps "A goes at once, B plays its in" between a template and a
  // tiered lower third; Reduce motion has no in to wait for.
  const holds = (outgoing: LowerThirdLayer, incoming: LowerThirdLayer) =>
    !environment.frozen &&
    !props.reduced &&
    outgoing.id !== incoming.id &&
    (holdMovement === 'calm'
      ? isTemplateStyle29(outgoing.look.style) || isTemplateStyle29(incoming.look.style)
      : isTemplateStyle29(outgoing.look.style) && isTemplateStyle29(incoming.look.style)) &&
    resolveLowerThirdTier(outgoing).drawing !== 'alpha28' &&
    resolveLowerThirdTier(incoming).drawing !== 'alpha28' &&
    showsOn(outgoing.where, props.place) &&
    showsOn(incoming.where, props.place);
  const inLength = (incoming: LowerThirdLayer) =>
    liveLength29(incoming, animationById(incoming.animation), 'in', 0, {
      movement: holdMovement,
      tier: lowerThirdLiveTier(incoming),
      drawing: resolveLowerThirdTier(incoming).drawing,
    });
  const heldAt = (at: number) =>
    into && chain && drawn === null ? heldUnder29(chain, into, holds, inLength, at) : [];
  // Hidden while the handover into it ran here, or while one was held under it: all go out together, from as they are
  // (no jump), then none.
  const heldAtHide = leaving && props.frozenAt === undefined ? heldAt(leaving.at) : [];
  const pairOutAt =
    leaving &&
    !environment.frozen &&
    props.frozenAt === undefined &&
    ((drawn && leaving.at - drawn.at < takeoverMs) || heldAtHide.length > 0)
      ? leaving.at
      : null;
  const pairOut = pairOutAt !== null && now < pairOutAt + PAIR_OUT_MS;
  const heldNow = to !== null ? heldAt(now) : [];
  const held = pairOut ? heldAtHide : heldNow;
  const heldUntil = pairOut || heldNow.length === 0 ? null : Math.min(...heldNow.map((h) => h.until));
  const incoming29 = eligible || pairOut ? layerMotion29(into, tier, toDrawing) : null;
  const outgoing = drawn?.from;
  const share29 = useMemo<LtTakeoverShare29 | undefined>(
    () =>
      incoming29?.owns.includes('takeover') && outgoing
        ? createLtTakeoverShare29(incoming29, outgoing.look)
        : undefined,
    [incoming29, outgoing],
  );
  const active =
    (eligible || pairOut) && drawn !== null && !environment.frozen && now - drawn.at < takeoverMs;
  useLayoutEffect(() => {
    if (heldUntil === null || props.frozenAt !== undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      const left = heldUntil - engineNow();
      if (left <= 0) redraw();
      // eslint-disable-next-line no-restricted-syntax -- decides no frame: only asks for a drawing once B's in (the engine's time) is over
      else timer = setTimeout(settle, left + 1);
    };
    settle();
    return () => clearTimeout(timer);
  }, [heldUntil, props.frozenAt]);
  useLayoutEffect(() => {
    const element = pair.current;
    if (pairOutAt === null || !element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      const left = pairOutAt + PAIR_OUT_MS - engineNow();
      if (left <= 0) redraw();
      // eslint-disable-next-line no-restricted-syntax -- decides no frame: only asks for a drawing once the fade (the engine's time) is over
      else timer = setTimeout(settle, left + 1);
    };
    settle();
    if (typeof element.animate !== 'function') return () => clearTimeout(timer);
    // eslint-disable-next-line no-restricted-syntax -- seeked to the engine's time below and at every clock jump, paused when held
    const fade = element.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: PAIR_OUT_MS,
      fill: 'forwards',
    });
    // A screen that got the hide late is that far into the fade.
    const seek = () => {
      fade.currentTime = Math.min(PAIR_OUT_MS, Math.max(0, engineNow() - pairOutAt));
      if (clockHeld()) fade.pause();
    };
    seek();
    const unjump = onClockJump(seek);
    return () => {
      clearTimeout(timer);
      unjump();
      fade.cancel();
    };
  }, [pairOutAt]);
  useLayoutEffect(() => {
    const from = pair.current?.querySelector<HTMLElement>('[data-lt-replacement-role="from"] [data-lt-band]');
    const incoming = pair.current?.querySelector<HTMLElement>(
      '[data-lt-replacement-role="to"] [data-lt-band]',
    );
    if (!from || !incoming || !eligible || incoming.offsetWidth === 0 || incoming.offsetHeight === 0) return;
    const local = (element: HTMLElement) => {
      let x = 0,
        y = 0;
      for (
        let part: HTMLElement | null = element;
        part && part !== pair.current;
        part = part.offsetParent instanceof HTMLElement ? part.offsetParent : null
      ) {
        x += part.offsetLeft;
        y += part.offsetTop;
      }
      return { x, y, width: element.offsetWidth, height: element.offsetHeight };
    };
    const root = incoming.closest<HTMLElement>('[data-lt-replacement-role="to"]');
    if (!root) return;
    const geometry = lowerThirdTakeoverGeometry(
      local(from),
      local(incoming),
      Number(
        from.closest<HTMLElement>('[data-lt-replacement-role="from"]')?.dataset['ltReplacementGlide'] ?? 0,
      ),
      Number(root.dataset['ltReplacementGlide'] ?? 0),
    );
    if (!geometry) return;
    // Bounds are read once at this React layout commit (word/look/size changes), never by an animation frame.
    root.style.setProperty('--lt-take-x', `${String(geometry.x)}px`);
    root.style.setProperty('--lt-take-y', `${String(geometry.y)}px`);
    root.style.setProperty('--lt-take-sx', String(geometry.scaleX));
    root.style.setProperty('--lt-take-sy', String(geometry.scaleY));
  }, [
    eligible,
    state,
    to,
    props.canvas.width,
    props.canvas.height,
    props.lift,
    props.bandSince,
    props.bandOff,
  ]);
  if (!hasInput) return null;
  // Its fade over: neither is drawn (its own out is never played after it).
  if (pairOutAt !== null && !pairOut) return null;
  return (
    <div
      ref={pair}
      data-lt-replacement-pair={(eligible || pairOut) && drawn ? '' : undefined}
      data-lt-pair-out={pairOut ? '' : undefined}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        // The two bands' one stacking while an item draws its own takeover (each band's own otherwise), kept to the
        // pair: never above what the screen draws after it.
        isolation: 'isolate',
        ...(pairOut && { opacity: Math.min(1, Math.max(0, 1 - (now - pairOutAt) / PAIR_OUT_MS)) }),
      }}
    >
      {/* One keyed list, bottom first: a picture keeps its instance as it goes from up to held under the next, or to a
          handover's "from" (React matches keys within one list only). Drawn anew, its ornament's canvas and its logo
          would start blank, a blink at the Take (sc-trproof's review of 2967c73d3f). */}
      {[
        ...(active
          ? [
              <LowerThirdPicture
                key={drawn.from.id}
                {...props}
                layer={drawn.from}
                off={null}
                replacement={{
                  role: 'from',
                  at: drawn.at,
                  tier,
                  ms: takeoverMs,
                  share29,
                  authored30: Boolean(designForStyle30(into?.look.style)),
                }}
              />,
            ]
          : held.map((h) => <LowerThirdPicture key={h.layer.id} {...props} layer={h.layer} off={null} />)),
        <LowerThirdPicture
          key={into?.id}
          {...props}
          {...(pairOut && { layer: leaving?.layer ?? null, off: null })}
          replacement={
            (eligible || pairOut) && drawn
              ? {
                  role: 'to',
                  at: drawn.at,
                  tier,
                  onEnd: redraw,
                  ms: takeoverMs,
                  share29,
                  previousLines: drawn.from.lines,
                }
              : undefined
          }
        />,
      ]}
    </div>
  );
}

/** The words: beside a logo, in a block of their own; without one, as they always were. */
function Words({ logo, children }: { logo: boolean; children: ReactNode }) {
  return logo ? (
    <div data-lt-words="" style={{ position: 'relative', flex: '1 1 auto', minWidth: 0 }}>
      {children}
    </div>
  ) : (
    <>{children}</>
  );
}
