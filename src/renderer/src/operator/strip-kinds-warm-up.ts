/*
 * The panels' title strip, its kinds of drawing made with the Stream panel's warm-up (operator/PanelWarmUp.tsx).
 *
 * A strip (ui/Panel.tsx's data-strip) is painted with its zone's --strip-image, an opaque gradient of two stops. When a
 * tool's strip first opens in the arranged tool slot, and when the Library is first focused or dragged, Chromium draws
 * it again in a tile it drew before, beside a path: a resumed multisampled pass, "…x4->1).rgba w/ msaa load) +
 * CoverBoundsRenderStep[NonAAFill] + LocalMatrix[LinearGradient4+PreAlpha]+Dither Src", with "+sRGB+Gamut+sRGB+PostAlpha"
 * in it where the tile is drawn in the display's colours, and a strip whose picture is tiled draws the gradient as a
 * repeated picture ("…LocalMatrix[CoordNormalize[HardwareImage(0)]…] SrcOver"). Which of them varies run to run, and a
 * cleared pass of the same is new in Black. The warm-up never drew a strip in such a pass (sc-run1: a strip drawn in the
 * warm-up's own layers is drawn whole, in a cleared pass), so those were new at the first use: WARMUP-GRADIENT,
 * motionpanels-warm-pipelines.spec.ts :129 in five looks and motionpanels.spec.ts :453.
 *
 * A canvas the graphics chip draws loads its picture at every pass (render/WarmUp.tsx's placeholder pictures make their
 * gradient ellipse in a resumed pass), so here the same drawing is made in canvases no one sees, never in the page: a
 * path large enough to be drawn multisampled, the strip's gradient as a repeated picture moved a pixel (as a strip at
 * background-position 0 1px is drawn), and the gradient itself as a rectangle on whole pixels. Once into a fresh canvas
 * (resumed) and once after clearing it whole (cleared), each in sRGB and in the display's colours (Display P3), each
 * canvas drawn once. And a picture drawn see-through in the display's colours, the other kind Lively Depth compact made
 * new (drawSeeThroughPicture). Nothing is shown, so nothing looks different.
 *
 * Off the start's path (sc-panim round 4): each canvas is handed to the graphics chip as it is drawn (its host's `send`:
 * a picture of it made, then let go), never read back. A pixel read back waits for everything the chip has to draw
 * before it, and at the window's start that was a lot: 0.3 s at the median of a cold start, 1.4 s at worst, and the first
 * read came before the window's first contentful paint. The passes begin two frames after the warm-up does, one at each
 * idle moment of the page (STRIP_KIND_IDLE_MS at most), so none is drawn with the window's first frames.
 */

/** The strip's two stops: opaque, as every appearance's are (which colours does not change the kind of drawing). */
export const STRIP_KIND_STOPS = ['#3c4a5a', '#3d4a5a'] as const;

/** Each canvas: larger than 128 x 129 px, so Chromium draws it with the graphics chip (smaller is drawn in software). */
export const STRIP_KIND_CANVAS = { width: 160, height: 132 } as const;

/** The tiled strip's picture: a strip's piece, small enough to be drawn in software and handed over as a picture. */
export const STRIP_KIND_PIECE = { width: 32, height: 12 } as const;

/**
 * How long a pass waits for an idle moment at most (ms): on a page busy all through its warm-up, the five are still drawn
 * within about a second and a half of its start, long before the Stream panel's warm-up ends.
 */
export const STRIP_KIND_IDLE_MS = 250;

/**
 * The passes drawn, one canvas each: the strip in sRGB and the display's colours, resumed and cleared; then a picture
 * drawn see-through in the display's colours (`seeThrough`: see drawSeeThroughPicture).
 */
export const STRIP_KIND_PASSES: readonly {
  space: PredefinedColorSpace;
  cleared: boolean;
  seeThrough?: true;
}[] = [
  { space: 'srgb', cleared: false },
  { space: 'display-p3', cleared: false },
  { space: 'srgb', cleared: true },
  { space: 'display-p3', cleared: true },
  { space: 'display-p3', cleared: false, seeThrough: true },
];

/** How see-through the picture is drawn: any opacity short of whole is the same kind of drawing. */
export const SEE_THROUGH_ALPHA = 0.5;

/** The part of a canvas's 2D pen used here. */
export type StripPen = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'clearRect'
  | 'closePath'
  | 'createLinearGradient'
  | 'createPattern'
  | 'fill'
  | 'fillRect'
  | 'lineTo'
  | 'moveTo'
  | 'roundRect'
> & { fillStyle: string | CanvasGradient | CanvasPattern; globalAlpha: number };

/** The strip's gradient across `width`, as its --strip-image runs (90deg: left to right). */
function stripGradient(pen: StripPen, width: number): CanvasGradient {
  const gradient = pen.createLinearGradient(0, 0, width, 0);
  gradient.addColorStop(0, STRIP_KIND_STOPS[0]);
  gradient.addColorStop(1, STRIP_KIND_STOPS[1]);
  return gradient;
}

/** Paints a strip's piece, the repeated picture's source. */
export function paintStripPiece(pen: StripPen): void {
  pen.fillStyle = stripGradient(pen, STRIP_KIND_PIECE.width);
  pen.fillRect(0, 0, STRIP_KIND_PIECE.width, STRIP_KIND_PIECE.height);
}

/** Draws one pass into a fresh canvas's pen: the path, the tiled strip, then the strip. */
export function drawStripKinds(pen: StripPen, piece: CanvasImageSource, cleared: boolean): void {
  const { width, height } = STRIP_KIND_CANVAS;
  if (cleared) pen.clearRect(0, 0, width, height);
  // A path wider and taller than 64 px is drawn multisampled (a smaller one can be drawn from a mask, a pass of no
  // multisampling): the strip's chevron and the panel's corners in the tool slot's pass.
  pen.fillStyle = '#000000';
  pen.beginPath();
  pen.moveTo(8, height - 8);
  pen.lineTo(width / 2, 8);
  pen.lineTo(width - 8, height - 8);
  pen.closePath();
  pen.fill();
  // The strip moved a pixel within its box: its gradient as a repeated picture, undithered as the page draws it. First:
  // a canvas pen dithers from its first gradient on, pictures too (job5: "…HardwareImage(0)…]+Dither SrcOver").
  const tiled = pen.createPattern(piece, 'repeat');
  if (tiled) {
    tiled.setTransform({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 1 });
    pen.fillStyle = tiled;
    pen.fillRect(4, 40, 64, 24);
  }
  // The strip, on whole pixels: no edge to soften, drawn over what is there (Src: it is opaque), dithered.
  pen.fillStyle = stripGradient(pen, 64);
  pen.fillRect(4, 4, 64, 24);
  // And under round corners, as a key, a card and the light on what is pointed at are: a window that warmed up in sRGB and
  // is then drawn in the display's colours, moved to another screen, had only the former.
  pen.beginPath();
  pen.roundRect(76, 4, 64, 24, 8);
  pen.fill();
}

/**
 * A picture drawn see-through, alone in its pass (no path: not multisampled), in the display's colours: a playlist's
 * new item's picture as it fades in, the other kind new at Lively Depth compact's first use, on the base build too
 * ("RP((BGRA8+D16 x1).rgba) + CoverBoundsRenderStep[NonAAFill] + BlendCompose[LocalMatrix[CoordNormalize[HardwareImage(0)]
 * +PreAlpha+sRGB+Gamut+sRGB+PostAlpha], AlphaOnlyPaintColor, SrcIn] SrcOver": the picture times the paint's opacity).
 * The strip's piece as a repeated picture on whole pixels, undithered (no gradient drawn in this pen).
 */
export function drawSeeThroughPicture(pen: StripPen, piece: CanvasImageSource): void {
  const tiled = pen.createPattern(piece, 'repeat');
  if (tiled) {
    pen.globalAlpha = SEE_THROUGH_ALPHA;
    pen.fillStyle = tiled;
    pen.fillRect(4, 4, 64, 24);
    pen.globalAlpha = 1;
  }
}

/** A fresh canvas no one sees: its pen, and the canvas itself as a picture. */
export interface StripCanvas {
  pen: StripPen;
  source: CanvasImageSource;
}

/**
 * What the warm-up needs of the page: a fresh canvas in a colour space; a drawn canvas handed to the graphics chip at once,
 * without waiting for it to be drawn; and `step` at the next frame, or at the next idle moment (STRIP_KIND_IDLE_MS at
 * most), each giving back its cancel.
 */
export interface StripKindsHost {
  canvas: (width: number, height: number, space: PredefinedColorSpace) => StripCanvas | null;
  send: (canvas: StripCanvas) => void;
  frame: (step: () => void) => () => void;
  idle: (step: () => void) => () => void;
}

/** Draws each pass of STRIP_KIND_PASSES at an idle moment of its own, from two frames on. Returns its end. */
export function warmStripKinds(host: StripKindsHost): () => void {
  let next = 0;
  const step = () => {
    const pass = STRIP_KIND_PASSES[next];
    if (!pass) return;
    next++;
    const piece = host.canvas(STRIP_KIND_PIECE.width, STRIP_KIND_PIECE.height, 'srgb');
    const pen = host.canvas(STRIP_KIND_CANVAS.width, STRIP_KIND_CANVAS.height, pass.space);
    if (piece && pen) {
      paintStripPiece(piece.pen);
      if (pass.seeThrough) drawSeeThroughPicture(pen.pen, piece.source);
      else drawStripKinds(pen.pen, piece.source, pass.cleared);
      host.send(pen);
    }
    if (next < STRIP_KIND_PASSES.length) stop = host.idle(step);
  };
  let stop = host.frame(() => {
    stop = host.frame(() => {
      stop = host.idle(step);
    });
  });
  return () => {
    stop();
  };
}
