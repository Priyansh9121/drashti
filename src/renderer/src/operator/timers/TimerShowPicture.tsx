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
import { whenFree } from '../../ui/panels/when-free';

/*
 * One animation as a small picture in the timer's look (alpha.31): the show itself, drawn once with 7.6 s left, and,
 * pointed at, its last ten seconds and its end over and over. Its code comes with the shows', as the dialog opens.
 */

/**
 * Each show at rest in its own colours, as this picture draws it (alpha.32): forty scenes drawn as the dialog opened kept
 * an older computer busy for five seconds. In a timer's own colour or font it is drawn here, and also where its file
 * does not come.
 */
const stillOf = (show: TimerShow, { color, font }: Pick<AudienceTimerLook, 'color' | 'font'>) =>
  color === DEFAULT_TIMER_LOOK.color && font === DEFAULT_TIMER_LOOK.font
    ? new URL(`./gallery-stills/${show}.webp`, import.meta.url).href
    : null;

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
/** So long after it is gone its picture is let go of. */
const GONE_MS = 2000;

/**
 * The gallery's pictures rest one after another: one's files are loaded, and it is drawn before the next one's are asked
 * for, as only a few shows keep theirs (render/timer-shows/art.ts).
 */
let before = Promise.resolve();
/**
 * `wanted`: not when it is gone, or drawn otherwise, by the time it is its turn. `made`: all it is drawn from, a little at
 * a time as the window is free, so that no press waits for the gallery.
 */
function inTurn(
  wanted: () => boolean,
  ready: () => Promise<void>,
  made: () => boolean,
  draw: () => void,
): void {
  before = before.then(async () => {
    if (!wanted()) return;
    await ready();
    for (let drawn = false as boolean; !drawn && wanted();)
      await new Promise<void>((next) => {
        whenFree(() => {
          drawn = !wanted() || made();
          if (drawn && wanted()) draw();
          next();
        });
      });
  });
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
  // Gone, it holds no picture: React keeps the last thing it took away, and the gallery's 51 were 21 MB (alpha.33). Once
  // the gallery's exit, a copy of it, is over.
  useEffect(() => {
    const canvas = ref.current;
    return () => {
      window.setTimeout(() => {
        if (canvas && !canvas.isConnected) canvas.width = canvas.height = 0;
      }, GONE_MS);
    };
  }, []);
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
    const put = (its: (w: number, h: number) => void) => {
      const [w, h] = size();
      if (w === 0) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      its(w, h);
      onDrawn();
    };
    const draw = (left: number) => {
      put((w, h) => {
        drawShow(ctx, show, showMoment(shown, WHOLE_MS - left, w, h));
      });
    };
    let wanted = true;
    let frame = 0;
    let again = 0;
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
      inTurn(
        () => wanted,
        ready,
        () => {
          const [w, h] = size();
          aside ??= document.createElement('canvas').getContext('2d');
          return w === 0 || !aside || madeAhead(aside, show, showMoment(shown, WHOLE_MS - STILL_MS, w, h));
        },
        () => {
          draw(STILL_MS);
          if (!artHere(show)) again = window.setTimeout(rest, AGAIN_MS);
        },
      );
    };
    const still = stillOf(show, { color, font });
    if (playing) void ready().then(play);
    else if (still === null) rest();
    else {
      const file = new Image();
      file.src = still;
      file.decode().then(() => {
        whenFree(() => {
          if (!wanted) return;
          put((w, h) => {
            ctx.drawImage(file, 0, 0, w, h);
          });
        });
      }, rest);
    }
    return () => {
      wanted = false;
      window.clearTimeout(again);
      cancelAnimationFrame(frame);
    };
  }, [show, color, font, playing, onDrawn]);
  return <canvas ref={ref} data-show-picture={show} className="absolute inset-0 block size-full" />;
}
