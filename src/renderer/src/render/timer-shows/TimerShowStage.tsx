import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { clockHeld, engineNow, onClockJump } from '../clock';
import { usePageReducedMotion } from '../page-reduced-motion';
import type { TimerShow } from '../../../../shared/timer-look';
import { END_MS, type ShowFrame } from './frame';
import { FULL_PACE, paceAfter } from './pace';
import { drawShow, showFont } from './paint';

/*
 * One animated timer on a screen (alpha.31): a canvas as sharp as it is seen and no sharper, drawn from the engine's
 * clock, so every screen has the same frame. It gives way before anything else does (pace.ts), and nothing is drawn while
 * nobody can see it: a window behind others or minimized, a preview folded away, a Black-out over it. A computer that asks
 * for less movement has each time drawn once, standing.
 */

/** Canvas pixels at the most: a 4K screen gets a full HD picture, which nobody tells from 4K across a hall. */
const MOST = 1920 * 1080;

/** A moment that stands: a time long since changed, nothing on its way, the end over. */
const standing = (f: ShowFrame): ShowFrame => ({
  ...f,
  since: Infinity,
  t: 0,
  past: f.past === null ? null : END_MS,
});

const hidden = (): boolean =>
  document.visibilityState === 'hidden' || document.documentElement.dataset['windowVisible'] === 'no';

export function TimerShowStage({
  show,
  frameAt,
  width,
  height,
  covered = false,
}: {
  show: TimerShow;
  /** The moment to draw at an engine time, on a canvas of this size. */
  frameAt: (now: number, w: number, h: number) => ShowFrame;
  /** Its place, in the picture's own pixels. */
  width: number;
  height: number;
  /** A cover lies over it. */
  covered?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = usePageReducedMotion();
  const pace = useRef(FULL_PACE);
  // The font whose digits are here, what was drawn last, and when its size was looked at and whether it had any.
  const drawn = useRef({ font: '', last: '', sized: 0, seen: true });
  /** Draws what is due (`asked`: whatever was drawn before), and says how long that took (ms). */
  const paint = useCallback(
    (asked: boolean): number => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || covered || hidden()) return 0;
      const was = drawn.current;
      const now = engineNow();
      let whole = asked;
      // Looked at again each second: a screen going full, or LIVE dragged wider, changes no size of its own.
      const second = Math.floor(now / 1000);
      if (whole || second !== was.sized) {
        was.sized = second;
        // As many pixels as it is seen at: the small pictures of the screens are drawn small, one folded away not at all.
        const seen = canvas.getBoundingClientRect().width * window.devicePixelRatio;
        was.seen = seen > 0;
        const scale = Math.min(seen / width, Math.sqrt(MOST / (width * height)));
        const w = Math.max(2, Math.round(width * scale));
        const h = Math.max(2, Math.round(height * scale));
        if (seen > 0 && (canvas.width !== w || canvas.height !== h)) {
          canvas.width = w;
          canvas.height = h;
          whole = true;
        }
      }
      const frame = frameAt(now, canvas.width, canvas.height);
      if (!was.seen || was.font !== frame.font) return 0;
      const key = `${frame.text}|${String(frame.warn)}|${String(frame.past === null)}`;
      const rests = still || pace.current.every === 0;
      if (rests && !whole && key === was.last) return 0;
      was.last = key;
      // eslint-disable-next-line no-restricted-properties -- how long the drawing took: a length of time, not the time
      const from = performance.now();
      drawShow(ctx, show, rests ? standing(frame) : frame);
      // eslint-disable-next-line no-restricted-properties -- as above
      return performance.now() - from;
    },
    [show, frameAt, width, height, still, covered],
  );
  useEffect(() => {
    let frame = 0;
    let n = 0;
    let before: number | null = null;
    const tick = (at: number | null) => {
      cancelAnimationFrame(frame);
      n++;
      const took = pace.current.every === 2 && n % 2 === 1 ? 0 : paint(false);
      // Not judged while it stands or is covered: nothing of it is in those frames.
      if (at !== null && before !== null && !still && !covered)
        pace.current = paceAfter(pace.current, at - before, took);
      before = at;
      if (!clockHeld()) frame = requestAnimationFrame(tick);
    };
    const whole = () => {
      paint(true);
      tick(null);
    };
    whole();
    let here = true;
    const { font } = frameAt(engineNow(), 2, 2);
    if (drawn.current.font !== font)
      void showFont(font).then(() => {
        if (!here) return;
        drawn.current.font = font;
        whole();
      });
    const off = onClockJump(whole);
    const sized = new ResizeObserver(whole);
    if (ref.current) sized.observe(ref.current);
    return () => {
      here = false;
      off();
      sized.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [paint, frameAt, still, covered]);
  useLayoutEffect(() => {
    paint(true);
  }, [paint]);
  return (
    <canvas ref={ref} data-timer-show={show} aria-hidden="true" style={{ display: 'block', width, height }} />
  );
}
