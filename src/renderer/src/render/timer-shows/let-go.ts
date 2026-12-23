import type { TimerShow } from '../../../../shared/timer-look';
import { engineNow } from '../clock';
import { sinceChange } from './ahead';
import { holdArt, letGoArt } from './art';
import { letGoDrawings } from './store';

/*
 * A page keeps what the animated timers are drawn from (their drawings, store.ts, and their rendered pictures, art.ts)
 * for the show that is up and for those made ready for the next timers. What others left is let go a minute after they
 * were last drawn, so that one that comes back at once costs nothing: a little at a time, and never while a slide changes
 * or an animated timer moves.
 */

const GONE_MS = 60_000;
/** Canvas pixels at the most in one step, two full HD screens, and how long until the next. */
const STEP_PIXELS = 4e6;
const STEP_MS = 60;
/** How soon a page that was not at rest, or has some in their minute, is looked at again. */
const AGAIN_MS = 5000;
/** As ShowsAhead.tsx waits: what has just come moves for this long at the most. A video may play: nothing is drawn. */
const QUIET_MS = 3000;
const MOVES = '[data-transition], canvas[data-timer-show]';

/** When each show that has drawn anything here was last drawn, in how many places it is up, and those made ready. */
const drawnAt = new Map<TimerShow, number>();
const up = new Map<TimerShow, number>();
const ahead = new Set<readonly TimerShow[]>();
const wanted = (show: TimerShow): boolean =>
  (up.get(show) ?? 0) > 0 || Array.from(ahead).some((shows) => shows.includes(show));

let waits = false;
function look(ms: number): void {
  if (waits) return;
  waits = true;
  // eslint-disable-next-line no-restricted-syntax -- when what nobody sees is let go: it decides no frame
  setTimeout(letGo, ms);
}
function letGo(): void {
  waits = false;
  const now = engineNow();
  if (Math.abs(sinceChange(now)) < QUIET_MS || document.querySelector(MOVES) !== null) {
    look(AGAIN_MS);
    return;
  }
  const stays = (show: TimerShow): boolean =>
    wanted(show) || Math.abs(now - (drawnAt.get(show) ?? -Infinity)) < GONE_MS;
  letGoArt(stays);
  if (letGoDrawings(stays, STEP_PIXELS)) {
    look(STEP_MS);
    return;
  }
  for (const show of drawnAt.keys()) if (!stays(show)) drawnAt.delete(show);
  if (Array.from(drawnAt.keys()).some((show) => !wanted(show))) look(AGAIN_MS);
}

/** It is drawn now. */
export function drawnNow(show: TimerShow): void {
  drawnAt.set(show, engineNow());
  if (!waits && !wanted(show)) look(GONE_MS);
}

/** It goes up: all of its own stays until what comes back is called. `come`: its rendered pictures are here only now. */
export function holdShow(show: TimerShow, come: () => void): () => void {
  up.set(show, (up.get(show) ?? 0) + 1);
  const down = holdArt(show, come);
  return () => {
    down();
    up.set(show, (up.get(show) ?? 1) - 1);
    drawnNow(show);
  };
}

/** These are made ready for the next timers: theirs stay until what comes back is called. */
export function keepAhead(shows: readonly TimerShow[]): () => void {
  ahead.add(shows);
  return () => {
    ahead.delete(shows);
    look(GONE_MS);
  };
}
