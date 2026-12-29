import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { drawsWithoutChip } from '../lower-third/chipless';
import { letGoWhenGone } from '../lower-third/max/gpu-release';
import { clockHeld, engineNow, onClockJump } from '../timer/clock';
import { usePageReducedMotion } from '../slide/page-reduced-motion';
import { hidden } from '../warm-up/when-still';
import { AUDIENCE_TIMER_FADE_MS } from '../../../../shared/messages-and-timers/audience-timer';
import type { TimerShow } from '../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from './frame';
import { holdShow } from './let-go';
import { makeMore, NONE_MADE } from './making';
import { drawnFor, standing } from './moment';
import { FULL_PACE, paceAfter } from './pace';
import { canvasSize, comeIn, drawShow, drawTime } from './paint';
import { fontHere, fontLate, holdFont } from './show-font';
import { makeComing } from './store';

/*
 * One animated timer on a screen (alpha.31): a canvas as sharp as it is seen and no sharper, drawn from the engine's
 * clock, so every screen has the same frame. It gives way before anything else does (pace.ts): drawn smaller first, over
 * the very same place, and so from the start on a page without a graphics chip. Nothing is drawn while nobody can see it:
 * a window behind others or minimized, a preview folded away, a Black-out over it. A computer that asks for less movement
 * has each time drawn once, standing.
 *
 * Its time never waits for its font (show-font.ts): a new timer has it in plain numbers soon, and one whose font was
 * changed goes on in the one it had. Nor for its pictures (making.ts): where none were made ahead, they are made a few in
 * every second frame, so nothing stands still behind them, and the show comes in over the time once all are there.
 */

/**
 * Whether its digits stand, `since` they changed, and will for a while: the first smaller frame makes its pictures anew,
 * which must hold none of them half-way.
 */
const digitsStand = (since: number): boolean =>
  !Number.isFinite(since) || (since % 1000 >= 450 && since % 1000 < 800);

const NOTHING = { drawing: 0, making: 0 };
/** Without a graphics chip it rests this long after a press in its window (LIVE's): what answers the press comes first. */
const ANSWER_MS = 100;
/** Once its pictures are here, its next ones are made in one frame of so many. */
const TURNS_EVERY = 4;
/** Where a frame takes longer than this (ms), those pictures have frames of their own: both in one held the page too long. */
const LONG_MS = 100;
/** What its pictures are made in. */
type Look = Pick<ShowFrame, 'w' | 'h' | 'font' | 'color' | 'numbers'>;
const sameLook = (a: Look, b: Look): boolean =>
  a.w === b.w &&
  a.h === b.h &&
  a.font === b.font &&
  a.color === b.color &&
  a.numbers.w === b.numbers.w &&
  a.numbers.h === b.numbers.h;
/**
 * Its pictures, what they are made in, and what it was drawn in before, which it keeps until they are made (null: none,
 * or on a canvas of another size); whether its time was seen alone, and when it came in over that (null: not yet).
 */
const NONE = {
  its: NONE_MADE,
  look: null as Look | null,
  before: null as Look | null,
  alone: false,
  from: null as number | null,
};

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
  // The font it was drawn in last ('': none yet), what was drawn (null: nothing yet; '': it is to be drawn again), and
  // whether that was asked for since the page's last frame; when its size was looked at, how many screen pixels wide it
  // was, and whether it is larger than a slow page's.
  const drawn = useRef({
    font: '',
    last: null as string | null,
    asked: false,
    sized: 0,
    seen: 0,
    large: false,
  });
  const made = useRef({ ...NONE });
  /**
   * Draws what is due (`asked`: whatever was drawn before), and says how long that took and what was made before it (ms):
   * a few of its first pictures, or of its next seconds' where there is no graphics chip. There it says which (`does`),
   * for one frame of an old computer has no time for both.
   */
  const paint = useCallback(
    (asked: boolean, does: 'both' | 'make' | 'draw' = 'both'): { drawing: number; making: number } => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || covered || hidden()) return NOTHING;
      const was = drawn.current;
      const now = engineNow();
      const chipless = drawsWithoutChip();
      let whole = asked;
      let kept = was.last !== null;
      // Looked at again each second: a screen going full, or LIVE dragged wider, changes no size of its own.
      const second = Math.floor(now / 1000);
      if (chipless && !pace.current.small) pace.current = { ...pace.current, small: true };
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
          kept = false;
        }
      }
      const frame = frameAt(now, canvas.width, canvas.height);
      // Its font as far as it is here, or the one it had until that is known; and with neither, soon the time alone.
      const font = fontHere(frame.font) ?? was.font;
      if (was.seen <= 0 || (font === '' && !fontLate(frame.font))) return NOTHING;
      was.font = font;
      const rests = still || pace.current.every === 0;
      const key = `${font}|${drawnFor(frame, rests)}`;
      // Another colour, font or size chosen while it is up: its pictures are made anew, a few at a time.
      const { w, h, color, numbers } = frame;
      const look = { w, h, font, color, numbers };
      const had = made.current;
      if (asked && had.look && !sameLook(look, had.look)) {
        const stood = had.from === null ? had.before : had.look;
        const before = stood?.w === w && stood.h === h ? stood : null;
        made.current = { ...NONE, alone: had.from === null && had.alone, before };
      }
      made.current.look = look;
      const waits = made.current.from === null && !clockHeld();
      if (rests && !whole && key === was.last && !waits) return NOTHING;
      was.last = key;
      was.asked = asked;
      // eslint-disable-next-line no-restricted-properties -- how long the drawing took: a length of time, not the time
      const from = performance.now();
      const as = (f: ShowFrame): ShowFrame => ({
        ...(rests ? standing(f) : f),
        ...(font !== '' && { font }),
      });
      const here = as(frame);
      if (font !== '' && does !== 'draw' && (waits || (!asked && !rests && chipless)))
        made.current.its = makeMore(made.current.its, ctx, show, now, (at) =>
          at === now ? here : as(frameAt(at, canvas.width, canvas.height)),
        );
      // eslint-disable-next-line no-restricted-properties -- as above
      const making = performance.now() - from;
      const { its, alone, before } = made.current;
      if (waits && its.to >= now) made.current.from = alone && !rests ? now : -Infinity;
      const late = font === '' || (waits && its.to < now);
      // What was drawn last stands for one frame more: nothing was made on this canvas (paint.ts, madeHere).
      if (kept && chipless && (does === 'make' || (asked && late && before))) {
        was.last = '';
        return { drawing: 0, making };
      }
      if (late && before) drawShow(ctx, show, { ...here, ...before });
      else if (late) {
        made.current.alone = true;
        drawTime(ctx, show, here);
      } else {
        // Making the pictures of this very moment has drawn it as well, but not without a graphics chip.
        if (!(waits && its.to === now) || chipless) drawShow(ctx, show, here);
        const come = (now - (made.current.from ?? -Infinity)) / AUDIENCE_TIMER_FADE_MS;
        if (come >= 0 && come < 1) comeIn(ctx, show, here, come);
      }
      // While the clock is held (tests alone): which moment this is.
      if (clockHeld()) canvas.dataset['moment'] = String(now);
      // eslint-disable-next-line no-restricted-properties -- as above
      const drawing = performance.now() - from - making;
      makeComing();
      // eslint-disable-next-line no-restricted-properties -- as above
      return { drawing, making: performance.now() - from - drawing };
    },
    [show, frameAt, width, height, still, covered],
  );
  // Another show may be a lighter one: how this page keeps up with it is not known yet.
  useLayoutEffect(() => {
    pace.current = FULL_PACE;
    made.current = { ...NONE };
  }, [show]);
  // At once as it goes up, and whenever anything of it is another; the page's frames go on from there.
  useLayoutEffect(() => {
    paint(true);
  }, [paint]);
  useEffect(() => {
    let frame = 0;
    let n = 0;
    let before: number | null = null;
    let gapBefore = 0;
    // What was spent on pictures in the frame before: it is not held against the timer's pace.
    let making = 0;
    const next = () => {
      if (!clockHeld()) frame = requestAnimationFrame(tick);
    };
    let pressed = -Infinity;
    const press = (event: Event) => {
      // Not again at once: while a key is held down it moves on between two rests.
      if (event.timeStamp - pressed > 2 * ANSWER_MS) pressed = event.timeStamp;
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', press, true);
    const tick = (at: number) => {
      n++;
      const waits = made.current.from === null;
      const chipless = drawsWithoutChip();
      const between = (waits || pace.current.every === 2) && n % 2 === 1;
      const gap = before === null ? 0 : at - before;
      // On an audience's screen without a chip, and only where one of its last two frames was long: each frame between
      // that is not left free is felt in the operator's window, where presses are answered.
      const apart =
        chipless && Math.max(gap, gapBefore) > LONG_MS && document.body.classList.contains('output');
      gapBefore = gap;
      const makes = waits
        ? between === apart
        : n % TURNS_EVERY === (apart && pace.current.every === 2 ? 1 : 0);
      // What was asked for since the last frame is in this one already.
      const rests =
        drawn.current.asked || (chipless && at - pressed < ANSWER_MS) || (between && !(apart && makes));
      const does = !chipless ? 'both' : !makes ? 'draw' : apart ? 'make' : 'both';
      const took = rests ? NOTHING : paint(false, does);
      drawn.current.asked = false;
      // Not judged while it is covered or the computer asks for less movement: nothing of it is in those frames. Nor
      // while its first pictures are made.
      if (before !== null && !still && !covered && !waits)
        pace.current = paceAfter(pace.current, at - before - making, took.drawing, drawn.current.large);
      before = at;
      ({ making } = took);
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
    const canvas = ref.current;
    if (canvas) sized.observe(canvas);
    // Taken from the graphics chip it is empty, and so are its pictures (store.ts): its time first, as it goes up.
    const anew = () => {
      made.current = { ...NONE };
      whole();
    };
    canvas?.addEventListener('contextlost', anew);
    canvas?.addEventListener('contextrestored', anew);
    return () => {
      canvas?.removeEventListener('contextlost', anew);
      canvas?.removeEventListener('contextrestored', anew);
      done();
      down();
      off();
      sized.disconnect();
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', press, true);
      cancelAnimationFrame(frame);
    };
  }, [show, paint, frameAt, still, covered]);
  useEffect(() => letGoWhenGone(ref.current), []);
  return (
    <canvas ref={ref} data-timer-show={show} aria-hidden="true" style={{ display: 'block', width, height }} />
  );
}
