import { useEffect, useRef } from 'react';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  type TimerShow,
} from '../../../../shared/messages-and-timers/timer-look';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { getCurrentEngineState } from '../../engine/engine-store';
import { somethingLive } from '../../engine/something-live';
import { END_MS } from '../../render/timer-shows/frame';
import { showMoment } from '../../render/timer-shows/moment';
import { artHere } from '../../render/timer-shows/art';
import { drawShow, madeAhead, showReady } from '../../render/timer-shows/paint';
import { watching31 } from '../../ui/lists/in-sight';
import { whenFree } from '../../ui/panels/when-free';

/*
 * One animation as a small picture in the timer's look (alpha.31): the show itself, drawn once with 7.6 s left, and,
 * pointed at, its last ten seconds and its end over and over. Its code comes with the shows', as the dialog opens.
 */

/** A countdown of five minutes, by a clock of its own that starts at 0. */
const WHOLE_MS = 300_000;
const COUNTDOWN: TimerState = {
  id: 'picture',
  name: '',
  kind: 'countdown',
  durationMs: WHOLE_MS,
  targetTime: null,
  allowsOverrun: false,
  startedAt: 0,
  elapsedMs: 0,
};
/** Where it stands, from where it plays, and how long its end is looked at before it begins again. */
const STILL_MS = 7600;
const LAST_MS = 10_000;
const AFTER_MS = 700;
/** Its rendered pictures did not come (a file another program holds): it is drawn again after this long, until they do. */
const AGAIN_MS = 6000;

/** One picture that waits to be drawn. */
interface Turn {
  /** Not when it is gone, or drawn otherwise, by the time it is its turn. */
  wanted: () => boolean;
  ready: () => Promise<void>;
  /** All it is drawn from, a little at a time; true once it is there. */
  made: () => boolean;
  draw: () => void;
  /** Whether it is in sight; null until the window has said. */
  seen: boolean | null;
}
/**
 * The gallery's pictures rest one after another: one's files are loaded, and it is drawn before the next one's are asked
 * for, as only a few shows keep theirs (render/timer-shows/art.ts). Those in sight go first (alpha.32: all forty were
 * drawn as the window opened, and for five seconds nothing in it moved smoothly on an older computer); the others follow
 * while the hand rests.
 */
const turns = new Set<Turn>();
const inSight = watching31(null, 90);
/** How long after its last movement, key or turn of the wheel a hand rests. */
const HAND_RESTS_MS = 400;
let handAt = -Infinity;
const hand = (): void => {
  handAt = performance.now();
};
const HAND = ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const;
/** The next one; null while the others wait for the hand, or for the window's word on what is in sight. */
function nextTurn(): Turn | null {
  let other: Turn | null = null;
  for (const turn of turns) {
    if (turn.seen) return turn;
    if (turn.seen === null) return null;
    other ??= turn;
  }
  return performance.now() - handAt > HAND_RESTS_MS ? other : null;
}
/** A piece of work a frame, as the window is free: a graphics chip that has yet to draw the last one is waited for. */
const free = (): Promise<void> =>
  new Promise((next) => {
    requestAnimationFrame(() => {
      whenFree(next);
    });
  });
let drawing = false;
async function drawTurns(): Promise<void> {
  if (drawing) return;
  drawing = true;
  for (const what of HAND) addEventListener(what, hand, { capture: true, passive: true });
  while (turns.size > 0) {
    await free();
    const turn = nextTurn();
    if (!turn) continue;
    await turn.ready();
    while (turn.wanted() && !turn.made()) await free();
    if (turn.wanted()) turn.draw();
    turns.delete(turn);
  }
  for (const what of HAND) removeEventListener(what, hand, { capture: true });
  drawing = false;
}
/** `canvas` is drawn as its turn comes. What comes back takes it off the list. */
function inTurn(canvas: Element, asked: Omit<Turn, 'seen'>): () => void {
  const turn: Turn = { ...asked, seen: null };
  turns.add(turn);
  const leave = inSight(canvas, (seen) => {
    turn.seen = seen;
  });
  void drawTurns();
  return () => {
    leave();
    turns.delete(turn);
  };
}
/** The sheet they are made on, which nobody sees. */
let aside: CanvasRenderingContext2D | null = null;

export function TimerShowPicture({
  show,
  color,
  font,
  playing,
  onDrawn,
}: Pick<AudienceTimerLook, 'color' | 'font'> & {
  show: TimerShow;
  playing: boolean;
  /** Its first picture is there (the same function each time). */
  onDrawn: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const shown = {
      look: { ...DEFAULT_TIMER_LOOK, color, font, warn: null },
      timer: COUNTDOWN,
      shownAt: 0,
      style: null,
    };
    const size = () => {
      const w = Math.round(canvas.clientWidth * window.devicePixelRatio);
      return [w, Math.round((w * 9) / 16)] as const;
    };
    const draw = (left: number) => {
      const [w, h] = size();
      if (w === 0) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      drawShow(ctx, show, showMoment(shown, WHOLE_MS - left, w, h));
      onDrawn();
    };
    let wanted = true;
    let frame = 0;
    let again = 0;
    let leave = (): void => undefined;
    const ready = () => showReady(show, showMoment(shown, 0, 2, 2).font);
    const play = () => {
      if (!wanted) return;
      // On from the picture it is, then all ten seconds each time.
      let from = STILL_MS;
      let start: number | null = null;
      frame = requestAnimationFrame(function step(now) {
        start ??= now;
        const left = from - (now - start);
        draw(Math.max(-END_MS, left));
        if (left < -END_MS - AFTER_MS) {
          from = LAST_MS;
          start = now;
          // Beside a live show it plays once and rests.
          const state = getCurrentEngineState();
          if (!state || somethingLive(state.layers)) {
            draw(STILL_MS);
            return;
          }
        }
        frame = requestAnimationFrame(step);
      });
    };
    const rest = () => {
      leave();
      leave = inTurn(canvas, {
        wanted: () => wanted,
        ready,
        made: () => {
          const [w, h] = size();
          aside ??= document.createElement('canvas').getContext('2d');
          return w === 0 || !aside || madeAhead(aside, show, showMoment(shown, WHOLE_MS - STILL_MS, w, h));
        },
        draw: () => {
          draw(STILL_MS);
          if (!artHere(show)) again = window.setTimeout(rest, AGAIN_MS);
        },
      });
    };
    if (playing) void ready().then(play);
    else rest();
    return () => {
      wanted = false;
      leave();
      window.clearTimeout(again);
      cancelAnimationFrame(frame);
    };
  }, [show, color, font, playing, onDrawn]);
  return <canvas ref={ref} data-show-picture={show} className="absolute inset-0 block size-full" />;
}
