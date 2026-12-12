import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { LowerThirdLayer } from '../../../shared/engine/state';
import type { AnimationFrame, LowerThirdAnimation } from '../../../shared/lower-third-animations';
import {
  animationById,
  animationFrame,
  animationLength,
  cutIntoUnits as cut,
  heldFrame,
  REST,
} from '../../../shared/lower-third-animations';
import { flareCss } from '../../../shared/lower-third-choreographies';
import { MAX_LIGHTS } from '../../../shared/lower-third-max';
import { maxLightAllowed } from './max-light-allowed';
import { LIGHT_CLIPS, MAX_LIGHT_CLIPS, paintLight } from './max-light';
import {
  type Css,
  DEFAULT_ACCENT,
  type LowerThirdMotion,
  motionAt,
  motionIsFill,
  motionPieces,
  type StyleDrawing,
  styleDrawing,
} from '../../../shared/lower-third-styles';
import { type LowerThirdLook, shownLines, showsOn } from '../../../shared/lower-thirds';
import { mediaUrl } from '../../../shared/media';
import { useMediaAttempt } from './media-attempts';
import { PreviewPicture, usePreviewsOnly } from './previews';
import type { Size } from '../../../shared/scaling';
import { clockHeld, engineNow, onClockJump } from './clock';
import { fontFamilyFor } from './fonts';
import { paintLowerThirdPose } from './lower-third-paint';
import { liftGlideOffset, liftGlideTransform, useBandGlide, useLiftGlide } from './lift-glide';
import { detectLang } from '../../../shared/text-runs';
import { textLang } from './lang';

/*
 * A lower third from the Lower Thirds panel (Session 44, shared/lower-thirds.ts), on the picture it is for: the
 * hall's screens, the stream (and a key and fill pair) or both. It comes in from when it went up and goes out
 * from when it was hidden, each frame worked out from the engine's clock by its animation
 * (shared/lower-third-animations.ts), so every screen, key and fill and the stream draw the same frame; only
 * opacity, transform and clip-path move (and a blur, the studio's blurs). Clear all takes it off at once; Black-out
 * and the Logo cover it, as they cover the slide. The editor's preview draws the same, on the window's own clock.
 * Each drawing works out what it draws from the engine's time (Session 51), the moment its in or out is over too,
 * whatever frames its window gets.
 *
 * The Lower Thirds studio (Session 55, Part 16): the style its words sit in (shared/lower-third-styles.ts), drawn as
 * a shape behind the band (or behind each line), a moving background inside it, its pieces moved frame by frame by
 * the time since it went up while it is up, a font of the studio's, and an out of its own, played backwards. One
 * made before the studio is a box with no moving background, going out the way it came: drawn as before.
 *
 * A logo (alpha.28): the library's picture, whole, in a square as tall as the words at the start of the band, the
 * words beside it. One <img> (never a CSS background), moved with the panel, or on its own beat (Pro and Max).
 */

type Phase = 'in' | 'still' | 'out' | 'gone';
interface Run {
  layer: LowerThirdLayer | null;
  phase: Phase;
  start: number;
}

/** How a lower third goes out: its own out, or its in played backwards. */
export const outAnimationOf = (
  layer: Pick<LowerThirdLayer, 'animation' | 'outAnimation'>,
): LowerThirdAnimation => animationById(layer.outAnimation ?? layer.animation);

/** How many units of its kind (lines, words or letters) a lower third's words have, for its animation's length. */
export const unitCount = (lines: readonly string[], a: LowerThirdAnimation): number =>
  cut(shownLines(lines), a).units;

/** What to draw at `now`: one up (coming in, or still), one going (out), or nothing. */
function runFor(
  layer: LowerThirdLayer | null,
  off: { layer: LowerThirdLayer; at: number } | null,
  place: 'hall' | 'stream',
  now: number,
): Run {
  if (layer && showsOn(layer.where, place)) {
    const a = animationById(layer.animation);
    const { units } = cut(shownLines(layer.lines), a);
    const phase = now - layer.shownAt >= animationLength(a, 'in', units) ? 'still' : 'in';
    return { layer, phase, start: layer.shownAt };
  }
  if (off && showsOn(off.layer.where, place)) {
    const a = outAnimationOf(off.layer);
    const { units } = cut(shownLines(off.layer.lines), a);
    if (now - off.at < animationLength(a, 'out', units))
      return { layer: off.layer, phase: 'out', start: off.at };
  }
  return { layer: null, phase: 'gone', start: 0 };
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
  flare: HTMLElement | null;
  /** The logo's square (alpha.28). */
  logo: HTMLElement | null;
  /** A Max template's light clips (alpha.28): in, out and loop. */
  light: HTMLVideoElement[];
  lines: PaintPart[];
  pieces: PaintPart[];
  piecesPerPanel: number;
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
    accent: designed ? band.querySelector<HTMLElement>('[data-lt-accent]') : null,
    panel: designed ? band.querySelector<HTMLElement>('[data-lt-design-panel]') : null,
    flare: designed ? band.querySelector<HTMLElement>('[data-lt-flare]') : null,
    logo: designed ? band.querySelector<HTMLElement>('[data-lt-logo]') : null,
    light: designed ? Array.from(band.querySelectorAll<HTMLVideoElement>('video[data-lt-light-clip]')) : [],
    lines: designed ? indexedParts(band, 'data-lt-design-line') : [],
    pieces,
    piecesPerPanel: pieces.filter(({ element }) => element.dataset['ltPanel'] === '0').length,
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
function paintFrame(targets: PaintTargets, animation: LowerThirdAnimation, frame: AnimationFrame): void {
  paintLowerThirdPose(targets.band.style, frame.box);
  if (animation.composition) paintDesign(targets, frame);
  for (const { element, index } of targets.units) paintLowerThirdPose(element.style, frame.unit(index));
}

/**
 * Paint the band, words and background for the current engine frame, and a Max template's light (alpha.28): its clip
 * for this part where one is ready, its flare (its Pro version) where none is. Held: the clip stands at its frame.
 */
function paintBand(targets: PaintTargets, drawing: Drawing, t: number, now: number, held = false): void {
  paintBandParts(targets, drawing, t, now);
  if (targets.light.length === 0) return;
  const { phase, animation, units, shownAt } = drawing;
  const light = animation.choreography?.light;
  const clip = !light ? null : phase === 'in' || phase === 'out' ? phase : phase === 'still' ? 'loop' : null;
  const ms = clip === 'loop' ? now - shownAt - animationLength(animation, 'in', units) : t;
  const showing = light ? paintLight(targets.light, light, clip, Math.max(0, ms), shownAt, held) : false;
  if (!light)
    for (const video of targets.light) {
      video.style.opacity = '0';
      if (!video.paused) video.pause();
    }
  if (showing && targets.flare) targets.flare.style.opacity = '0';
}

function paintBandParts(
  targets: PaintTargets,
  { phase, animation, units, length, motion, shownAt }: Drawing,
  t: number,
  now: number,
): void {
  const { root, band, units: unitElements } = targets;
  const moving = phase === 'in' || phase === 'out';
  const at = moving ? String(Math.round(Math.min(t, length))) : '';
  if (root.dataset['ltAt'] !== at) root.dataset['ltAt'] = at;
  if (phase !== 'gone') paintMotion(targets, motion, now - shownAt);
  // Still, a choreography rests where its in ended, or moves gently (its idle, alpha.28).
  const held =
    !moving && phase !== 'gone'
      ? heldFrame(animation, now - shownAt - animationLength(animation, 'in', units), units)
      : null;
  if (held) {
    paintFrame(targets, animation, held);
    return;
  }
  if (!moving) {
    paintLowerThirdPose(band.style, REST);
    for (const { element } of unitElements) paintLowerThirdPose(element.style, REST);
    if (animation.composition) paintDesign(targets);
    return;
  }
  paintFrame(targets, animation, animationFrame(animation, phase, t, units));
}

/** A shape of colour (the band's, or a line's), with the moving background's pieces inside it (and a flare). */
function Shape({
  css,
  pieces,
  index,
  children,
}: {
  css: Css;
  pieces: Css[];
  index: number;
  children?: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      data-lt-shape=""
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...(css as CSSProperties) }}
    >
      {pieces.map((piece, i) => (
        <div
          key={i}
          data-lt-piece={i}
          data-lt-panel={index}
          style={{ ...(piece as CSSProperties), pointerEvents: 'none' }}
        />
      ))}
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
/**
 * A Max emblem (480 x 480: a diya, a lotus) on top of its band's start, a little past it, its square 1.2 times the
 * band's height: clear of the words, and on the screen however near its edge the band starts.
 */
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

export function LowerThirdView({
  layer,
  off,
  canvas,
  place,
  lift = 0,
  bandSince,
  bandOff,
  frozenAt,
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
   * `lift` as the band comes in (render/lift-glide.ts). Left out: no move.
   */
  bandSince?: number | undefined;
  /**
   * When the standard messages' band went (the engine's clock, state.standardBandOff), while none is up: one on air
   * then moves back down from where it was drawn then (render/lift-glide.ts). Left out: no move.
   */
  bandOff?: number | undefined;
  /** A template thumbnail paints one frame at this clock time. */
  frozenAt?: number | undefined;
}) {
  // Drawn again when the clock jumps (a test holding it, the warm-up, a node's or a phone's clock set) and at the
  // frame its in or out is over (below). Every drawing, whatever asked for it, draws what the engine's time says now.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => (frozenAt === undefined ? onClockJump(redraw) : undefined), [frozenAt]);
  const held = frozenAt !== undefined || clockHeld();
  const now = frozenAt ?? engineNow();
  const run = runFor(layer, off, place, now);
  // The words and look follow the layer (one changed while up keeps its time).
  const shown = run.layer;
  const { phase, start } = run;
  // Going out: its own out (the studio's), or its in played backwards.
  const animation = shown && phase === 'out' ? outAnimationOf(shown) : animationById(shown?.animation ?? '');
  const { pieces, units } = cut(shownLines(shown?.lines ?? []), animation);
  const composing = animation.composition !== undefined;
  const designed =
    composing ||
    (phase === 'out' && shown !== null && animationById(shown.animation).composition !== undefined);
  const bandRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const targetsRef = useRef<PaintTargets | null>(null);
  const length = phase === 'in' || phase === 'out' ? animationLength(animation, phase, units) : 0;
  const motion: LowerThirdMotion = shown?.look.motion ?? 'none';
  const shownAt = shown?.shownAt ?? 0;
  // Clear of the standard band: laid out at its place at once, moved up to it as the band comes in (alpha.27).
  const own = shown ? (canvas.height * shown.look.bottom) / 100 : 0;
  const bottom = Math.max(own, lift);
  // Where it was drawn when the band went: it moves back down from there, from part way up if the band went before it
  // was up (the A wave). Kept from the drawing before: where it was laid out and how it was moving (useBandGlide).
  const glide = useBandGlide({ shown: shown !== null, own, bottom, shownAt, bandSince, bandOff });
  useLiftGlide(rootRef, glide);
  // Frame by frame from the engine's clock, while it moves (and, with a moving background, while it is up). At the
  // frame its in or out is over, drawn again at once, still (or gone), before that frame is shown. Started and
  // stopped as each drawing is put on the page, so no frame paints a move it no longer draws.
  useLayoutEffect(() => {
    // Warm-up and clock jumps paint their fixed frame in the layout effect below.
    if (held) return;
    const moving = phase === 'in' || phase === 'out';
    // Still: frame by frame only for a moving background or a choreography's idle (alpha.28).
    const idle = phase === 'still' && animation.choreography?.idle !== undefined;
    if (!moving && !idle && (phase === 'gone' || motion === 'none')) return;
    const drawing = { phase, animation, units, length, motion, shownAt };
    let frame = 0;
    const tick = () => {
      const at = engineNow();
      const t = at - start;
      if (moving && t >= length) {
        flushSync(redraw);
        return;
      }
      const targets = targetsRef.current;
      if (!targets) return;
      // Still, with a moving background: only its pieces move (and a choreography's idle, its parts).
      if (moving || idle) paintBand(targets, drawing, t, at);
      else paintMotion(targets, motion, at - shownAt);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [phase, start, length, animation, units, motion, shownAt, held]);
  // After every drawing, before it is shown: as at the moment it was worked out for.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const band = bandRef.current;
    const targets = root && band ? readPaintTargets(root, band, motion, designed) : null;
    targetsRef.current = targets;
    if (!targets) return;
    // A design keeps its layout when it leaves with a different animation.
    if (designed && !composing) paintDesign(targets);
    paintBand(targets, { phase, animation, units, length, motion, shownAt }, now - start, now, held);
  });
  if (!shown || phase === 'gone') return null;
  const look = shown.look;
  const size = (canvas.height * look.size) / 100;
  const justify = look.align === 'left' ? 'flex-start' : look.align === 'right' ? 'flex-end' : 'center';
  const style = styleDrawing(look, size);
  const accent = style.accent ?? (designed ? designRule(look, style, size) : null);
  const motionPiecesCss = motionPieces(motion, look);
  // A choreography's flare, inside its panel (alpha.28): light or colour crossing it, or a frame round it.
  const flareKind = animationById(shown.animation).choreography?.flare;
  // A Max template's light, over the panel (alpha.28): never in a thumbnail, nor where a light may not play.
  const lightOf = animationById(shown.animation).choreography?.light;
  const light = designed && frozenAt === undefined && lightOf && maxLightAllowed() ? lightOf : null;
  // The sweep is the colour itself: under it, its panel has none of its own.
  const panelCss = (css: Css): Css => (motionIsFill(motion) ? { ...css, background: 'transparent' } : css);
  const side = canvas.width * 0.05;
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
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom,
        transform: liftGlideTransform(liftGlideOffset(glide, now)) || undefined,
        display: 'flex',
        justifyContent: justify,
        padding: style.fullWidth ? 0 : `0 ${String(side)}px`,
        pointerEvents: 'none',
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
        {style.fill !== 'lines' &&
          (designed ? (
            <div data-lt-design-panel="" style={{ position: 'absolute', inset: 0 }}>
              <Shape css={panelCss(style.shape)} pieces={motionPiecesCss} index={0}>
                {flareKind && <div aria-hidden="true" data-lt-flare="" style={flareCss(flareKind, look)} />}
              </Shape>
            </div>
          ) : (
            <Shape css={panelCss(style.shape)} pieces={motionPiecesCss} index={0} />
          ))}
        {light && (
          <div
            aria-hidden="true"
            data-lt-light={light}
            data-lt-light-shape={MAX_LIGHTS[light].shape}
            style={MAX_LIGHTS[light].shape === 'emblem' ? LIGHT_EMBLEM : LIGHT_BOX}
          >
            {LIGHT_CLIPS.map((clip) => (
              <video
                key={clip}
                data-lt-light-clip={clip}
                src={MAX_LIGHT_CLIPS[light][clip]}
                muted
                playsInline
                preload="auto"
                loop={clip === 'loop'}
                style={LIGHT_VIDEO}
              />
            ))}
          </div>
        )}
        {accent && <div aria-hidden="true" data-lt-accent="" style={accent} />}
        {logo && (
          <div
            aria-hidden="true"
            data-lt-logo=""
            style={{ position: 'relative', flex: 'none', width: slot, height: slot }}
          >
            <LogoPicture media={logo.media} />
          </div>
        )}
        <Words logo={logo !== undefined}>
          {pieces.map((line, i) => {
            const text = line.map((p) => p.text).join('');
            const lang = detectLang(text);
            const own = style.line(i);
            const words = line.map((p, j): ReactNode =>
              p.unit === null ? (
                <span key={j}>{p.text}</span>
              ) : (
                <span
                  key={j}
                  data-lt-unit={p.unit}
                  style={{
                    display: animation.unit === 'line' ? 'block' : 'inline-block',
                    whiteSpace: designed ? 'pre-wrap' : 'pre',
                    ...(designed ? { overflowWrap: 'anywhere' } : {}),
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
                style={{
                  position: 'relative',
                  // A design's line keeps its words' box, room and all (below), to itself: the box's margins never
                  // join the next line's, so nothing moves for the room.
                  ...(designed ? { display: 'flow-root' } : {}),
                  fontFamily: fontFamilyFor(look.font, lang),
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
                        />
                      </div>
                    )}
                    <div
                      style={{
                        position: 'relative',
                        overflow: 'hidden',
                        // Room past the words, taken back by the margin so nothing moves: their line box is the
                        // Latin font's, and the tops and tails of Gujarati and Hindi vowel signs, and the words
                        // style's dark halo, reach past it.
                        padding: '0.35em',
                        margin: '-0.35em',
                        ...(!composing ? { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } : {}),
                      }}
                    >
                      {words}
                    </div>
                  </>
                ) : style.fill === 'lines' ? (
                  <>
                    {/* Each line its own block of colour: the moving background in each, under its words. */}
                    <Shape
                      css={{ borderRadius: own['borderRadius'] ?? 0 }}
                      pieces={motionPiecesCss}
                      index={i}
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
