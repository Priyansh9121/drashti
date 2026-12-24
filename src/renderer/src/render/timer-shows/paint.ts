import type { TimerShow } from '../../../../shared/timer-look';
import { reportAnimation } from '../../ui/render-errors';
import { artHere, loadArt } from './art';
import type { ShowFrame } from './frame';
import { cells, fontOf, metalFill, metalFor, newBenches, put } from './kit';
import { drawnNow } from './let-go';
import { SHOWS } from './shows';
import { fontHere, showFont } from './show-font';
import { drawnBy, isLater } from './store';

/** The canvas as new: cleared, and nothing left set by what drew on it before. */
function wipe(ctx: CanvasRenderingContext2D): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/** The time alone, in plain metal: the digits of the first font of its list that is here. */
function plain(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  for (const cell of cells(f)) {
    ctx.font = fontOf(f, cell.h);
    ctx.fillStyle = metalFill(ctx, metalFor(f), cell.y, cell.h);
    put(ctx, cell.ch, cell);
  }
}

/** The time alone on a canvas, whatever was on it before: while its font is not here. */
export function drawTime(ctx: CanvasRenderingContext2D, frame: ShowFrame): void {
  wipe(ctx);
  plain(ctx, frame);
}

/** A canvas with a side under this (a panel that opens) has no room for a show: parts of its pictures would have none. */
const LEAST = 16;
/** How many saves deep a drawing that failed can have been, at the most: more than any show goes. */
const DEEPEST = 32;

/** The shows that failed on this page. */
const failed = new Set<TimerShow>();

/**
 * One moment of an animated timer on a canvas, whatever was on it before (alpha.31): a screen's, or a small picture.
 * False: it stopped half-way, its time being over (store.ts drawnWithin).
 */
export function drawShow(ctx: CanvasRenderingContext2D, show: TimerShow, wanted: ShowFrame): boolean {
  // Only ever in a font that is here: it keeps pictures of its digits (show-font.ts).
  const frame = { ...wanted, font: fontHere(wanted.font) ?? wanted.font };
  wipe(ctx);
  if (Math.min(frame.w, frame.h) < LEAST) {
    plain(ctx, frame);
    return true;
  }
  if (!artHere(show)) {
    // The time is there at once; the show with its pictures.
    void loadArt(show);
    plain(ctx, frame);
    return true;
  }
  ctx.save();
  try {
    drawnNow(show);
    drawnBy(show, () => {
      SHOWS[show](ctx, frame);
    });
  } catch (error) {
    // A drawing that fails is the time without its picture: thrown on, it would take the whole screen to black. It is
    // said in the log, or nobody would know that it is broken: once, for it fails in every frame. What it left open (its
    // saves, a clip) goes with the rest.
    const later = isLater(error);
    if (!later && !failed.has(show)) {
      failed.add(show);
      reportAnimation(show, error);
    }
    // One too many does nothing. Not CanvasRenderingContext2D.reset, which Safari has only since 17.
    for (let i = 0; i < DEEPEST; i++) ctx.restore();
    newBenches();
    wipe(ctx);
    if (!later) plain(ctx, frame);
    return !later;
  }
  ctx.restore();
  return true;
}

/** All a show is drawn from: its font, then its pictures. */
export const showReady = async (show: TimerShow, font: string): Promise<void> => {
  await showFont(font);
  await loadArt(show);
};

/** Canvas pixels at the most: a 4K screen gets a full HD picture, which nobody tells from 4K across a hall. */
const MOST = 1920 * 1080;
/**
 * And where a page is slow, or draws without a graphics chip: a frame costs half as much there (measured without one:
 * 2.1 times less on average over the shows). What is no larger anyway, a corner's or a small screen's, stays as it is.
 */
const MOST_SMALL = 1280 * 720;
/**
 * The canvas of a show `width` x `height` large in the picture, seen `seen` screen pixels wide: as sharp, no sharper, or
 * `small`. The page draws it over the same place whatever its size.
 */
export function canvasSize(
  seen: number,
  width: number,
  height: number,
  small: boolean,
): { w: number; h: number } {
  const scale = Math.min(seen / width, Math.sqrt((small ? MOST_SMALL : MOST) / (width * height)));
  return { w: Math.max(2, Math.round(width * scale)), h: Math.max(2, Math.round(height * scale)) };
}

/** Nobody can see this page: its window is behind others, minimized or not up. */
export const hidden = (): boolean =>
  document.visibilityState === 'hidden' || document.documentElement.dataset['windowVisible'] === 'no';
