import {
  createElement,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import type { Pose } from '../../../../../shared/lower-thirds/designs/lower-third-animations';
import type {
  LtBox29,
  LtInk29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
  LtNodeFrame29,
  LtNodePaint29,
  LtRect29,
} from '../../../../../shared/lower-thirds/motion/kit/contract';
import type { LT_FROM_INKS_29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import {
  ltGroundOnce29,
  type LtCssPose29,
  type LtPlateLook29,
} from '../../../../../shared/lower-thirds/motion/ground/ground-once';
import type { ReviewedPoseFrame } from '../../../../../shared/lower-thirds/lower-third';
import { lookFill29 } from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { DEFAULT_ACCENT } from '../../../../../shared/lower-thirds/templates/lower-third-styles';
import type { LowerThirdLook } from '../../../../../shared/lower-thirds/lower-thirds';
import type { ArrivalFilter } from '../../letters/font-arrivals';
import { facesChange, familiesIn, fontFamilyFor } from '../../letters/fonts';
import { liftGlideOffset, type LiftGlide } from '../../transition/lift-glide';

/*
 * The view side of the alpha.29 lower-third motions (shared/lower-thirds/motion/kit/contract.ts), used by LowerThirdView:
 * - LtMotionOverlay29 draws an item's scene(ctx) once, as one <svg> over the band: above the native reading grounds,
 *   below the words and the user's logo (BASICS point 12; the view stacks them);
 * - measureLtBox29 measures the band at commit and on resize only, never per frame;
 * - paintLtFrame29 writes one frame() to the retained nodes: paint only (geometry attributes, opacity, transform,
 *   dashes, clip), from the view's one frame loop.
 */

/**
 * The look's colours, as custom properties the view sets on the lower third (an item never names a colour). The
 * outgoing look's three (fromGround, fromAccent, fromText) are set on the overlay itself: the outgoing lower third's
 * in a takeover, the own look's otherwise.
 */
export const LT_MOTION_INKS_29: Readonly<Record<Exclude<LtInk29, 'none'>, string>> = {
  accent: 'var(--lt29-accent)',
  ground: 'var(--lt29-ground)',
  text: 'var(--lt29-text)',
  fromGround: 'var(--lt29-from-ground)',
  fromAccent: 'var(--lt29-from-accent)',
  fromText: 'var(--lt29-from-text)',
};
type ColourInk29 = Exclude<LtInk29, 'none'>;
/**
 * Each colour ink's pair: this look's ink and the outgoing look's same ink. A frame's fromInk draws a node's colour
 * between the two, whichever of them its scene names.
 */
export const LT_INK_PAIRS_29: Readonly<
  Record<ColourInk29, readonly [own: ColourInk29, from: (typeof LT_FROM_INKS_29)[number]]>
> = {
  ground: ['ground', 'fromGround'],
  fromGround: ['ground', 'fromGround'],
  accent: ['accent', 'fromAccent'],
  fromAccent: ['accent', 'fromAccent'],
  text: ['text', 'fromText'],
  fromText: ['text', 'fromText'],
};
const colour = (value: string | null | undefined): value is ColourInk29 =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(LT_INK_PAIRS_29, value);

/**
 * A look's reading ground, accent and text colour, as the view sets --lt29-ground, -accent and -text for it: the
 * ground as solid as the slider says and never under the floor its words read at (lookFill29), exactly as that look's
 * own panel is drawn (sweep B107: the outgoing ground was the raw slider alpha, lighter than its panel where the floor
 * binds).
 */
export interface LtLookInks29 {
  readonly ground: string;
  readonly accent: string;
  readonly text: string;
}
export function ltLookInks29(
  look: Pick<LowerThirdLook, 'band' | 'bandOpacity' | 'accent' | 'text'>,
): LtLookInks29 {
  return {
    // Never under the floor its words read at over any picture, as the band was drawn before the takeover (D159).
    ground: lookFill29(look.band, look.bandOpacity, look.text),
    accent: look.accent ?? DEFAULT_ACCENT,
    text: look.text,
  };
}

/** The overlay's outgoing-look inks: the outgoing look's in a takeover, else the own look's (inherited). */
export function ltFromInkStyle29(from: LtLookInks29 | null | undefined): CSSProperties {
  return {
    '--lt29-from-ground': from?.ground ?? 'var(--lt29-ground)',
    '--lt29-from-accent': from?.accent ?? 'var(--lt29-accent)',
    '--lt29-from-text': from?.text ?? 'var(--lt29-text)',
  } as CSSProperties;
}

/**
 * A colour ink with `share` of it the outgoing look's (LtNodePaint29.fromInk): the outgoing look's same ink at 1,
 * this look's at 0, and a mix of the two between (to a tenth of a percent). Outside a takeover both are this look's.
 */
export function ltFromInkMix29(value: ColourInk29, share: number): string {
  const p = Math.round(Math.min(1, Math.max(0, Number.isFinite(share) ? share : 1)) * 1000) / 10;
  const [own, from] = LT_INK_PAIRS_29[value];
  if (p >= 100) return LT_MOTION_INKS_29[from];
  if (p <= 0) return LT_MOTION_INKS_29[own];
  return `color-mix(in srgb, ${LT_MOTION_INKS_29[from]} ${String(p)}%, ${LT_MOTION_INKS_29[own]})`;
}
/**
 * A native accent's or flare's colour with `share` of it the outgoing look's accent (LtMotionFrame29.nativeFromInk):
 * the value of its --lt29-slot-ink (lower-third.css), '' (this look's own) at 0.
 */
export function ltSlotInk29(share: number | undefined): string {
  return share === undefined || !(share > 0) ? '' : ltFromInkMix29('accent', share);
}
/**
 * A native panel's fill with `share` of it the outgoing look's ground: its own solid fill (`own`, as the look draws
 * it) mixed with the outgoing ground. '' (its own, as drawn) at 0, and for a fill that is not one colour (a gradient
 * or an image), which keeps its own.
 */
export function ltPanelInk29(own: string, share: number | undefined): string {
  if (share === undefined || !(share > 0) || own === '' || /gradient|url\(/iu.test(own)) return '';
  const p = Math.round(Math.min(1, share) * 1000) / 10;
  return p >= 100
    ? LT_MOTION_INKS_29.fromGround
    : `color-mix(in srgb, ${LT_MOTION_INKS_29.fromGround} ${String(p)}%, ${own})`;
}
/** The native faces a takeover recolours (LowerThirdView's paint targets): the accent, the flare and the panel's shape. */
export interface LtNativeInkTargets29 {
  readonly accent: HTMLElement | null;
  readonly flare: HTMLElement | null;
  /** The panel's own shape, whose background is its fill. */
  readonly panelShape: HTMLElement | null;
}
/**
 * The native accent's and flare's --lt29-slot-ink (lower-third.css), and the panel shape's fill, with the item's share
 * of the outgoing look's colour (LtMotionFrame29.nativeFromInk); each back to its own where the share is absent or 0.
 * The panel's own fill is the one React drew, kept aside (data-lt29-own-fill) while it is mixed. Writes only a change.
 */
export function paintLtNativeInks29(
  targets: LtNativeInkTargets29,
  shares: LtMotionFrame29['nativeFromInk'] | undefined,
): void {
  for (const [element, share] of [
    [targets.accent, shares?.accent],
    [targets.flare, shares?.flare],
  ] as const) {
    if (!element) continue;
    const ink = ltSlotInk29(share);
    if (element.style.getPropertyValue('--lt29-slot-ink') === ink) continue;
    if (ink) element.style.setProperty('--lt29-slot-ink', ink);
    else element.style.removeProperty('--lt29-slot-ink');
  }
  const shape = targets.panelShape;
  if (!shape) return;
  const kept = shape.getAttribute('data-lt29-own-fill');
  const own = kept ?? shape.style.background;
  const ink = ltPanelInk29(own, shares?.panel);
  if (ink) {
    if (kept === null) shape.setAttribute('data-lt29-own-fill', own);
    if (shape.style.background !== ink) shape.style.background = ink;
  } else if (kept !== null) {
    shape.style.background = kept;
    shape.removeAttribute('data-lt29-own-fill');
  }
}
const ink = (value: LtInk29 | undefined) => (!value || value === 'none' ? 'none' : LT_MOTION_INKS_29[value]);

const TAG: Readonly<Record<LtNode29['kind'], string>> = {
  rect: 'rect',
  line: 'line',
  path: 'path',
  ellipse: 'ellipse',
  polygon: 'polygon',
  dot: 'circle',
};
const GEOMETRY = [
  'x',
  'y',
  'width',
  'height',
  'rx',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'ry',
  'd',
  'points',
] as const satisfies readonly (keyof LtNodePaint29)[];

const OVERLAY: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  overflow: 'visible',
  pointerEvents: 'none',
  zIndex: 1,
};

const stroked = (node: LtNode29) => node.stroke !== undefined && node.stroke !== 'none';

const BOX_KEYWORD = /\b(?:fill|stroke|view|border|padding|content|margin)-box\b/u;
/**
 * A node's clip, taken on its own fill box (sweep A216): a basic shape with no reference box of its own is otherwise
 * taken on an SVG element's stroke box, so a stroked part's inset() would cut a stroke's width off its percentages.
 * No clip, a clip by url() and a clip that names its own box are as they are.
 */
export function ltClipOnFillBox29(clip: string): string {
  const text = clip.trim();
  if (text === '' || text === 'none' || text.startsWith('url(') || BOX_KEYWORD.test(text)) return clip;
  return `${text} fill-box`;
}

function restStyle(node: LtNode29): CSSProperties {
  const { rest } = node;
  return {
    fill: ink(node.fill),
    stroke: ink(node.stroke),
    transformBox: 'fill-box',
    transformOrigin: rest.origin ?? 'center',
    ...(rest.opacity !== undefined && { opacity: rest.opacity }),
    ...(rest.transform !== undefined && { transform: rest.transform }),
    ...(rest.dashArray !== undefined && { strokeDasharray: rest.dashArray }),
    ...(rest.dashOffset !== undefined && { strokeDashoffset: rest.dashOffset }),
    ...(rest.clipPath !== undefined && { clipPath: ltClipOnFillBox29(rest.clipPath) }),
  };
}

/** One scene node as its SVG element, at its rest paint (the view paints its frame before it is shown). */
function NodeElement({ node, id }: { node: LtNode29; id?: string | undefined }): ReactElement {
  const geometry: Record<string, string | number> = {};
  for (const key of GEOMETRY) {
    const value = node.rest[key];
    if (value !== undefined) geometry[key] = value;
  }
  return createElement(TAG[node.kind], {
    ...(id !== undefined && { id }),
    'data-lt29-node': node.id,
    'data-lt29-part': node.part,
    ...geometry,
    ...(stroked(node) && {
      pathLength: 1,
      vectorEffect: 'non-scaling-stroke',
      strokeLinecap: node.linecap ?? 'butt',
      ...(node.strokeWidth !== undefined && { strokeWidth: node.strokeWidth }),
    }),
    // Its colour inks: what a takeover frame's fromInk mixes with the outgoing look's (paintLtNode29).
    ...(colour(node.fill) && { 'data-lt29-fill': node.fill }),
    ...(colour(node.stroke) && { 'data-lt29-stroke': node.stroke }),
    style: restStyle(node),
  });
}

/**
 * A reading ground (a node filled with a ground ink) stands for the native panel, which is drawn under the logo; it is
 * never cut out of the logo's square. Every other node is an ornament, and is.
 */
export function ltReadingGround29(node: LtNode29): boolean {
  return node.fill === 'ground' || node.fill === 'fromGround';
}

/** How far the logo cut's outer edge reaches round the band (band px): far past any ornament on any screen. */
export const LT_LOGO_CUT_REACH_29 = 100_000;

/**
 * The logo's square cut out of everything else, as one even-odd path in band pixels (the overlay's user units): the
 * region the logo cut lets ornaments draw in while the logo stands at rest (the mask below, at its landed pose).
 */
export function ltLogoCutPath29(logo: LtRect29): string {
  const far = LT_LOGO_CUT_REACH_29;
  const { x, y, width, height } = logo;
  return (
    `M${String(-far)} ${String(-far)}H${String(far)}V${String(far)}H${String(-far)}Z` +
    `M${String(x)} ${String(y)}h${String(width)}v${String(height)}h${String(-width)}Z`
  );
}

/** What the logo's square needs of the page: the band, and the square laid out in it. */
export interface LtLogoBand29 {
  querySelector(selectors: string): unknown;
}
interface LtLaidOut29 {
  readonly offsetLeft: number;
  readonly offsetTop: number;
  readonly offsetWidth: number;
  readonly offsetHeight: number;
}

/**
 * The logo's square in band pixels, where it is laid out (free of its per-frame pose, as the words are measured where
 * they land): its offsets in the band, which is its offset parent and the overlay's containing block. null: no logo.
 */
export function ltLogoSquare29(band: LtLogoBand29): LtRect29 | null {
  const square = band.querySelector('[data-lt-logo]') as LtLaidOut29 | null;
  if (!square || !(square.offsetWidth > 0) || !(square.offsetHeight > 0)) return null;
  return {
    x: round(square.offsetLeft),
    y: round(square.offsetTop),
    width: round(square.offsetWidth),
    height: round(square.offsetHeight),
  };
}

/** The logo's square in the cut: posed as the logo's box is (its own box, its centre by default). */
const HOLE: CSSProperties = { transformBox: 'fill-box', transformOrigin: '50% 50%' };

/** The cut's square as the frame paints it: the logo element's pose fields. */
interface LtLogoHole29 {
  readonly isConnected: boolean;
  readonly style: Pick<CSSStyleDeclaration, 'opacity' | 'transform' | 'clipPath' | 'transformOrigin'>;
}
const holes = new WeakMap<LtMotionTargets29, LtLogoHole29>();

/**
 * Pose the logo cut's square as the logo is posed this frame (paintLowerThirdPose on [data-lt-logo]): its opacity
 * (a fading logo lets the ornaments under it back in as it goes), its transform about the same origin, its clip.
 * The square is drawn once the logo is measured (after the view read its targets), so it is found on its first frame.
 */
export function paintLtLogoHole29(targets: LtMotionTargets29, pose: Pose): void {
  let hole = holes.get(targets);
  if (!hole?.isConnected) {
    hole = (targets.svg.querySelector('[data-lt29-logo-hole]') as LtLogoHole29 | null) ?? undefined;
    if (!hole) return;
    holes.set(targets, hole);
  }
  const visible = pose.opacity > 0;
  const opacity = pose.opacity === 1 ? '' : String(pose.opacity);
  const transform = visible ? pose.transform : '';
  const clipPath = visible ? ltClipOnFillBox29(pose.clip) : '';
  const origin = (visible && pose.origin) || '50% 50%';
  const { style } = hole;
  if (style.opacity !== opacity) style.opacity = opacity;
  if (style.transform !== transform) style.transform = transform;
  if (style.clipPath !== clipPath) style.clipPath = clipPath;
  if (style.transformOrigin !== origin) style.transformOrigin = origin;
}

const sameRect = (a: LtRect29 | null, b: LtRect29 | null) =>
  a === b ||
  (a !== null && b !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

/**
 * Where an alpha.29 motion's ornaments pass the words (D159): each line's ink (band pixels, null for a line with
 * none), and the share of its strength each run of ornaments (ltOrnamentRuns29's, in order) keeps over each line's ink,
 * for the words to read over any picture (lower-third-band-floor.ts, stackedWordsShares29). 1: all of it.
 */
export interface LtWordsCap29 {
  readonly lines: readonly (LtRect29 | null)[];
  readonly runs: readonly (readonly number[])[];
}

/** A reading ground drawn with an outline in a colour of its own (an accent or text edge round the panel). */
const outlinedGround = (node: LtNode29): boolean =>
  ltReadingGround29(node) && colour(node.stroke) && node.stroke !== 'ground' && node.stroke !== 'fromGround';

/**
 * A scene's runs of ornaments, in the order drawn (the overlay groups each run as one layer): the inks each paints
 * in. A reading ground between them is the band's own, never capped; an outline round one is an ornament, and the
 * outlines round grounds in a row (nothing else between them: a word's letter cells) are one run, one layer.
 */
export function ltOrnamentRuns29(nodes: readonly LtNode29[] | null): LtInk29[][] {
  const runs: LtInk29[][] = [];
  let run: Set<LtInk29> | null = null;
  let outlines: Set<LtInk29> | null = null;
  for (const node of nodes ?? []) {
    if (ltReadingGround29(node)) {
      run = null;
      if (!outlinedGround(node) || node.stroke === undefined) {
        outlines = null;
        continue;
      }
      if (!outlines) {
        outlines = new Set();
        runs.push([]);
      }
      outlines.add(node.stroke);
      runs[runs.length - 1] = [...outlines];
      continue;
    }
    outlines = null;
    if (!run) {
      run = new Set();
      runs.push([]);
    }
    for (const ink of [node.fill, node.stroke])
      if (ink !== undefined && ink !== 'none' && ink !== 'ground' && ink !== 'fromGround') run.add(ink);
    runs[runs.length - 1] = [...run];
  }
  return runs;
}

/** An outlined ground's node with its outline clear (the look's accent and text, own and outgoing, see-through). */
const NO_OUTLINE = {
  '--lt29-accent': 'transparent',
  '--lt29-text': 'transparent',
  '--lt29-from-accent': 'transparent',
  '--lt29-from-text': 'transparent',
} as CSSProperties;
/** Its copy with the fill clear: the outline alone. */
const NO_FILL = { '--lt29-ground': 'transparent', '--lt29-from-ground': 'transparent' } as CSSProperties;

/** Each line's share for the `index`th run (1 for a line with no ink), or null where every one keeps all of it. */
function runShares(cap: LtWordsCap29 | null | undefined, index: number): number[] | null {
  const run = cap?.runs[index];
  if (!cap || !run) return null;
  const shares = cap.lines.map((line, i) => (line ? Math.min(1, Math.max(0, run[i] ?? 1)) : 1));
  return shares.some((share) => share < 1) ? shares : null;
}

/**
 * A run's mask: whole, less `1 - share` of it over each line's ink, as one layer (its pieces never add up there). With
 * `cut` (a run under the logo: the id of the logo cut's square) that square is drawn over the layer, black, as the
 * logo is posed this frame (a `<use>` of it, so it takes the same opacity, transform and clip): one mask is both. Over
 * a layer of luminance s, a square at opacity o leaves s × (1 - o), the two masks multiplied. Not a mask on the
 * layer's group: Chromium draws a `<mask>`'s content without the masks set on it, which lost the cut (sweep B109).
 */
function WordsCapMask({
  id,
  lines,
  shares,
  cut,
}: {
  id: string;
  lines: readonly (LtRect29 | null)[];
  shares: number[];
  cut?: string | undefined;
}) {
  const far = LT_LOGO_CUT_REACH_29;
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x={-far} y={-far} width={2 * far} height={2 * far}>
      <rect x={-far} y={-far} width={2 * far} height={2 * far} fill="#fff" />
      {lines.map((line, i) => {
        const share = shares[i] ?? 1;
        return line && share < 1 ? (
          <rect
            key={i}
            x={line.x}
            y={line.y}
            width={line.width}
            height={line.height}
            fill="#000"
            fillOpacity={Math.round((1 - share) * 10000) / 10000}
          />
        ) : null;
      })}
      {cut && <use href={`#${cut}`} />}
    </mask>
  );
}

/**
 * The overlay's markup: the scene's nodes in scene order, each run of ornaments in a group cut out of the logo's
 * square (when there is one), and kept to its share over the words' ink (`cap`). The groups follow the scene alone,
 * so a logo or ink measured later never remounts a node.
 * The cut is a mask (sweep B109): everything white, the logo's square black, and that square takes the logo's own
 * pose each frame (paintLtLogoHole29), so the cut moves, turns, wipes and fades with the logo, never a fixed square.
 * A run under both keeps one group, its mask the run's words' mask with the cut's square drawn into it (WordsCapMask's
 * `cut`; the square then has an id): the two multiply, and a logo or ink measured later changes only the group's mask,
 * never the markup's shape.
 */
export function LtMotionOverlayView29({
  id,
  nodes,
  from,
  logo,
  cap,
  cutId,
  svgRef,
}: {
  id: string;
  nodes: readonly LtNode29[] | null;
  from?: LtLookInks29 | null | undefined;
  logo?: LtRect29 | null | undefined;
  cap?: LtWordsCap29 | null | undefined;
  cutId: string;
  svgRef?: Ref<SVGSVGElement> | undefined;
}) {
  const children: ReactNode[] = [];
  const far = LT_LOGO_CUT_REACH_29;
  const masks = new Map<string, number[]>();
  // Run masks taken inside the logo's cut (a run under a logo); an outlined ground's never is.
  const cutMasks = new Set<string>();
  // The cut's square, drawn into those masks too (WordsCapMask); id'd only then, so a logo alone is marked up as before.
  const holeId = `${cutId}-hole`;
  let run: LtNode29[] = [];
  // Outlined grounds in a row, not yet drawn: one run (ltOrnamentRuns29).
  let outlined: LtNode29[] = [];
  let runIndex = 0;
  const flush = () => {
    const first = run[0];
    if (!first) return;
    const shares = runShares(cap, runIndex++);
    const maskId = shares
      ? `${cutId}-words-${shares.map((share) => Math.round(share * 255)).join('-')}${logo ? '-cut' : ''}`
      : null;
    if (maskId && shares) masks.set(maskId, shares);
    if (maskId && logo) cutMasks.add(maskId);
    children.push(
      <g
        key={`cut-${first.id}`}
        data-lt29-logo-cut=""
        mask={maskId ? `url(#${maskId})` : logo ? `url(#${cutId})` : undefined}
        data-lt29-words-cap={shares ? shares.join(' ') : undefined}
      >
        {run.map((node) => (
          <NodeElement key={node.id} node={node} />
        ))}
      </g>,
    );
    run = [];
  };
  const flushOutlined = () => {
    const first = outlined[0];
    if (!first) return;
    const row = outlined;
    outlined = [];
    const shares = runShares(cap, runIndex++);
    if (!shares) {
      for (const node of row) children.push(<NodeElement key={node.id} node={node} />);
      return;
    }
    // Their outlines pass the words: drawn apart, kept to their share over the words' ink, as copies of the nodes
    // (they move with every frame's paint) with their ground inks clear; the nodes draw their fills whole, outlines
    // clear. All the row's outlines are one masked layer over all its fills: one mask a frame, not one per letter
    // (a mask per letter cell overran the GPU on a hall screen, a handover dropping frames), and outlines that touch
    // never add up past the share there.
    const maskId = `${cutId}-words-${shares.map((share) => Math.round(share * 255)).join('-')}`;
    masks.set(maskId, shares);
    const own = (node: LtNode29) => `${cutId}-outlined-${node.id}`;
    children.push(
      <g key={`fill-${first.id}`} style={NO_OUTLINE}>
        {row.map((node) => (
          <NodeElement key={node.id} node={node} id={own(node)} />
        ))}
      </g>,
      <g
        key={`outline-${first.id}`}
        data-lt29-outline={row.map((node) => node.id).join(' ')}
        mask={`url(#${maskId})`}
        data-lt29-words-cap={shares.join(' ')}
      >
        {row.map((node) => (
          <use key={node.id} href={`#${own(node)}`} style={NO_FILL} />
        ))}
      </g>,
    );
  };
  for (const node of nodes ?? []) {
    if (!ltReadingGround29(node)) {
      flushOutlined();
      run.push(node);
      continue;
    }
    flush();
    if (outlinedGround(node)) {
      outlined.push(node);
      continue;
    }
    flushOutlined();
    children.push(<NodeElement key={node.id} node={node} />);
  }
  flush();
  flushOutlined();
  return (
    <svg
      data-lt-motion29={id}
      aria-hidden="true"
      focusable="false"
      style={{ ...OVERLAY, ...ltFromInkStyle29(from) }}
      ref={svgRef}
    >
      {children}
      {logo && (
        <defs key="logo-cut">
          <mask id={cutId} maskUnits="userSpaceOnUse" x={-far} y={-far} width={2 * far} height={2 * far}>
            <rect x={-far} y={-far} width={2 * far} height={2 * far} fill="white" />
            <rect
              data-lt29-logo-hole=""
              x={logo.x}
              y={logo.y}
              width={logo.width}
              height={logo.height}
              fill="black"
              style={HOLE}
              id={cutMasks.size > 0 ? holeId : undefined}
            />
          </mask>
        </defs>
      )}
      {cap && masks.size > 0 && (
        <defs key="words-cap">
          {Array.from(masks, ([maskId, shares]) => (
            <WordsCapMask
              key={maskId}
              id={maskId}
              lines={cap.lines}
              shares={shares}
              cut={cutMasks.has(maskId) ? holeId : undefined}
            />
          ))}
        </defs>
      )}
    </svg>
  );
}

/**
 * An item's overlay: one <svg> over the band in band pixels (no viewBox: one user unit is one band pixel), with
 * exactly the scene's nodes once the band is measured (none before: never a default box). `from`: the outgoing look's
 * inks while this is the incoming picture of a takeover. Its ornaments never draw under the logo: the logo's square is
 * measured at commit and when the band resizes, never per frame.
 */
export function LtMotionOverlay29({
  id,
  nodes,
  from,
  cap,
}: {
  id: string;
  nodes: readonly LtNode29[] | null;
  from?: LtLookInks29 | null | undefined;
  cap?: LtWordsCap29 | null | undefined;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [logo, setLogo] = useState<LtRect29 | null>(null);
  const cutId = `lt29-logo-cut-${useId().replace(/[^\w-]/gu, '')}`;
  const measure = useCallback(() => {
    const band = svg.current?.parentElement;
    const next = band ? ltLogoSquare29(band) : null;
    setLogo((previous) => (sameRect(previous, next) ? previous : next));
  }, []);
  // After every drawing (the words, the look or the logo may have changed), and on a resize of the band.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const band = svg.current?.parentElement;
    if (!band || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(band);
    return () => {
      observer.disconnect();
    };
  }, [measure]);
  return (
    <LtMotionOverlayView29
      id={id}
      nodes={nodes}
      from={from}
      logo={logo}
      cap={cap}
      cutId={cutId}
      svgRef={svg}
    />
  );
}

/**
 * Only what a frame writes; a real SVG element has it, and so does a test's stand-in. fill and stroke are written
 * only for a takeover's fromInk on a node with a colour ink, so a stand-in for other nodes may leave them out.
 */
export interface LtPaintStyle29 {
  fill?: string;
  stroke?: string;
  opacity: string;
  transform: string;
  transformOrigin: string;
  strokeDasharray: string;
  strokeDashoffset: string;
  clipPath: string;
}
export interface LtPaintable29 {
  readonly style: LtPaintStyle29;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  /** A real SVG element's; a reset takes off a geometry attribute a frame gave that React never drew. */
  removeAttribute?(name: string): void;
}
export interface LtMotionTargets29 {
  readonly svg: Element & { readonly style: { opacity: string; transform: string } };
  readonly nodes: ReadonlyMap<string, LtPaintable29>;
}

/** Read once at commit, with the band's other paint targets. */
export function readLtMotionTargets29(band: ParentNode): LtMotionTargets29 | null {
  const svg = band.querySelector<SVGSVGElement>('svg[data-lt-motion29]');
  if (!svg) return null;
  const nodes = new Map<string, LtPaintable29>();
  for (const element of svg.querySelectorAll<SVGElement>('[data-lt29-node]'))
    nodes.set(element.getAttribute('data-lt29-node') ?? '', element);
  return { svg, nodes };
}

const STYLE: readonly (readonly [keyof LtNodePaint29, keyof LtPaintStyle29])[] = [
  ['opacity', 'opacity'],
  ['transform', 'transform'],
  ['origin', 'transformOrigin'],
  ['dashArray', 'strokeDasharray'],
  ['dashOffset', 'strokeDashoffset'],
  ['clipPath', 'clipPath'],
];

const INKS = [
  ['data-lt29-fill', 'fill'],
  ['data-lt29-stroke', 'stroke'],
] as const satisfies readonly (readonly [string, keyof LtPaintStyle29])[];

/**
 * What a node was last painted with, field by field (sc-pout): a frame compares with it instead of reading the page's
 * attributes and styles back (a read of each field, every frame: particles-gl writes 229 a frame). Only a field never
 * written yet is read back once. Kept per set of targets: every drawing of the view reads new ones, and so starts anew
 * after anything React itself drew on the nodes.
 */
type LtWritten29 = Map<string, string | number>;
const writtenBy = new WeakMap<LtMotionTargets29, Map<LtPaintable29, LtWritten29>>();

/**
 * Each node's paint as the item has drawn it so far in the phase (its rest, then each frame's fields), by overlay svg:
 * what a view's pass that lays a ground once (shared/lower-thirds/motion/ground/ground-once.ts) reads, apart from its own clips.
 */
type LtOwnPaint29 = Record<string, unknown>;
const ownPaintBy = new WeakMap<object, Map<string, LtOwnPaint29>>();
const mergeOwn = (into: LtOwnPaint29, paint: object): void => {
  for (const [key, value] of Object.entries(paint)) if (value !== undefined) into[key] = value;
};

/** Write one node's paint: only the fields the frame gives; the rest keep their last paint. */
export function paintLtNode29(element: LtPaintable29, paint: LtNodePaint29, written?: LtWritten29): void {
  for (const key of GEOMETRY) {
    const value = paint[key];
    if (value === undefined) continue;
    const was = written?.get(key);
    if (was === value) continue;
    const text = String(value);
    if (was !== undefined || element.getAttribute(key) !== text) element.setAttribute(key, text);
    written?.set(key, value);
  }
  for (const [key, property] of STYLE) {
    const value = paint[key];
    if (value === undefined) continue;
    const was = written?.get(property);
    if (was === value) continue;
    const text = key === 'clipPath' ? ltClipOnFillBox29(String(value)) : String(value);
    if (was !== undefined || element.style[property] !== text) element.style[property] = text;
    written?.set(property, value);
  }
  // The outgoing look's share of its colour (a takeover's part that morphs from the outgoing picture's).
  if (paint.fromInk === undefined) return;
  for (const [attribute, property] of INKS) {
    // The ink pair React drew on the node, read once per set of targets like any field (sc-pout).
    const known = written?.get(attribute);
    const value = typeof known === 'string' ? known : element.getAttribute(attribute);
    written?.set(attribute, value ?? '');
    if (!colour(value)) continue;
    const text = ltFromInkMix29(value, paint.fromInk);
    const was = written?.get(property);
    if (was === text) continue;
    if (was !== undefined || element.style[property] !== text) element.style[property] = text;
    written?.set(property, text);
  }
}

/** One node back to its rest paint, every field as React drew it (NodeElement, restStyle). */
function restLtNode29(element: LtPaintable29, node: LtNode29, written: LtWritten29): void {
  const { rest } = node;
  for (const key of GEOMETRY) {
    const value = rest[key];
    if (value === undefined) {
      // React drew none: one a frame gave is taken off again.
      if (element.getAttribute(key) !== null) element.removeAttribute?.(key);
      written.delete(key);
      continue;
    }
    const text = String(value);
    if (element.getAttribute(key) !== text) element.setAttribute(key, text);
    written.set(key, value);
  }
  const style: readonly (readonly [keyof LtPaintStyle29, string | number])[] = [
    ['opacity', rest.opacity ?? ''],
    ['transform', rest.transform ?? ''],
    ['transformOrigin', rest.origin ?? 'center'],
    ['strokeDasharray', rest.dashArray ?? ''],
    ['strokeDashoffset', rest.dashOffset ?? ''],
    ['clipPath', rest.clipPath ?? ''],
    ['fill', ink(node.fill)],
    ['stroke', ink(node.stroke)],
  ];
  for (const [property, value] of style) {
    // A test's stand-in may leave out the colours (LtPaintStyle29); a real element always has them.
    if ((property === 'fill' || property === 'stroke') && element.style[property] === undefined) continue;
    // A clip is taken on the node's fill box, as restStyle drew it (A216); `written` keeps the raw value, as
    // paintLtNode29 compares it.
    const text = property === 'clipPath' ? ltClipOnFillBox29(String(value)) : String(value);
    if (element.style[property] !== text) element.style[property] = text;
    written.set(property, value);
  }
}

/** What an overlay's frames are drawn for, beside the phase: the item, the movement and the reduced flag. */
export function ltDrawnAs29(id: string, ctx: Pick<LtMotionContext29, 'movement' | 'reduced'>): string {
  return [id, ctx.movement, ctx.reduced ? 'reduced' : 'moving'].join('|');
}

/** An overlay's last paint: what for (ltDrawnAs29), in which phase, and the frame. */
interface LtPainted29 {
  readonly as: string;
  readonly phase: LtMotionPhase29;
  readonly frame: LtMotionFrame29;
}
/** Each overlay's last paint, by its svg (which outlives a drawing's targets). */
const paintedFor = new WeakMap<object, LtPainted29>();

/** The item stops drawing on this overlay (a phase it does not own hides it): the next phase it draws starts afresh. */
export function forgetLtPaint29(targets: LtMotionTargets29): void {
  paintedFor.delete(targets.svg);
  ownPaintBy.delete(targets.svg);
}

/**
 * Write one frame() to the retained nodes. Within one phase an absent node or field keeps its last paint (each frame
 * gives only the fields it changes). `drawn`: what the frame is drawn for (ltDrawnAs29), its phase and the scene's
 * nodes. When the overlay was last painted for something else (another item, movement or reduced flag, another phase,
 * or nothing since forgetLtPaint29), every node goes back to its rest paint first, so nothing an earlier phase painted
 * and this one does not give is left on a node (SC-RVSEAM finding 4, A188). An out starts from what is on screen: the
 * same item's last frame is painted again over the rest (an out begun on the loop starts from the loop's pose,
 * out-from-loop.ts, and one begun in a takeover from the takeover's colours).
 */
export function paintLtFrame29(
  targets: LtMotionTargets29,
  frame: LtMotionFrame29,
  drawn?: { readonly as: string; readonly phase: LtMotionPhase29; readonly nodes: readonly LtNode29[] },
): void {
  let written = writtenBy.get(targets);
  if (!written) {
    written = new Map();
    writtenBy.set(targets, written);
  }
  const mineOf = (element: LtPaintable29): LtWritten29 => {
    let mine = written.get(element);
    if (!mine) {
      mine = new Map();
      written.set(element, mine);
    }
    return mine;
  };
  const paint = (nodes: readonly LtNodeFrame29[] | undefined): void => {
    for (const node of nodes ?? []) {
      const element = targets.nodes.get(node.id);
      if (element) paintLtNode29(element, node, mineOf(element));
    }
  };
  let own = ownPaintBy.get(targets.svg);
  const record = (nodes: readonly LtNodeFrame29[] | undefined): void => {
    for (const node of nodes ?? []) {
      const kept = own?.get(node.id);
      if (kept) mergeOwn(kept, node);
      else own?.set(node.id, { ...node });
    }
  };
  if (drawn) {
    const last = paintedFor.get(targets.svg);
    if (last?.as !== drawn.as || last.phase !== drawn.phase) {
      own = new Map();
      ownPaintBy.set(targets.svg, own);
      for (const node of drawn.nodes) {
        const element = targets.nodes.get(node.id);
        if (element) restLtNode29(element, node, mineOf(element));
        const rest: LtOwnPaint29 = { id: node.id };
        mergeOwn(rest, node.rest);
        own.set(node.id, rest);
      }
      if (drawn.phase === 'out' && last?.as === drawn.as) {
        paint(last.frame.nodes);
        record(last.frame.nodes);
      }
    }
    paintedFor.set(targets.svg, { as: drawn.as, phase: drawn.phase, frame });
  }
  paint(frame.nodes);
  record(frame.nodes);
}

/**
 * The item's own paint of each node so far, where the overlay was last painted for `as` in `phase` (ltDrawnAs29);
 * null where it was not (it has not drawn that phase yet, or drew something else since).
 */
export function ltOwnPaints29(
  targets: LtMotionTargets29,
  as: string,
  phase: LtMotionPhase29,
): ReadonlyMap<string, LtNodePaint29> | null {
  const last = paintedFor.get(targets.svg);
  if (last?.as !== as || last.phase !== phase) return null;
  return (ownPaintBy.get(targets.svg) as ReadonlyMap<string, LtNodePaint29> | undefined) ?? null;
}

/** The nodes whose clip a view's ground pass wrote over the item's own, by overlay svg. */
const cutBy = new WeakMap<object, Set<string>>();
/**
 * Write a view's ground pass (ground-once.ts) onto the nodes: each node in `cuts` takes its clip; a node cut before
 * and not now goes back to the item's own clip. Null: none cut (every one back to its own).
 */
export function paintLtGroundCuts29(
  targets: LtMotionTargets29,
  cuts: ReadonlyMap<string, string> | null,
): void {
  let written = writtenBy.get(targets);
  if (!written) {
    written = new Map();
    writtenBy.set(targets, written);
  }
  const mine = (element: LtPaintable29): LtWritten29 => {
    let m = written.get(element);
    if (!m) {
      m = new Map();
      written.set(element, m);
    }
    return m;
  };
  const before = cutBy.get(targets.svg);
  const own = ownPaintBy.get(targets.svg);
  const now = new Set<string>();
  for (const [id, clip] of cuts ?? []) {
    const element = targets.nodes.get(id);
    if (!element) continue;
    paintLtNode29(element, { clipPath: clip }, mine(element));
    if (clip !== '') now.add(id);
  }
  for (const id of before ?? []) {
    if (now.has(id) || cuts?.has(id)) continue;
    const element = targets.nodes.get(id);
    const clip = own?.get(id)?.['clipPath'];
    if (element) paintLtNode29(element, { clipPath: typeof clip === 'string' ? clip : '' }, mine(element));
  }
  if (now.size > 0) cutBy.set(targets.svg, now);
  else cutBy.delete(targets.svg);
}

/** Where the view is: its phase, ms into an in or out, ms since landing, and ms into a takeover it is the incoming of. */
export interface LtMotionClock29 {
  readonly phase: 'in' | 'still' | 'out' | 'gone';
  readonly t: number;
  readonly sinceLanding: number;
  readonly takeover?: number | undefined;
}

/** The item's phase and ms for this view moment, or null where it owns none (the reviewed item's own pose then). */
export function ltMotionAt29(
  motion: LtMotion29,
  clock: LtMotionClock29,
): { phase: LtMotionPhase29; ms: number } | null {
  const phase: LtMotionPhase29 | null =
    clock.takeover !== undefined ? 'takeover' : clock.phase === 'gone' ? null : clock.phase;
  if (!phase || !motion.owns.includes(phase)) return null;
  const ms = phase === 'takeover' ? (clock.takeover ?? 0) : phase === 'still' ? clock.sinceLanding : clock.t;
  return { phase, ms: Math.max(0, ms) };
}

const round = (n: number) => Math.round(n * 100) / 100;

export { measureLtBox29, measureTextInk29 } from './lt-measure';

/**
 * R03 (render/letters/font-arrivals.ts) for the band's measure: the arrivals that can move its words, a face of the look's font
 * (fontFamilyFor's list with no language's, which has every bundled font it ends in) or one that names no face. A
 * studio face that lands after the commit moves the words, and a band across the slide or words that keep their wrap
 * resize nothing the ResizeObserver sees: the scene would stay built on the fallback's rects.
 */
export function ltFontArrivals29(font: string | null): ArrivalFilter {
  const families = familiesIn([fontFamilyFor(font, null)]);
  return (faces) => facesChange(families, faces);
}

/** Two measurements alike (a resize that changed nothing redraws nothing). */
export function sameLtBox29(a: LtBox29 | null, b: LtBox29 | null): boolean {
  return a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));
}

/**
 * One takeover's shared state, held by LowerThirdView for its two pictures: the incoming item (it owns 'takeover'),
 * its context (written by the incoming picture) and the outgoing band (measured by the outgoing picture).
 */
export interface LtOrigin29 {
  readonly x: number;
  readonly y: number;
}
export interface LtTakeoverShare29 {
  readonly motion: LtMotion29;
  /** The outgoing look's inks (fromGround, fromAccent) for the incoming picture's overlay; null: not known. */
  readonly fromInks: LtLookInks29 | null;
  /** The outgoing band as measured by the outgoing picture at its commit, and where it is laid out. */
  readonly setFrom: (box: LtBox29 | null, origin: LtOrigin29) => void;
  /** Where the incoming band is laid out (the incoming picture, at its commit). */
  readonly setTo: (origin: LtOrigin29) => void;
  /** The incoming item's own context (the incoming picture, at its commit). */
  readonly setCtx: (ctx: LtMotionContext29 | null) => void;
  /**
   * Each picture's lift glide (render/transition/lift-glide.ts), at its commit: during a takeover its parts are drawn that far
   * below where they are laid out, so the outgoing band's place in the incoming band moves by the difference.
   */
  readonly setGlide: (role: 'from' | 'to', glide: LiftGlide | null) => void;
  /**
   * The incoming item's takeover context: its own, with ctx.from in the incoming band's pixels once measured. At
   * `now` (the engine's clock) the two bands' lift glides are in it too; left out, they are at the view's latest frame
   * (none before any; sweep A127). The same object while
   * nothing moves (sc-perf E086, E088): ctx.from is built again only when a band, its place, the item's context or a
   * glide's offset changes, so an item may keep what it derives from it.
   */
  readonly context: (now?: number) => LtMotionContext29 | null;
  /**
   * The incoming item's takeover frame at `ms` into it (its context at `now`), or null before it has a context.
   * Computed once a moment (sc-perf E086): the incoming picture paints it and the outgoing picture reads its fromWords
   * from it. Both pictures draw one moment a page frame, the first one's, though the clock moved between their reads.
   */
  readonly frame: (ms: number, now?: number) => LtMotionFrame29 | null;
  /** The incoming picture's grounds (at its commit), for the outgoing picture's plate cut (sweep A108). */
  readonly setGround: (ground: LtTakeoverGround29 | null) => void;
  /**
   * Where the incoming band's grounds hide what lies under them at `ms` into the takeover (the incoming band's px):
   * its plate's flat inside where whole and solid, and its whole ground rectangles. Computed once a moment, as the
   * frame is. None before the incoming picture has told its grounds.
   */
  readonly covers: (ms: number, now?: number) => readonly LtRect29[];
}

/** The incoming picture's grounds, as its view knows them (LtTakeoverShare29.setGround). */
export interface LtTakeoverGround29 {
  readonly scene: readonly LtNode29[];
  /** Its overlay's nodes as the item has painted them in its takeover so far (ltOwnPaints29), null before any. */
  readonly paints: () => ReadonlyMap<string, LtNodePaint29> | null;
  /** Its native plate's pose with a frame's native poses laid on its landed ones; null: not known yet. */
  readonly plate: (native: ReviewedPoseFrame | undefined) => LtCssPose29 | null;
  readonly look: LtPlateLook29;
  readonly kept: (id: string) => boolean;
}

/** The page frame being drawn (its frame clock), or NaN where there is none (no page, as in a test). */
function pageFrame(): number {
  const timeline = (globalThis as { document?: { timeline?: { currentTime: unknown } } }).document?.timeline;
  return timeline ? Number(timeline.currentTime) : Number.NaN;
}

const shift = (rect: LtRect29, x: number, y: number): LtRect29 => ({
  ...rect,
  x: round(rect.x + x),
  y: round(rect.y + y),
});

/** The outgoing band in the incoming band's pixels: its rects translated by the offset between the two bands. */
export function ltBoxIn29(box: LtBox29, from: LtOrigin29, to: LtOrigin29): LtBox29 {
  const x = round(from.x - to.x);
  const y = round(from.y - to.y);
  return {
    ...box,
    x,
    y,
    lines: box.lines.map((line) => ({
      rect: shift(line.rect, x, y),
      words: line.words.map((r) => shift(r, x, y)),
      graphemes: line.graphemes.map((r) => shift(r, x, y)),
    })),
  };
}

/** A band's place at `now`: where it is laid out, moved down by what is left of its lift glide (none without `now`). */
export function ltGlidedOrigin29(origin: LtOrigin29, glide: LiftGlide | null, now?: number): LtOrigin29 {
  const down = now === undefined ? 0 : liftGlideOffset(glide, now);
  return down === 0 ? origin : { x: origin.x, y: origin.y + down };
}

/**
 * One takeover's share. `fromLook`: the outgoing lower third's look, whose ground, accent and text the incoming item's
 * outgoing parts are drawn in (fromGround, fromAccent, fromText).
 */
export function createLtTakeoverShare29(
  motion: LtMotion29,
  fromLook?: Pick<LowerThirdLook, 'band' | 'bandOpacity' | 'accent' | 'text'> | null,
): LtTakeoverShare29 {
  let from: { box: LtBox29; origin: LtOrigin29 } | null = null;
  let to: LtOrigin29 | null = null;
  let ctx: LtMotionContext29 | null = null;
  const glides: Record<'from' | 'to', LiftGlide | null> = { from: null, to: null };
  // The view's clock at its latest frame: a reader with no clock of its own (the GPU's previous volumes, asked at the
  // takeover's first frame, just after the view's) gets the outgoing band where it is drawn then, its glide included.
  let seen: number | undefined;
  // The last context made and the last frame computed (one each: a takeover draws one moment at a time).
  let made: { ctx: LtMotionContext29; box: LtBox29; x: number; y: number; made: LtMotionContext29 } | null =
    null;
  let drawn: { ctx: LtMotionContext29; ms: number; page: number; frame: LtMotionFrame29 } | null = null;
  let ground: LtTakeoverGround29 | null = null;
  let covered: { frame: LtMotionFrame29; covers: readonly LtRect29[] } | null = null;
  const context = (now?: number): LtMotionContext29 | null => {
    if (now !== undefined) seen = now;
    const clock = now ?? seen;
    if (!ctx) return null;
    if (!from) return ctx;
    const at = ltGlidedOrigin29(from.origin, glides.from, clock);
    const into = ltGlidedOrigin29(to ?? from.origin, glides.to, clock);
    // ltBoxIn29 moves the box by the offset between the two places, and by nothing else.
    const x = round(at.x - into.x);
    const y = round(at.y - into.y);
    if (made?.ctx === ctx && made.box === from.box && made.x === x && made.y === y) return made.made;
    const next = { ...ctx, from: ltBoxIn29(from.box, at, into) };
    made = { ctx, box: from.box, x, y, made: next };
    return next;
  };
  return {
    motion,
    fromInks: fromLook ? ltLookInks29(fromLook) : null,
    setFrom: (box, origin) => {
      from = box ? { box, origin } : null;
    },
    setTo: (origin) => {
      to = origin;
    },
    setCtx: (next) => {
      ctx = next;
    },
    setGlide: (role, glide) => {
      glides[role] = glide;
    },
    context,
    frame: (ms, now) => frameAt(ms, now),
    setGround: (next) => {
      ground = next;
      covered = null;
    },
    covers: (ms, now) => {
      const frame = frameAt(ms, now);
      const at = context(now);
      if (!frame || !at || !ground) return [];
      if (covered?.frame === frame) return covered.covers;
      const pose = ground.plate(frame.native);
      const own = ground.paints();
      const given = new Map((frame.nodes ?? []).map((node) => [node.id, node]));
      const rests = new Map(ground.scene.map((node) => [node.id, node.rest]));
      const covers = ltGroundOnce29({
        box: at.box,
        scene: ground.scene,
        // Its paint so far with this frame's fields laid on it (the incoming picture may not have painted it yet).
        paint: (id) => laidOn(own?.get(id) ?? rests.get(id), given.get(id)),
        plate: pose ? { pose, ink: frame.nativeFromInk?.panel ?? 0 } : undefined,
        look: ground.look,
        kept: ground.kept,
      }).covers;
      covered = { frame, covers };
      return covers;
    },
  };
  function frameAt(ms: number, now?: number): LtMotionFrame29 | null {
    const at = context(now);
    if (!at) return null;
    const into = Math.max(0, ms);
    const page = pageFrame();
    if (drawn?.ctx === at && (drawn.ms === into || (Number.isFinite(page) && drawn.page === page)))
      return drawn.frame;
    const frame = motion.frame('takeover', into, at);
    drawn = { ctx: at, ms: into, page, frame };
    return frame;
  }
}

/** A node's paint with another's given fields laid on it (an absent or undefined field keeps the first's). */
function laidOn(base: LtNodePaint29 | undefined, over: LtNodePaint29 | undefined): LtNodePaint29 {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over ?? {})) if (value !== undefined) out[key] = value;
  return out;
}

/** The incoming item's context for its takeover at `now` (see LtTakeoverShare29.context). */
export function ltTakeoverContext29(share: LtTakeoverShare29, now?: number): LtMotionContext29 | null {
  return share.context(now);
}

/** Where a band is laid out, free of every transform: its offsets summed up to the page. */
export function ltBandOrigin29(band: HTMLElement): LtOrigin29 {
  let x = 0;
  let y = 0;
  for (
    let part: HTMLElement | null = band;
    part;
    part = part.offsetParent instanceof HTMLElement ? part.offsetParent : null
  ) {
    x += part.offsetLeft;
    y += part.offsetTop;
  }
  return { x, y };
}

/**
 * The outgoing words' opacity at ms into the takeover, as the incoming item says (undefined: it says nothing); `now`
 * as for ltTakeoverContext29.
 */
export function ltTakeoverFromWords29(
  share: LtTakeoverShare29,
  ms: number,
  now?: number,
): number | undefined {
  const frame = share.frame(ms, now);
  return frame ? frame.fromWords : undefined;
}
