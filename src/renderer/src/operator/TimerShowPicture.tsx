import { useEffect, useRef } from 'react';
import { type AudienceTimerLook, DEFAULT_TIMER_LOOK, type TimerShow } from '../../../shared/timer-look';
import type { TimerState } from '../../../shared/timers';
import { getCurrentEngineState } from '../engine/engine-store';
import { somethingLive } from '../engine/something-live';
import { letGo } from '../render/timer-shows/art';
import { END_MS } from '../render/timer-shows/frame';
import { showMoment } from '../render/timer-shows/moment';
import { drawShow, showReady } from '../render/timer-shows/paint';
import { whenFree } from '../ui/when-free';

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

/**
 * The gallery's pictures rest one after another: one's files are loaded, and it is drawn before the next one's are asked
 * for, as only a few shows keep theirs (render/timer-shows/art.ts).
 */
let before = Promise.resolve();
/** How many of the gallery's pictures are on the page. */
let here = 0;
/** Once the gallery has closed, nothing here needs the rendered pictures but what is up in LIVE. */
const leave = (): void => {
  if (here === 0) letGo(0);
};
/** `wanted`: not when it is gone, or drawn otherwise, by the time it is its turn. */
function inTurn(wanted: () => boolean, ready: () => Promise<void>, draw: () => void): void {
  before = before.then(async () => {
    if (!wanted()) return;
    await ready();
    // Closed while its files were on their way.
    if (!wanted()) {
      leave();
      return;
    }
    await new Promise<void>((done) => {
      whenFree(() => {
        try {
          if (wanted()) draw();
        } finally {
          done();
        }
      });
    });
  });
}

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
    here++;
    return () => {
      here--;
      leave();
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
    const draw = (left: number) => {
      const w = Math.round(canvas.clientWidth * window.devicePixelRatio);
      if (w === 0) return;
      const h = Math.round((w * 9) / 16);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      drawShow(ctx, show, showMoment(shown, WHOLE_MS - left, w, h));
      onDrawn();
    };
    let wanted = true;
    let frame = 0;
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
    if (playing) void ready().then(play);
    else
      inTurn(
        () => wanted,
        ready,
        () => {
          draw(STILL_MS);
        },
      );
    return () => {
      wanted = false;
      cancelAnimationFrame(frame);
    };
  }, [show, color, font, playing, onDrawn]);
  return <canvas ref={ref} data-show-picture={show} className="absolute inset-0 block size-full" />;
}
