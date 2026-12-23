import { useContext, useEffect, useRef, useState } from 'react';
import { lookOf, showSize } from '../../../../shared/audience-timer';
import type { EngineState } from '../../../../shared/engine/state';
import type { Size } from '../../../../shared/scaling';
import { type AudienceTimerLook, showOf } from '../../../../shared/timer-look';
import type { TimerState } from '../../../../shared/timers';
import { engineNow } from '../clock';
import { ClockStyleContext } from '../clock-style';
import { drawsWithoutChip } from '../chipless';
import { framesAhead, showChanged, showStands, sinceChange } from './ahead';
import type { ShowFrame } from './frame';
import { keepAhead } from './let-go';
import { canvasSize, drawShow, hidden, showReady } from './paint';
import { drawnWithin } from './store';

/*
 * The pictures of the library's animated timers, made before one goes up (alpha.31, ahead.ts), at the very size this
 * page has them: a few of a frame's pictures at a time (store.ts drawnWithin), one show after another, while the page has
 * nothing to do, so that a press never waits long for them; and never while a video plays in it, something of the show
 * moves or has just changed, or a timer's animation is up.
 */

/** The newest ones of the library, at the most: the shows keep about as many pictures. */
const MOST_TIMERS = 3;
/** How long a page that is busy is left alone before it is looked at again; how long it makes pictures at a time, and rests. */
const BUSY_MS = 1000;
const TURN_MS = 15;
const PAUSE_MS = 20;

const busy = (): boolean => hidden() || !showStands(document, sinceChange(engineNow()));

/** Each draws its next frame, and says whether it has more; `later`: its page has no width, and it waits for one. */
type Left = 'more' | 'none' | 'later';
const jobs = new Set<() => Left>();
let asked = false;
function ask(ms: number): void {
  asked = true;
  // eslint-disable-next-line no-restricted-syntax -- only when pictures nobody sees yet are made: it decides no frame
  setTimeout(() => {
    // eslint-disable-next-line no-restricted-syntax -- the same: a moment in which the page has nothing to do
    requestIdleCallback(turn);
  }, ms);
}
function turn(): void {
  asked = false;
  const [job] = jobs;
  if (!job) return;
  if (busy()) {
    ask(BUSY_MS);
    return;
  }
  const left = job();
  if (left !== 'more') jobs.delete(job);
  // The others go first meanwhile.
  if (left === 'later') jobs.add(job);
  ask(left === 'later' ? BUSY_MS : PAUSE_MS);
}

export function ShowsAhead({
  show,
  timers,
  canvas,
  up,
}: {
  /** The show itself, another with each change. What is only drawn again (a clock, a video's last seconds) is none. */
  show: EngineState;
  timers: readonly TimerState[];
  canvas: Size;
  /** A timer is up, or going: the others wait. */
  up: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const style = useContext(ClockStyleContext);
  const now = useRef({ timers, style });
  useEffect(() => {
    now.current = { timers, style };
  });
  useEffect(() => {
    showChanged(engineNow());
  }, [show]);
  const [resized, setResized] = useState(0);
  useEffect(() => {
    const again = () => {
      setResized((n) => n + 1);
    };
    window.addEventListener('resize', again);
    return () => {
      window.removeEventListener('resize', again);
    };
  }, []);
  // What its pictures are made from; not where it stands: started, paused or reset it has the same ones.
  const wanted = JSON.stringify(
    timers
      .filter((t) => showOf(lookOf(t)) !== null)
      .slice(-MOST_TIMERS)
      .reverse()
      .map((t) => [t.id, t.kind, t.durationMs, t.targetTime, lookOf(t)]),
  );
  useEffect(() => {
    const looks = (JSON.parse(wanted) as unknown[][]).map((t) => t.at(-1) as AudienceTimerLook);
    return keepAhead(looks.flatMap((look) => showOf(look) ?? []));
  }, [wanted]);
  useEffect(() => {
    // A browser without idle moments (Safari's, on a phone) makes them as the timer goes up.
    if (up || typeof requestIdleCallback !== 'function') return;
    const ids = (JSON.parse(wanted) as [string][]).map(([id]) => id);
    let sheet: CanvasRenderingContext2D | null = null;
    let ready = false;
    let frames: ShowFrame[] | null = null;
    const over = () => {
      jobs.delete(job);
      if (sheet) sheet.canvas.width = sheet.canvas.height = 0;
      sheet = null;
    };
    const job = (): Left => {
      const timer = now.current.timers.find((t) => t.id === ids[0]);
      const look = timer && lookOf(timer);
      const show = look ? showOf(look) : null;
      if (!timer || !look || show === null) {
        over();
        return 'none';
      }
      const seen = (ref.current?.getBoundingClientRect().width ?? 0) * window.devicePixelRatio;
      if (seen <= 0) return 'later';
      if (frames === null) {
        const { width, height } = showSize(look, { width: canvas.width, height: canvas.height });
        const { w, h } = canvasSize((seen * width) / canvas.width, width, height, drawsWithoutChip());
        frames = framesAhead({ look, timer, style: now.current.style }, engineNow(), w, h);
        ready = false;
        void showReady(show, frames[0]?.font ?? '').then(() => {
          ready = true;
        });
        return 'more';
      }
      if (!ready) return 'more';
      const [frame] = frames;
      sheet ??= document.createElement('canvas').getContext('2d');
      if (frame && sheet) {
        const on = sheet;
        const { canvas: own } = on;
        // Without a graphics chip only its pictures are wanted: drawing the frame itself would hold the page for nothing.
        const chip = !drawsWithoutChip();
        const [w, h] = chip ? [frame.w, frame.h] : [1, 1];
        if (own.width !== w || own.height !== h) {
          own.width = w;
          own.height = h;
        }
        if (!drawnWithin(TURN_MS, () => drawShow(on, show, frame))) return 'more';
        // Asked for as a picture, the graphics chip draws it now, and not as the timer goes up; nobody waits for it.
        if (chip)
          void createImageBitmap(own).then(
            (made) => {
              made.close();
            },
            () => undefined,
          );
      }
      frames.shift();
      if (frames.length > 0) return 'more';
      frames = null;
      ids.shift();
      if (ids.length > 0) return 'more';
      over();
      return 'none';
    };
    if (ids.length > 0) jobs.add(job);
    if (!asked) ask(PAUSE_MS);
    return over;
  }, [wanted, up, resized, canvas.width, canvas.height]);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{ position: 'absolute', left: 0, top: 0, width: canvas.width, height: 0, visibility: 'hidden' }}
    />
  );
}
