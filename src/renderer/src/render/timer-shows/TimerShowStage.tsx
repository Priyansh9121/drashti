import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { drawsWithoutChip } from '../chipless';
import { clockHeld, engineNow, onClockJump } from '../clock';
import { usePageReducedMotion } from '../page-reduced-motion';
import type { TimerShow } from '../../../../shared/timer-look';
import type { ShowFrame } from './frame';
import { holdShow } from './let-go';
import { drawnFor, standing } from './moment';
import { FULL_PACE, paceAfter } from './pace';
import { canvasSize, drawShow, drawTime, hidden } from './paint';
import { fontHere, fontLate, holdFont } from './show-font';

/*
 * One animated timer on a screen (alpha.31): a canvas as sharp as it is seen and no sharper, drawn from the engine's
 * clock, so every screen has the same frame. It gives way before anything else does (pace.ts): drawn smaller first, over
 * the very same place, and so from the start on a page without a graphics chip. Nothing is drawn while nobody can see it:
 * a window behind others or minimized, a preview folded away, a Black-out over it. A computer that asks for less movement
 * has each time drawn once, standing.
 *
 * Its time never waits for its font (show-font.ts): a new timer has it in plain numbers soon, and one whose font was
 * changed goes on in the one it had.
 */

/**
 * Whether its digits stand, `since` they changed, and will for a while: the first smaller frame makes its pictures anew,
 * which must hold none of them half-way.
 */
const digitsStand = (since: number): boolean =>
  !Number.isFinite(since) || (since % 1000 >= 450 && since % 1000 < 800);

/** How many of the screen's own pixels wide a canvas is seen, whatever it is scaled by. */
const seenOf = (canvas: HTMLCanvasElement): number =>
  canvas.getBoundingClientRect().width * window.devicePixelRatio;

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
  // The font it was drawn in last ('': none yet) and what was drawn, and whether that was asked for since the page's last
  // frame; when its size was looked at, how many screen pixels wide it was, and whether it is larger than a slow page's.
  const drawn = useRef({ font: '', last: '', asked: false, sized: 0, seen: 0, large: false });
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
        const seen = seenOf(canvas);
        was.seen = seen;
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
      // Its font as far as it is here, or the one it had until that is known; and with neither, soon the time alone.
      const font = fontHere(frame.font) ?? was.font;
      if (was.seen <= 0 || (font === '' && !fontLate(frame.font))) return 0;
      was.font = font;
      const rests = still || pace.current.every === 0;
      const key = `${font}|${drawnFor(frame, rests)}`;
      if (rests && !whole && key === was.last) return 0;
      was.last = key;
      was.asked = asked;
      // eslint-disable-next-line no-restricted-properties -- how long the drawing took: a length of time, not the time
      const from = performance.now();
      const moment = rests ? standing(frame) : frame;
      if (font === '') drawTime(ctx, moment);
      else drawShow(ctx, show, { ...moment, font });
      // While the clock is held (tests alone): which moment this is.
      if (clockHeld()) canvas.dataset['moment'] = String(now);
      // eslint-disable-next-line no-restricted-properties -- as above
      return performance.now() - from;
    },
    [show, frameAt, width, height, still, covered],
  );
  // Another show may be a lighter one: how this page keeps up with it is not known yet.
  useLayoutEffect(() => {
    pace.current = FULL_PACE;
  }, [show]);
  // At once as it goes up, and whenever anything of it is another; the page's frames go on from there.
  useLayoutEffect(() => {
    paint(true);
  }, [paint]);
  useEffect(() => {
    let frame = 0;
    let n = 0;
    let before: number | null = null;
    const next = () => {
      if (!clockHeld()) frame = requestAnimationFrame(tick);
    };
    const tick = (at: number) => {
      n++;
      // What was asked for since the last frame is in this one already.
      const took = drawn.current.asked || (pace.current.every === 2 && n % 2 === 1) ? 0 : paint(false);
      drawn.current.asked = false;
      // Not judged while it is covered or the computer asks for less movement: nothing of it is in those frames.
      if (before !== null && !still && !covered)
        pace.current = paceAfter(pace.current, at - before, took, drawn.current.large);
      before = at;
      next();
    };
    const whole = () => {
      cancelAnimationFrame(frame);
      paint(true);
      before = null;
      next();
    };
    next();
    const { font } = frameAt(engineNow(), 2, 2);
    const done = holdFont(font, whole);
    // The time alone until its rendered pictures are here, if it has any; and all of its own stays while it is up.
    const down = holdShow(show, whole);
    const off = onClockJump(whole);
    // It tells of the size it finds as well, which is drawn already.
    const sized = new ResizeObserver(() => {
      if (ref.current && seenOf(ref.current) !== drawn.current.seen) whole();
    });
    if (ref.current) sized.observe(ref.current);
    return () => {
      done();
      down();
      off();
      sized.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [show, paint, frameAt, still, covered]);
  return (
    <canvas ref={ref} data-timer-show={show} aria-hidden="true" style={{ display: 'block', width, height }} />
  );
}
