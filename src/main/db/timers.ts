import { randomUUID } from 'node:crypto';
import {
  type AudienceTimerLook,
  digitsOf,
  readTimerLook,
  START_COUNTDOWN_LOOK,
  withDigits,
} from '../../shared/timer-look';
import type { TimerDefinition, TimerFields, TimerKind } from '../../shared/timers';
import type { Db } from './database';
import { SettingsRepo } from './settings';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * Each timer's look for the audience (Session 55, Part 15), by its id, in one setting beside the timers: no change to
 * the library's tables, so an older library reads whole (its timers have the default look) and an older Drashti
 * reading this library sees its timers as they were.
 */
const LOOKS = 'timer-looks';

/**
 * The timers drawn in dots (alpha.31), by id, in a setting of their own beside the looks: a Drashti before alpha.31
 * refuses a look with anything new in it and lets the whole of it go, so the look is kept as it reads it.
 */
const DOTTED = 'timer-dots';

interface TimerRow {
  id: string;
  name: string;
  kind: TimerKind;
  duration_ms: number | null;
  target_time: string | null;
  allows_overrun: number;
}

const toTimer = (r: TimerRow, look: AudienceTimerLook | undefined): TimerDefinition => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  durationMs: r.duration_ms ?? 0,
  targetTime: r.target_time,
  allowsOverrun: r.allows_overrun === 1,
  ...(look ? { look } : {}),
});

/** The timers the operator has made (how they count; whether they run is the engine's). */
export class TimerRepo {
  private readonly settings: SettingsRepo;

  constructor(private readonly db: Db) {
    this.settings = new SettingsRepo(db);
  }

  /** The looks as they are kept, each read whole or left out (the default): letters, whatever they are drawn in. */
  private kept(): Record<string, AudienceTimerLook> {
    const kept = this.settings.get(LOOKS);
    if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return {};
    const out: Record<string, AudienceTimerLook> = {};
    for (const [id, value] of Object.entries(kept)) {
      const look = readTimerLook(value);
      if (look) out[id] = withDigits(look, 'letters');
    }
    return out;
  }

  /** The ids of the timers drawn in dots. */
  private dotted(): string[] {
    const kept = this.settings.get(DOTTED);
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : [];
  }

  /** One timer's look kept (or let go, with null). */
  private keepLook(id: string, look: AudienceTimerLook | null): void {
    const looks = Object.entries(this.kept()).filter(([kept]) => kept !== id);
    this.settings.set(
      LOOKS,
      Object.fromEntries(look ? [...looks, [id, withDigits(look, 'letters')]] : looks),
    );
    const was = this.dotted();
    const dots = look !== null && digitsOf(look) === 'dots';
    if (dots !== was.includes(id))
      this.settings.set(DOTTED, dots ? [...was, id] : was.filter((kept) => kept !== id));
  }

  list(): TimerDefinition[] {
    const looks = this.kept();
    const dotted = new Set(this.dotted());
    const lookOf = (id: string): AudienceTimerLook | undefined => {
      const look = Object.hasOwn(looks, id) ? looks[id] : undefined;
      return look && dotted.has(id) ? withDigits(look, 'dots') : look;
    };
    return (
      this.db
        .prepare('SELECT id, name, kind, duration_ms, target_time, allows_overrun FROM timers ORDER BY rowid')
        .all() as TimerRow[]
    ).map((r) => toTimer(r, lookOf(r.id)));
  }

  /** Made with its look in one transaction (pairsafe27 SHOULD-2): a look refused makes no timer. */
  create(fields: TimerFields): string {
    const id = randomUUID();
    this.db.transaction(() => {
      this.db
        .prepare(
          'INSERT INTO timers (id, name, kind, duration_ms, target_time, allows_overrun) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          id,
          fields.name,
          fields.kind,
          fields.durationMs,
          fields.targetTime,
          fields.allowsOverrun ? 1 : 0,
        );
      if (fields.look) this.keepLook(id, fields.look);
    })();
    return id;
  }

  /**
   * Its fields changed; its look too when given (left out, the one it has stays). One transaction (pairsafe27
   * SHOULD-2): a look refused leaves the timer as it was.
   */
  update(id: string, fields: TimerFields): boolean {
    return this.db.transaction(() => {
      const changed =
        this.db
          .prepare(
            `UPDATE timers SET name = ?, kind = ?, duration_ms = ?, target_time = ?, allows_overrun = ?, updated_at = ${NOW}
              WHERE id = ?`,
          )
          .run(
            fields.name,
            fields.kind,
            fields.durationMs,
            fields.targetTime,
            fields.allowsOverrun ? 1 : 0,
            id,
          ).changes === 1;
      // Countdown to the start's own look comes with each new time: letters or dots stays as chosen (alpha.31). Only
      // that very object: a look a volunteer saves, letters too, is always a copy that came over IPC.
      const dots = fields.look === START_COUNTDOWN_LOOK && this.dotted().includes(id);
      if (changed && fields.look) this.keepLook(id, dots ? withDigits(fields.look, 'dots') : fields.look);
      return changed;
    })();
  }

  /** Removed with its look in one transaction (pairsafe27 SHOULD-2): its look's write refused, it stays. */
  remove(id: string): boolean {
    return this.db.transaction(() => {
      const removed = this.db.prepare('DELETE FROM timers WHERE id = ?').run(id).changes === 1;
      if (removed && (Object.hasOwn(this.kept(), id) || this.dotted().includes(id))) this.keepLook(id, null);
      return removed;
    })();
  }
}
