import type { DeckSlide } from '../../shared/decks/deck';
import { type ChangeAhead, isChangeAhead } from '../../shared/decks/phase2-transition-registry';
import {
  NOTHING_POINTED,
  type PointAt,
  type PointAtRow,
  type Pointed,
  type PointedClip,
  pointedClip,
  samePointed,
} from '../../shared/playlists/point-ahead';

/*
 * The deck slide the operator points at, told to every screen that loads ahead (C3, Session 58: Q57-26;
 * shared/playlists/point-ahead.ts). The operator window says which slide's row the pointer rests on (or null); this works out
 * that slide's first clip and where a click starts it, and tells the screens (each output's Preloader, a node's too)
 * only when that changes. Never while this computer is short of memory: then the screens are told none, at once, and
 * again every few seconds while a clip is loaded ahead, so one already loaded is let go of when memory runs short.
 * And the lower third or the timer whose row it came to last (alpha.31), the slide changes of the presentations it has
 * open, and whether the stream or a recording runs.
 */

/** What cannot be asked now (a library, the system's own numbers) is none: nothing here stops what is done beside it. */
function or<T>(none: T, ask: () => T): T {
  try {
    return ask();
  } catch {
    return none;
  }
}

/** How often memory is looked at again while a clip is loaded ahead (ms). */
export const MEMORY_CHECK_MS = 5000;
/** What is open is read for so long at once (ms). */
const PORTION_MS = 3;

/** What the operator's window has open: a presentation, a playlist, or both. */
export interface OpenNow {
  presentationId: string | null;
  playlistId: string | null;
}

export interface PointAheadDeps {
  /** The deck of the slide a click on this row puts up (the engine's own order of slides), or undefined. */
  deckAt: (target: PointAt) => DeckSlide | undefined;
  /** Whether this computer has memory to spare to load a clip ahead now, or, let go of for want of it, `again`. */
  room: (again: boolean) => boolean;
  /** The style of the saved lower third with this id. */
  styleOf: (id: string) => string | null;
  /** The kinds of slide change in what is open, a little read at each step. */
  changesIn: (open: OpenNow) => Iterable<string | null>;
  /** Whether the stream or a recording runs now. */
  onAir: () => boolean;
  /** Tell every screen that loads ahead what to load for the pointer. */
  tell: (pointed: Pointed) => void;
  /** Timers (tests give their own). */
  every?: (fn: () => void, ms: number) => () => void;
}

const realEvery = (fn: () => void, ms: number): (() => void) => {
  const timer = setInterval(fn, ms);
  return () => {
    clearInterval(timer);
  };
};

export class PointAhead {
  /** What the pointer is on, as last said: kept so memory coming back loads it again. */
  private wanted: PointedClip | null = null;
  private row: Pick<Pointed, 'style' | 'timerId'> = NOTHING_POINTED;
  /** What is open, and the slide changes in it. */
  private open: OpenNow = { presentationId: null, playlistId: null };
  private changes: readonly ChangeAhead[] = [];
  /** What the screens were last told. */
  private told = NOTHING_POINTED;
  private stopWatching: (() => void) | null = null;
  /** Memory ran short: at the very limit it would be let go of and loaded again every few seconds. */
  private short = false;

  constructor(private readonly deps: PointAheadDeps) {}

  /** The operator's pointer on a slide's row (null: on none), or what else it came to. */
  point(target: PointAt | PointAtRow | null): void {
    if (target && !('slideIndex' in target)) {
      if ('presentationId' in target) {
        this.opened(target);
        return;
      }
      this.row = {
        ...this.row,
        ...('timerId' in target ? target : { style: or(null, () => this.deps.styleOf(target.lowerThirdId)) }),
      };
      this.update();
      return;
    }
    // A presentation that cannot be read now is pointed at as nothing: a click on it says why, as before.
    this.wanted = pointedClip(target ? or(undefined, () => this.deps.deckAt(target)) : undefined);
    this.update();
  }

  /** The operator's window has another presentation or playlist open; or none (null). */
  opened(open: Partial<OpenNow>): void {
    this.open = { ...this.open, ...open };
    void this.read();
  }

  /**
   * The slide changes of what is open that take a while to be made ready, read again: one may have been chosen just now.
   * In small portions, so that no press waits for a heavy presentation or a long playlist.
   */
  async read(): Promise<void> {
    // Its own from here: one that is read again, or closed, takes this one's place.
    const open = (this.open = { ...this.open });
    const all = new Set<ChangeAhead>();
    let since = performance.now();
    try {
      for (const kind of this.deps.changesIn(open)) {
        if (kind !== null && isChangeAhead(kind)) all.add(kind);
        if (performance.now() - since < PORTION_MS) continue;
        await new Promise(setImmediate);
        if (open !== this.open) return;
        since = performance.now();
      }
    } catch {
      // What cannot be read has none, or those found before it.
    }
    this.changes = [...all];
    this.update();
  }

  /** What the screens are loading ahead for the pointer now. */
  current(): Pointed {
    return this.told;
  }

  /** At quit: nothing more is said, and memory is no longer watched. */
  stop(): void {
    this.wanted = null;
    this.row = NOTHING_POINTED;
    this.open = { presentationId: null, playlistId: null };
    this.changes = [];
    this.stopWatching?.();
    this.stopWatching = null;
  }

  /** Said again where anything of it is another: memory, the stream. */
  update(): void {
    const any = this.changes.length > 0 || (this.wanted ?? this.row.style ?? this.row.timerId) !== null;
    this.short = any && !or(false, () => this.deps.room(this.short));
    const { clip, style, timerId, changes } =
      any && !this.short ? { ...this.row, clip: this.wanted, changes: this.changes } : NOTHING_POINTED;
    const next = { clip, style, timerId, changes, onAir: this.deps.onAir() };
    if (!samePointed(next, this.told)) {
      this.told = next;
      or(null, () => {
        this.deps.tell(next);
        return null;
      });
    }
    // While any is wanted, memory is looked at again now and then: let go of when short, loaded when back.
    if (any && !this.stopWatching)
      this.stopWatching = (this.deps.every ?? realEvery)(() => {
        this.update();
      }, MEMORY_CHECK_MS);
    else if (!any && this.stopWatching) {
      this.stopWatching();
      this.stopWatching = null;
    }
  }
}
