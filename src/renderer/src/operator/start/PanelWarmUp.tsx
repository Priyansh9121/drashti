import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { buttonClass } from '../../ui/buttons/Button';
import { Mic, Radio, ScreenShare, Settings, X } from '../../ui/drawing/icons';
import { Waiting } from '../../ui/numbers/Waiting';
import {
  STRIP_KIND_IDLE_MS,
  warmStripKinds,
  type StripCanvas,
  type StripKindsHost,
} from './strip-kinds-warm-up';

/*
 * The Stream panel's own drawing, warmed unseen with the LIVE picture's warm-up (Session 60, X21's second part; the
 * lead's ask after the owner's question Q60-4). Opened mid-show, the panel's first drawing in the operator window made
 * kinds of drawing this window had not drawn at that start (traced on CI's Mac, x21-1119-152307-74195 and -74205, and
 * the red x21-1119-155149-81097): in tiles that also hold a path (an icon), which the graphics chip draws
 * multisampled, a see-through fill under rounded corners and the primary button's gradient (Tailwind's three stops,
 * mixed in oklab) under its rounded corners; in tiles with no path, a see-through fill, one under rounded corners, and
 * a shadow with and without rounded corners to keep out; and the compositor its preview under rounded corners. A
 * graphics chip makes each kind of drawing the first time it is asked for it, and every window waits meanwhile: on a
 * new CI Mac the gradient's first use held the GPU, and the hall's screens with it, 357-461 ms.
 *
 * So while the LIVE picture warms up at the start (render/warm-up/WarmUp.tsx, which the opening waits for), this draws the
 * panel's pieces in the LIVE picture's black box, black under brightness(0), twice: once beside icons and once with
 * none, each in a layer of its own so its tiles are its own; at their own size and on whole device pixels, as the
 * panel draws them (a box between pixels is drawn another way: its edges smoothed); and, beneath them, unfiltered and
 * black, the preview's picture as the compositor draws it. It goes with the warm-up. It and the keeper below are marked
 * data-chip-warm-up: drawn only where Chromium draws with a graphics chip, the chip's own ways of drawing made ahead or
 * kept, so the check of what costs a computer without one passes over them and holds them to their own rules
 * (tests/e2e/appearance/appearance-drawing.spec.ts). Nothing in it can be reached (inert) or read out (aria-hidden), nothing in
 * it is a button (its buttons are drawn as buttons look: the window keeps its one primary), its words are no button's,
 * and nothing in it asks Main for anything.
 */

/** How far to move a box at (`left`, `top`) CSS px onto a whole device pixel (`ratio` device px a CSS px). */
export function onWholePixels(left: number, top: number, ratio: number): { dx: number; dy: number } {
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  const by = (v: number) => (Number.isFinite(v) ? (Math.round(v * r) - v * r) / r : 0);
  return { dx: by(left), dy: by(top) };
}

/** A layer of its own (its tiles its own), black under brightness(0), `top` CSS px down the box. */
function Layer({ top, children }: { top: number; children: ReactNode }) {
  return (
    <div
      className="absolute left-2 flex h-[84px] w-[336px] flex-wrap content-start items-start gap-2 overflow-hidden text-fg will-change-transform [filter:brightness(0)]"
      style={{ top }}
    >
      {children}
    </div>
  );
}

/** The Program box: its picture, a canvas under rounded corners (the compositor draws it), as the panel's preview. */
function ProgramBox({ children }: { children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    c.fillStyle = '#3c4a5a';
    c.fillRect(0, 0, 64, 36);
  }, []);
  return (
    <span className="relative block h-9 w-16 overflow-hidden rounded-lg border border-line-strong bg-black">
      <canvas ref={canvas} width={64} height={36} className="h-full w-full" />
      {children}
    </span>
  );
}

/**
 * The Program box's picture as the compositor draws it (the panel's preview: a canvas the graphics chip draws, a layer
 * of its own, scaled, under the box's rounded corners). Unfiltered, since a filter over it is drawn into it, another
 * kind (the trace at f94cd564: the small canvases above are drawn in their tiles, and the compositor drew this kind
 * new as the panel opened); its pixels black, unseen on the LIVE box's black.
 */
function PreviewPicture() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    c.fillStyle = '#000000';
    c.fillRect(0, 0, 320, 180);
  }, []);
  return (
    <span className="absolute top-[27px] left-12 block h-36 w-64 overflow-hidden rounded-lg bg-black">
      <canvas ref={canvas} width={320} height={180} className="h-full w-full object-contain" />
    </span>
  );
}

/**
 * A see-through fill under rounded corners, narrower than their radius, as a quiet sound meter's bar or a box's inset
 * light draws (a wider one merges with the corners into one rounded box: another kind).
 */
const SeeThroughUnderCorners = () => (
  <span className="block h-4 w-12 overflow-hidden rounded-lg">
    <span className="block h-full w-1 bg-black/60" />
  </span>
);

/**
 * The sheet's shadow where its box is not: the panel's sheet is as tall as the window, so the tail of its shadow below
 * it is drawn in a tile of its own, with nothing of the box to keep out (another kind than a shadow beside its box).
 * Here the box sits just above a clip and only its shadow's tail is drawn, inside it. Its box is 56 px a side: the
 * overlay's spread is -18 px less the grown corners (-20), and a box no more than twice
 * that has no shadow at all (the 40 px one had none once the corners grew: stream-panel-warm.spec.ts :107, GA28).
 */
const ShadowTail = () => (
  <span className="relative block h-6 w-16 overflow-hidden">
    <span className="absolute -top-14 left-2 block h-14 w-14 border-l border-line-strong bg-panel shadow-overlay" />
  </span>
);

/**
 * A box's inset shadow hardly blurred, as the keys' and their trays' are on the way in and out of being pressed
 * (alpha.31): the chip blurs it by its smallest step, a kind of its own.
 */
const SoftInset = () => (
  <span className="block h-4 w-8 rounded-md" style={{ boxShadow: 'inset 0 1px 1px #000' }} />
);

/** A switch as ui/buttons/Toggle.tsx draws it, never a switch: its bead of glass is a gradient round a point (alpha.31). */
const Bead = () => (
  <span data-toggle-track="" className="inline-flex h-5 w-9 items-center rounded-full border p-0.5">
    <span className="h-3.5 w-3.5 rounded-full" />
  </span>
);

/** The pieces beside icons: every tile of this layer is drawn multisampled. */
function WithIcons() {
  return (
    <Layer top={8}>
      {/* The primary button: its oklab gradient under its rounded corners beside its icon, its inset light, ring, glow.
          Drawn as a button looks, never a button (no test or keyboard finds a second primary: docs/design.md). */}
      <span className={buttonClass('primary', 'lg')}>
        <Radio size={18} aria-hidden="true" className="shrink-0" />
        Aa
      </span>
      <span className={buttonClass('secondary', 'md')}>
        <ScreenShare size={16} aria-hidden="true" className="shrink-0" />
        Aa
      </span>
      <span className="flex h-8 w-8 items-center justify-center rounded-md">
        <X size={16} aria-hidden="true" />
        <Settings size={16} aria-hidden="true" />
      </span>
      <span className="flex h-8 w-12 items-center justify-center rounded-lg border border-line bg-panel-2 shadow-card">
        <Mic size={14} aria-hidden="true" />
      </span>
      <span className="flex h-10 w-8 items-center justify-center border-l border-line-strong bg-panel shadow-overlay">
        <Radio size={14} aria-hidden="true" />
      </span>
      <span className="flex h-4 w-8 items-center justify-center bg-black/60">
        <X size={12} aria-hidden="true" />
      </span>
      <SeeThroughUnderCorners />
      <ShadowTail />
      <span className="flex items-center gap-2">
        <Mic size={14} aria-hidden="true" className="shrink-0 text-muted" />
        <span className="relative block h-2.5 w-16 overflow-hidden rounded-full border border-line-strong bg-panel-3">
          <span className="block h-full w-1 bg-success" />
        </span>
      </span>
      <ProgramBox>
        <span className="absolute inset-0 flex items-center justify-center">
          <Waiting kind="joining" />
        </span>
      </ProgramBox>
      <span className="text-2xs font-bold tracking-wider text-heading uppercase">Aa</span>
    </Layer>
  );
}

/**
 * The same pieces with no icon (no path: a box's inset light is a fill under its rounded corners, not a path; the trace
 * at 8b1df234 drew this layer plainly with them): every tile of this layer is drawn plainly.
 */
function Plain() {
  return (
    <Layer top={100}>
      <span className={buttonClass('primary', 'lg')}>Aa</span>
      <span className={buttonClass('secondary', 'md')}>Aa</span>
      <span className="block h-8 w-12 rounded-lg border border-line bg-panel-2 shadow-card" />
      <span className="block h-10 w-8 border-l border-line-strong bg-panel shadow-overlay" />
      <span className="block h-4 w-8 bg-black/60" />
      <SeeThroughUnderCorners />
      <ShadowTail />
      <SoftInset />
      <Bead />
      <span className="relative block h-2.5 w-16 overflow-hidden rounded-full border border-line-strong bg-panel-3">
        <span className="block h-full w-1 bg-success" />
      </span>
      <ProgramBox />
      <span className="text-2xs font-bold tracking-wider text-heading uppercase">Aa</span>
    </Layer>
  );
}

/**
 * The cut of a panel that pours out of its key (motion/showpieces/pour.ts), off whole pixels as on its way: the compositor
 * draws a whole tile of it in a way of its own, and a part of one in another. 60 device pixels a side, with the two it has
 * on each side, are one tile (64). Here nothing is scaled: in the LIVE picture's scaled paper (ui/panels/structure-warm-up.tsx)
 * it was a pixel larger at some widths and never whole, and a small window's first fold made it (25 Dec 2026). Black, as
 * the other pieces' layers are.
 */
function PouringCut() {
  const ratio = (typeof window === 'undefined' ? 0 : window.devicePixelRatio) || 1;
  const px = (device: number) => `${String(device / ratio)}px`;
  return (
    <span
      className="absolute top-2 left-2 text-xs will-change-transform [filter:brightness(0)]"
      style={{
        width: px(60),
        height: px(60),
        transform: `translate(${px(0.5)}, ${px(0.5)})`,
        maskImage: 'linear-gradient(transparent, #000)',
      }}
    >
      Aa
    </span>
  );
}

/**
 * A figure of a number that has all but come to rest (ui/numbers/RollNumber.tsx): blurred by next to nothing, nearly
 * solid and off whole pixels, the compositor draws it in a way of its own. The first count to change made it mid-show
 * (motionpanels-warm-pipelines.spec.ts's trace, 30 Dec 2026).
 */
const RolledFigure = () => (
  <span
    className="absolute bottom-1 left-1 text-xs text-black will-change-transform"
    style={{ transform: 'translate(0.3px, 0.3px) scale(0.998)', opacity: 0.998, filter: 'blur(0.01px)' }}
  >
    1
  </span>
);

/** A fresh canvas no one sees, in `space`; its pen, or none where the page gives none. */
function stripCanvas(width: number, height: number, space: PredefinedColorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d', { colorSpace: space });
  return pen ? { pen, source: canvas } : null;
}

/**
 * A drawn canvas handed to the graphics chip without waiting for it: a picture of it is made (its drawing sent on), then
 * let go. Never a pixel read back, which would wait for all the chip has to draw first (strip-kinds-warm-up.ts).
 */
function sendToChip({ source }: StripCanvas): void {
  if (typeof createImageBitmap !== 'function') return;
  void createImageBitmap(source).then(
    (picture) => {
      picture.close();
    },
    () => undefined,
  );
}

/** The page's canvases, frames and idle moments (each with its cancel), for the strip's passes. */
const stripHost: StripKindsHost = {
  canvas: stripCanvas,
  send: sendToChip,
  frame: (step) => {
    const id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
    };
  },
  idle: (step) => {
    // Where the page has no idle callback (Chromium always has one; a test's page may not), the next frame instead.
    if (typeof requestIdleCallback !== 'function') return stripHost.frame(step);
    const id = requestIdleCallback(step, { timeout: STRIP_KIND_IDLE_MS });
    return () => {
      cancelIdleCallback(id);
    };
  },
};

export function PanelWarmUp() {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Measured once, before the pieces are first drawn: the LIVE box can sit between device pixels.
    const el = root.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const { dx, dy } = onWholePixels(box.left, box.top, window.devicePixelRatio);
    if (dx !== 0 || dy !== 0) el.style.transform = `translate(${String(dx)}px, ${String(dy)}px)`;
  }, []);
  // The panels' title strip's kinds of drawing, in canvases no one sees, at idle moments (strip-kinds-warm-up.ts).
  useEffect(() => warmStripKinds(stripHost), []);
  return (
    <div
      ref={root}
      aria-hidden="true"
      inert
      data-testid="panel-warm-up"
      data-chip-warm-up=""
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <PreviewPicture />
      <RolledFigure />
      <WithIcons />
      <Plain />
      <PouringCut />
    </div>
  );
}

/**
 * How often the keeper draws the primary button's kind again (ms). The GPU keeps its kinds of drawing in a cache that
 * drops one left unused (Skia's Graphite: a least-recently-used cache of 512, and a purge of those unused since a
 * time): the warm-up's copy of the primary's was gone some seven minutes into the Performance check; others the show
 * draws all the time stayed. In alpha.31's looks a show makes some 550 kinds from the start to the first slide (a hall
 * screen's warm-up 350 of them), so what only the start drew is dropped then too: 5 s apart, in which 456 kinds at most
 * are used (traced in Pearl Night: stream-panel-warm.spec.ts), the keeper's are never the ones dropped.
 */
export const KIND_KEEP_MS = 5_000;

/** A gradient of more stops than eight, as a key's or a strip's of alpha.31 (which colours does not change its kind). */
const MANY_STOPS = `linear-gradient(${Array.from({ length: 10 }, (_, n) => (n % 2 ? '#3c4a5a' : '#3d4a5a')).join(', ')})`;

/**
 * How the keeper's primary is placed at each step (a24-streamwarm): the whole button one device pixel down every other
 * step (`ratio` device px a CSS px), so its tile is drawn again with the same kinds of drawing as at its first. Its background moved a pixel within its box
 * instead (background-position 0 1px, as it was) is drawn as a repeated picture, two kinds of drawing of its own (the
 * gradient into a picture first, then that picture under the rounded corners): CI's Mac made them at the keeper's
 * first step, 20 s after the window opened (stream-panel-warm.spec.ts's trace, at a78d5197c), the stall it is there
 * to keep away. One device pixel down it stays under the cover at any screen scale: a whole CSS pixel put its bottom
 * edge on the cover's, and at 125 %, 175 % and 225 % a strip of its border showed below it (the review of 793ac30a4).
 */
export function keeperMove(odd: boolean, ratio: number): CSSProperties {
  if (!odd) return {};
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  return { transform: `translateY(${String(1 / r)}px)` };
}

/**
 * The keeper's shift onto whole device pixels: `box` is where it is drawn now (CSS px, its shift `now` in it), `ratio`
 * device px a CSS px. The LIVE heading can sit between device pixels, and a box between pixels is drawn another way.
 */
export function keeperShift(
  box: { left: number; top: number },
  now: { dx: number; dy: number },
  ratio: number,
): { dx: number; dy: number } {
  return onWholePixels(box.left - now.dx, box.top - now.dy, ratio);
}

/** Drawn on and emptied: a canvas nothing was ever drawn on is no picture to the compositor. */
function clearPicture(canvas: HTMLCanvasElement | null): void {
  const pen = canvas?.getContext('2d');
  pen?.fillRect(0, 0, 32, 16);
  pen?.clearRect(0, 0, 32, 16);
}

/**
 * The Program box's picture as the compositor draws it, across a rounded corner (PreviewPicture), kept too. On a Mac the
 * window system puts a window's layers together itself; the compositor draws them only where a see-through group holds
 * two. So here are two, both clear all through: nothing of them is seen, and they need no cover. Only the start drew this kind,
 * one of the first of some 560 a start makes, so it was the first dropped, and was made new as the panel opened
 * (stream-panel-warm.spec.ts's trace, 26 Dec 2026).
 */
function KeptPicture({ move }: { move: CSSProperties }) {
  const place = 'absolute h-4 w-8 will-change-transform';
  return (
    <span
      aria-hidden="true"
      inert
      data-testid="panel-kind-keeper"
      data-chip-warm-up=""
      className="pointer-events-none absolute top-1 left-16 block h-4 w-8 opacity-[0.999] will-change-[opacity]"
    >
      <span className="absolute inset-0 overflow-hidden rounded-sm">
        <canvas
          ref={clearPicture}
          width={32}
          height={16}
          className={`${place} top-[3px] -left-1.5`}
          style={move}
        />
        <canvas ref={clearPicture} width={32} height={16} className={`${place} top-0 left-0`} />
      </span>
    </span>
  );
}

/**
 * The primary button's drawing kind, kept in use mid-show (Session 60, X21's second part; the owner's "A + keep
 * tracing", Q60-9). The Stream panel's Go live is a primary button, its oklab gradient and inset light under rounded
 * corners beside an icon; the window's other primary (Next) draws with another kind (traced: x21-1119-210349-71828)
 * and is drawn again only when pressed or pointed at anyway (a show run from the keyboard or a clicker never is). So
 * this draws a tiny copy of it every KIND_KEEP_MS, in a layer of its own (an icon in it: drawn multisampled, as the
 * panel's tile is) on whole device pixels, under a cover of the panel's own colour, a pixel larger all round and a
 * pixel in from the layer's edge (a layer all of one colour is never drawn: x21-macos-25's trace): the window looks
 * the same. Nothing in it can be reached or read out, and it asks Main for nothing.
 *
 * Beside it (alpha.31), in a layer of its own with no icon, so drawn once a pixel: a gradient of many stops on whole
 * pixels and the soft shade of a box that is itself out of sight, two more the Stream panel's opening made again; both
 * wholly under its cover, moved or not. And the picture the compositor draws under rounded corners (KeptPicture).
 */
export function PanelKindKeeper() {
  const root = useRef<HTMLSpanElement>(null);
  const flat = useRef<HTMLSpanElement>(null);
  const shift = useRef({ dx: 0, dy: 0 });
  const [turn, setTurn] = useState(0);
  const odd = turn % 2 === 1;
  // On whole device pixels, looked at again before each drawing (the heading moves as notices come and go).
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const next = keeperShift(box, shift.current, window.devicePixelRatio);
    if (next.dx === shift.current.dx && next.dy === shift.current.dy) return;
    shift.current = next;
    for (const layer of [el, flat.current])
      if (layer) layer.style.transform = `translate(${String(next.dx)}px, ${String(next.dy)}px)`;
  }, [odd]);
  useEffect(() => {
    const timer = setInterval(() => {
      setTurn((was) => was + 1);
    }, KIND_KEEP_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const move = keeperMove(odd, typeof window === 'undefined' ? 1 : window.devicePixelRatio);
  return (
    <>
      <span
        ref={root}
        aria-hidden="true"
        inert
        data-testid="panel-kind-keeper"
        data-chip-warm-up=""
        // Kept at rest on purpose (item 29): this 32 x 16 chip-only layer keeps its icon in the same tile as the fill,
        // drawn multisampled as Go live is. Removing it needs stream-panel-warm's GPU trace proof, not a motion rule.
        className="pointer-events-none absolute top-1 left-16 block h-4 w-8 will-change-transform"
      >
        {/* Drawn again as it moves a device pixel under the cover (nothing on screen changes): keeperMove. */}
        <span
          className="absolute inset-[2px] flex items-center justify-center overflow-hidden rounded-lg border border-primary-lo bg-linear-to-b from-primary-hi via-primary via-55% to-primary-lo text-on-primary shadow-[inset_0_1px_0_var(--depth-primary-top)]"
          style={move}
        >
          <Radio size={8} aria-hidden="true" />
          {/* And the soft shade of a box that is itself out of sight, cut by this one's round corners (26 Dec 2026). */}
          <span className="absolute -top-6 left-1 h-[3px] w-3" style={{ boxShadow: '0 28px 4px #3c4a5a' }} />
        </span>
        {/* A pixel in from the layer's edge: a layer all of one colour is shown as that colour and never drawn. */}
        <span className="absolute inset-px bg-panel" />
      </span>
      <span
        ref={flat}
        aria-hidden="true"
        inert
        data-testid="panel-kind-keeper"
        data-chip-warm-up=""
        className="pointer-events-none absolute top-1 left-16 block h-4 w-8 overflow-hidden will-change-transform"
      >
        {/* Cut at its own edges: the shade's faintest one stood out over the cover's, and moved there every 5 s. A lower
            box's shade is of another kind, and the panel's was made anew as it opened. */}
        <span className="absolute inset-[2px] overflow-hidden" style={move}>
          <span className="absolute inset-x-0 top-0 h-1" style={{ background: MANY_STOPS }} />
          <span
            className="absolute -top-6 left-1.5 h-[3px] w-4"
            style={{ boxShadow: '0 28px 4px #3c4a5a' }}
          />
          {/* And SoftInset's kind: at each step a hair larger, for the chip keeps the shade it drew and would draw none. */}
          <span
            className="absolute top-1 left-1 block h-1 w-4 rounded-xs"
            style={{ boxShadow: `inset 0 1px 1px ${String((turn % 512) / 1024)}px #3c4a5a` }}
          />
        </span>
        <span className="absolute inset-px bg-panel" />
      </span>
      <KeptPicture move={move} />
    </>
  );
}
