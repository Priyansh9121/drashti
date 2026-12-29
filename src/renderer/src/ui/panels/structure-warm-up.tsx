import { ToolLine } from './ToolLauncherLine';
import { WindowTilesUnder } from './window-tiles-under';
import { useContext, useId, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { TextInput } from './Field';
import { rowClass } from '../lists/ListRow';
import { BookOpen, FileText, ListMusic, ListPlus, Search, Video, X } from '../drawing/icons';
import { cx } from '../drawing/cx';
import { EMPTY_TILE } from '../lists/empty-tile';
// LOOK31 BEGIN answers
import { Curve, FaintRow, SmallAnswers } from '../movement/small-answers-warm-up';
// LOOK31 END answers

const nativePictures = new WeakMap<HTMLCanvasElement, (frame: number) => void>();

// The canvases below draw this same 100-verb ring, but every canvas pass loads its picture. A native
// layer's first raster also offers the cleared-pass fan and curves used by a large dashed border.
const nativeEvenOddRing = [232, 220]
  .map((radius) => {
    const path = [`M${String(256 + radius)} 256`];
    for (let step = 1; step <= 48; step++) {
      const angle = (step * Math.PI) / 24;
      const middle = ((step - 0.5) * Math.PI) / 24;
      const arm = radius / Math.cos(Math.PI / 48);
      path.push(
        `Q${String(256 + arm * Math.cos(middle))} ${String(256 + arm * Math.sin(middle))} ${String(256 + radius * Math.cos(angle))} ${String(256 + radius * Math.sin(angle))}`,
      );
    }
    return path.join(' ') + 'Z';
  })
  .join(' ');

/** Draw clipped stroke and text on both sides of the stencil-backed canvas self-read. */
export function paintStructuralCurves(
  pen: CanvasRenderingContext2D,
  target: HTMLCanvasElement,
  ring: Path2D,
  frame: number,
): void {
  pen.fillStyle = frame % 2 === 0 ? 'rgba(60,74,90,0.35)' : 'rgba(61,74,90,0.35)';
  pen.fill(ring, 'evenodd');
  // Preserve the original early native image raster before introducing the late resolve dependency.
  if (structuralWarmSlot(frame) !== 6) return;
  paintClippedStructuralCurves(pen, target);
}

/** The stroke must straddle a resolve even when the later native image turn is never reached. */
function paintClippedStructuralCurves(pen: CanvasRenderingContext2D, target: HTMLCanvasElement): void {
  // INVCOVER6 BEGIN paint
  // Unequal insets cannot collapse to a uniform rect stroke. Fill before the self-read so the
  // inverse-cover variant is offered in the initial render pass as well as resumed passes.
  pen.beginPath();
  pen.rect(0, 0, target.width, target.height);
  pen.rect(17.5, 13.5, target.width - 64, target.height - 92);
  pen.fill('evenodd');
  // INVCOVER6 END paint
  const clippedPaint = () => {
    pen.save();
    pen.beginPath();
    pen.roundRect(0.5, 0.5, 223, 127, 6);
    pen.clip();
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.bezierCurveTo(220, 0, 0, 88, 160, 88);
    pen.lineWidth = 2;
    pen.strokeStyle = 'rgba(60,74,90,0.99)';
    pen.stroke();
    // Exercise clipped glyphs across the read; native traces verify the resulting pass.
    pen.font = '500 14px sans-serif';
    pen.fillStyle = '#3c4a5a';
    pen.fillText('Aa', -4, 14);
    pen.restore();
  };
  clippedPaint();
  // Read a separate patch of the ring into the curve at (102.5, 44). The second translucent stroke
  // must blend over that copy; a disjoint destination permits native draw reordering.
  pen.drawImage(target, 252, 24, 8, 8, 99, 40, 8, 8);
  clippedPaint();
}

// WARM11 BEGIN analytic
/**
 * The Library's first focus and drag draw, in a resumed (loaded) MSAA pass, a translucent stroke and glyphs under a
 * rounded clip applied analytically, and opaque concave and convex fills ("…w/ msaa load) + TessellateStrokesRenderStep
 * + SolidColor SrcOver AnalyticClip" and its three neighbours). Only the native window's SVG drew them so, at its tile's
 * third re-raster: on a cold start, after the warm-up's cap (CI's Mac, run 48192297563). Every pass of a canvas loads its
 * picture, so drawn here, before the read, they are made by the early canvas's first paint.
 */
function paintAnalyticClips(pen: CanvasRenderingContext2D): void {
  // A box on half pixels is the one canvas clip that Graphite applies analytically: a rounded, round or other curved
  // clip goes into depth as a path, and a box on whole pixels becomes a scissor (both traced, warm11).
  const box = new Path2D();
  box.rect(0.5, 0.5, 223, 127);
  // The native window's clipped curve, from outside the box across its edge.
  const curve = new Path2D();
  curve.moveTo(0, 0);
  curve.bezierCurveTo(220, 0, 0, 88, 160, 88);
  pen.save();
  pen.clip(box);
  pen.lineWidth = 2;
  pen.strokeStyle = 'rgba(60,74,90,0.99)';
  pen.stroke(curve);
  pen.font = '500 14px sans-serif';
  pen.fillStyle = '#3c4a5a';
  pen.fillText('Aa', -4, 14);
  pen.restore();
  // The native window's opaque concave and convex fills.
  const concave = new Path2D();
  concave.moveTo(8, 24);
  concave.lineTo(88, 24);
  concave.lineTo(88, 40);
  concave.lineTo(24, 40);
  concave.lineTo(24, 72);
  concave.lineTo(8, 72);
  concave.closePath();
  const convex = new Path2D();
  convex.moveTo(16, 24);
  convex.quadraticCurveTo(64, 0, 96, 24);
  convex.quadraticCurveTo(112, 64, 64, 80);
  convex.quadraticCurveTo(16, 64, 16, 24);
  convex.closePath();
  pen.fillStyle = '#3c4a5a';
  pen.fill(concave);
  pen.fill(convex);
  // The first focus and drag also fill a translucent box on whole pixels, unclipped, in such a pass ("…w/ msaa load) +
  // CoverBoundsRenderStep[NonAAFill] + SolidColor SrcOver"). The warm-up made that one only late, about 1.1 s in (its
  // native window tiles), and CI's slower Mac focused first and made it on air (GA29u, job 154815619807, O102): drawn
  // here, it too is made by the early canvas's first paint.
  pen.fillStyle = 'rgba(60,74,90,0.35)';
  pen.fillRect(8, 88, 64, 16);
}

// WARM11 END analytic
/** A small on-screen tile with the same stencil-backed raster as the late curves canvas, drawn from mount. */
export function EarlyStructuralCanvas() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const target = canvas.current;
    const pen = target?.getContext('2d', { alpha: true, willReadFrequently: false });
    if (!target || !pen) return;
    const ring = new Path2D();
    for (const radius of [232, 220]) {
      ring.moveTo(256 + radius, 256);
      for (let step = 1; step <= 48; step++) {
        const angle = (step * Math.PI) / 24;
        const middle = ((step - 0.5) * Math.PI) / 24;
        const arm = radius / Math.cos(Math.PI / 48);
        ring.quadraticCurveTo(
          256 + arm * Math.cos(middle),
          256 + arm * Math.sin(middle),
          256 + radius * Math.cos(angle),
          256 + radius * Math.sin(angle),
        );
      }
      ring.closePath();
    }
    const paint = (frame: number) => {
      // WARM11 BEGIN paint
      paintAnalyticClips(pen);
      // WARM11 END paint
      pen.fillStyle = frame % 2 === 0 ? 'rgba(60,74,90,0.35)' : 'rgba(61,74,90,0.35)';
      pen.fill(ring, 'evenodd');
      paintClippedStructuralCurves(pen, target);
    };
    paint(0);
    nativePictures.set(target, paint);
    return () => {
      nativePictures.delete(target);
    };
  }, []);
  return (
    <canvas
      ref={canvas}
      width={512}
      height={512}
      data-warm-early-curves=""
      style={{
        position: 'absolute',
        left: 8,
        top: 80,
        width: 128,
        height: 32,
        zIndex: 1,
        willChange: 'transform',
      }}
    />
  );
}

/** Native operator pixels inside the LIVE picture's scaled paper, as the Cover copies use. */
export function structuralWarmGeometry(
  width: number,
  height: number,
  drawnWidth: number,
  drawnHeight: number,
  left = 0,
  top = 0,
  ratio = 1,
): {
  left: number;
  top: number;
  width: number;
  height: number;
  transform: string;
  transformOrigin: string;
} | null {
  if (![width, height, drawnWidth, drawnHeight].every((value) => Number.isFinite(value) && value > 0))
    return null;
  const pixels = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  const onGrid = (at: number) => Math.round((at + 16) * pixels) / pixels - at;
  const x = width / drawnWidth;
  const y = height / drawnHeight;
  return {
    left: onGrid(left) * x,
    top: onGrid(top) * y,
    width: Math.max(1, drawnWidth - 32),
    height: Math.max(1, drawnHeight - 32),
    transform: 'scale(' + String(x) + ', ' + String(y) + ')',
    transformOrigin: '0 0',
  };
}

/**
 * The separately covered native window over the generated picture, inside the structural area's 16 px margin. It
 * shrinks as one piece, so its 224 × 128 drawing keeps circular rounded corners in a short or narrow LIVE paper: a
 * stretched clip is clipped through depth on the Mac GPU, not analytically as the Library's own rounded clips are.
 */
export function nativeWindowBox(
  area: { left: number; top: number; right: number; bottom: number },
  picture: { left: number; top: number },
): { left: number; top: number; width: number; height: number } {
  const left = Math.max(area.left + 16, picture.left);
  const top = Math.max(area.top + 16, picture.top);
  const scale = Math.max(0, Math.min(1, (area.right - 16 - left) / 224, (area.bottom - 16 - top) / 128));
  return { left, top, width: 224 * scale, height: 128 * scale };
}

/** Turns in the structural warm-up's cycle: three native Covers (the painted one at four places), then four drawings. */
export const STRUCTURAL_WARM_TURNS = 22;

/** Three native Covers, then four native drawings; the image remains through upload and reuse. */
export function structuralWarmSlot(frame: number): number {
  const at = frame % STRUCTURAL_WARM_TURNS;
  // The painted wide Cover occupies four pairs: part-way/fully in, whole/half a device pixel over.
  if (at < 4) return Math.floor(at / 2);
  if (at < 12) return 2;
  return Math.min(6, 3 + Math.floor((at - 12) / 2));
}

/**
 * The LIVE warm-up's native drawing turns through its during step (render/warm-up/WarmUp.tsx), one a drawn frame, counted across
 * its frames. They start again at the pictures' decode: `decoded(after)`, with at least `after` frames still to come, says
 * how many bounded frames to draw before them so that the turns after the decode make one whole cycle at the least.
 * Every native Cover and drawing then has its turns with the pictures decoded, as in C every Cover had its own in every
 * steady pass, however many frames the first pass took (review S1 of s60-motion). `left()`: how many turns that cycle
 * still lacks (alpha.31: its steady passes are shorter at its cap, and a cycle not whole is never said to be).
 */
export function structuralWarmTurns(): {
  next: () => number;
  decoded: (after: number) => number;
  left: () => number;
} {
  // Offer the late drawing in the first cold callbacks too: a slow page can meet the cap before its first steady pass.
  // Rotating the cycle preserves every Cover and drawing turn, without adding frames or waiting longer.
  let turn = STRUCTURAL_WARM_TURNS - 4;
  let drawn = 0;
  return {
    next: () => {
      drawn++;
      return turn++;
    },
    decoded: (after) => {
      // Give the decoded picture its upload and resumed draws before a slow cycle can meet the overall cap.
      turn = STRUCTURAL_WARM_TURNS - 4;
      drawn = 0;
      return Math.max(0, STRUCTURAL_WARM_TURNS - after);
    },
    left: () => Math.max(0, STRUCTURAL_WARM_TURNS - drawn),
  };
}

/**
 * Calls `fit` whenever what places `node` in the window can have changed: an ancestor's own style, the window's size,
 * or an ancestor's scroll. A wider window moves the fixed-width right column and its LIVE box with neither their size
 * nor a style changed, and a body-portaled tile left behind would lie black over the middle column (review S5 of
 * s60-motion). So does a scroll of the live column's scroller (LiveColumn's live-scroll): by the wheel, or as the
 * column comes to stand or stops (its scroll given back to 0, or the sections' scroll carried into it). Returns its end.
 */
export function followPlace(node: HTMLElement, fit: () => void): () => void {
  const changed = new MutationObserver(fit);
  for (let parent = node.parentElement; parent; parent = parent.parentElement)
    changed.observe(parent, { attributes: true, attributeFilter: ['style'] });
  window.addEventListener('resize', fit);
  // An element's scroll does not bubble, so the document hears it on its way down; only what holds `node` moves it.
  const scrolled = (event: Event) => {
    if ((event.target as Node | null)?.contains(node)) fit();
  };
  document.addEventListener('scroll', scrolled, { capture: true, passive: true });
  return () => {
    changed.disconnect();
    window.removeEventListener('resize', fit);
    document.removeEventListener('scroll', scrolled, { capture: true });
  };
}

/** Shares the existing warm-up pulse; the other opaque copies cannot occlude this turn's drawing. */
export function paintStructuralWarmUp(root: HTMLElement, frame: number): void {
  const shown = structuralWarmSlot(frame) - 3;
  // The separately covered window tile must also reach a real partial raster, not a coalesced final turn.
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas'))
    nativePictures.get(canvas)?.(frame);
  // LOOK31 BEGIN again
  // Its curve is drawn again each turn, and what lies on it with it, in part of its tile.
  for (const curve of root.querySelectorAll<SVGElement>('[data-warm-look] path'))
    curve.style.strokeOpacity = frame % 2 === 0 ? '1' : '0.99';
  // LOOK31 END again
  root.querySelectorAll<HTMLElement>('[data-warm-structure-copy]').forEach((copy, index) => {
    copy.style.visibility = index === shown ? 'visible' : 'hidden';
    if (index !== shown) return;
    // The second frame must change raster pixels, not just recompose a cached tile. Native drags also
    // repaint paths beside a newly updated canvas, which can resume an already resolved MSAA pass.
    for (const svg of copy.querySelectorAll<SVGElement>('svg'))
      svg.style.strokeOpacity = frame % 2 === 0 ? '1' : '0.99';
    for (const canvas of copy.querySelectorAll<HTMLCanvasElement>('canvas')) {
      const pen = canvas.getContext('2d');
      if (!pen) continue;
      pen.fillStyle = frame % 2 === 0 ? '#3c4a5a' : '#3d4a5a';
      pen.fillRect(0, 0, 2, 2);
    }
  });
}

/** The generated RGBA drawing, the same on the shown canvas and on the one its picture is read from. */
function drawPicture(pen: CanvasRenderingContext2D): void {
  pen.fillStyle = 'rgba(60,74,90,0.72)';
  pen.beginPath();
  pen.ellipse(160, 90, 152, 82, 0, 0, Math.PI * 2);
  pen.fill();
}

/**
 * The generated drawing's picture (a PNG with see-through parts), made by WarmUp at its first render, before the
 * warm-up is marked, as its own placeholder pictures are (alpha.27 warmread). Read back from the shown canvas inside
 * the warm-up, it waited for every GPU job queued before it: 2.3–6.3 s with the operator page frozen, on CI's Mac
 * (run 47037921660).
 */
export function makeStructurePicture(): string {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 180;
  const pen = c.getContext('2d', { alpha: true, willReadFrequently: false });
  if (!pen) return '';
  drawPicture(pen);
  return c.toDataURL('image/png');
}

/** Generated RGBA drawing, plus a separately covered window tile that exercises partial raster and resolve-load. */
function Picture({ picture }: { picture: string }) {
  const under = useContext(WindowTilesUnder);
  const canvas = useRef<HTMLCanvasElement>(null);
  const curves = useRef<HTMLCanvasElement>(null);
  const id = useId();
  const native = useRef<HTMLDivElement>(null);
  const emptyNative = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pen = canvas.current?.getContext('2d', { alpha: true, willReadFrequently: false });
    if (!pen) return;
    drawPicture(pen);
  }, []);
  useLayoutEffect(() => {
    const target = curves.current;
    const pen = target?.getContext('2d', { alpha: true, willReadFrequently: false });
    if (!target || !pen) return;
    // The alternate even-odd renderer needs over 50 verbs and an intrinsic area above 256 squared.
    // Its own texture stays large enough at compact window sizes, while its displayed box stays covered.
    const ring = new Path2D();
    for (const radius of [232, 220]) {
      ring.moveTo(256 + radius, 256);
      for (let step = 1; step <= 48; step++) {
        const angle = (step * Math.PI) / 24;
        const middle = ((step - 0.5) * Math.PI) / 24;
        const arm = radius / Math.cos(Math.PI / 48);
        ring.quadraticCurveTo(
          256 + arm * Math.cos(middle),
          256 + arm * Math.sin(middle),
          256 + radius * Math.cos(angle),
          256 + radius * Math.sin(angle),
        );
      }
      ring.closePath();
    }
    const paint = (frame: number) => {
      paintStructuralCurves(pen, target, ring, frame);
    };
    paint(0);
    nativePictures.set(target, paint);
    return () => {
      nativePictures.delete(target);
    };
  }, []);
  useLayoutEffect(() => {
    const source = canvas.current;
    const drawing = native.current;
    const opacityWindow = emptyNative.current;
    if (!source || !drawing || !opacityWindow) return;
    let paintedFrame = 0;
    const paintEmpty = (frame: number) => {
      const empty = opacityWindow.querySelector<HTMLElement>('[data-warm-empty-surface]');
      if (!empty) return;
      const scale = Math.max(
        0,
        Math.min((opacityWindow.clientWidth - 16) / 224, (opacityWindow.clientHeight - 16) / 128),
      );
      const ratio =
        Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
      const half = frame % 2 === 0 ? 0 : 0.5 / ratio;
      Object.assign(empty.style, {
        opacity: frame % 2 === 0 ? '0.65' : '0.64',
        transform: `translate(${String(half)}px, ${String(half)}px) scale(${String(scale)})`,
        visibility: scale > 0 ? 'visible' : 'hidden',
      });
    };
    const paint = (frame: number) => {
      paintedFrame = frame;
      for (const path of drawing.querySelectorAll<SVGPathElement>('path'))
        path.style.strokeOpacity = frame % 2 === 0 ? '1' : '0.99';
      paintEmpty(frame);
    };
    const fit = () => {
      const box = source.getBoundingClientRect();
      const area = source.closest<HTMLElement>('[data-warm-structure]')?.getBoundingClientRect();
      if (!area) return;
      const { left, top, width, height } = nativeWindowBox(area, box);
      const from = under?.getBoundingClientRect() ?? { left: -window.scrollX, top: -window.scrollY };
      const place = {
        left: String(left - from.left) + 'px',
        top: String(top - from.top) + 'px',
        width: String(width) + 'px',
        height: String(height) + 'px',
        visibility: width > 0 && height > 0 ? 'visible' : 'hidden',
      };
      Object.assign(drawing.style, place);
      Object.assign(opacityWindow.style, place);
      // Placement mutations can happen after the pulse. Preserve its native paint instead of resetting frame zero.
      paintEmpty(paintedFrame);
    };
    fit();
    nativePictures.set(source, paint);
    const stop = followPlace(source, fit);
    return () => {
      stop();
      nativePictures.delete(source);
    };
  }, [picture, under]);
  return (
    <>
      {picture &&
        createPortal(
          <>
            <div
              ref={native}
              aria-hidden="true"
              inert
              data-chip-warm-up=""
              data-warm-native-window=""
              style={{
                position: 'absolute',
                width: 224,
                height: 128,
                // Over LIVE's own layers, and under all that opens over the window: at a dialog's 40, it lay black over
                // the Welcome of a first start.
                zIndex: 3,
                pointerEvents: 'none',
                forcedColorAdjust: 'none',
                visibility: 'hidden',
              }}
            >
              <img
                src={picture}
                alt=""
                style={{ width: '100%', height: '100%', borderRadius: 6, display: 'block' }}
              />
              <svg
                viewBox="0 0 224 128"
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full"
              >
                <defs>
                  <clipPath id={id}>
                    <rect x={0.5} y={0.5} width={223} height={127} rx={6} />
                  </clipPath>
                </defs>
                <path d="M0 0C220 0 0 88 160 88" fill="none" stroke="#3c4a5a" strokeWidth={2} />
                <path
                  d="M0 0C220 0 0 88 160 88"
                  fill="none"
                  stroke="#3c4a5a"
                  strokeWidth={2}
                  clipPath={`url(#${id})`}
                />
                <path
                  fill="#3c4a5a"
                  fillOpacity={0.35}
                  fillRule="evenodd"
                  d="M6 0H90Q96 0 96 6V50Q96 56 90 56H6Q0 56 0 50V6Q0 0 6 0Z M6 1H90Q95 1 95 6V50Q95 55 90 55H6Q1 55 1 50V6Q1 1 6 1Z"
                />
                <path d="M8 24H88V40H24V72H8Z" fill="#3c4a5a" />
                <path d="M16 24Q64 0 96 24Q112 64 64 80Q16 64 16 24Z" fill="#3c4a5a" />
                <text x={0} y={14} fontSize={14} fontWeight={500} fill="#3c4a5a" clipPath={`url(#${id})`}>
                  Aa
                </text>
              </svg>
              <span
                style={{
                  position: 'absolute',
                  inset: -1,
                  background: '#000',
                  opacity: 0.999,
                  willChange: 'opacity',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  inset: -2,
                  background: '#000',
                  opacity: 0.999,
                  willChange: 'opacity',
                }}
              />
            </div>
            <div
              ref={emptyNative}
              aria-hidden="true"
              inert
              data-chip-warm-up=""
              data-warm-native-empty=""
              style={{
                position: 'absolute',
                width: 224,
                height: 128,
                zIndex: 3,
                pointerEvents: 'none',
                forcedColorAdjust: 'none',
                visibility: 'hidden',
              }}
            >
              <div
                data-warm-empty-surface=""
                className="lamp-empty flex flex-col items-center justify-center gap-1 px-3 py-4 text-center text-muted"
                style={{
                  position: 'absolute',
                  left: 8,
                  top: 8,
                  width: 224,
                  height: 128,
                  transformOrigin: '0 0',
                  opacity: 0.65,
                  willChange: 'transform, opacity',
                  visibility: 'hidden',
                }}
              >
                {/* Its place's icon on its tile, as an empty place draws it (alpha.28 UI P2, welcome audit E0a: the
                    tile's rounded fill and 1 px line are drawn here first, so the window's first one is not). */}
                <span aria-hidden="true" data-empty-tile="" className={EMPTY_TILE.compact}>
                  <ListMusic size={20} aria-hidden="true" strokeWidth={1.5} />
                </span>
                <p className="text-sm font-medium text-fg">Aa</p>
              </div>
              <span
                style={{
                  position: 'absolute',
                  inset: -1,
                  background: '#000',
                  opacity: 0.999,
                  willChange: 'opacity',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  inset: -2,
                  background: '#000',
                  opacity: 0.999,
                  willChange: 'opacity',
                }}
              />
            </div>
          </>,
          under ?? document.body,
        )}
      <canvas
        ref={canvas}
        width={320}
        height={180}
        style={{ position: 'relative', width: 256, height: 144, display: 'block' }}
      />
      <canvas
        ref={curves}
        width={512}
        height={512}
        style={{ position: 'absolute', left: 8, top: 80, width: 128, height: 32, willChange: 'transform' }}
      />
      {/* Pixel-aligned crops exercise the subset sampler at full and partial native paint alpha. */}
      {picture && (
        <span
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            display: 'flex',
            width: 128,
            height: 64,
            willChange: 'transform',
          }}
        >
          {[1, 0.65].map((alpha) => (
            <img
              key={alpha}
              src={picture}
              alt=""
              style={{ width: 64, height: 64, objectFit: 'cover', opacity: alpha }}
            />
          ))}
        </span>
      )}
    </>
  );
}

/** The same native field, outline and icons as Library; inert and never focused or wired to application state. */
function Sheet({ surface }: { surface: boolean }) {
  return (
    <div
      className="absolute inset-0 border-y border-line-strong bg-panel text-fg"
      style={
        surface
          ? {
              opacity: 0.65,
              transform: 'translate(var(--structure-warm-half, 0.5px), var(--structure-warm-half, 0.5px))',
              willChange: 'transform, opacity',
            }
          : undefined
      }
    >
      <span className="absolute top-0 right-0 left-0 flex h-11 items-center gap-2 border-b border-line px-3">
        <BookOpen size={16} aria-hidden="true" />
        Aa
        <X size={16} aria-hidden="true" className="ml-auto" />
      </span>
      <span className="absolute top-12 left-3 flex items-center">
        <Search size={14} aria-hidden="true" className="absolute left-2" />
        <TextInput
          type="search"
          tabIndex={-1}
          defaultValue=""
          spellCheck={false}
          placeholder="Aa"
          className="pl-7"
          style={{ width: 196, outline: '2px solid var(--color-accent)', outlineOffset: 2 }}
        />
      </span>
      <span className="absolute top-24 left-2 flex h-10 w-48 items-center gap-2 rounded-md border border-line bg-panel-2 px-2 text-sm shadow-overlay">
        <FileText size={18} aria-hidden="true" />
        Aa
      </span>
      {/* Selecting the first empty playlist paints this dashed border and its compact icon (no diya since 11 Dec 2026). */}
      <span className="absolute top-24 left-2 block h-16 w-64 rounded-lg border border-dashed border-line-strong bg-panel">
        <span
          aria-hidden="true"
          data-empty-tile=""
          className={cx(EMPTY_TILE.compact, 'absolute top-3 left-3')}
        >
          <ListPlus size={20} aria-hidden="true" strokeWidth={1.5} />
        </span>
        <span className="absolute top-5 left-16 text-sm">Aa</span>
      </span>
    </div>
  );
}

/**
 * Paint the actual native-sized controls, opacity surfaces and rounded drag edges in the LIVE box, beneath
 * its existing black covers and outside their opacity group. The paper's transform is counter-scaled:
 * a 196 px field or a one-pixel edge must be drawn in operator pixels, not as a tiny part of a 1920 px slide.
 * The copies share WarmUp's pulse; the image turn spans upload and reuse. Its separately covered window tile
 * stays inside the same black rectangle and exercises partial raster in the window's native drawing context.
 *
 * Only where Chromium draws with a graphics chip, as the Stream panel's own warm-up (operator/start/PanelWarmUp.tsx): without
 * one there is no pipeline to make, so none of it. Its root and its two window tiles are marked data-chip-warm-up, so
 * the check of what costs a computer without a chip passes over them and holds them to their own rules
 * (tests/e2e/appearance/appearance-drawing.spec.ts, chipWarmUps): unread, inert, in colour under black covers (the LIVE warm-up's
 * for the root, their own for the tiles), and nothing in them can take focus. The Library's own search field is drawn
 * as the native input it is, as the Library draws it, out of the tab order under the inert root.
 */
export function StructuralWarmUp({
  rootRef,
  chipless = false,
  picture = '',
}: {
  rootRef?: RefObject<HTMLDivElement | null>;
  /** Chromium draws without a graphics chip here, as Main told the page: nothing is drawn. */
  chipless?: boolean;
  /** The drawing's picture, made before the warm-up (makeStructurePicture); without one, its tiles are left out. */
  picture?: string;
}) {
  return chipless ? null : <StructuralDrawing rootRef={rootRef} picture={picture} />;
}

function StructuralDrawing({
  rootRef,
  picture,
}: {
  rootRef?: RefObject<HTMLDivElement | null>;
  picture: string;
}) {
  const ownRoot = useRef<HTMLDivElement>(null);
  const root = rootRef ?? ownRoot;
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = root.current;
    const drawing = grid.current;
    if (!host || !drawing) return;
    const fit = () => {
      const box = host.getBoundingClientRect();
      const ratio =
        Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
      const place = structuralWarmGeometry(
        host.clientWidth,
        host.clientHeight,
        box.width,
        box.height,
        box.left,
        box.top,
        ratio,
      );
      drawing.style.setProperty('--structure-warm-half', String(0.5 / ratio) + 'px');
      drawing.style.fontFamily = getComputedStyle(document.body).fontFamily;
      if (!place) return;
      Object.assign(drawing.style, {
        left: String(place.left) + 'px',
        top: String(place.top) + 'px',
        width: String(place.width) + 'px',
        height: String(place.height) + 'px',
        transform: place.transform,
        transformOrigin: place.transformOrigin,
      });
    };
    fit();
    paintStructuralWarmUp(host, 0);
    const resized = new ResizeObserver(fit);
    resized.observe(host);
    const stop = followPlace(host, fit);
    return () => {
      resized.disconnect();
      stop();
    };
  }, [root]);
  return (
    <div
      ref={root}
      aria-hidden="true"
      inert
      data-chip-warm-up=""
      data-warm-structure=""
      style={{ position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none' }}
    >
      <div
        ref={grid}
        className="overflow-hidden rounded-xl"
        style={{ position: 'absolute', width: 320, height: 180, transformOrigin: '0 0' }}
      >
        <EarlyStructuralCanvas />
        {/* The first Video inputs fold paints this real launcher, including its card, tile and both native paths.
            Its own composited layer preserves the unfiltered native draw; opacity keeps the warm sheets below live. */}
        <div
          data-warm-video-launcher=""
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            width: 280,
            zIndex: 2,
            opacity: 0.65,
            willChange: 'transform',
          }}
        >
          <ToolLine
            warm
            testId="warm-video-launcher"
            label="Aa"
            line="Aa"
            icon={Video}
            open={() => undefined}
          />
        </div>
        <svg
          data-warm-native-ring=""
          viewBox="0 0 512 512"
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            width: 300,
            height: 300,
            zIndex: 1,
            willChange: 'transform',
          }}
        >
          <path d={nativeEvenOddRing} fill="#3c4a5a" fillRule="evenodd" />
        </svg>
        {/* WARM11 BEGIN border */}
        {/* The selected row's translucent rounded border makes "RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep
            [InverseCover] + SolidColor SrcOver " at its tile's first raster (traced, warm11). The copy below holds one
            too, but it is shown only at turns 16 and 17 of the 22-turn cycle, which a cold start (beginning at 18)
            reaches after the cap: so one more, on its own tile and drawn from mount, beside the early canvas. */}
        <span
          data-warm-early-border=""
          className={rowClass({ selected: true }) + ' absolute'}
          style={{ left: 144, top: 80, width: 128, height: 32, zIndex: 1, willChange: 'transform' }}
        />
        {/* WARM11 END border */}
        {/* LOOK31 BEGIN look */}
        {/* alpha.31's own drawings, by its own sheets, as the first Library, drag and open tool draw them. A curve is
            drawn again each turn, and in that part of the tile with it: a chosen row's shadow without its row, a key
            (buttons.css), a chosen row's light, and a round edge thicker on one side, as the queue's marked row has
            (arrangement-left.css). The row stands above that part and is as high as the Library's: the shadow of a
            lower one is drawn another way. Beside it the metal line, alone on its tile (shine.css). */}
        <div
          data-warm-look=""
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            width: 224,
            height: 112,
            zIndex: 1,
            willChange: 'transform',
          }}
        >
          <span
            data-queue-item=""
            aria-current="true"
            className={rowClass({ selected: true }) + ' absolute top-0 left-0 h-14'}
            style={{ width: 128 }}
          />
          <Curve />
          <span data-variant="secondary" className="absolute top-16 left-1 h-8 w-18 rounded-md border" />
          <span data-row-backing="" className="absolute top-16 left-20 h-8 w-8" />
          <span className="absolute top-16 left-29 h-8 w-10 rounded-lg border border-l-3 border-line/60" />
          <FaintRow style={{ left: 4, top: 98 }} />
        </div>
        <span
          className="absolute"
          style={{
            left: 144,
            top: 120,
            width: 128,
            height: 2,
            zIndex: 1,
            backgroundImage: 'var(--sh-across)',
            willChange: 'transform',
          }}
        />
        <SmallAnswers />
        {/* LOOK31 END look */}
        <div data-warm-structure-copy="" className="absolute inset-0">
          <Sheet surface={false} />
        </div>
        <div
          data-warm-structure-copy=""
          className="absolute inset-0 overflow-hidden rounded-md"
          style={{ clipPath: 'inset(var(--structure-warm-half, 0.5px) round 6px)' }}
        >
          <Sheet surface />
        </div>
        <div
          data-warm-structure-copy=""
          className="absolute inset-0 overflow-hidden rounded-md bg-panel text-fg"
        >
          <span
            className={
              rowClass({ selected: true }) +
              ' absolute top-2 left-2 flex h-14 items-center gap-2 px-2 text-sm'
            }
            style={{ width: 204, willChange: 'transform' }}
          >
            <FileText size={18} aria-hidden="true" />
            Aa
          </span>
          {/* A rounded edge is an even-odd ring too when native outline/clip paint separates its two contours. */}
          <svg
            width={204}
            height={56}
            viewBox="0 0 204 56"
            aria-hidden="true"
            className="absolute bottom-2 left-2 text-accent"
          >
            <path
              fill="currentColor"
              fillOpacity={0.35}
              fillRule="evenodd"
              d="M6 0H198Q204 0 204 6V50Q204 56 198 56H6Q0 56 0 50V6Q0 0 6 0Z M6 1H198Q203 1 203 6V50Q203 55 198 55H6Q1 55 1 50V6Q1 1 6 1Z"
            />
          </svg>
          <span
            className="pointer-events-none absolute top-2 left-2 h-14 w-[204px] rounded-md border border-accent"
            style={{
              opacity: 0.35,
              transform: 'translateY(calc(var(--structure-warm-half, 0.5px) * -1))',
              willChange: 'transform, opacity',
            }}
          />
        </div>
        <div
          data-warm-structure-copy=""
          className="absolute inset-0 overflow-hidden rounded-md bg-panel text-fg"
          style={{ clipPath: 'inset(var(--structure-warm-half, 0.5px) round 6px)' }}
        >
          <div
            className="absolute top-2 left-4 overflow-hidden rounded-md"
            style={{ width: 224, height: 128 }}
          >
            <BookOpen size={28} aria-hidden="true" className="absolute top-0 -left-2" />
            <Picture picture={picture} />
            <Search size={28} aria-hidden="true" className="absolute -right-2 bottom-0" />
          </div>
          <span
            className="pointer-events-none absolute inset-0.5 rounded-md border border-accent"
            style={{
              opacity: 0.35,
              transform:
                'translate(var(--structure-warm-half, 0.5px), var(--structure-warm-half, 0.5px)) scale(1.01)',
              willChange: 'transform, opacity',
            }}
          />
        </div>
      </div>
    </div>
  );
}
