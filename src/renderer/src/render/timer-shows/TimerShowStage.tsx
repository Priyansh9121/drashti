import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { clockHeld, engineNow, onClockJump } from '../clock';
import { usePageReducedMotion } from '../page-reduced-motion';
import type { TimerShow } from '../../../../shared/timer-look';
import { END_MS, type ShowFrame } from './frame';
import { cells, fontOf, metalFill, metalFor, put } from './kit';
import { SHOWS } from './shows';

/*
 * One animated timer on a screen (alpha.31): a canvas as sharp as it is seen and no sharper, drawn from the engine's
 * clock, so every screen has the same frame. It gives way before anything else does: a page where its drawing is dear
 * draws it half as often, then only as the time changes. A computer that asks for less movement has each time drawn
 * once, standing.
 */

/** What a frame's drawing may take, on average (ms), before it is drawn less often. */
const DEAR_MS = 7;
/** Canvas pixels at the most: a 4K screen gets a full HD picture, which nobody tells from 4K across a hall. */
const MOST = 1920 * 1080;

/** A moment that stands: a time long since changed, nothing on its way, the end over. */
const standing = (f: ShowFrame): ShowFrame => ({
  ...f,
  since: Infinity,
  t: 0,
  past: f.past === null ? null : END_MS,
});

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

export function TimerShowStage({
  show,
  frameAt,
  width,
  height,
}: {
  show: TimerShow;
  /** The moment to draw at an engine time, on a canvas of this size. */
  frameAt: (now: number, w: number, h: number) => ShowFrame;
  /** Its place, in the picture's own pixels. */
  width: number;
  height: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = usePageReducedMotion();
  // How dear a frame has been lately (ms), and how many pages' frames pass between two drawings.
  const cost = useRef({ mean: 0, every: 1, last: '', sized: 0, seen: true });
  const paint = useCallback(
    (asked: boolean): void => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      const now = engineNow();
      let whole = asked;
      // Looked at again each second: a screen going full, or LIVE dragged wider, changes no size of its own.
      const second = Math.floor(now / 1000);
      if (whole || second !== cost.current.sized) {
        cost.current.sized = second;
        // As many pixels as it is seen at: the small pictures of the screens are drawn small, one folded away not at all.
        const seen = canvas.getBoundingClientRect().width * window.devicePixelRatio;
        cost.current.seen = seen > 0;
        const scale = Math.min(seen / width, Math.sqrt(MOST / (width * height)));
        const w = Math.max(2, Math.round(width * scale));
        const h = Math.max(2, Math.round(height * scale));
        if (seen > 0 && (canvas.width !== w || canvas.height !== h)) {
          canvas.width = w;
          canvas.height = h;
          whole = true;
        }
      }
      if (!cost.current.seen) return;
      const moment = frameAt(now, canvas.width, canvas.height);
      const frame = still ? standing(moment) : moment;
      const key = `${frame.text}|${String(frame.warn)}|${String(frame.past === null)}`;
      const rests = still || cost.current.every === 0;
      if (rests && !whole && key === cost.current.last) return;
      cost.current.last = key;
      const from = performance.now();
      wipe(ctx);
      ctx.save();
      try {
        SHOWS[show](ctx, rests ? standing(frame) : frame);
      } catch {
        // A drawing that fails is the time without its picture: thrown on, it would take the whole screen to black.
        wipe(ctx);
        plain(ctx, frame);
      }
      ctx.restore();
      const c = cost.current;
      c.mean += (performance.now() - from - c.mean) * 0.05;
      if (c.every > 0 && c.mean > DEAR_MS * c.every * 1.5) {
        c.every = c.every >= 2 ? 0 : 2;
        c.mean = 0;
      }
    },
    [show, frameAt, width, height, still],
  );
  useEffect(() => {
    let frame = 0;
    let n = 0;
    const tick = () => {
      cancelAnimationFrame(frame);
      n++;
      if (cost.current.every < 2 || n % cost.current.every === 0) paint(false);
      if (!clockHeld()) frame = requestAnimationFrame(tick);
    };
    const whole = () => {
      paint(true);
      tick();
    };
    whole();
    const off = onClockJump(whole);
    const sized = new ResizeObserver(whole);
    if (ref.current) sized.observe(ref.current);
    // The numbers' font may come a moment after the first drawing.
    let here = true;
    void document.fonts.ready.then(() => {
      if (here) paint(true);
    });
    return () => {
      here = false;
      off();
      sized.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [paint]);
  useLayoutEffect(() => {
    paint(true);
  }, [paint]);
  return (
    <canvas ref={ref} data-timer-show={show} aria-hidden="true" style={{ display: 'block', width, height }} />
  );
}
