import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { drawsWithoutChip } from '../chipless';
import { clockHeld, engineNow, onClockJump } from '../clock';
import { usePageReducedMotion } from '../page-reduced-motion';
import type { TimerShow } from '../../../../shared/timer-look';
import { artHere, loadArt } from './art';
import type { ShowFrame } from './frame';
import { drawnFor, standing } from './moment';
import { FULL_PACE, paceAfter } from './pace';
import { canvasSize, drawShow, hidden, showFont } from './paint';

/*
 * One animated timer on a screen (alpha.31): a canvas as sharp as it is seen and no sharper, drawn from the engine's
 * clock, so every screen has the same frame. It gives way before anything else does (pace.ts): drawn smaller first, over
 * the very same place, and so from the start on a page without a graphics chip. Nothing is drawn while nobody can see it:
 * a window behind others or minimized, a preview folded away, a Black-out over it. A computer that asks for less movement
 * has each time drawn once, standing.
 */

/**
 * Whether its digits stand, `since` they changed, and will for a while: the first smaller frame makes its pictures anew,
 * which must hold none of them half-way.
 */
const digitsStand = (since: number): boolean =>
  !Number.isFinite(since) || (since % 1000 >= 450 && since % 1000 < 800);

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
  // The font whose digits are here, what was drawn last, and when its size was looked at, whether it had any, and whether
  // it is larger than a slow page's.
  const drawn = useRef({ font: '', last: '', sized: 0, seen: true, large: false });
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
      if (drawsWithoutChip() && !pace.current.small) pace.current = { ...pace.current, small: true };
      const shrinks = was.large && pace.current.small && digitsStand(frameAt(now, 2, 2).since);
      if (whole || shrinks || second !== was.sized) {
        was.sized = second;
        // As many pixels as it is seen at: the small pictures of the screens are drawn small, one folded away not at all.
        const seen = canvas.getBoundingClientRect().width * window.devicePixelRatio;
        was.seen = seen > 0;
        const full = canvasSize(seen, width, height, false);
        const less = canvasSize(seen, width, height, true);
        const small = pace.current.small && (whole || shrinks || !was.large);
        was.large = !small && less.w < full.w;
        const { w, h } = small ? less : full;
        if (seen > 0 && (canvas.width !== w || canvas.height !== h)) {
          canvas.width = w;
          canvas.height = h;
          whole = true;
        }
      }
      const frame = frameAt(now, canvas.width, canvas.height);
      if (!was.seen || was.font !== frame.font) return 0;
      const rests = still || pace.current.every === 0;
      const key = drawnFor(frame, rests);
      if (rests && !whole && key === was.last) return 0;
      was.last = key;
      // eslint-disable-next-line no-restricted-properties -- how long the drawing took: a length of time, not the time
      const from = performance.now();
      drawShow(ctx, show, rests ? standing(frame) : frame);
      // While the clock is held (tests alone): which moment this is.
      if (clockHeld()) canvas.dataset['moment'] = String(now);
      // eslint-disable-next-line no-restricted-properties -- as above
      return performance.now() - from;
    },
    [show, frameAt, width, height, still, covered],
  );
  useEffect(() => {
    let frame = 0;
    let n = 0;
    let before: number | null = null;
    const tick = (at: number | null, asked = false) => {
      cancelAnimationFrame(frame);
      n++;
      const took = !asked && pace.current.every === 2 && n % 2 === 1 ? 0 : paint(asked);
      // Not judged while it stands or is covered: nothing of it is in those frames.
      if (at !== null && before !== null && !still && !covered)
        pace.current = paceAfter(pace.current, at - before, took, drawn.current.large);
      before = at;
      if (!clockHeld())
        frame = requestAnimationFrame((next) => {
          tick(next);
        });
    };
    const whole = () => {
      tick(null, true);
    };
    whole();
    let here = true;
    const { font } = frameAt(engineNow(), 2, 2);
    const come = async () => {
      if (drawn.current.font !== font) {
        await showFont(font);
        if (!here) return;
        drawn.current.font = font;
        whole();
      }
      // The time alone until its rendered pictures are here, if it has any.
      if (artHere(show)) return;
      await loadArt(show);
      if (here) whole();
    };
    void come();
    const off = onClockJump(whole);
    const sized = new ResizeObserver(whole);
    if (ref.current) sized.observe(ref.current);
    return () => {
      here = false;
      off();
      sized.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [show, paint, frameAt, still, covered]);
  useLayoutEffect(() => {
    paint(true);
  }, [paint]);
  return (
    <canvas ref={ref} data-timer-show={show} aria-hidden="true" style={{ display: 'block', width, height }} />
  );
}
