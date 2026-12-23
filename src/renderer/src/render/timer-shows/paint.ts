import type { TimerShow } from '../../../../shared/timer-look';
import { reportAnimation } from '../../ui/render-errors';
import { artHere, loadArt } from './art';
import type { ShowFrame } from './frame';
import { cells, fontOf, metalFill, metalFor, put } from './kit';
import { drawnNow } from './let-go';
import { SHOWS } from './shows';
import { drawnBy } from './store';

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

/** The time alone, in plain metal. */
function plain(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  for (const cell of cells(f)) {
    ctx.font = fontOf(f, cell.h);
    ctx.fillStyle = metalFill(ctx, metalFor(f), cell.y, cell.h);
    put(ctx, cell.ch, cell);
  }
}

/** The shows that failed on this page. */
const failed = new Set<TimerShow>();

/** One moment of an animated timer on a canvas, whatever was on it before (alpha.31): a screen's, or a small picture. */
export function drawShow(ctx: CanvasRenderingContext2D, show: TimerShow, frame: ShowFrame): void {
  wipe(ctx);
  if (!artHere(show)) {
    // The time is there at once; the show with its pictures.
    void loadArt(show);
    plain(ctx, frame);
    return;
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
    if (!failed.has(show)) {
      failed.add(show);
      reportAnimation(show, error);
    }
    ctx.reset();
    plain(ctx, frame);
  }
  ctx.restore();
}

/** All a show is drawn from: its font, then its pictures. */
export const showReady = async (show: TimerShow, font: string): Promise<void> => {
  await showFont(font);
  await loadArt(show);
};

/**
 * The digits of a look's font, here to be drawn with (or known not to come). A show keeps pictures of its digits, so it is
 * never drawn before: it would keep them in another font.
 */
export async function showFont(font: string): Promise<void> {
  await Promise.allSettled(
    ['500', '800'].map((weight) => document.fonts.load(`${weight} 40px ${font}`, '0123456789:-')),
  );
}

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
