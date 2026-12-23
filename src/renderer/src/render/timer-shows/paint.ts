import type { TimerShow } from '../../../../shared/timer-look';
import type { ShowFrame } from './frame';
import { cells, fontOf, metalFill, metalFor, put } from './kit';
import { SHOWS } from './shows';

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

/** One moment of an animated timer on a canvas, whatever was on it before (alpha.31): a screen's, or a small picture. */
export function drawShow(ctx: CanvasRenderingContext2D, show: TimerShow, frame: ShowFrame): void {
  wipe(ctx);
  ctx.save();
  try {
    SHOWS[show](ctx, frame);
  } catch {
    // A drawing that fails is the time without its picture: thrown on, it would take the whole screen to black.
    wipe(ctx);
    plain(ctx, frame);
  }
  ctx.restore();
}

/**
 * The digits of a look's font, here to be drawn with (or known not to come). A show keeps pictures of its digits, so it is
 * never drawn before: it would keep them in another font.
 */
export async function showFont(font: string): Promise<void> {
  await Promise.allSettled(
    ['500', '800'].map((weight) => document.fonts.load(`${weight} 40px ${font}`, '0123456789:-')),
  );
}
