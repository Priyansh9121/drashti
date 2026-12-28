import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { lookOf, showSize } from '../../../../shared/messages-and-timers/audience-timer';
import type { EngineState } from '../../../../shared/engine/state';
import type { Size } from '../../../../shared/screens/scaling';
import { type AudienceTimerLook, showOf } from '../../../../shared/messages-and-timers/timer-look';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { engineNow } from '../timer/clock';
import { ClockStyleContext } from '../timer/clock-style';
import { drawsWithoutChip } from '../lower-third/chipless';
import { onPointed, pointedNow } from '../warm-up/pointed';
import { type Left, whenStill } from '../warm-up/when-still';
import { framesAhead, showChanged } from './ahead';
import type { ShowFrame } from './frame';
import { keepAhead } from './let-go';
import { canvasSize, madeAhead, showReady } from './paint';

/*
 * The pictures of the library's animated timers, made before one goes up (alpha.31, ahead.ts), at the very size this
 * page has them: a few of a frame's pictures at a time (store.ts drawnWithin), one show after another, while the show
 * stands still (when-still.ts), so that a press never waits long for them; and never while a timer's animation is up.
 * The one whose row the operator comes to goes before the others, whatever plays.
 */

const chosenTimer = (): string | null => pointedNow().timerId;

/**
 * The one whose row the operator comes to, else the one made or changed last: one alone, as each page holds some 150 MB for
 * it (alpha.32: three of them were half of all that Drashti had in memory, with nothing up). Another one goes up as soon:
 * its time stands at once, and its picture comes in behind it (TimerShowStage.tsx).
 */
const MOST_TIMERS = 1;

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
  const chosen = useSyncExternalStore(onPointed, chosenTimer, chosenTimer);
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
  const newest = timers.filter((t) => showOf(lookOf(t)) !== null).reverse();
  const all = newest.map((t) => JSON.stringify([t.id, t.kind, t.durationMs, t.targetTime, lookOf(t)]));
  // As they were made or changed, the last one first.
  const [lately, setLately] = useState(all);
  if (all.length !== lately.length || all.some((t) => !lately.includes(t)))
    setLately([...all.filter((t) => !lately.includes(t)), ...lately.filter((t) => all.includes(t))]);
  const first = lately.find((t) => (JSON.parse(t) as [string])[0] === chosen);
  const wanted = `[${[...(first ? [first] : []), ...lately.filter((t) => t !== first)].slice(0, MOST_TIMERS).join()}]`;
  useEffect(() => {
    const looks = (JSON.parse(wanted) as unknown[][]).map((t) => t.at(-1) as AudienceTimerLook);
    return keepAhead(looks.flatMap((look) => showOf(look) ?? []));
  }, [wanted]);
  useEffect(() => {
    if (up) return;
    const ids = (JSON.parse(wanted) as [string][]).map(([id]) => id);
    let sheet: CanvasRenderingContext2D | null = null;
    let ready = false;
    let frames: ShowFrame[] | null = null;
    const rest = () => {
      if (sheet) sheet.canvas.width = sheet.canvas.height = 0;
      sheet = null;
    };
    const turn = (): Left => {
      const timer = now.current.timers.find((t) => t.id === ids[0]);
      const look = timer && lookOf(timer);
      const show = look ? showOf(look) : null;
      if (!timer || !look || show === null) return 'none';
      const seen = (ref.current?.getBoundingClientRect().width ?? 0) * window.devicePixelRatio;
      // Its page has no width yet.
      if (seen <= 0) return 'later';
      if (frames === null) {
        const { width, height } = showSize(look, { width: canvas.width, height: canvas.height });
        const { w, h } = canvasSize((seen * width) / canvas.width, width, height, drawsWithoutChip());
        frames = framesAhead({ look, timer, style: now.current.style }, engineNow(), w, h);
        // Shown before they are all there, it has at least those that it goes up with.
        if (ids[0] === chosen) frames.unshift(...frames.slice(-3));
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
        if (!madeAhead(sheet, show, frame)) return 'more';
        // Asked for as a picture, the graphics chip draws it now, and not as the timer goes up; nobody waits for it.
        if (!drawsWithoutChip())
          void createImageBitmap(sheet.canvas).then(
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
      return ids.length > 0 ? 'more' : 'none';
    };
    if (ids.length === 0) return;
    return whenStill({ chip: true, turn, rest, now: () => chosen !== null && ids[0] === chosen });
  }, [wanted, chosen, up, resized, canvas.width, canvas.height]);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{ position: 'absolute', left: 0, top: 0, width: canvas.width, height: 0, visibility: 'hidden' }}
    />
  );
}
