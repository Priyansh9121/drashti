import type { CalendarDay, CalendarResult, CalendarView } from '../../shared/calendar/calendar';
import { localDateOf, nextMidnight } from '../../shared/calendar/calendar';
import type { CommandResult } from '../../shared/engine/commands';
import type { CalendarRepo } from '../db/show/calendar';

/*
 * Today's Samvat date and tithi (src/shared/calendar/calendar.ts), as the main
 * process keeps it: the loaded calendars' entry for today's date (by the
 * engine's clock, this computer's local date) goes into the engine's state,
 * again just after midnight and whenever a calendar is loaded or removed.
 * A date no calendar gives is null: the screens show nothing for it.
 */

export interface CalendarDeps {
  repo: CalendarRepo;
  engine: { setCalendar(day: CalendarDay | null): CommandResult };
  /** The engine's clock (Date.now). */
  now(): number;
  /** Run `run` after `ms`; returns a way to cancel it (setTimeout when left out). */
  schedule?: (ms: number, run: () => void) => () => void;
  /** The calendars or today's entry changed: the operator window is told. */
  changed(view: CalendarView): void;
  log(level: 'info' | 'warn', message: string): void;
}

/** A read the library refuses is tried again after this long. */
const AGAIN_MS = 60_000;

export class CalendarService {
  private cancelTimer: (() => void) | null = null;
  private disposed = false;
  private lastDate = '';

  constructor(private readonly deps: CalendarDeps) {
    this.refresh();
  }

  view(): CalendarView {
    return { calendars: this.deps.repo.list(), today: this.deps.repo.day(localDateOf(this.deps.now())) };
  }

  /** Today's entry into the engine, the operator window told, and the next look just after midnight. */
  refresh(): void {
    if (this.disposed) return;
    const now = this.deps.now();
    const date = localDateOf(now);
    const another = date !== this.lastDate;
    // Both before the library is read: a read it refuses is tried again in a minute, not at every look.
    this.lastDate = date;
    this.refreshIn(AGAIN_MS);
    const view = this.view();
    this.deps.engine.setCalendar(view.today);
    if (another) this.deps.log('info', `Calendar: ${view.today ? 'an entry' : 'no entry'} for today`);
    this.deps.changed(view);
    this.refreshIn(Math.max(1000, nextMidnight(now) + 500 - now));
  }

  private refreshIn(ms: number): void {
    this.cancelTimer?.();
    const schedule =
      this.deps.schedule ??
      ((wait: number, go: () => void) => {
        const t = setTimeout(go, wait);
        return () => {
          clearTimeout(t);
        };
      });
    this.cancelTimer = schedule(ms, () => {
      this.refresh();
    });
  }

  /** Asked as often as the clock is looked at (index.ts): another date than the last (a clock that was set) is taken at once. */
  look(): void {
    if (localDateOf(this.deps.now()) !== this.lastDate) this.refresh();
  }

  remove(id: string): CalendarResult {
    if (!this.deps.repo.remove(id)) return { ok: false, message: 'That calendar is no longer loaded.' };
    this.refresh();
    return { ok: true };
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer?.();
    this.cancelTimer = null;
  }
}
