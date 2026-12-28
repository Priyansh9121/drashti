import { randomUUID } from 'node:crypto';
import {
  type AudienceTimerLook,
  digitsOf,
  readTimerLook,
  spotOf,
  START_COUNTDOWN_LOOK,
  TIMER_DIGITS,
  type TimerDigits,
  withDigits,
  withoutSpot,
  withSpot,
} from '../../../shared/messages-and-timers/timer-look';
import type { TimerDefinition, TimerFields, TimerKind } from '../../../shared/messages-and-timers/timers';
import type { Db } from '../base/database';
import { Places } from '../places';
import { SettingsRepo } from '../base/settings';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * Each timer's look for the audience (Session 55, Part 15), by its id, in one setting beside the timers: no change to
 * the library's tables, so an older library reads whole (its timers have the default look) and an older Drashti
 * reading this library sees its timers as they were.
 */
const LOOKS = 'timer-looks';

/**
 * How the timers that are not in letters are drawn (alpha.31: dots, or an animation), by id, in a setting of their own
 * beside the looks: a Drashti before alpha.31 refuses a look with anything new in it and lets the whole of it go, so the
 * look is kept as it reads it.
 */
const DIGITS = 'timer-digits';
/** Where the timers stand that were put somewhere by hand (alpha.32), by id: apart from their looks for the same reason. */
const SPOTS = 'timer-spots';

interface TimerRow {
  id: string;
  name: string;
  kind: TimerKind;
  duration_ms: number | null;
  target_time: string | null;
  allows_overrun: number;
}

/** A length as a timer can have it: a backup from elsewhere may hold any (secread5), and none without end may count. */
const lengthOf = (ms: unknown): number =>
  typeof ms === 'number' && Number.isFinite(ms) ? Math.min(Math.max(ms, 0), 24 * 3_600_000) : 0;

const toTimer = (r: TimerRow, look: AudienceTimerLook | undefined): TimerDefinition => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  durationMs: lengthOf(r.duration_ms),
  targetTime: r.target_time,
  allowsOverrun: r.allows_overrun === 1,
  ...(look ? { look } : {}),
});

/** The timers the operator has made (how they count; whether they run is the engine's). */
export class TimerRepo {
  private readonly settings: SettingsRepo;
  private readonly places: Places;

  constructor(private readonly db: Db) {
    this.settings = new SettingsRepo(db);
    this.places = new Places(db, 'timers');
  }

  /** One of the two settings as it stands, by timer: what only a later Drashti can read too, so a save loses none. */
  private stored(key: string): Record<string, unknown> {
    const kept = this.settings.get(key);
    return typeof kept === 'object' && kept !== null && !Array.isArray(kept) ? { ...kept } : {};
  }

  /** The looks as they are kept, each read whole or left out (the default): letters, whatever they are drawn in. */
  private kept(): Record<string, AudienceTimerLook> {
    const out: Record<string, AudienceTimerLook> = {};
    for (const [id, value] of Object.entries(this.stored(LOOKS))) {
      const look = readTimerLook(value);
      if (look) out[id] = withDigits(look, 'letters');
    }
    return out;
  }

  /** How each timer that is not in letters is drawn, by id. */
  private digits(): Map<string, TimerDigits> {
    return new Map(
      Object.entries(this.stored(DIGITS)).flatMap(([id, value]) => {
        const digits = TIMER_DIGITS.find((d) => d === value);
        return digits && digits !== 'letters' ? [[id, digits] as const] : [];
      }),
    );
  }

  /** One timer's look kept (or let go, with null). */
  private keepLook(id: string, look: AudienceTimerLook | null): void {
    const { [id]: _look, ...looks } = this.stored(LOOKS);
    this.settings.set(LOOKS, look ? { ...looks, [id]: withoutSpot(withDigits(look, 'letters')) } : looks);
    const { [id]: stood, ...spots } = this.stored(SPOTS);
    if (look?.place === 'free') this.settings.set(SPOTS, { ...spots, [id]: spotOf(look) });
    else if (stood !== undefined) this.settings.set(SPOTS, spots);
    const { [id]: was, ...drawn } = this.stored(DIGITS);
    const digits = look ? digitsOf(look) : 'letters';
    if (digits === (was ?? 'letters')) return;
    this.settings.set(DIGITS, digits === 'letters' ? drawn : { ...drawn, [id]: digits });
  }

  list(): TimerDefinition[] {
    const looks = this.kept();
    const drawn = this.digits();
    const spots = new Map(Object.entries(this.stored(SPOTS)));
    const lookOf = (id: string): AudienceTimerLook | undefined => {
      const look = Object.hasOwn(looks, id) ? looks[id] : undefined;
      return look && withDigits(withSpot(look, spots.get(id)), drawn.get(id) ?? 'letters');
    };
    return (
      this.db
        .prepare('SELECT id, name, kind, duration_ms, target_time, allows_overrun FROM timers ORDER BY rowid')
        .all() as TimerRow[]
    ).map((r) => toTimer(r, lookOf(r.id)));
  }

  /** Made with its look in one transaction (pairsafe27 SHOULD-2): a look refused makes no timer. */
  create(fields: TimerFields, id: string = randomUUID()): string {
    this.db.transaction(() => {
      this.db
        .prepare(
          'INSERT INTO timers (rowid, id, name, kind, duration_ms, target_time, allows_overrun) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          this.places.of(id),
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
      // Countdown to the start's own look comes with each new time: how it is drawn stays as chosen (alpha.31). Only
      // that very object: a look a volunteer saves, letters too, is always a copy that came over IPC.
      const stays = fields.look === START_COUNTDOWN_LOOK ? this.digits().get(id) : undefined;
      if (changed && fields.look) this.keepLook(id, stays ? withDigits(fields.look, stays) : fields.look);
      return changed;
    })();
  }

  /**
   * A removed timer back as it was and where it was, by its id (alpha.31, Undo): rows, messages and stage layouts name
   * it by that.
   */
  put({ id, ...fields }: TimerDefinition): void {
    if (!this.update(id, fields)) this.create(fields, id);
  }

  /** Removed with its look in one transaction (pairsafe27 SHOULD-2): its look's write refused, it stays. */
  remove(id: string): boolean {
    return this.db.transaction(() => {
      const removed = this.places.remove(id);
      if (removed && [LOOKS, DIGITS, SPOTS].some((key) => Object.hasOwn(this.stored(key), id)))
        this.keepLook(id, null);
      return removed;
    })();
  }
}
