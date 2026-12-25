import { slideShowing } from '../slides/picture-look';
import type { EngineState } from './state';

/** What holds a moment by the computer's clock, in the show's state and in what Back, Oops and Put it back keep. */
const MOMENTS: ReadonlySet<string> = new Set([
  'at',
  'pausedAt',
  'shownAt',
  'since',
  'standardBandOff',
  'startedAt',
  'stepAt',
  'until',
]);
/** Smaller numbers under those names are lengths and places, never moments: this is in 1973. */
const FIRST_MOMENT = 1e11;

const isMoment = (key: string, value: unknown): value is number =>
  MOMENTS.has(key) && typeof value === 'number' && value > FIRST_MOMENT;

const startOf = (clip: unknown): number => (clip as { startMs?: number } | undefined)?.startMs ?? 0;
const atItsStart = (seek: unknown, startedAt: number, startMs: number): boolean => {
  const { at, toMs, ...more } = (seek ?? {}) as { at?: number; toMs?: number };
  return at === startedAt && toMs === startMs && Object.keys(more).length === 0;
};

/**
 * Moves every moment in what it is given by `by` ms. A file playing and a video input keep the moment they started, by
 * which every page knows them, so nothing is loaded again: a file is told instead that it was at its start point then
 * (its `seek`). Called again it gives the same object for the same one, so what the engine compares stays comparable.
 */
export function momentsMovedBy(by: number, done = new WeakMap<object, unknown>()): <T>(value: T) => T {
  /** A live zoom's word for the slide it is of, by when that came on (shared/slides/picture-look.ts); a background's stays. */
  const showing = (word: string): string => {
    const shownAt = /^slide:(\d+)$/u.exec(word)?.[1];
    return shownAt === undefined ? word : slideShowing(Number(shownAt) + by);
  };
  const move = (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) return value;
    const before = done.get(value);
    if (before !== undefined) return before;
    let out: unknown = value;
    if (Array.isArray(value)) {
      const moved = value.map(move);
      if (moved.some((v, i) => v !== value[i])) out = moved;
    } else {
      const from = value as Record<string, unknown>;
      const plays = 'mediaId' in from || 'inputId' in from;
      const to: Record<string, unknown> = {};
      for (const [key, v] of Object.entries(from))
        if (isMoment(key, v)) to[key] = plays && key === 'startedAt' ? v : v + by;
        else to[key] = key === 'showing' && typeof v === 'string' ? showing(v) : move(v);
      const { startedAt, clip } = from;
      const running = 'mediaId' in from && from['media'] !== 'image' && from['pausedAtMs'] === undefined;
      if (running && isMoment('startedAt', startedAt) && !from['seek'])
        to['seek'] = { at: startedAt + by, toMs: startOf(clip) };
      // Told so already, and that is when it started again: as if it had never been told.
      else if (
        running &&
        isMoment('startedAt', startedAt) &&
        atItsStart(to['seek'], startedAt, startOf(clip))
      )
        delete to['seek'];
      if (Object.keys(from).some((key) => to[key] !== from[key]) || !from['seek'] !== !to['seek']) out = to;
    }
    done.set(value, out);
    return out;
  };
  return <T>(value: T): T => move(value) as T;
}

/**
 * The show as one page draws it (alpha.31): by a time that nobody sets. Each message says how far Main's clock has been
 * set in all since this run began (`clockSet`), every moment in the state moved with it; the page takes that off again,
 * here from the state and in its own clock (renderer/src/render/timer/clock.ts), in one step. So to a page nothing happened:
 * what it knows by when it went up (a slide's showing, a sound's, a lower third's), a transition half way, a video, all
 * stay as they are, and are the same objects. What shows the time of day itself adds it (shared/messages-and-timers/wall-clock.ts).
 */
export class PageTime {
  private clockSet = 0;
  private done = new WeakMap<object, unknown>();
  private move: (<T>(value: T) => T) | null = null;
  private last: EngineState | null = null;

  of(state: EngineState, clockSet: number): EngineState {
    if (clockSet !== this.clockSet) {
      this.clockSet = clockSet;
      this.done = new WeakMap();
      this.move = momentsMovedBy(-clockSet, this.done);
      this.keep(state, this.last);
    }
    this.last = this.move ? this.move(state) : state;
    return this.last;
  }

  /** Whatever comes out as it was drawn before is that same object. */
  private keep(is: unknown, was: unknown): void {
    if (typeof is !== 'object' || typeof was !== 'object' || !is || !was || this.done.has(is)) return;
    const [a, b] = [is as Record<string, unknown>, was as Record<string, unknown>];
    for (const key of Object.keys(a)) this.keep(a[key], b[key]);
    const out = this.move?.(is) as Record<string, unknown>;
    const keys = Object.keys(out);
    if (
      Array.isArray(out) === Array.isArray(was) &&
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && Object.is(out[key], b[key]))
    )
      this.done.set(is, was);
  }
}
