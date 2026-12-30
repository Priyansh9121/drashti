import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  type RefObject,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { EngineState, SlideLayer } from '../../../../shared/engine/state';
import { initialEngineState } from '../../../../shared/engine/state';
import type { LiveGroupLook, Movement } from '../../../../shared/controls/looks';
import type { PictureLook } from '../../../../shared/slides/picture-look';
import { DEFAULT_LIVE_GROUP_LOOK, MOVEMENTS } from '../../../../shared/controls/looks';
import { mediaUrl } from '../../../../shared/video-and-sound/media';
import type {
  Darken,
  RenderSlide,
  TextStyle,
  Transition,
  TransitionKind,
} from '../../../../shared/slides/model';
import { isHallMove } from '../../../../shared/slides/hall-moves';
import { MAX_TRANSITION_MS, TRANSITION_KINDS } from '../../../../shared/slides/model';
import { WARM_UP_MARK } from '../../../../shared/help/perf-marks';
import { WORD_MOVES31 } from '../../../../shared/slides/transition-registry';
import type { Size } from '../../../../shared/screens/scaling';
import type { ScalingMode } from '../../../../shared/screens/screens';
import {
  animationById,
  animationLength,
  cutIntoUnits,
} from '../../../../shared/lower-thirds/designs/lower-third-animations';
import {
  LOWER_THIRD_MOTIONS,
  type LowerThirdMotion,
  motionAt,
  MOTION_PERIOD_MS,
  motionPieces,
} from '../../../../shared/lower-thirds/templates/lower-third-styles';
import {
  CHOREOGRAPHIES,
  type ChoreographyId,
} from '../../../../shared/lower-thirds/designs/lower-third-choreographies';
import { ALPHA28_DESIGNS } from '../../../../shared/lower-thirds/designs/lower-third-designs-28';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import {
  NEW_LOWER_THIRD_TEMPLATES_29,
  type TemplateStyleId29,
} from '../../../../shared/lower-thirds/designs/lower-third-designs-29';
import { lowerThirdLiveLength } from '../../../../shared/lower-thirds/lifecycle/lower-third-live';
import { resolveLowerThirdTier } from '../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { ltMotion29, ltMotionIds29 } from '../../../../shared/lower-thirds/motion/kit';
import {
  makeStructurePicture,
  paintStructuralWarmUp,
  StructuralWarmUp,
  structuralWarmSlot,
  structuralWarmTurns,
} from '../../ui/panels/structure-warm-up';
import { drawnSlideTransition } from '../transition/catalogue-motion';
import { bigMoments } from '../transition/big-moments/big-moments-load';
import { effectsChip } from './capability';
import { engineNow, pauseClock } from '../timer/clock';
import { deckTransitionFrame } from '../transition/transition-frame';
import { drawBeforeFrames, framesOnTime, STEADY_FRAMES } from '../video/start/frames-on-time';
import { LowerThirdView } from '../lower-third/LowerThirdView';
import { MediaUrls } from '../wallpaper/media-urls';
import { Calm } from '../timer/AudienceTimer';
import { Scene } from '../Scene';
import {
  OFF_GRID,
  SPLIT_MS,
  WARM_DECK_TRANSITIONS,
  warmDeckTransition,
  withShapes,
  withSplits,
} from './warm-up-deck';
import { onShowChanged } from '../../engine/show-changed';
import { getCurrentEngineState } from '../../engine/engine-store';
import { chipCost } from './chip-cost';
import { onHands } from './hands-off';
import { stillTurn } from './still-turn';
import { WarmDrawing } from './warm-drawing';
import {
  decodedInTime,
  drawWarmGroups,
  drawWarmLots,
  inWarmGroup,
  nextLot,
  nextLotSize,
  roomAfter,
  soonestFirst,
  WARM_GIVES_SCENES,
  warmGroups,
  warmGroupSize,
  warmLotSize,
  type WarmGroup,
  type WarmLot,
} from './warm-groups';
import { WARM_UP_FAILS } from './warm-up-mode';
import { WarmUpBoundary } from './WarmUpBoundary';
import { LiveAppearanceWarmUp } from './LiveAppearanceWarmUp';
import { TransitionSweep } from '../transition/transition-effects';
import {
  loadTemplateDesigns29,
  loadTemplateDesignsOnceDrawn29,
} from '../lower-third/template/template-designs';
import { preloadFilmsOnceDrawn } from '../lower-third/films-load';
import {
  loadLowerThirdDrawing,
  loadLowerThirdDrawingOnceDrawn,
} from '../lower-third/lower-third-drawing-load';

/*
 * Warming the GPU, unseen (Session 27). A GPU makes each new kind of drawing (a "pipeline") the first time
 * it is asked for one, and every window waits meanwhile: 100-600 ms each on CI's Mac, so the first Bold push
 * of a show would stutter in the hall. Before a page first shows the show, it draws every transition kind
 * in both Movements part-way, a Look's lower third coming, changing and going, messages coming in, a picture with
 * a look and the background dissolving (the idle rotation's dissolve went with it in Session 55; Part 6's
 * wallpapers that go round may bring one back), a deck's own Wipe and Cover from a slide whose shapes are part-way
 * through Splits (Session 57: masks and a shade nothing else draws, warm-up-deck.ts), with
 * placeholder words and pictures made here, through the same Scene the show uses, until its frames come on
 * time (the GPU has made what they need); then it lets go. The GPU reuses those pipelines across
 * the windows.
 *
 * It draws in a shadow tree of its own, closed, so no page script or test finds its placeholder slides,
 * messages and lower thirds among the show's (open only when a test keeps it drawn, to look at it).
 *
 * All of it under a black layer at opacity 0.999, over black, then another outside that opacity group. The
 * compositor still draws the opaque scenes underneath. A rastered tile can round the first result to level 1
 * (CI's Mac, the repaint marker's tile); the separate final cover attenuates that result to exact black too.
 * Unlike the old outer brightness(0), this leaves a Cover's own shade on its RGBA surface, as on air (X12 wide:
 * the filter flattened that pass, leaving its antialiased, analytically clipped pipeline for the first live Cover).
 * Drawing the scenes themselves at opacity 0 or 0.001 was skipped as unseen (Session 27); a cover leaves them opaque.
 *
 * A scene that fails as it draws ends it there (Session 57, WarmUpBoundary.tsx), as one drawn to its end does: the
 * page draws the show without the rest, never black for good, and Main logs the error and reloads nothing.
 */

const W = 'drashti-warm-up';
/**
 * Every way a picture is drawn, small (the GPU's pipelines do not depend on the size): a JPEG and a PNG, each
 * filling, fitting or covering its box, at a whole and at half a pixel, whole and part see-through, plain and
 * inside a rounded box. Which of these a show's frame needs depends on its pictures and on how the GPU cuts
 * the screen into parts (CI's Mac and this one differ), so the warm-up draws them all.
 */
function PictureStrip({ jpeg, png }: { jpeg: string; png: string }) {
  const cells: ReactNode[] = [];
  let n = 0;
  for (const src of [jpeg, png])
    for (const fit of ['fill', 'contain', 'cover'] as const)
      for (const half of [0, 0.5])
        for (const opacity of [1, 0.6])
          for (const rounded of [false, true]) {
            const x = (n % 12) * 160 + half;
            const y = Math.floor(n / 12) * 100 + half;
            n += 1;
            const img = (
              <img
                src={src}
                alt=""
                draggable={false}
                style={{ width: '100%', height: '100%', objectFit: fit, opacity, display: 'block' }}
              />
            );
            cells.push(
              <div
                key={n}
                style={{
                  position: 'absolute',
                  left: x,
                  top: y,
                  width: 150,
                  height: 90,
                  ...(rounded ? { overflow: 'hidden', borderRadius: 12 } : {}),
                }}
              >
                {img}
              </div>,
            );
          }
  return <>{cells}</>;
}

/** The placeholder pictures' ids: a darshan-like JPEG for each slide, a PNG with see-through parts. */
const PICTURE = { a: `${W}-picture-a`, b: `${W}-picture-b`, png: `${W}-png` } as const;

/** How far through every transition it draws: part-way, both slides on screen. */
const PART = 0.4;
/** Frames drawn of the slides before the transitions (so each starts from one). */
const BEFORE_FRAMES = 2;
/**
 * Then until the GPU keeps up: its frames on time (frames-on-time.ts: six in a row, each within 50 ms of the one before,
 * or within twice the middle of every wait so far: a slow GPU drawing all this evenly), as a GPU still making what the
 * frames need keeps them waiting (on CI's Mac for seconds); MAX_MS at most each time.
 */
const MAX_MS = 5000;
/**
 * The longest a page warms up, by this computer's clock: a window that draws no frames (covered, or on a
 * screen asleep) never comes on time, and the show must still be drawn there. A page not seen at all does
 * not warm up.
 */
const CAP_MS = 8000;
/**
 * What its cap cuts short once it draws part-way: only the wait for its frames to come on time. The passes left (with
 * its pictures decoded, and a moment on) are still drawn, two frames each, within this long (alpha.31): a slow computer
 * comes to its cap at every start, and so never once drew all of it.
 */
const LAST_PASSES_MS = 900;
/**
 * Its last step after drawing, including normal completion: remove the scenes and draw empty black frames before
 * the parent needs their tiles. A finished GPU warm-up can still hold the old tree's tile resources as the live
 * picture starts (L8, CI 61979); frames on time say it was drawn, not that its pictures have been retired.
 * Also when it ends before its frames came on time (Session 58, h-black2, fault 2): stopped (told the page
 * draws without a graphics chip), at its cap, or by a scene that failed, once a frame of it has been drawn. It lets go
 * of its drawing (nothing but black) and waits until the page's frames come on time again, SETTLE_MS at most (by this
 * computer's clock too: a window that draws no frames still draws the show), before the show is drawn. Without a chip
 * (CI's Windows, traced) the warm-up's drawing had used up the page's tile memory, and Chromium's software compositor
 * was still drawing its frames, ~0.8 s each: the show's first frames came with their tiles missing, black, then 256-px
 * parts, for up to 3.3 s. Frames on time again: the compositor has drawn the black, and the warm-up's tiles are back.
 * There the page's own compositor went on drawing the warm-up's last frames until its black could take their place,
 * 0.3 to 3.4 s (traced): ended at 3 s, the show's first frame still came with its tiles missing; 6 s lets its frames
 * end it.
 */
const SETTLE_MS = 6000;
/** The longest a page warms up, all told: its cap, its last passes, its last step (the opening's window limit is longer). */
export const WARM_UP_LONGEST_MS = CAP_MS + LAST_PASSES_MS + SETTLE_MS;

/*
 * The LIVE picture's drawing comes in at idle moments, a few scenes at a time (sc-warm, E188), never all in one
 * task: put in at once, its scenes' first render and their size reads (each scene's own, one after another, every
 * read laying out all that came before it) took the operator window's main thread for 0.9 s here and 3.6 s with it
 * slowed 4x (an older Intel Mac), every frame of the opening dropped meanwhile; and turning them all part-way at once
 * took nearly as long again. So both come a few scenes at a time: an idle moment puts in (or turns) slices of as many
 * as took about SLICE_TARGET_MS the time before (one first), as many slices as fit in it; WARM_UP_SLICE_WAIT_MS at
 * most for an idle moment, on a page that is never idle. Meanwhile its drawing is laid out but unpainted, so no frame
 * makes the compositor's layers of all of it again as each slice comes in. They turn with the page's clock already
 * paused at the moment they are drawn at, so the last turned draws what the first did; and each scene is drawn again
 * only when what it draws changes. Its frames, its pauses of the clock and its ends are as before, once all of it is
 * in and turned; and as before it is over before the opening hands the window over, so the operator's first Take finds
 * the GPU warm. A hall screen's and the stream page's come in and turn all at once, as before (the lead's call): nothing
 * of theirs is seen until they are over. A few at a time, a hall screen's ended at its cap on GitHub's Mac (8.8 s and
 * 10.2 s, mac-C07), so the stream's page then warmed up too; all at once, a second hall screen there drew everything in
 * 2.0-3.6 s (stream-warm.spec.ts), and sc-takeover's A/B drew everything sooner (3.0-3.6 s against 3.3-5.5 s). Their
 * page's main thread, held meanwhile (6-15 s on GitHub's Mac, run 49657544787: the watchdog took a hall screen as hung),
 * is given 30 s while it warms up (cdf97beb2c).
 */
/** How long each slice aims to take (ms, on this computer's clock: a length of time, never when a frame is drawn). */
export const SLICE_TARGET_MS = 8;
/** The most scenes one slice puts in, however quick the last was. */
export const SLICE_MOST = 16;
/** How long a slice waits for an idle moment at most (ms). */
export const WARM_UP_SLICE_WAIT_MS = 100;

/** How many scenes the next slice puts in, from how many the last put in and how long that took (ms). */
export function nextWarmSlice(size: number, tookMs: number): number {
  const was = Math.max(1, Math.floor(size));
  if (!Number.isFinite(tookMs) || tookMs <= 0) return Math.min(SLICE_MOST, was * 2);
  if (tookMs > SLICE_TARGET_MS) return Math.max(1, Math.floor((was * SLICE_TARGET_MS) / tookMs));
  return tookMs * 2 <= SLICE_TARGET_MS ? Math.min(SLICE_MOST, was * 2) : was;
}

/**
 * Each transition scene again under a clip-path with two notches, across the pictures, the background and
 * the words: a GPU that draws curves and slants with multisampling draws everything else in those parts of
 * the screen through other pipelines too (CI's Mac does: Session 27's first trace there). Any slide's frame
 * can hold such an edge (a wipe, a text shadow, a mask), so both ways are made.
 */
const NOTCHED = 'polygon(0 0, 100% 0, 100% 40%, 22% 50%, 100% 60%, 100% 100%, 0 100%, 0 32%, 78% 22%, 0 12%)';

/**
 * A placeholder picture drawn in the page: a JPEG as a darshan picture is, or a PNG with see-through parts. Drawn in
 * memory (willReadFrequently), never on the graphics chip: read back from there, it waits for the GPU jobs queued before
 * it and holds the page (alpha.31, gpu-queue.ts). What the warm-up draws is the picture as an image, the same either way.
 */
function makePicture(kind: 'jpeg' | 'png', hue: number): string {
  const c = document.createElement('canvas');
  c.width = kind === 'jpeg' ? 1280 : 512;
  c.height = kind === 'jpeg' ? 720 : 256;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return '';
  const fill = g.createLinearGradient(0, 0, c.width, c.height);
  fill.addColorStop(0, `hsl(${String(hue)} 45% 40%)`);
  fill.addColorStop(1, `hsl(${String(hue + 60)} 45% 18%)`);
  g.fillStyle = fill;
  if (kind === 'jpeg') g.fillRect(0, 0, c.width, c.height);
  else {
    g.beginPath();
    g.ellipse(c.width / 2, c.height / 2, c.width / 2 - 8, c.height / 2 - 8, 0, 0, Math.PI * 2);
    g.fill();
  }
  return c.toDataURL(kind === 'jpeg' ? 'image/jpeg' : 'image/png', 0.85);
}

const WORDS: TextStyle = {
  fontFamily: null,
  fontSize: 80,
  fontWeight: 500,
  color: '#ffffff',
  align: 'center',
  verticalAlign: 'middle',
  lineHeight: 1.25,
  shadow: true,
};

/**
 * A placeholder slide as lyrics are, with a picture and a shape: `b` the one coming in; `darken` its darkening
 * behind the words (Sessions 31–36, SLD-3), so that drawing is warmed too.
 */
function slide(id: string, b: boolean, darken?: Darken): RenderSlide {
  return {
    id: `${W}-${id}`,
    width: 1920,
    height: 1080,
    background: b ? '#1b1030' : null,
    ...(darken ? { darken } : {}),
    elements: [
      {
        id: 'picture',
        kind: 'image',
        mediaId: b ? PICTURE.b : PICTURE.a,
        frame: { x: 1240, y: 80, width: 600, height: 338 },
        fit: 'fill',
      },
      {
        id: 'shape',
        kind: 'shape',
        shape: 'rectangle',
        fill: '#5a2a48cc',
        cornerRadius: 24,
        opacity: 1,
        frame: { x: 80, y: 760, width: 760, height: 200 },
        outline: { color: '#f3c46b', width: 4 },
      },
      {
        id: 'words',
        kind: 'text',
        text: b
          ? 'Placeholder words coming in\nA second placeholder line'
          : 'Placeholder words going\nAnother placeholder line',
        lang: 'en',
        style: WORDS,
        frame: { x: 96, y: 96, width: 1728, height: 888 },
      },
    ],
  };
}

const layerOf = (s: RenderSlide, shownAt: number, transition?: Transition): SlideLayer => ({
  presentationId: W,
  slideIndex: s.id.endsWith('b') ? 1 : 0,
  slide: s,
  shownAt,
  notes: '',
  ...(transition ? { transition } : {}),
});

/** Whether the box of the warm-up alone is painted; laid out it is all the same. */
function paintedBox(box: HTMLElement | null | undefined, painted: boolean): void {
  if (box) box.style.contentVisibility = painted ? '' : 'hidden';
}

/** The pages that warm up (WarmUp's `page`). */
export type WarmPage = 'output' | 'stream' | 'live';

export interface WarmScene {
  key: string;
  look: LiveGroupLook;
  /** What the engine would have up: before the change (`during` false), and once it is part-way. */
  state: (during: boolean, at: number) => EngineState;
  /** Drawn under this clip-path (NOTCHED). */
  clip?: string;
  /** Drawn moved by this transform (OFF_GRID: half a pixel off the grid, Session 58). */
  offset?: string;
  /** Separate canvas cells use normal blending, as the traced on-air quad does. */
  blend?: 'normal';
  /**
   * Drawn in place of a Scene of its state (Session 58: the moving backgrounds, each a small lower third), as a key
   * and fill pair's page draws (its matte).
   */
  draw?: (during: boolean, at: number, canvas: Size, matte: 'fill' | 'key' | null) => ReactNode;
  /** Only the pages that draw it (every page when not said). */
  pages?: readonly WarmPage[];
  /** Draws several times the page (12 pictures of it, measured): in by itself where they come in groups (warm-groups.ts). */
  large?: true;
}

const LONG_AGO = 60_000;

/** The change that the slide up came on with: the next one most likely does too. */
const changeInUse = (): string | null => getCurrentEngineState()?.layers.slide?.transition?.kind ?? null;

/** The scenes that the LIVE picture's native Covers are copied from (primeNativeCovers). */
const NATIVE_COVERS = ['deck-cover-wide/calm/off-grid', 'deck-cover-four-three/calm/off-grid'];

/** A picture with a look (zoomed, brighter, more colourful), as the Picture editor gives one. */
const LOOKED: Record<string, PictureLook> = {
  [PICTURE.b]: { zoom: 1.2, x: 0.05, y: 0, brightness: 0.1, contrast: 0.1, colour: 0.2, sharpness: 0 },
};

/** The lower thirds' moves the warm-up draws (Session 44): one of each kind of drawing they ask for. */
export const WARM_LOWER_THIRDS = [
  'fade-steady',
  'slide-left-steady',
  'wipe-right-steady',
  'softwipe-up-steady',
  'open-centre-steady',
  'pop-steady',
  'grow-left-steady',
  'stretch-up-steady',
  'flip-up-steady',
  'flip-left-steady',
  'spin-steady',
  'swing-steady',
  'line-wipe-band-fade-steady',
  'line-slide-left-band-wipe-steady',
  'word-rise-band-slide-steady',
  'letter-pop-band-wipe-steady',
];

/** The alpha.29 lower-third motion the warm-up draws (any registered one when it is not). */
export const WARM_LT_MOTION_29 = 'plate-shutter';

/**
 * The alpha.29 templates the warm-up draws (SC-SCOPE row 1): a Pro one and a Max one, in Noto Sans, the screens' own
 * font (a studio font is never asked for while a page starts, Session 55). Between them they have every kind of part
 * the 200 have (rectangles, stroked polylines and ellipses, words) and move them every way a template's in does; the
 * Max one has each kind of GPU volume (both geometries, all three profiles; one material and light for all), so its
 * kernel's programs are the ones any Max template asks for (render/warm-up/warm-up-templates.test.ts checks all of it).
 */
export const WARM_TEMPLATE_29: TemplateStyleId29 = 'lt29-nested-offset-cut';
export const WARM_MAX_TEMPLATE_29: TemplateStyleId29 = 'lt29-three-plane-perforation';

/**
 * Loads the alpha.29 templates' designs (their own chunk, once a page, render/lower-third/template/template-designs.ts) before the
 * warm-up draws, so its template scenes draw from its first frame, and the first template on air draws at once. A
 * chunk that cannot load leaves those scenes empty; the warm-up goes on.
 */
export async function warmTemplateDesigns29(): Promise<void> {
  await loadTemplateDesigns29().catch(() => undefined);
}

/**
 * The LIVE picture's warm-up asks for the same designs once the operator window has drawn and is idle
 * (template-designs.ts), never with the window's start, and still has them before it draws (sc-pstart, the lead's
 * ruling of 16 Dec). An output's and the stream's warm-up ask at once: their warm-up is their start.
 */
export async function warmTemplateDesignsOnceDrawn29(): Promise<void> {
  await loadTemplateDesignsOnceDrawn29();
}

/**
 * The lower third's drawing (its own chunk, render/lower-third/lower-third-drawing-load.ts) loaded before the warm-up draws, so its
 * lower thirds draw from its first frame: at once for an output's and the stream's, once the operator window has drawn
 * and is idle for the LIVE picture's, as the designs. A chunk that cannot load leaves them empty; the warm-up goes on.
 */
export async function warmLowerThirdDrawing(page: WarmPage): Promise<void> {
  if (page === 'live') await loadLowerThirdDrawingOnceDrawn();
  else await loadLowerThirdDrawing().catch(() => undefined);
  // Not waited for: the designs with a story of their own warm nothing here, they are only to be there in time.
  preloadFilmsOnceDrawn();
}

/**
 * What draws the Big moments (its own chunk, big-moments-load.ts) before a hall screen's or the stream's warm-up, which
 * paints each of them part-way, draws. The LIVE picture, and a page without a graphics chip, paint none.
 */
export async function warmBigMoments(page: WarmPage): Promise<void> {
  if (page !== 'live' && effectsChip()) await bigMoments.load().catch(() => undefined);
}

/**
 * The native Cover's shaded AA/analytic-clip pipeline, drawn with a canvas resource (X12 wide, traced). An image
 * or a filtered Scene did not make that combined kind. A generated RGBA canvas, rotated under a fixed rounded
 * clip and shaded by the Cover's own filter, does. Plain and notched companions draw both clipped and unclipped
 * quads, in separate cells so the GPU sees each without adding their light together.
 * All drawing is synchronous at mount, under the existing black cover; no clock or frame loop is added.
 */
function CoverShadeCanvas({
  analytic,
  notched,
  x,
  y,
  available,
}: {
  analytic: boolean;
  notched: boolean;
  x: number;
  y: number;
  available: Size;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const shade = deckTransitionFrame(warmDeckTransition('cover', MAX_TRANSITION_MS), PART).in.filter;
  const scale = Math.min(1, available.width / 960, available.height / 640);
  // These pieces use page pixels. A 320 x 180 clip shrunk with a fitted slide made a different quad
  // (traced at 1024 x 576: only counter-scaling made the native shaded AA/analytic-clip pipeline).
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const tree = el.getRootNode();
    if (!(tree instanceof ShadowRoot)) return;
    const host = tree.host;
    const update = () => {
      const box = host.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0 || host.clientWidth <= 0 || host.clientHeight <= 0) return;
      const transform = `scale(${String((scale * host.clientWidth) / box.width)}, ${String((scale * host.clientHeight) / box.height)})`;
      if (el.style.transform !== transform) el.style.transform = transform;
    };
    update();
    const resized = new ResizeObserver(update);
    resized.observe(host);
    const changed = new MutationObserver(update);
    for (let parent = host.parentElement; parent; parent = parent.parentElement)
      changed.observe(parent, { attributes: true, attributeFilter: ['style'] });
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [scale]);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: false });
    const source = document.createElement('canvas');
    source.width = 320;
    source.height = 180;
    const g = source.getContext('2d');
    if (!ctx || !g) throw new Error('The graphics warm-up could not draw its picture.');
    g.fillStyle = 'rgba(80,48,112,0.7)';
    g.beginPath();
    g.ellipse(160, 90, 152, 82, 0, 0, Math.PI * 2);
    g.fill();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(source, 0, 0);
  }, []);
  return (
    <div
      ref={grid}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 960,
        height: 640,
        transformOrigin: '0 0',
        transform: scale < 1 ? `scale(${String(scale)})` : undefined,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: 384,
          height: 256,
          clipPath: notched ? NOTCHED : undefined,
        }}
      >
        <div
          data-warm-cover-quad={analytic ? 'analytic-clip' : 'unclipped'}
          style={{
            position: 'absolute',
            left: 24.25,
            top: 24.25,
            width: 320,
            height: 180,
            background: '#1b1030',
            ...(analytic ? { overflow: 'hidden' as const, borderRadius: 2 } : {}),
          }}
        >
          <canvas
            ref={ref}
            width={320}
            height={180}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 320,
              height: 180,
              filter: shade,
              transform: 'translate(80.5px, 0.5px) rotate(7deg)',
            }}
          />
        </div>
      </div>
    </div>
  );
}

interface NativeCoverCopy {
  box: HTMLDivElement;
  incoming: HTMLElement;
  transform: string;
  /**
   * While shown: 'still' (the wide copy, its incoming slide a layer of its own), 'nudge' (the 4:3 copy, a CSS px
   * over every other frame), 'places' (the painted wide copy: paintedCoverPlace in turn).
   */
  moving: 'still' | 'nudge' | 'places';
  curve: SVGSVGElement | null;
  /** How many times it has been shown (the painted wide copy's turn). */
  turns: number;
}

/**
 * Where the painted wide copy's incoming slide is drawn each time it is shown (a24-coverpipe), in turn: part-way in,
 * as its warm scene left it (`from`), then all the way in (its shaded surface over the LIVE box's whole rounded clip);
 * each on whole device pixels, then `half` CSS px over (half a device pixel). On air, the LIVE picture's Cover is
 * painted with the window's own drawing, and where its shaded surface falls on the device's pixels, and on the
 * box's rounded clip, picks the way the graphics chip draws it: these four are those ways.
 */
export function paintedCoverPlace(turn: number, from: string, half: number): string {
  const base = Math.floor(turn / 2) % 2 === 0 ? from : '';
  const over = turn % 2 === 1 ? `translateX(${String(half)}px)` : '';
  return [base, over].filter((part) => part !== '' && part !== 'none').join(' ') || 'none';
}

interface NativeCoverCopies {
  root: HTMLDivElement;
  painted: HTMLDivElement;
  width: number;
  height: number;
  copies: NativeCoverCopy[];
  /** One device pixel, in the copies' own px (settleCoverPlace). */
  device: number;
}

/**
 * Where the painted wide copy draws its incoming slide in each frame of the warm-up's last step (a28-fix-cover-pipelines),
 * as a Cover's frames fall on air: part-way in (somewhere in its first 60 %) or, every third frame, all the way in, each
 * time a different share of a device pixel (`device`, in its own px) over.
 */
export function settleCoverPlace(turn: number, device: number): string {
  const share = `translateX(${String(((turn * 0.618034) % 1) * device)}px)`;
  if (turn % 3 === 2) return share;
  return `translateX(${String(5 + ((turn * 0.381966) % 1) * 55)}%) ${share}`;
}

/**
 * The warm-up's last step, black but for this (a28-fix-cover-pipelines): the painted wide copy alone, unseen under the
 * black, its shade on and at a Cover's places frame by frame. Since alpha.28 UI P5's 420 px LIVE column (b5dfc3643) the
 * first wide Cover's shade is drawn without multisampling, under the LIVE box's rounded clip (deck-cover-pipelines
 * :144: AnalyticRRect, and PerEdgeAA with an analytic clip). Only here does the LIVE box draw it the same way: before,
 * the warm-up's paths share the copy's every pass, and the Stream panel's warm-up (its own layers in the LIVE box, gone
 * as this step begins: LivePreview) has that rounded clip drawn apart from it.
 */
function settleNativeCover(made: NativeCoverCopies, turn: number): void {
  const copy = made.copies[2];
  if (!copy) return;
  copy.box.style.visibility = 'visible';
  copy.incoming.style.transform = settleCoverPlace(turn, made.device);
  copy.incoming.style.filter = turn % 2 ? 'brightness(0.0015)' : 'brightness(0.001)';
}

/** The inner rounded corner (CSS px) of the nearest box that clips `el`, or 0 where none is rounded. */
function clippingCorner(el: HTMLElement): number {
  for (let at = el.parentElement; at; at = at.parentElement) {
    const css = getComputedStyle(at);
    if (css.overflowX === 'visible' && css.overflowY === 'visible') continue;
    const inner = parseFloat(css.borderTopLeftRadius) - parseFloat(css.borderTopWidth);
    if (inner > 0) return inner;
  }
  return 0;
}

/**
 * The LIVE picture's shaded render surfaces (X12 wide, traced on CI's Mac). A filtered picture or canvas was not
 * enough: the native JPEG and words must compose their RGBA surface outside the warm-up's opacity group, under
 * that group's black result. A transformed wide copy beside a path makes the clipped MSAA passes; the moving 4:3
 * copy makes the unclipped ones. On air the LIVE picture's Cover is painted with the window's own drawing, under the
 * box's rounded clip alone, so a third, painted wide copy is drawn the same way (a24-coverpipe: with Depth's 4 px gaps
 * the LIVE box is 8 px narrower, and the first wide Cover on CI's Mac drew its shade multisampled under that clip, a
 * kind none of the other copies made): on the grid, at paintedCoverPlace's four places, black, outside the copies'
 * own rounded clip. Only generated warm-up scenes are copied, never anything from the show.
 * The existing warm-up pulse calls this; it adds no frame loop or timer and keeps nothing after the warm-up.
 */
export function primeNativeCovers(
  tree: ShadowRoot,
  host: HTMLDivElement,
  root: HTMLDivElement,
  painted: HTMLDivElement,
  previous: NativeCoverCopies | null,
  frame: number,
): NativeCoverCopies | null {
  const bounds = host.getBoundingClientRect();
  const width = host.clientWidth;
  const height = host.clientHeight;
  if (bounds.width <= 0 || bounds.height <= 0 || width <= 0 || height <= 0) return null;
  const sx = width / bounds.width;
  const sy = height / bounds.height;
  // Device pixels a CSS px (the painted copy's half-pixel place).
  const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  // Clear of the LIVE box's rounded corners (a21): a copy drawn there showed in their antialiased edge (each layer under
  // the box's rounded clip is clipped on its own, outside the black above it). A rounded clip of their own, twice the
  // box's and 2 px more, keeps the copies rounded-clipped as the show's Cover is, and off the box's edge.
  const corner = 2 * clippingCorner(root) + 2;
  const rounded = `${String(corner * sx)}px / ${String(corner * sy)}px`;
  if (root.style.borderRadius !== rounded) root.style.borderRadius = rounded;
  let made = previous;
  if (made?.root !== root || made.painted !== painted || made.width !== width || made.height !== height) {
    // The wide Cover twice: as a layer of its own beside a path, and painted with the window's own drawing.
    const keys = [...NATIVE_COVERS, 'deck-cover-wide/calm/off-grid'];
    const sources = keys.map((key) => tree.querySelector<HTMLElement>(`[data-warm-scene="${key}"]`));
    // During's native layers paint from the paused clock before their first copy is taken: the incoming slide moved
    // part-way by the Cover's own move (translateX/Y), as a page with a graphics chip draws it. Its shade there was the
    // sign until GA28 left it out (deck-cover-pipelines :144); without a chip (X11) the slide moves as a layer in
    // whole device pixels (translate3d) and its shade was on its shade box, so no copy is taken there, as before.
    if (
      sources.some(
        (source) =>
          !/^translate[XY]\(/u.test(
            source?.querySelector<HTMLElement>('[data-slide-in]')?.style.transform ?? '',
          ),
      )
    )
      return null;
    root.replaceChildren();
    painted.replaceChildren();
    const copies = sources.map((source, i): NativeCoverCopy => {
      if (!source) throw new Error('The graphics warm-up could not draw its picture.');
      const box = document.createElement('div');
      Object.assign(box.style, { position: 'absolute', inset: '0', visibility: 'hidden' });
      if (i < 2) box.dataset['warmUiCover'] = i === 0 ? 'wide' : 'four-three';
      else box.dataset['warmUiPainted'] = 'wide';
      const clone = source.cloneNode(true) as HTMLElement;
      // Beside LIVE's own scene, never taken for it (still-turn.ts looks for what moves there).
      for (const el of clone.querySelectorAll('[data-testid], [data-transition]')) {
        el.removeAttribute('data-testid');
        el.removeAttribute('data-transition');
      }
      clone.style.mixBlendMode = 'normal';
      clone.style.contentVisibility = '';
      if (i === 2) {
        // On the grid, as the LIVE picture places a slide (its scene's own is half a pixel off it), and black: it lies
        // under the box's own rounded clip alone, as the show's Cover does, so its antialiased corners show only black.
        const placed = clone.firstElementChild;
        if (placed instanceof HTMLElement) placed.style.transform = '';
        for (const out of clone.querySelectorAll<HTMLElement>('[data-slide-out]'))
          out.style.visibility = 'hidden';
      }
      box.append(clone);
      const incoming = clone.querySelector<HTMLElement>('[data-slide-in]');
      if (!incoming) throw new Error('The graphics warm-up could not draw its picture.');
      if (i === 0) incoming.style.willChange = 'transform';
      let curve: SVGSVGElement | null = null;
      if (i === 0) {
        curve = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        curve.setAttribute('viewBox', '0 0 320 180');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M 12 30 C 70 180 160 -30 308 150');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', '#224466');
        path.setAttribute('stroke-width', '3');
        curve.append(path);
        box.append(curve);
      }
      (i === 2 ? painted : root).append(box);
      const moving = i === 0 ? 'still' : i === 1 ? 'nudge' : 'places';
      return { box, incoming, transform: incoming.style.transform, moving, curve, turns: 0 };
    });
    made = { root, painted, width, height, copies, device: sx / ratio };
  }
  // Each native Cover has its own turn; the painted wide copy draws all four places before the structural copies.
  const shown = structuralWarmSlot(frame);
  made.copies.forEach((copy, i) => {
    copy.box.style.visibility = i === shown ? 'visible' : 'hidden';
    if (copy.curve)
      Object.assign(copy.curve.style, {
        position: 'absolute',
        left: String(20 * sx) + 'px',
        top: String(20 * sy) + 'px',
        width: String(240 * sx) + 'px',
        height: String(135 * sy) + 'px',
      });
    if (i === shown && copy.moving === 'nudge') {
      copy.incoming.style.transform = copy.transform + ` translateX(${String((frame % 2) * sx)}px)`;
    }
    if (i === shown && copy.moving === 'places') {
      // Its next place as it comes into view; each frame the Cover's kind of shade (a colour matrix over its surface),
      // all but black.
      if (frame % 2 === 0) {
        copy.incoming.style.transform = paintedCoverPlace(copy.turns, copy.transform, sx / ratio / 2);
        copy.turns += 1;
      }
      copy.incoming.style.filter = frame % 2 ? 'brightness(0.0015)' : 'brightness(0.001)';
    }
  });
  return made;
}

/** Every scene the warm-up draws (a unit test reads them: render/warm-up/warm-up.test.ts). */
export function warmScenes(): WarmScene[] {
  const base = initialEngineState();
  const look = (movement: Movement, more: Partial<LiveGroupLook> = {}): LiveGroupLook => ({
    ...DEFAULT_LIVE_GROUP_LOOK,
    movement,
    ...more,
  });
  const background = (b: boolean, at: number, fade: boolean): EngineState['layers']['background'] => ({
    kind: 'media',
    mediaId: b ? PICTURE.b : PICTURE.a,
    media: 'image',
    fit: 'fill',
    loop: false,
    startedAt: fade ? at - PART * MAX_TRANSITION_MS : at - LONG_AGO,
    ...(fade ? { fade: { at: at - PART * MAX_TRANSITION_MS, durationMs: MAX_TRANSITION_MS } } : {}),
  });
  const list: WarmScene[] = [];
  const transitions: WarmScene[] = [];
  for (const movement of MOVEMENTS) {
    // Every kind that takes time, part-way: the slides, the background behind them, and on the fades the
    // rest of what comes in (a message, a picture with a look; a prop until Session 55, the ticker's band until
    // alpha.25).
    for (const kind of TRANSITION_KINDS.filter((k): k is Exclude<TransitionKind, 'cut'> => k !== 'cut')) {
      // Chosen, it is drawn on a Calm screen as on a Bold one (alpha.31, catalogue-motion.ts playsAsChosen31): once is
      // enough, so the start takes no longer than when Calm drew them all as the Fade.
      if (movement === 'calm' && (WORD_MOVES31.includes(kind) || isHallMove(kind))) continue;
      const all = kind === 'dissolve';
      // PART through the length the slide layer draws this kind for when looked at, as a lower third's own length is
      // (a Phase 2 kind at most 1.5 s, a Wipe, a Push or a Zoom about one, the rest as asked). One drawn as the 500 ms
      // Fade has ended by then: the Fade itself is warmed part-way as `dissolve/<movement>`. It is still asked for
      // MAX_TRANSITION_MS, the slide layer capping what it draws: a layer takes its transition only while the clock,
      // unpaused until the warm-up's moment is set, is short of shownAt plus what was asked (SlideLayerView.tsx
      // nextShowing), so a scene rendered late on a loaded page still takes it (6 s or more past the moment).
      const { ms: length } = drawnSlideTransition({
        fading: true,
        requested: kind,
        requestedMs: MAX_TRANSITION_MS,
        native: false,
        kirtan: false,
        policy: { movement, gpuAvailable: true, prefersReducedMotion: false },
      });
      transitions.push({
        key: `${kind}/${movement}`,
        ...(kind === 'crash-zoom' ? { large: true as const } : {}),
        look: look(movement),
        state: (during, at) => ({
          ...base,
          pictures: all && movement === 'bold' ? LOOKED : {},
          layers: {
            ...base.layers,
            background: background(during, at, during),
            // The dissolve's slide coming in darkens the whole picture behind its words, the fade through
            // black's a band behind them.
            slide: during
              ? layerOf(
                  slide(
                    `${kind}-${movement}-b`,
                    true,
                    all
                      ? { kind: 'whole', strength: 0.6 }
                      : kind === 'fade-black'
                        ? { kind: 'band', strength: 0.6 }
                        : undefined,
                  ),
                  at - PART * length,
                  {
                    kind,
                    durationMs: MAX_TRANSITION_MS,
                  },
                )
              : layerOf(slide(`${kind}-${movement}-a`, false), at - LONG_AGO),
            messages:
              all && during ? [{ id: `${W}-message`, text: 'Placeholder message', shownAt: at - 100 }] : [],
          },
        }),
      });
    }
    // A Look's lower third coming in, changing as its box holds, and going (messages along the top).
    for (const phase of ['in', 'change', 'out'] as const)
      list.push({
        key: `lower-third-${phase}/${movement}`,
        look: look(movement, { slides: 'lowerThird' }),
        state: (during, at) => {
          const before =
            phase === 'in' ? null : layerOf(slide(`lt-${phase}-${movement}-a`, false), at - LONG_AGO);
          const after =
            phase === 'out'
              ? null
              : layerOf(slide(`lt-${phase}-${movement}-b`, true), at - (phase === 'in' ? 100 : 150));
          return {
            ...base,
            slideOff: during && phase === 'out' && before ? { layer: before, at: at - 90 } : null,
            layers: {
              ...base.layers,
              slide: during ? after : before,
              messages: during ? [{ id: `${W}-top`, text: 'Placeholder message', shownAt: at - 100 }] : [],
            },
          };
        },
      });
  }
  // A deck Drashti plays itself (Session 57, warm-up-deck.ts): its own Wipe (PowerPoint's band since Session 58) and
  // Cover (the slide coming in a shade darker), part-way, from its slide whose picture, shape and words are each
  // part-way through a Split (a mask the size of each), for the Cover through a Shape (Session 58: a Circle's radial
  // mask, a Box's and a Diamond's two). Once: a deck's own transitions move alike on Calm and Bold.
  for (const effect of WARM_DECK_TRANSITIONS)
    transitions.push({
      key: `deck-${effect}/calm`,
      look: look('calm'),
      state: (during, at) => ({
        ...base,
        layers: {
          ...base.layers,
          slide: during
            ? layerOf(
                slide(`deck-${effect}-b`, true),
                at - PART * MAX_TRANSITION_MS,
                warmDeckTransition(effect, MAX_TRANSITION_MS),
              )
            : layerOf(
                (effect === 'cover' ? withShapes : withSplits)(slide(`deck-${effect}-a`, false)),
                at - SPLIT_MS,
              ),
        },
      }),
    });
  // A lower third from the Lower Thirds panel (Session 44) part-way through each kind of move: fading, sliding,
  // wiping and opening (a clip), growing, flipping (a perspective) and turning, and lines, words and letters
  // each moving on a band that slides or wipes in.
  for (const id of WARM_LOWER_THIRDS)
    list.push({
      key: `lower-third-panel/${id}`,
      look: look('calm'),
      state: (during, at) => {
        const a = animationById(id);
        const lines = ['Placeholder name', 'Placeholder title'];
        const units = cutIntoUnits(lines, a).units;
        return {
          ...base,
          layers: {
            ...base.layers,
            lowerThird: during
              ? {
                  id: `${W}-lower-third-${id}`,
                  lines,
                  look: DEFAULT_LOWER_THIRD_LOOK,
                  where: 'both',
                  animation: id,
                  shownAt: at - animationLength(a, 'in', units) * PART,
                }
              : null,
          },
        };
      },
    });
  // An alpha.29 lower-third motion (shared/lt-motion-29) part-way through its own in, in a Bold room: its SVG overlay
  // over the band (filled polygons and stroked lines on the screens' frame loop), so the first one on air does not
  // hitch. One is enough: every item draws the same few SVG shapes.
  const warmMotion = ltMotion29(WARM_LT_MOTION_29) ?? ltMotion29(ltMotionIds29()[0] ?? '');
  if (warmMotion)
    list.push({
      key: `lower-third-motion29/${warmMotion.id}`,
      look: look('bold'),
      state: (during, at) => ({
        ...base,
        layers: {
          ...base.layers,
          lowerThird: during
            ? {
                id: `${W}-lower-third-motion29`,
                lines: ['Placeholder name', 'Placeholder role'],
                look: DEFAULT_LOWER_THIRD_LOOK,
                where: 'both',
                animation: warmMotion.id,
                shownAt: at - warmMotion.inMs * PART,
              }
            : null,
        },
      }),
    });
  // An alpha.29 template (HANDOVER-FINAL-alpha29 §10b) part-way through its own in: its authored scene (SVG parts that
  // fade, move, turn, scale, open and draw their strokes, its grounds and words), a Pro one in both Movements (Calm's
  // whole fade) and a Max one in Bold, whose GPU volumes (trans-b's kernel, on the one output-effect session) draw
  // where the screen's own would and nowhere else: its route (max-template-volume.tsx) draws its Pro version on the
  // LIVE picture (an operator's page), without a graphics chip, hidden, or where the session refuses one. Their designs
  // are loaded before it draws (warmTemplateDesigns29).
  const templateScene = (style: TemplateStyleId29, movement: Movement, key: string): WarmScene[] => {
    const template = NEW_LOWER_THIRD_TEMPLATES_29.find((t) => t.input.look.style === style);
    if (!template) return [];
    const { input } = template;
    const lines = ['Placeholder name', 'Placeholder role'];
    const animation = animationById(input.animation);
    const { tier, drawing } = resolveLowerThirdTier(input);
    const length = lowerThirdLiveLength(animation, 'in', cutIntoUnits(lines, animation).units, {
      movement,
      tier,
      reduced: false,
      drawing,
    });
    return [
      {
        key,
        look: look(movement),
        state: (during, at) => ({
          ...base,
          layers: {
            ...base.layers,
            lowerThird: during
              ? {
                  id: `${W}-${key}`,
                  lines,
                  look: { ...input.look, style },
                  where: 'both',
                  animation: input.animation,
                  shownAt: at - length * PART,
                }
              : null,
          },
        }),
      },
    ];
  };
  for (const movement of MOVEMENTS)
    list.push(
      ...templateScene(WARM_TEMPLATE_29, movement, `lower-third-template29/${WARM_TEMPLATE_29}/${movement}`),
    );
  list.push(
    ...templateScene(WARM_MAX_TEMPLATE_29, 'bold', `lower-third-template29-max/${WARM_MAX_TEMPLATE_29}/bold`),
  );
  // Every moving background of the Lower Thirds studio (Session 58, Q58-18): one scene of small lower thirds, each
  // background at the moments of its loop where every piece shows, from the registry, so one added there is warmed
  // too. The hall's screens and the stream's page draw it; the LIVE picture does not (the operator's own, and the
  // opening waits for its warm-up).
  list.push({
    key: WARM_BACKGROUNDS_SCENE,
    look: look('calm'),
    state: () => base,
    draw: (during, at, canvas, matte) =>
      during ? <WarmBackgrounds at={at} canvas={canvas} matte={matte} /> : null,
    pages: ['output', 'stream'],
  });
  // alpha.28's flares, on the same pages, in a scene of their own beside the backgrounds (12 Dec, F25: drawn among
  // them, each a lower third with no moving background, they were counted as one).
  list.push({
    key: WARM_FLARES_SCENE,
    look: look('calm'),
    state: () => base,
    draw: (during, at, canvas, matte) =>
      during ? <WarmFlares at={at} canvas={canvas} matte={matte} /> : null,
    pages: ['output', 'stream'],
  });
  // The calm behind an animated timer's words, whose two masks no other scene lays over each other (alpha.31, traced:
  // 285 ms as the first such timer went up on a new computer).
  list.push({
    key: 'timer-calm',
    look: look('calm'),
    offset: OFF_GRID,
    state: () => base,
    draw: () => <Calm color="#ffffff">0</Calm>,
  });
  // A deck's own Wipe again half a pixel off the grid (Session 58, review-c2 MEDIUM-2), once: its mask drawn as an
  // anti-aliased rect, a kind of drawing of its own (warm-up-deck.ts OFF_GRID). A 4:3 deck's Cover likewise, between
  // bars, off the grid (C24, X12): its slide moved, shaded, drawn with anti-aliased edges under the bars' clip, as on
  // air (traced on CI's Mac: a pipeline of its own, its first use a frame of 184-416 ms there, 30-34 ms once warmed).
  const deckWipe = transitions.find((t) => t.key === 'deck-wipe/calm');
  const deckCover = transitions.find((t) => t.key === 'deck-cover/calm');
  const offGrid = (t: WarmScene | undefined, key: string): WarmScene[] =>
    t ? [{ ...t, key, offset: OFF_GRID }] : [];
  // The measured deck's full-slide picture and native words compose the shaded RGBA surface (X12 wide).
  // Both render-pass kinds, first: an image alone can use a YUV pipeline instead. Keep the ordinary Cover too,
  // whose outgoing Shapes warm their masks.
  const wideCover: WarmScene = {
    key: 'deck-cover-wide/calm/off-grid',
    look: look('calm'),
    offset: OFF_GRID,
    state: (during, at) => ({
      ...base,
      layers: {
        ...base.layers,
        slide: layerOf(
          fullPictureSlide(during),
          during ? at - PART * MAX_TRANSITION_MS : at - LONG_AGO,
          during ? warmDeckTransition('cover', MAX_TRANSITION_MS) : undefined,
        ),
      },
    }),
  };
  const shadeCanvas = (
    key: string,
    analytic: boolean,
    notched: boolean,
    x: number,
    y: number,
  ): WarmScene => ({
    key,
    look: look('calm'),
    blend: 'normal',
    state: () => base,
    draw: (_during, _at, canvas) => (
      <CoverShadeCanvas analytic={analytic} notched={notched} x={x} y={y} available={canvas} />
    ),
  });
  return [
    shadeCanvas('cover-shaded-quad', true, false, 0, 0),
    shadeCanvas('cover-shaded-quad-notched', true, true, 480, 0),
    shadeCanvas('cover-shaded-quad-unclipped', false, false, 0, 320),
    shadeCanvas('cover-shaded-quad-unclipped-notched', false, true, 480, 320),
    wideCover,
    { ...wideCover, key: `${wideCover.key}/clipped`, clip: NOTCHED },
    ...transitions,
    ...transitions.map((t) => ({ ...t, key: `${t.key}/clipped`, clip: NOTCHED })),
    ...offGrid(deckWipe, 'deck-wipe/calm/off-grid'),
    ...offGrid(deckCover && fourThreeScene(deckCover), 'deck-cover-four-three/calm/off-grid'),
    ...list,
  ];
}

/** The measured wide deck's picture and native words, generated here (X12 wide; perf-animations.ts). */
function fullPictureSlide(b: boolean): RenderSlide {
  return {
    id: `${W}-deck-cover-wide-${b ? 'b' : 'a'}`,
    width: 1920,
    height: 1080,
    background: null,
    deck: { steps: [], media: [], motion: { effects: [], stepsMs: [0], approximate: false } },
    elements: [
      {
        id: 'picture',
        kind: 'image',
        mediaId: PICTURE.b,
        fit: 'fill',
        sourceShapeId: '2',
        frame: { x: 0, y: 0, width: 1920, height: 1080 },
      },
      {
        id: 'title',
        kind: 'text',
        text: b ? 'Placeholder title coming in' : 'Placeholder title going',
        lang: 'en',
        style: { ...WORDS, shrinkToFit: true },
        sourceShapeId: '3',
        frame: { x: 160, y: 120, width: 1600, height: 200 },
      },
      {
        id: 'line',
        kind: 'text',
        text: 'A placeholder line on the slide',
        lang: 'en',
        style: { ...WORDS, fontSize: 56, shrinkToFit: true },
        sourceShapeId: '4',
        frame: { x: 160, y: 360, width: 1600, height: 140 },
      },
    ],
  };
}

/** A 4:3 deck's slide (1440 x 1080, as a deck of that shape gives), its parts placed across it as across a 16:9 one. */
function fourThree(s: RenderSlide): RenderSlide {
  const across = FOUR_THREE.width / s.width;
  return {
    ...s,
    id: `${s.id}-four-three`,
    ...FOUR_THREE,
    elements: s.elements.map((e) => ({
      ...e,
      frame: { ...e.frame, x: e.frame.x * across, width: e.frame.width * across },
    })),
  };
}

/** A 4:3 deck's slide size. */
const FOUR_THREE = { width: 1440, height: 1080 } as const;

/** A scene with its slides (before and coming in) 4:3: on a 16:9 screen, between bars (C24). */
function fourThreeScene(t: WarmScene): WarmScene {
  return {
    ...t,
    key: `${t.key}/four-three`,
    state: (during, at) => {
      const state = t.state(during, at);
      const layer = state.layers.slide;
      return layer
        ? { ...state, layers: { ...state.layers, slide: { ...layer, slide: fourThree(layer.slide) } } }
        : state;
    },
  };
}

/** The scene that draws every moving background (Session 58, Q58-18). */
export const WARM_BACKGROUNDS_SCENE = 'lower-third-backgrounds';
/** The scene that draws each kind of alpha.28 flare (12 Dec, F25: until then among the backgrounds). */
export const WARM_FLARES_SCENE = 'lower-third-flares';

/** Moments of its loop the warm-up may draw a background at (parts of the way round): the first two always. */
const WARM_MOMENTS = [0.3, 0.8, ...Array.from({ length: 19 }, (_, i) => (i + 1) / 20)];

/**
 * Where in its loop the warm-up draws a background: at two moments, and at more only until every piece has shown at
 * one of them (one still to burst, or out of sight then, is drawn at another), so none is left for the show to make.
 */
function warmMomentsOf(motion: LowerThirdMotion): number[] {
  const count = motionPieces(motion, { ...DEFAULT_LOWER_THIRD_LOOK, motion }).length;
  const shown = Array.from({ length: count }, () => false);
  const moments: number[] = [];
  for (const part of WARM_MOMENTS) {
    const seen = motionAt(motion, MOTION_PERIOD_MS[motion] * part, count).map((p) => p.opacity > 0.05);
    if (moments.length >= 2 && !seen.some((s, i) => s && !shown[i])) continue;
    moments.push(part);
    for (const [i, s] of seen.entries()) if (s) shown[i] = true;
    if (moments.length >= 2 && shown.every(Boolean)) break;
  }
  return moments;
}

/**
 * The moving backgrounds the warm-up draws (Session 58, Q58-18): every one in the Lower Thirds studio's registry, each
 * at the moments of its loop where every piece of it shows.
 */
export const WARM_BACKGROUNDS: readonly { motion: LowerThirdMotion; part: number }[] =
  LOWER_THIRD_MOTIONS.filter((motion) => motion !== 'none').flatMap((motion) =>
    warmMomentsOf(motion).map((part) => ({ motion, part })),
  );

/**
 * The flares alpha.28's Pro choreographies draw over their panels (a glint, a block of colour, a frame): one
 * choreography for each kind, drawn `part` of the way through its in, where its flare shows, so the show's first one
 * meets a pipeline already made. Each with its design's look but its words in Noto Sans, as every lower third the
 * warm-up draws: no studio font is asked for as a page starts (Session 55; 12 Dec: they had asked for Montserrat).
 */
export const WARM_FLARES: readonly { choreography: ChoreographyId; part: number }[] = [
  { choreography: 'lt28-glint-plate', part: 0.6 },
  { choreography: 'lt28-colour-chase', part: 0.3 },
  { choreography: 'lt28-edge-trace', part: 0.3 },
];

/** How many lower thirds across, how big each one's words (percent of its own picture's height), and how it came in. */
const BACKGROUNDS_ACROSS = 5;
const BACKGROUND_WORDS = 10;
const BACKGROUND_CAME_IN = 'fade-steady';

/**
 * Where the warm-up's small lower thirds sit: each in its own fifth of the canvas, the backgrounds first and then the
 * flares, rows overlapping, each clear of the next, all on the canvas (the GPU draws only what is on it).
 */
function warmCells(canvas: Size): (n: number) => CSSProperties {
  const size = { width: canvas.width / BACKGROUNDS_ACROSS, height: canvas.height / BACKGROUNDS_ACROSS };
  const rows = Math.ceil((WARM_BACKGROUNDS.length + WARM_FLARES.length) / BACKGROUNDS_ACROSS);
  const step = rows > 1 ? (canvas.height - size.height) / (rows - 1) : 0;
  return (n) => ({
    position: 'absolute',
    left: (n % BACKGROUNDS_ACROSS) * size.width,
    top: Math.floor(n / BACKGROUNDS_ACROSS) * step,
    ...size,
  });
}

/** A warm-up scene's own box, white under the key's own filter on a key page, as Scene draws its picture there. */
function WarmMatte({ matte, children }: { matte: 'fill' | 'key' | null; children: ReactNode }) {
  return (
    <div
      data-matte={matte ?? undefined}
      style={{
        position: 'absolute',
        inset: 0,
        ...(matte === 'key' ? { filter: 'brightness(0) invert(1)' } : {}),
      }}
    >
      {children}
    </div>
  );
}

/**
 * Each a small lower third in its own cell (warmCells), one frame at its moment as a template's thumbnail is, drawn
 * as the show draws it: its band, its words in Noto Sans (no studio font is asked for as a page starts) and its
 * moving background's pieces where they are then; on a key page white, under the key's own filter, as Scene draws one.
 */
function WarmBackgrounds({ at, canvas, matte }: { at: number; canvas: Size; matte: 'fill' | 'key' | null }) {
  const cell = warmCells(canvas);
  const size = { width: canvas.width / BACKGROUNDS_ACROSS, height: canvas.height / BACKGROUNDS_ACROSS };
  return (
    <WarmMatte matte={matte}>
      {WARM_BACKGROUNDS.map(({ motion, part }, n) => {
        // Up long enough to be still, and `part` of the way round its loop at `at`.
        const shownAt = at - MOTION_PERIOD_MS[motion] * (10 + part);
        return (
          <div key={`${motion}/${String(part)}`} style={cell(n)}>
            <LowerThirdView
              layer={{
                id: `${W}-background-${motion}`,
                lines: ['Placeholder name'],
                look: { ...DEFAULT_LOWER_THIRD_LOOK, size: BACKGROUND_WORDS, motion },
                where: 'both',
                animation: BACKGROUND_CAME_IN,
                shownAt,
              }}
              off={null}
              canvas={size}
              place="hall"
              frozenAt={at}
            />
          </div>
        );
      })}
    </WarmMatte>
  );
}

/**
 * Each kind of alpha.28 flare (WARM_FLARES), a small lower third in the cells after the backgrounds', `part` of the way
 * through its in: its design's look, no moving background, its words in Noto Sans as the backgrounds' are.
 */
function WarmFlares({ at, canvas, matte }: { at: number; canvas: Size; matte: 'fill' | 'key' | null }) {
  const cell = warmCells(canvas);
  const size = { width: canvas.width / BACKGROUNDS_ACROSS, height: canvas.height / BACKGROUNDS_ACROSS };
  return (
    <WarmMatte matte={matte}>
      {WARM_FLARES.map(({ choreography, part }, k) => {
        const design = ALPHA28_DESIGNS.find((d) => d.animation === choreography);
        return (
          <div key={choreography} style={cell(WARM_BACKGROUNDS.length + k)}>
            <LowerThirdView
              layer={{
                id: `${W}-flare-${choreography}`,
                lines: ['Placeholder name', 'Placeholder role'],
                look: {
                  ...DEFAULT_LOWER_THIRD_LOOK,
                  ...design?.look,
                  font: DEFAULT_LOWER_THIRD_LOOK.font,
                  size: BACKGROUND_WORDS,
                  motion: 'none',
                },
                where: 'both',
                animation: choreography,
                shownAt: at - CHOREOGRAPHIES[choreography].inMs * part,
              }}
              off={null}
              canvas={size}
              place="hall"
              frozenAt={at}
            />
          </div>
        );
      })}
    </WarmMatte>
  );
}

/** Each host's shadow tree: one an element (a second attachShadow is refused). */
const trees = new WeakMap<Element, ShadowRoot>();

/**
 * Tests only: an element that throws as it renders, drawn in the scene a test names as that scene comes part-way
 * (WARM_UP_FAILS, DRASHTI_TEST_WARM_UP_FAILS: a packaged Drashti never asks for it), as a bug in any scene would.
 */
function FailForTests(): never {
  throw new Error('A test asked this warm-up scene to fail as it drew');
}

/**
 * The warm-up's scenes, each through the same Scene the show uses: what is up before (`during` false), then every
 * change part-way at `at`. Made here, inside the warm-up's boundary, so a scene whose state cannot be made fails there
 * as one that cannot be drawn does.
 */
function WarmScenes({
  list,
  count,
  painted,
  turned,
  at,
  before,
  canvas,
  scaling,
  matte,
}: {
  /** This page's scenes; the first `count` of them drawn (all, once its drawing is all in: E188). */
  list: readonly WarmScene[];
  count: number;
  /** Those painted now; the rest are laid out alone. Null: all of them. */
  painted: readonly WarmScene[] | null;
  /** How many of them are drawn part-way, at `at`; the rest as before, at `before` (E188: turned a few at a time). */
  turned: number;
  at: number;
  before: number;
  canvas: Size;
  scaling: ScalingMode;
  matte: 'fill' | 'key' | null;
}) {
  return (
    <>
      {list.slice(0, count).map((s, i) => (
        <WarmSceneView
          key={s.key}
          scene={s}
          painted={painted?.includes(s) ?? true}
          during={i < turned}
          at={i < turned ? at : before}
          canvas={canvas}
          scaling={scaling}
          matte={matte}
        />
      ))}
    </>
  );
}

/**
 * One warm-up scene, drawn again only when what it draws changes (E188): a slice put in, or turned part-way, draws its
 * own scenes alone, never every scene already in again (each made its state anew, so every Scene was drawn again).
 */
const WarmSceneView = memo(
  function WarmSceneView({
    scene,
    painted,
    during,
    at,
    canvas,
    scaling,
    matte,
  }: {
    scene: WarmScene;
    painted: boolean;
    during: boolean;
    at: number;
    canvas: Size;
    scaling: ScalingMode;
    matte: 'fill' | 'key' | null;
  }) {
    // Made here, inside the warm-up's boundary, so a scene whose state cannot be made fails there (see WarmScenes).
    const state = useMemo(() => (scene.draw ? null : scene.state(during, at)), [scene, during, at]);
    return (
      // Ordinary scenes add light for light. The normal-blended canvas cells occupy separate places.
      <div
        data-warm-scene={scene.key}
        style={{
          position: 'absolute',
          inset: 0,
          mixBlendMode: scene.blend ?? 'plus-lighter',
          ...(painted ? {} : { contentVisibility: 'hidden' as const }),
        }}
      >
        <div style={{ position: 'absolute', inset: 0, clipPath: scene.clip, transform: scene.offset }}>
          {/* Drawn for the GPU, never shown: a slide's slow zoom is drawn at the clock's moment, never started. */}
          <WarmDrawing.Provider value>
            {scene.draw
              ? scene.draw(during, at, canvas, matte)
              : state && (
                  <Scene state={state} canvas={canvas} scaling={scaling} look={scene.look} matte={matte} />
                )}
          </WarmDrawing.Provider>
          {during && scene.key === WARM_UP_FAILS && <FailForTests />}
        </div>
      </div>
    );
  },
  (a, b) =>
    a.scene === b.scene &&
    a.painted === b.painted &&
    a.during === b.during &&
    a.at === b.at &&
    a.scaling === b.scaling &&
    a.matte === b.matte &&
    a.canvas.width === b.canvas.width &&
    a.canvas.height === b.canvas.height,
);

/**
 * How a warm-up ended (Session 58, WU-2, for the log): it drew everything, stopped at its longest, its window was
 * hidden, a scene failed as it drew, or it was taken away before any of those (cut short).
 */
export type WarmUpEnd = 'drawn' | 'cap' | 'unseen' | 'error' | 'cut';

/** Hand the drawing's resources back before the parent draws the show, using the existing empty settling step. */
export function handOverWarmUp({
  how,
  drewFrame,
  retire,
  ready,
}: {
  how: WarmUpEnd;
  drewFrame: boolean;
  retire: (ready: () => void) => void;
  ready: () => void;
}): void {
  if (how === 'unseen' || !drewFrame) ready();
  else retire(ready);
}

/** So long after its moment every change it draws is over: each scene at rest (none is asked for longer). */
const AT_REST_MS = MAX_TRANSITION_MS;

/** This computer's clock for a length of time, how long a warm-up took (for the log: it times nothing drawn). */
// eslint-disable-next-line no-restricted-properties -- a length of time for the log, never a time anything is drawn at
const lengthClock = (): number => performance.now();

/**
 * Makes `total` things so at the page's idle moments, a few at a time (E188): `put(n)` makes the first n of them so,
 * at once. Each slice is sized from how long the last took (nextWarmSlice); an idle moment takes as many slices as fit
 * in it, one when it came only after WARM_UP_SLICE_WAIT_MS. `done` once all of them are, unless `wanted` said no first;
 * the stop it gives back ends it where it is.
 */
export function atIdleMoments({
  total,
  put,
  done,
  wanted,
}: {
  total: number;
  put: (n: number) => void;
  done: () => void;
  wanted: () => boolean;
}): () => void {
  let live = true;
  let handle = 0;
  let size = 1;
  let made = 0;
  const slice = (deadline: IdleDeadline) => {
    for (;;) {
      if (!live || !wanted()) return;
      const from = lengthClock();
      made = Math.min(total, made + size);
      put(made);
      // Ended as that slice went in (a scene of it that failed as it drew: Session 57): nothing more, nor its done.
      if (!wanted()) return;
      size = nextWarmSlice(size, lengthClock() - from);
      if (made >= total) {
        live = false;
        done();
        return;
      }
      if (deadline.didTimeout || deadline.timeRemaining() <= SLICE_TARGET_MS) break;
    }
    // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
    handle = requestIdleCallback(slice, { timeout: WARM_UP_SLICE_WAIT_MS });
  };
  // eslint-disable-next-line no-restricted-syntax -- the same: the first slice at the page's next idle moment
  handle = requestIdleCallback(slice, { timeout: WARM_UP_SLICE_WAIT_MS });
  return () => {
    live = false;
    cancelIdleCallback(handle);
  };
}

/** The existing native LIVE portal, under the same phase gate and parent. */
export function NativeWarmUpLayer({
  page,
  phase,
  uiParent,
  canvas,
  chipless,
  structurePicture,
  uiDrawing,
  uiPainted,
  uiStructure,
}: {
  page: WarmPage;
  phase: 'pictures' | 'mounting' | 'before' | 'during' | 'settle';
  uiParent: HTMLElement | null;
  canvas: Size;
  chipless: boolean;
  structurePicture: string;
  uiDrawing: RefObject<HTMLDivElement | null>;
  uiPainted: RefObject<HTMLDivElement | null>;
  uiStructure: RefObject<HTMLDivElement | null>;
}) {
  return (
    page === 'live' &&
    uiParent &&
    (phase === 'before' || phase === 'during' || (phase === 'settle' && !chipless)) &&
    createPortal(
      <Fragment key={`${String(canvas.width)}x${String(canvas.height)}`}>
        {/* Its last step keeps the painted wide copy's own alone (a28-fix-cover-pipelines: settleNativeCover). */}
        {phase !== 'settle' && (
          <div
            ref={uiDrawing}
            data-warm-ui-drawing=""
            aria-hidden="true"
            inert
            style={{ position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 0, pointerEvents: 'none' }}
          />
        )}
        {/* The painted wide copy's own: no clip of its own, under the LIVE box's rounded clip alone (a24-coverpipe). */}
        <div
          ref={uiPainted}
          data-warm-ui-drawing="painted"
          aria-hidden="true"
          inert
          style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none' }}
        />
        {phase !== 'settle' && (
          <StructuralWarmUp rootRef={uiStructure} chipless={chipless} picture={structurePicture} />
        )}
      </Fragment>,
      uiParent,
    )
  );
}

/** The existing two before frames, marking the same ref before entering during. */
export function startWarmUpBeforeFrames({
  drewFrame,
  ...frames
}: {
  drewFrame: RefObject<boolean>;
  live: () => boolean;
  keep: (request: number) => void;
  ready: () => void;
  frame?: (tick: FrameRequestCallback) => number;
}): void {
  drawBeforeFrames({
    count: BEFORE_FRAMES,
    each: () => {
      drewFrame.current = true;
    },
    ...frames,
  });
}

/** The existing visibility/cap watch, including its cut-short cleanup. */
export function watchWarmUpEnd({
  finish,
  mark,
  began,
  finished,
  ended,
}: {
  finish: (how: WarmUpEnd) => void;
  mark: string;
  began: RefObject<number>;
  finished: RefObject<boolean>;
  ended: RefObject<((how: WarmUpEnd, ms: number) => void) | undefined>;
}): () => void {
  const unseen = () => {
    if (document.visibilityState === 'hidden') finish('unseen');
  };
  unseen();
  document.addEventListener('visibilitychange', unseen);
  // eslint-disable-next-line no-restricted-syntax -- the warm-up's cap (a window that draws no frames): never a frame of the show
  const cap = setTimeout(() => {
    finish('cap');
  }, CAP_MS);
  // When it began (set once, as it was made), for how long it ran if it is cut short.
  const from = began.current;
  return () => {
    document.removeEventListener('visibilitychange', unseen);
    clearTimeout(cap);
    if (!finished.current) {
      performance.mark(`${mark}-cut`);
      ended.current?.('cut', lengthClock() - from);
    }
  };
}

/**
 * Draws the warm-up for a few frames, then calls `onDone` (never, when `hold`: a test looks at it); at once when one
 * of its scenes fails as it draws (Session 57). The parent shows the show once it is done; nothing of the show is
 * drawn meanwhile. `onEnded` hears how it ended and how long it took from its start (ms), once (and whether its cap came
 * with the rest of it drawn at once, and whether every pass of it was drawn). `stop`: the page draws without a graphics
 * chip, told after the warm-up began (Session 58, h-black2): it ends there, cut short, and calls `onStopped` once its
 * last step is over. Ended before its frames came on time (stopped, at its cap, or by a scene that failed) once it has
 * drawn anything, its last step comes first: nothing drawn until the page's frames come on time again (SETTLE_MS at
 * most), so the show's first frames never come with their tiles missing.
 */
export function WarmUp({
  page,
  canvas,
  scaling,
  matte = null,
  hold = false,
  stop = false,
  chipless = false,
  gives = false,
  show,
  after,
  onNative,
  onDone,
  onEnded,
  onStopped,
}: {
  /** Which page it warms up (its marks for a trace say so). */
  page: WarmPage;
  canvas: Size;
  scaling: ScalingMode;
  matte?: 'fill' | 'key' | null;
  hold?: boolean;
  stop?: boolean;
  /** Main told the LIVE page it draws without a graphics chip: its structural drawing is left out (nothing to warm). */
  chipless?: boolean;
  /**
   * Drawn beside the show, which the page draws from its first frame (alpha.33): a few scenes at a time, each lot only
   * while nobody presses and nothing of the show moves (still-turn.ts), as many as the graphics chip draws lightly
   * (chip-cost.ts), for as long as it takes. It lies under the show's own scene (`show`).
   */
  gives?: boolean;
  show?: () => HTMLElement | null;
  /** Resolves once no other page's goes before this one's: asked before each turn, for one may have begun meanwhile. */
  after?: () => Promise<unknown>;
  /** The LIVE picture's scenes are drawn: the window's own parts come next. */
  onNative?: () => void;
  onDone: () => void;
  onEnded?: (how: WarmUpEnd, ms: number, atOnce?: boolean, whole?: boolean) => void;
  onStopped?: () => void;
}) {
  // Its step, and the moment it draws its scenes part-way at (`at`).
  const [step, setStep] = useState<{
    phase: 'pictures' | 'mounting' | 'before' | 'during' | 'settle';
    at: number;
  }>({
    phase: 'pictures',
    at: 0,
  });
  // The moment it draws its scenes as before at, set as its drawing comes in (E188).
  const [before, setBefore] = useState(0);
  // This page's scenes, and how many are in (the LIVE picture's come in at idle moments, a few at a time: E188; a hall
  // screen's and the stream page's all at once, as before).
  const scenes = useMemo(() => warmScenes().filter((s) => s.pages?.includes(page) ?? true), [page]);
  const [mounted, setMounted] = useState(0);
  // And how many of them are drawn part-way (turned a few at a time too: E188), and whether all of them are: they turn
  // at idle moments as its step part-way begins, its frames after.
  const [turned, setTurned] = useState(0);
  const [turnedAll, setTurnedAll] = useState(false);
  // The LIVE picture's turning part-way, a few scenes at a time, before its frames (a hall screen's and the stream
  // page's turn all at once, in that step's first commit).
  const turning = page === 'live' && !gives && step.phase === 'during' && !turnedAll;
  const done = useRef(onDone);
  const ended = useRef(onEnded);
  const stopped = useRef(onStopped);
  useLayoutEffect(() => {
    done.current = onDone;
    ended.current = onEnded;
    stopped.current = onStopped;
  });
  // Whether it has had a frame of its scenes drawn (read as it ends): one that never had (not drawing yet, or its window
  // covered or asleep, drawing no frames) has nothing to let go of.
  const drewFrame = useRef(false);
  // What follows its last step: the parent told it is done, or that it has stopped.
  const afterSettle = useRef<() => void>(() => undefined);
  // When it began, for how long it took (Session 58, WU-2: the log's).
  const began = useRef(lengthClock());
  // Done once, however it ends: drawn, at its cap, not seen, or a scene that failed as it drew (Session 57); marked
  // for a trace (`-cut` when it is taken away before then: the LIVE picture, as something goes up).
  const mark = `${WARM_UP_MARK}:${page}`;
  const finished = useRef(false);
  const canvasHost = useRef<HTMLDivElement | null>(null);
  // The pause belongs to this warm-up, not to a passive phase effect. A phase cleanup must never
  // release it between ready() and a delayed during commit (which would end every child's fade).
  useEffect(() => () => pauseClock(null), []);
  // Its cap never ends it unpainted (sc-warm; sc-takeover's hall chain, the lead's rule): what it never drew part-way,
  // the GPU made on air instead, at the first Take of each kind (frames of up to 3 s with no script). Come while its
  // scenes still go in or turn part-way at idle moments (E188), or before its frames part-way, the rest goes in and
  // turns at once and its frames are drawn once each, as before E188 on a slow computer (its page is given 30 s while
  // it warms: cdf97beb2c); only their wait to come on time is cut short. One that then draws no frame for MAX_MS (a
  // window that draws none), or whose pictures never load, ends as its cap always ended it.
  const [hurry, setHurry] = useState(false);
  const hurried = useRef(false);
  // Whether a frame of it part-way has been drawn: from then on, its cap leaves only its last passes (LAST_PASSES_MS).
  const drewPartWay = useRef(false);
  // Whether some of its groups have never been drawn part-way (inGroups): its time up then, the rest never was at once.
  const groupsLeft = useRef(false);
  const lastPasses = useRef(false);
  const finish = useCallback(
    (how: 'drawn' | 'cap' | 'unseen' | 'error' | 'cut', short = false) => {
      // A test's held warm-up ends only when stopped (DRASHTI_TEST_GPU_SAID=late: until told).
      if (finished.current || (hold && how !== 'cut')) return;
      // Nothing waits for one that gives way: it has no cap, and goes on once its window is seen again.
      if (gives && (how === 'cap' || how === 'unseen')) return;
      if (how === 'cap' && !short && !drewPartWay.current) {
        hurried.current = true;
        setHurry(true);
        return;
      }
      if (how === 'cap' && !short && !hurried.current && !lastPasses.current) {
        lastPasses.current = true;
        return;
      }
      finished.current = true;
      // Its drawing is unpainted before the clock is let go: let go, every scene in draws itself again, and was painted
      // whole once more, for nobody, beside the drawing the GPU still held.
      const drawn =
        canvasHost.current &&
        trees.get(canvasHost.current)?.querySelector<HTMLElement>('[data-warm-drawing]');
      if (drawn) drawn.style.contentVisibility = 'hidden';
      pauseClock(null);
      if (how !== 'drawn') performance.mark(`${mark}-${how}`);
      // Cut short: marked as when it is taken away (no end of its own).
      if (how !== 'cut') performance.mark(`${mark}-end`);
      // At its cap with the rest of it drawn at once, once drawn part-way (see above): said so, for Main's log.
      ended.current?.(
        how,
        lengthClock() - began.current,
        how === 'cap' && hurried.current && drewPartWay.current && !groupsLeft.current,
        !short && (how === 'drawn' || how === 'cap'),
      );
      const then = how === 'cut' ? () => stopped.current?.() : () => done.current();
      // Retire a drawn scene before the parent needs its tiles: on-time frames do not release the old tree.
      handOverWarmUp({
        how,
        drewFrame: drewFrame.current,
        ready: then,
        retire: (ready) => {
          afterSettle.current = ready;
          setStep((s) => ({ ...s, phase: 'settle' }));
        },
      });
    },
    [gives, hold, mark],
  );
  // Told the page draws without a graphics chip (Session 58, h-black2): it ends here.
  useEffect(() => {
    if (stop) finish('cut');
  }, [stop, finish]);
  useEffect(() => {
    return watchWarmUpEnd({ finish, mark, began, finished, ended });
  }, [finish, mark]);
  const [tree, setTree] = useState<ShadowRoot | null>(null);
  const [uiParent, setUiParent] = useState<HTMLElement | null>(null);
  // How many of its scenes are in at once, where they do not all fit the page's tile memory (warm-groups.ts; null: all of
  // them are), and which of their groups is.
  const [groupSize, setGroupSize] = useState<number | null>(null);
  const [group, setGroup] = useState<WarmGroup>({ n: 0, turned: true });
  const lots = useMemo(
    () => (groupSize === null ? null : warmGroups(scenes, groupSize)),
    [scenes, groupSize],
  );
  // The LIVE picture's are all in (they come in and turn at idle moments: E188) and painted a group at a time, at its cap
  // and hurried too: whole, and again a moment on beside the drawing they take the place of, they asked for 680 MB of the
  // 590 there are on a Mac's own screen, and the window's own parts were left out with them (a first start's welcome, a
  // part of its face missing).
  const inTurn = page === 'live' && !gives ? lots : null;
  const groups = page === 'live' && !gives ? null : lots;
  const [painted, setPainted] = useState(0);
  // Where it gives way: which lot is in, if any; the scenes left; and how many times it was cut.
  const [lot, setLot] = useState<(WarmLot & { list: readonly WarmScene[] }) | null>(null);
  const left = useRef(scenes);
  const cuts = useRef(0);
  const lotMost = useRef(WARM_GIVES_SCENES);
  const grouped = gives
    ? { list: lot?.list ?? [], turned: lot?.turned ? lot.list.length : 0 }
    : groups && inWarmGroup(groups, group);
  const nativeComes = useRef(onNative);
  const scene = useRef(show);
  const goesAfter = useRef(after);
  useLayoutEffect(() => {
    goesAfter.current = after;
    nativeComes.current = onNative;
    scene.current = show;
  });
  /**
   * Whether what lies under the show is drawn: the compositor draws nothing under what is opaque. Every colour of the
   * show comes out as it was: a 0.999 of it over black rounds to itself. Not drawn, its box is not painted at all: it
   * waits for as long as a film plays, and its layers were put together again for every frame of that film (alpha.33).
   */
  const beside = useCallback((drawn: boolean) => {
    const over = scene.current?.();
    if (over) over.style.opacity = drawn ? '0.999' : '';
    paintedBox(canvasHost.current?.parentElement, drawn);
  }, []);
  // The show changes, or somebody presses: nothing more of it is drawn from this moment.
  useEffect(() => {
    if (!gives) return;
    const cut = () => {
      cuts.current += 1;
      beside(false);
    };
    beside(false);
    const offs = [onShowChanged(cut), onHands(cut)];
    return () => {
      for (const off of offs) off();
      beside(false);
    };
  }, [gives, beside]);
  const uiDrawing = useRef<HTMLDivElement | null>(null);
  const uiPainted = useRef<HTMLDivElement | null>(null);
  const uiStructure = useRef<HTMLDivElement | null>(null);
  const uiCopies = useRef<NativeCoverCopies | null>(null);
  // The copies its during step made, for its last step (settleNativeCover): only while their painted layer is drawn.
  const settleCopies = useRef<NativeCoverCopies | null>(null);
  useLayoutEffect(() => {
    uiCopies.current = null;
    return () => {
      uiCopies.current = null;
    };
  }, [tree, step.phase, canvas.width, canvas.height]);
  const host = useCallback(
    (el: HTMLDivElement | null) => {
      canvasHost.current = el;
      if (!el) return;
      const made = trees.get(el) ?? el.attachShadow({ mode: hold ? 'open' : 'closed' });
      trees.set(el, made);
      setTree(made);
      if (page === 'live') setUiParent(el.parentElement);
    },
    [hold, page],
  );
  const pictures = useMemo<Record<string, string>>(
    () => ({
      [PICTURE.a]: makePicture('jpeg', 30),
      [PICTURE.b]: makePicture('jpeg', 210),
      [PICTURE.png]: makePicture('png', 300),
    }),
    [],
  );
  // The LIVE structural warm-up's picture, made here before the warm-up is marked, never read back inside it (alpha.27
  // warmread): a canvas read back there waits for every GPU job queued before it. Not decoded first: drawn as before.
  const structurePicture = useMemo(() => (page === 'live' ? makeStructurePicture() : ''), [page]);
  // The placeholder pictures decoded first, so every frame below draws them; and the alpha.29 templates' designs and
  // the lower third's drawing loaded (warmTemplateDesigns29, warmLowerThirdDrawing; on the LIVE picture once the
  // window has drawn and is idle), so they draw from the first frame.
  useEffect(() => {
    let live = true;
    const images = Object.values(pictures).map((src) => {
      const img = new Image();
      img.src = src;
      return img;
    });
    void Promise.all([
      ...images.map((img) => img.decode().catch(() => undefined)),
      page === 'live' ? warmTemplateDesignsOnceDrawn29() : warmTemplateDesigns29(),
      warmLowerThirdDrawing(page),
      warmBigMoments(page),
    ]).then(async () => {
      if (gives) await stillTurn(() => scene.current?.() ?? null);
      if (!live || finished.current) return;
      // For a trace (the Performance check's): what the GPU made while it warmed up.
      performance.mark(mark);
      // The LIVE picture's drawing comes in a few scenes at a time first (E188); a hall screen's and the stream page's
      // is drawn as before from this commit: all of it, or its first group on a page too large for that. A test that
      // holds it looks at all of it.
      const moment = engineNow();
      const box = hold ? null : canvasHost.current?.getBoundingClientRect();
      if (box) {
        // The LIVE picture's as on a sharp screen, whatever the page says of it: beside the whole window's own drawing.
        const ratio = Math.max(page === 'live' ? 2 : 0, window.devicePixelRatio);
        const size = (gives ? warmLotSize : warmGroupSize)(box.width * box.height * ratio ** 2);
        if (gives) lotMost.current = page === 'live' ? Math.min(size, WARM_GIVES_SCENES) : size;
        else if (size < scenes.length) setGroupSize(size);
      }
      setBefore(moment);
      setStep({ phase: page === 'live' && !gives ? 'mounting' : 'before', at: moment });
    });
    return () => {
      live = false;
    };
  }, [pictures, mark, page, hold, gives, scenes.length]);
  // The LIVE picture's drawing in, at idle moments, a few scenes at a time (E188): each slice put in at once
  // (flushSync), unpainted (its drawing hidden meanwhile: see below); then its frames, as before.
  useEffect(() => {
    if (step.phase !== 'mounting' || finished.current) return;
    if (hurry) {
      // At its cap: all the rest of its drawing in at once, drawn whole by its frames next (see finish).
      drewFrame.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- at its cap: the rest in, in the same commit as its frames' step
      setStep((s) => (s.phase === 'mounting' ? { ...s, phase: 'before' } : s));
      return;
    }
    return atIdleMoments({
      total: scenes.length,
      wanted: () => !finished.current,
      put: (n) => {
        flushSync(() => {
          setMounted(n);
        });
        // What is in is drawn from its frames: as it ends, its last step lets go of it (Session 58, h-black2).
        drewFrame.current = true;
        // For a trace: each slice put in (the LIVE picture's; a hall screen's and the stream page's marks as before), not
        // one that ended the warm-up as it went in: its end is its last mark.
        if (page === 'live' && !finished.current) performance.mark(`${mark}-slice`);
      },
      // Its scenes as before at the moment they were put in at (each scene's own drawn once, unchanged).
      done: () => {
        setStep((s) => (s.phase === 'mounting' ? { ...s, phase: 'before' } : s));
      },
    });
  }, [step.phase, scenes.length, mark, page, hurry]);
  // Then the LIVE picture's scenes turned part-way at one moment, a few at a time too (E188): the page's clock paused at
  // that moment first, so a scene turned late draws it as one turned first does; then its frames, the clock still
  // paused there.
  useEffect(() => {
    if (!turning || finished.current) return;
    pauseClock(step.at);
    if (hurry) {
      // At its cap: all the rest turned at once, the clock paused at its moment first; its frames next, still paused.
      performance.mark(`${mark}-turned`);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- at its cap: the rest turned, in the same commit as its frames
      setTurnedAll(true);
      return;
    }
    const stop = atIdleMoments({
      total: scenes.length,
      wanted: () => !finished.current,
      put: (n) => {
        flushSync(() => {
          setTurned(n);
        });
        // For a trace: each slice turned (not one that ended the warm-up as it turned: its end is its last mark).
        if (!finished.current) performance.mark(`${mark}-turn`);
      },
      done: () => {
        // For a trace: all of it turned, its frames next.
        performance.mark(`${mark}-turned`);
        setTurnedAll(true);
      },
    });
    return () => {
      stop();
      // Phase changes keep the same pause. finish() and the component's unmount cleanup release it.
    };
  }, [turning, step.at, scenes.length, mark, page, hurry]);
  // Hurried at its cap (see finish): a step that draws no frame for MAX_MS (a window that draws none), or pictures
  // that never load, end it as its cap always did.
  useEffect(() => {
    if (!hurry || finished.current) return;
    // eslint-disable-next-line no-restricted-syntax -- a window that draws no frames: never a frame of the show
    const last = setTimeout(() => {
      finish('cap', true);
    }, MAX_MS);
    return () => {
      clearTimeout(last);
    };
  }, [hurry, step.phase, turning, finish]);
  // Then frame by frame: the slides before for two frames; then every change part-way, the page's clock
  // paused so the GPU draws it all once (not again at every frame), until the frames come on time; again once
  // every picture in it is decoded where the screen draws it; again a moment on (what is drawn again in part);
  // then done.
  const pulse = useRef<HTMLDivElement>(null);
  // The LIVE box's rounded corners (a21): an opaque black square over the drawing at each, twice the box's inner corner
  // and 2 px more, so the group's black there is exact. Over the drawing, the translucent cover's black rounded to a
  // level now and then (see above), and the box's antialiased corners showed it in some frames on CI's Mac
  // (warm-up.spec:428's flaky level or two); the black reference, with no drawing, never did.
  const [cornerSquare, setCornerSquare] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = canvasHost.current;
    if (page !== 'live' || !el) return;
    const fit = () => {
      const bounds = el.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      const side = 2 * clippingCorner(el) + 2;
      const width = (side * el.offsetWidth) / bounds.width;
      const height = (side * el.offsetHeight) / bounds.height;
      setCornerSquare((was) => (was?.width === width && was.height === height ? was : { width, height }));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => {
      watch.disconnect();
    };
  }, [page, tree]);
  useEffect(() => {
    // Nothing more once it has ended (but its last step): a scene that failed as its step was drawn (Session 57) ends
    // it before this step's frames would begin, so the clock it let go stays free for the show.
    // Nor while its drawing comes in or turns part-way (E188): its frames begin once all of it is in and turned.
    if (
      step.phase === 'pictures' ||
      step.phase === 'mounting' ||
      turning ||
      (finished.current && step.phase !== 'settle')
    )
      return;
    let frame = 0;
    // The existing three steady passes share their native drawing turns (structuralWarmTurns).
    const turns = structuralWarmTurns();
    // False once this step is left (read through a function: the checker cannot follow the cleanup).
    const run = { live: true };
    const live = () => run.live;
    // Finish is synchronous; passive cleanup may follow a queued frame or decode continuation.
    const warming = () => live() && !finished.current;
    const keep = (request: number) => {
      frame = request;
    };
    // The window's own parts wait for the lots to be over, where it gives way.
    let lotsLeft = gives;
    const chip = gives && step.phase === 'during' ? chipCost() : null;
    /** Each frame a new one for the GPU (a speck moves), which waits for the one before it to be drawn. */
    const each = (n: number) => {
      drewFrame.current = true;
      // A frame of it part-way drawn (the one before this): its cap leaves only its last passes from here on.
      if (step.phase === 'during' && n > 0) drewPartWay.current = true;
      if (pulse.current) pulse.current.style.transform = `translateX(${String(n % 2)}px)`;
      const drawing = uiDrawing.current;
      const painted = uiPainted.current;
      const host = canvasHost.current;
      if (page === 'live' && step.phase === 'during' && !lotsLeft && tree && drawing && painted && host) {
        try {
          const turn = turns.next();
          uiCopies.current = primeNativeCovers(tree, host, drawing, painted, uiCopies.current, turn);
          settleCopies.current = uiCopies.current;
          if (uiStructure.current) paintStructuralWarmUp(uiStructure.current, turn);
        } catch {
          finish('error');
        }
      }
      const made = settleCopies.current;
      if (page === 'live' && step.phase === 'settle' && made && painted && made.painted === painted)
        settleNativeCover(made, n);
    };
    let stepCap: ReturnType<typeof setTimeout> | undefined;
    if (step.phase === 'settle') {
      // Its last step (Session 58, h-black2): nothing drawn but black until the frames come on time again; the clock
      // is the show's already (let go as it ended), and nothing here reads it. SETTLE_MS at most by this computer's
      // clock too: a window that stops drawing frames (covered, or on a screen asleep) still draws the show.
      let over = false;
      const end = () => {
        if (over || !live()) return;
        over = true;
        afterSettle.current();
      };
      // eslint-disable-next-line no-restricted-syntax -- the last step's cap (a window that draws no frames): never a frame of the show
      stepCap = setTimeout(end, SETTLE_MS);
      void framesOnTime({ maxMs: SETTLE_MS, each, live, keep }).then(end);
    } else if (step.phase === 'before') {
      const begin = () => {
        startWarmUpBeforeFrames({
          drewFrame,
          live: warming,
          keep,
          // Part-way next: the LIVE picture's scenes turn a few at a time first (E188, turnedAll).
          ready: () => {
            const at = engineNow();
            pauseClock(at);
            setStep({ phase: 'during', at });
          },
          // Tests only: a frame already queued by the browser can be delivered after the cut. A packaged page never holds.
          ...(hold
            ? {
                frame: (tick: FrameRequestCallback) => {
                  const request = new CustomEvent('drashti-test-warm-up-before-frame', {
                    bubbles: true,
                    cancelable: true,
                    detail: { tick, drew: drewFrame.current },
                  });
                  if (canvasHost.current?.dispatchEvent(request) === false) return 0;
                  return requestAnimationFrame(tick);
                },
              }
            : {}),
        });
      };
      // The LIVE picture's other groups first, a frame each.
      let next = 1;
      const others = () => {
        if (!warming()) return;
        drewFrame.current = true;
        const over = next >= (inTurn?.length ?? 1);
        flushSync(() => {
          setPainted(over ? 0 : next);
        });
        next += 1;
        if (over) begin();
        else keep(requestAnimationFrame(others));
      };
      if (inTurn) keep(requestAnimationFrame(others));
      else begin();
    } else {
      const framesFrom = (first: number, count: number) =>
        new Promise<void>((ready) => {
          let n = first;
          drawBeforeFrames({ count, each: () => each(n++), live: warming, keep, ready });
        });
      let given = 0;
      const turn = async () => {
        await goesAfter.current?.();
        await stillTurn(() => scene.current?.() ?? null);
      };
      /** The dearest frame of the lot that is in, and since when what the next frame draws is being made (ms). */
      let dearest = 0;
      let making: number | null = null;
      /** What a frame takes here that costs next to nothing: the least of all so far. */
      let least = Infinity;
      /** The next frame beside the show, drawn to its end by the chip; then the chip is left alone for as long as that says. */
      const measuredFrame = async () => {
        const from = making ?? lengthClock();
        making = null;
        await framesFrom(given++, 1);
        // Its drawing is handed on after that frame's callbacks: by the next one the chip has it.
        await new Promise((resolve) => {
          keep(requestAnimationFrame(resolve));
        });
        await chip?.through();
        const took = lengthClock() - from;
        least = Math.min(least, took);
        const cost = took - least;
        dearest = Math.max(dearest, cost);
        const room = roomAfter(cost);
        if (room > 0 && warming())
          await new Promise((resolve) => {
            // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
            setTimeout(resolve, room);
          });
      };
      /**
       * The two scenes that the window's own parts are copied from: as before in one frame, then part-way, as a change
       * begins only on a slide that was there. The clock goes on beside the show, so they are copied at once.
       */
      const drawCovers = async () => {
        const at = engineNow();
        const list = scenes.filter((one) => NATIVE_COVERS.includes(one.key));
        lotsLeft = true;
        for (const turned of [false, true]) {
          if (turned) await measuredFrame();
          if (!warming()) return;
          flushSync(() => {
            setLot({ n: -1, turned, at, list });
          });
        }
        lotsLeft = false;
      };
      /** One by one where it gives way, each at its turn: frames that come late there are a person's, and say nothing. */
      const boundedFrames = async (count: number) => {
        if (!gives) return framesFrom(0, count);
        for (let n = 0; n < count && warming(); n += 1) {
          await turn();
          if (!warming()) return;
          beside(true);
          const toCopy = page === 'live' && !uiCopies.current;
          if (toCopy) await drawCovers();
          if (!warming()) return;
          await measuredFrame();
          // Copied: they would only go on moving.
          if (toCopy && uiCopies.current)
            flushSync(() => {
              setLot(null);
            });
        }
      };
      /**
       * Frames until they come on time (or MAX_MS): on time, all of it has been drawn (frames-on-time.ts). Hurried at its
       * cap, drawn once: two frames, the second once the first has been drawn; its cap come as they are drawn, the same.
       */
      const atCap = () => lastPasses.current;
      if (!hurry && !gives) {
        const left = began.current + CAP_MS + LAST_PASSES_MS - lengthClock();
        // eslint-disable-next-line no-restricted-syntax -- the limit of its last passes: never a frame of the show
        stepCap = setTimeout(() => {
          if (atCap()) finish('cap', true);
        }, left);
      }
      const steadyFrames = () =>
        gives || hurry
          ? boundedFrames(gives ? STEADY_FRAMES + 1 : 2)
          : framesOnTime({ maxMs: MAX_MS, each, live: warming, keep, enough: atCap });
      const inGroups = async (count: number) => {
        groupsLeft.current = true;
        // Its pictures decoded first: the compositor draws none before. Hurried, none is waited for: they may be what is
        // late, and it was at its limit with nothing but its first group drawn.
        if (!hurry) {
          const images = [...(tree?.querySelectorAll('img') ?? [])];
          await Promise.all(images.map((img) => img.decode().catch(() => undefined)));
          if (!warming()) return;
        }
        const start = lengthClock();
        // At this pace its cap would come before the last group: every kind once, rather than some of them at every moment.
        const late = (n: number) =>
          ((lengthClock() - start) / n) * (count - n) > began.current + CAP_MS - lengthClock();
        const drawn = await drawWarmGroups({
          groups: count,
          put: (now) => {
            flushSync(() => {
              setGroup(now);
            });
          },
          moment: (moment) => {
            pauseClock(step.at + { 'part-way': 0, on: 50, rest: AT_REST_MS }[moment]);
          },
          frame: async () => {
            await boundedFrames(1);
            // The frame before this one drew it part-way.
            drewPartWay.current = true;
          },
          warming,
          hasty: (n) => hurry || atCap() || late(n),
        });
        if (drawn === 'ended') return;
        groupsLeft.current = false;
        await steadyFrames();
        if (warming()) finish(hurry || atCap() ? 'cap' : 'drawn', drawn === 'once');
      };
      /** A lot just put in: its pictures are decoded first, for the compositor draws none before. */
      let fresh = false;
      /** Late once, they are waited for no more: each lot would wait as long again. */
      let late = false;
      let size = 1;
      let list: readonly WarmScene[] = [];
      const inLots = () =>
        drawWarmLots({
          more: () => left.current.length > 0,
          turn,
          now: engineNow,
          put: (next) => {
            making = lengthClock();
            fresh = next?.turned === false;
            if (fresh) {
              dearest = 0;
              list = nextLot(soonestFirst(left.current, changeInUse()), size);
            }
            beside(next !== null);
            flushSync(() => {
              setLot(next && { ...next, list });
            });
          },
          frame: async () => {
            if (fresh) {
              fresh = false;
              if (!late) late = !(await decodedInTime(tree?.querySelectorAll('img') ?? []));
              if (!warming()) return;
            }
            await measuredFrame();
          },
          warming,
          cuts: () => cuts.current,
          drew: () => {
            left.current = left.current.filter((one) => !list.includes(one));
            // Drawn, for a trace; a screen's own marks are its beginning and its end.
            performance.mark(page === 'live' ? `${mark}-lot` : `drashti-warmed-lot:${page}`, {
              detail: { scenes: list.length, ms: Math.round(dearest) },
            });
            size = nextLotSize(size, dearest, lotMost.current);
          },
          rest: AT_REST_MS,
        });
      void (async () => {
        if (gives) {
          pauseClock(null);
          // Two frames with nothing new in them: what a frame takes here.
          for (let n = 0; n < 2 && warming(); n += 1) await measuredFrame();
          if (!(await inLots())) return;
          if (page === 'live') {
            // The window's own parts are copied from two scenes, which are in meanwhile.
            nativeComes.current?.();
            await turn();
            if (!warming()) return;
          }
          lotsLeft = false;
        } else {
          pauseClock(step.at);
          if (groups) {
            await inGroups(groups.length);
            return;
          }
        }
        // The LIVE picture's other groups once each first: a first press, or its cap, may end it at any moment.
        const others = (inTurn?.length ?? 1) - 1;
        if (others > 0) {
          groupsLeft.current = true;
          for (let n = others; n >= 0; n -= 1) {
            flushSync(() => {
              setPainted(n);
            });
            if (n > 0) await boundedFrames(1);
            if (!warming()) return;
          }
          groupsLeft.current = false;
        }
        // The native image needs its upload and a resumed draw, not two compositor cache hits.
        // Two bounded frames in the existing source complete its four-frame turn; caps stay the same.
        if (page === 'live' && uiParent) {
          await boundedFrames(2);
          if (!warming()) return;
        }
        await steadyFrames();
        if (!warming()) return;
        // The screen's compositor decodes a big picture on its own after its first frames, drawing nothing of
        // it until then (Session 27: the pictures' pipelines came after the warm-up, measured); a picture's
        // decode() is the compositor's, so once they are all done its frames draw every one.
        const drawn = [
          ...(tree?.querySelectorAll('img') ?? []),
          ...(uiDrawing.current?.querySelectorAll('img') ?? []),
          ...(uiPainted.current?.querySelectorAll('img') ?? []),
          ...(uiStructure.current?.querySelectorAll('img') ?? []),
        ];
        await Promise.all(drawn.map((img) => img.decode().catch(() => undefined)));
        if (!warming()) return;
        // The native turns start again, and make a whole cycle with the pictures decoded: bounded frames before the two
        // steady passes, as many as those would lack at their quickest (frames-on-time.ts); caps stay the same.
        const more = turns.decoded(2 * (STEADY_FRAMES + 1));
        if (page === 'live' && uiParent && more > 0) {
          await boundedFrames(more);
          if (!warming()) return;
        }
        await steadyFrames();
        if (!warming()) return;
        // A moment on: every change drawn again in part, as a show's next frame is.
        if (!gives) pauseClock(step.at + 50);
        await steadyFrames();
        // The other groups again, their pictures decoded, each in the place of the one before it and in a frame a moment, as
        // a hall screen's (drawWarmGroups); at its cap part-way only.
        for (let n = 1; n <= others; n += 1) {
          flushSync(() => {
            setPainted(n);
          });
          for (const on of hurry || atCap() ? [0] : [0, 50]) {
            pauseClock(step.at + on);
            await boundedFrames(1);
            if (!warming()) return;
          }
        }
        if (others > 0) await steadyFrames();
        if (!warming()) return;
        // At its cap those were two frames each: the native turns they lacked, within the last passes' time.
        const native = page === 'live' && uiParent !== null;
        if (native && atCap() && turns.left() > 0) await boundedFrames(turns.left());
        if (warming())
          finish(
            native && !uiCopies.current ? 'error' : hurry || atCap() ? 'cap' : 'drawn',
            native && turns.left() > 0,
          );
      })().catch(() => {
        finish('error');
      });
    }
    return () => {
      run.live = false;
      chip?.end();
      cancelAnimationFrame(frame);
      clearTimeout(stepCap);
      // The next phase may not commit for seconds: the warm-up owns the pause until finish/unmount.
    };
  }, [step, turning, tree, finish, page, uiParent, hold, hurry, groups, inTurn, gives, mark, scenes, beside]);
  const urlOf = useCallback(
    (id: string, attempt?: number) => pictures[id] ?? mediaUrl(id, attempt),
    [pictures],
  );
  // A scene that failed as it drew (WarmUpBoundary): the warm-up ends there, and the page draws the show.
  const failed = useCallback(() => {
    finish('error');
  }, [finish]);
  return (
    <>
      <div
        ref={host}
        data-warm-up={turning ? 'turning' : step.phase}
        // Hurried at its cap: the rest of it drawn at once (see finish).
        data-warm-up-rest={hurry ? 'at-once' : undefined}
        aria-hidden="true"
        // The drawing stays opaque to the GPU; the last black layer hides it (see above).
        style={{
          position: 'absolute',
          inset: 0,
          isolation: 'isolate',
          // The native UI copies are siblings below this black result, outside its opacity group.
          zIndex: 1,
          // One surface before the page's clip: separately clipped drawing/cover edges leave a light rim.
          opacity: 0.999,
          pointerEvents: 'none',
        }}
      >
        {tree &&
          createPortal(
            <>
              <div style={{ position: 'absolute', inset: 0, background: '#000000' }} />
              {step.phase !== 'pictures' && step.phase !== 'settle' && (
                // Everything it draws, its scenes made inside: one that fails ends the warm-up (Session 57).
                <WarmUpBoundary onError={failed}>
                  {/* Contain every scene's layer below the cover: the old filter used to supply this boundary. */}
                  <div
                    data-warm-drawing=""
                    style={{
                      position: 'absolute',
                      inset: 0,
                      overflow: 'hidden',
                      zIndex: 0,
                      // Unpainted while its scenes come in or turn (E188): laid out as each slice reads its sizes, but
                      // never painted or made into the compositor's layers again as each slice is put in, every one
                      // already in again each time (0.03 s a frame at the end here, slowed 4x). Drawn whole for its
                      // frames.
                      ...(step.phase === 'mounting' || turning
                        ? { contentVisibility: 'hidden' as const }
                        : {}),
                    }}
                  >
                    {(!gives || lot?.n === 0) && (
                      <>
                        <div
                          style={{
                            position: 'absolute',
                            left: 0,
                            top: 0,
                            width: canvas.width,
                            height: canvas.height,
                          }}
                        >
                          <PictureStrip jpeg={pictures[PICTURE.b] ?? ''} png={pictures[PICTURE.png] ?? ''} />
                        </div>
                        <div
                          style={{
                            position: 'absolute',
                            left: 0,
                            top: 0,
                            width: canvas.width,
                            height: canvas.height,
                            clipPath: NOTCHED,
                          }}
                        >
                          <PictureStrip jpeg={pictures[PICTURE.a] ?? ''} png={pictures[PICTURE.png] ?? ''} />
                        </div>
                        {page === 'live' && <LiveAppearanceWarmUp />}
                        {/* Warm T8's one gradient even when local reduced motion makes every sampled scene a Fade. */}
                        <TransitionSweep width={canvas.width} warm />
                      </>
                    )}
                    <MediaUrls.Provider value={urlOf}>
                      <WarmScenes
                        list={grouped ? grouped.list : scenes}
                        painted={inTurn?.[painted] ?? null}
                        count={step.phase === 'mounting' ? mounted : scenes.length}
                        turned={
                          turning ? turned : step.phase === 'during' ? (grouped?.turned ?? scenes.length) : 0
                        }
                        at={lot?.at ?? step.at}
                        before={before}
                        canvas={canvas}
                        scaling={scaling}
                        matte={matte}
                      />
                    </MediaUrls.Provider>
                  </div>
                </WarmUpBoundary>
              )}
              {cornerSquare &&
                (['left', 'right'] as const).flatMap((x) =>
                  (['top', 'bottom'] as const).map((y) => (
                    <div
                      key={`${x}-${y}`}
                      data-warm-corner=""
                      style={{
                        position: 'absolute',
                        [x]: 0,
                        [y]: 0,
                        width: cornerSquare.width,
                        height: cornerSquare.height,
                        background: '#000000',
                        zIndex: 0,
                      }}
                    />
                  )),
                )}
              {/* Above the drawing, so a moved speck still asks for a frame; below the translucent black cover. */}
              <div
                ref={pulse}
                data-warm-pulse=""
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: 2,
                  height: 2,
                  background: '#000000',
                  zIndex: 1,
                }}
              />
              <div
                data-warm-cover=""
                // Beyond the drawing's clip: coincident, antialiased edges otherwise leave a light rim when scaled.
                style={{
                  position: 'absolute',
                  inset: '-1%',
                  background: '#000000',
                  opacity: 0.999,
                  zIndex: 2,
                }}
              />
            </>,
            tree,
          )}
      </div>
      {/* Compose this cover after the group's result: two covers within that group still leak on CI's Mac. */}
      <div
        data-warm-final-cover=""
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: '-1%',
          background: '#000000',
          opacity: 0.999,
          zIndex: 2,
          pointerEvents: 'none',
        }}
      />
      <NativeWarmUpLayer
        page={page}
        phase={step.phase}
        uiParent={uiParent}
        canvas={canvas}
        chipless={chipless}
        structurePicture={structurePicture}
        uiDrawing={uiDrawing}
        uiPainted={uiPainted}
        uiStructure={uiStructure}
      />
    </>
  );
}
