import { mkdirSync, rmSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  ACCESS_CHECK_STATUSES,
  ACCESS_MODES,
  NO_ACTIVITY,
  type AccessActivity,
  type AccessCheckStatus,
  type AccessGrant,
  type AccessMode,
} from '../../shared/access/access-protocol';
import { syncFolderOfLater } from '../files/folder-sync';
import {
  readStateTwice,
  renameWhileWanted,
  type StateRead,
  throughLock,
  writePrivateBeside,
  writePrivateState,
} from '../files/state-file';

/*
 * This computer's way in (Session 54, E1): the Gmail, the grant and the secret the list gave when its token
 * was used, with the computer id it was made on, kept in Drashti's data folder (access.json, readable by
 * this computer's user only), written whole or not at all. Never the keychain: asking it at start blocks the
 * Intel build under Rosetta. Never the library, so never a backup. The computer id kept is only for saying
 * plainly that a data folder was copied from another computer: the list itself refuses another computer.
 *
 * It keeps too what each check sends: the last `at` (the next is never at or below it, whatever this
 * computer's clock does) and the totals since the token was used (minutes open, shows, streams, recordings,
 * imports: never content). And, so that Drashti may start without the internet within 15 days of an answer that
 * let it in (the owner's decisions of 28 and 29 Oct 2026), the last answer (what it said, when on this computer's clock,
 * the list's own time, the end of the length and the mode) and how long Drashti has run since without one. Since
 * Session 55 the answer is kept as the list signed it too: only that is believed at a start, so editing this file
 * changes neither the answer nor its mode, and its 15 days count from the check's own time, which the list signed.
 *
 * What the checks bring every 15 s is written off Main's thread while Drashti runs (`late`, alpha.33): each write waits
 * for the disk three times, a check has two or three of them, and it is the show that stood still meanwhile. A new way
 * in, and what waits as Drashti quits, are written at once, as everything is without `late`.
 */

export const ACCESS_FILE = 'access.json';

/** How long clear() waits for a file another program holds on Windows (ms): Drashti is quitting, so nothing plays. */
const CLEAR_WAITS_MS = [25, 50, 100, 250, 500, 1000];

export interface StoredAccess {
  v: 1;
  gmail: string;
  grantId: string;
  secret: string;
  /** The computer id this was made on (identity.ts). */
  computerId: string;
  owner: boolean;
  /** When the token was used, on this computer's clock (ms). */
  since: number;
  /** The last `at` sent with a signed call. */
  lastAt: number;
  /** Totals since the token was used. */
  activity: AccessActivity;
  /** The list's last answer to a check: let in or why not, heard when (this computer's clock), its own time, the end. */
  answer?: KeptAnswer;
  /** How long Drashti has run since that answer with none after it (the monotonic clock's time, ms). */
  offlineMs?: number;
  /**
   * The latest this computer's clock has said since that answer, at any call, answered or not; 0 as the answer is heard
   * (alpha.31). `lastAt` never goes back, so a date set ahead once would count as days without an answer for good.
   * None in a file from before: `lastAt` counts there, as it did.
   */
  clockSeen?: number;
}

export interface KeptAnswer {
  status: AccessCheckStatus;
  owner: boolean;
  /** This computer's clock when it was heard. */
  heardAt: number;
  /** The list's own time in it. */
  serverTime: number;
  /** When access ends by the list's clock, or null for no end. */
  endsAt: number | null;
  /** Pro or Simple, as it said (Session 55; none kept by Drashti 1.0.0-alpha.13). */
  mode?: AccessMode;
  /** The answer as the list signed it (Session 55): what a start believes, checked with the list's key. */
  signed?: { payload: string; sig: string };
}

const count = z.number().int().min(0).max(1e9);
const storedSchema = z.object({
  v: z.literal(1),
  gmail: z.string().min(3).max(254),
  grantId: z.string().regex(/^[0-9a-f]{32}$/u),
  secret: z.string().regex(/^[0-9a-f]{64}$/u),
  computerId: z.string().regex(/^[0-9a-f]{64}$/u),
  owner: z.boolean(),
  since: z.number().min(0),
  lastAt: z.number().min(0),
  activity: z.object({ minutes: count, shows: count, streams: count, recordings: count, imports: count }),
  answer: z
    .object({
      status: z.enum(ACCESS_CHECK_STATUSES),
      owner: z.boolean(),
      heardAt: z.number().min(0),
      serverTime: z.number().min(0),
      endsAt: z.number().min(0).nullable(),
      mode: z.enum(ACCESS_MODES).optional(),
      signed: z.object({ payload: z.string().max(8192), sig: z.string().max(2048) }).optional(),
    })
    .optional(),
  offlineMs: z.number().min(0).optional(),
  clockSeen: z.number().min(0).optional(),
}) satisfies z.ZodType<StoredAccess>;

/** A way in, as the list gave it, ready to keep. */
export function storedAccess(o: {
  grant: AccessGrant;
  computerId: string;
  owner: boolean;
  since: number;
}): StoredAccess {
  return {
    v: 1,
    gmail: o.grant.gmail,
    grantId: o.grant.grantId,
    secret: o.grant.secret,
    computerId: o.computerId,
    owner: o.owner,
    since: o.since,
    lastAt: 0,
    activity: { ...NO_ACTIVITY },
  };
}

/** The grant to sign calls with. */
export const grantOf = (s: StoredAccess): AccessGrant => ({
  gmail: s.gmail,
  grantId: s.grantId,
  secret: s.secret,
});

export class AccessStore {
  readonly file: string;
  private kept: StoredAccess | null = null;
  /** What the checks brought, not in place in the file yet: the newest only. */
  private waiting: StoredAccess | null = null;
  private writing: Promise<void> | null = null;

  /** `late`: hears why a write off Main's thread failed; the next save writes all of it again. */
  constructor(
    userData: string,
    private late: ((error: Error) => void) | null = null,
  ) {
    this.file = join(userData, ACCESS_FILE);
  }

  /** What is kept: missing (never let in here), unreadable or invalid (as state-file.ts says), or ok. */
  read(retryMs?: number): StateRead<StoredAccess> {
    const r = readStateTwice(
      this.file,
      (raw) => {
        const parsed = storedSchema.safeParse(raw);
        return parsed.success ? parsed.data : null;
      },
      retryMs,
    );
    this.kept = r.status === 'ok' ? r.value : null;
    return r;
  }

  /**
   * Kept whole or not at all: written beside, then moved into place. Remembered first (pairsafe27 PS3): when the write
   * fails (a full drive, a file held a moment by another program), the next save (a check's answer or time) writes all
   * of it, so the access a token gave this run still reaches the data folder once the folder takes writes again.
   */
  save(value: StoredAccess): void {
    const checked = storedSchema.parse(value);
    this.kept = checked;
    this.waiting = null;
    mkdirSync(dirname(this.file), { recursive: true });
    writePrivateState(this.file, JSON.stringify(checked, null, 2));
  }

  /** Quitting: what still waits is written now, and all from now on at once. */
  finish(): void {
    this.late = null;
    if (this.waiting) this.save(this.waiting);
  }

  /** The writes off Main's thread, done (tests). */
  settled(): Promise<void> {
    return this.writing ?? Promise.resolve();
  }

  /** Kept as save() does, off Main's thread while Drashti runs. */
  private saveSoon(value: StoredAccess): void {
    if (!this.late) {
      this.save(value);
      return;
    }
    this.kept = this.waiting = storedSchema.parse(value);
    this.writing ??= this.write().finally(() => {
      this.writing = null;
    });
  }

  /** One write at a time, the newest: one that something newer follows, or that was forgotten, never lands. */
  private async write(): Promise<void> {
    // Its own name: a save at once has its own.
    const beside = `${this.file}.tmp`;
    while (this.waiting) {
      const value = this.waiting;
      try {
        await mkdir(dirname(this.file), { recursive: true });
        await writePrivateBeside(beside, JSON.stringify(value, null, 2));
        if (this.waiting === value) {
          // The look and the move in one turn: a save at once is before it (and this one is dropped) or after it.
          await renameWhileWanted(beside, this.file, () => this.waiting === value);
          if (this.waiting === value) this.waiting = null;
          await syncFolderOfLater(this.file);
        }
      } catch (error) {
        if (this.waiting === value) {
          this.waiting = null;
          this.late?.(error as Error);
        }
      }
      await rm(beside, { force: true }).catch(() => undefined);
    }
  }

  /**
   * Forgotten: this computer is not let in by it any more. The file itself goes last, at one stroke: whatever stops
   * this before then has changed nothing. It was written a moment ago (whyNotForget), just when a Windows PC's
   * antivirus reads it: such a lock is waited out.
   */
  clear(): void {
    this.waiting = null;
    for (const file of [`${this.file}.tmp`, `${this.file}.writing`, this.file])
      throughLock(() => {
        rmSync(file, { force: true });
      }, CLEAR_WAITS_MS);
    this.kept = null;
  }

  /** Whether what is kept was made on this computer (a copied data folder's was not). */
  madeHere(computerId: string): boolean {
    return this.current()?.computerId === computerId;
  }

  /** The `at` for the next signed call: this computer's clock, but never at or below the last one sent. */
  nextAt(now: number): number {
    const s = this.current();
    const at = Math.max(Math.floor(now), (s?.lastAt ?? 0) + 1);
    // A file from before stays without it until the next answer: only its `lastAt` knows the days gone by.
    const seen = s?.clockSeen === undefined ? {} : { clockSeen: Math.max(s.clockSeen, Math.floor(now)) };
    if (s) this.saveSoon({ ...s, lastAt: at, ...seen });
    return at;
  }

  /** The list's answer to a check, kept (and the time without one, back to none: run, and by this computer's clock). */
  heard(answer: KeptAnswer): void {
    const s = this.current();
    if (s) this.saveSoon({ ...s, answer, offlineMs: 0, clockSeen: 0 });
  }

  /** How long Drashti has run since the last answer with none after it: never less than kept before. */
  offline(ms: number): void {
    const s = this.current();
    if (s) this.saveSoon({ ...s, offlineMs: Math.max(s.offlineMs ?? 0, Math.floor(ms)) });
  }

  /** More shows, streams, minutes…, added to the totals kept. Nothing more: written at once, to see that it can be. */
  add(more: Partial<AccessActivity>): AccessActivity {
    const s = this.current();
    if (!s) return { ...NO_ACTIVITY };
    const activity = { ...s.activity };
    for (const k of Object.keys(activity) as (keyof AccessActivity)[])
      activity[k] = Math.min(1e9, activity[k] + Math.max(0, Math.floor(more[k] ?? 0)));
    if (Object.keys(more).length === 0) this.save({ ...s, activity });
    else this.saveSoon({ ...s, activity });
    return activity;
  }

  private current(): StoredAccess | null {
    if (this.kept === null) this.read(0);
    return this.kept;
  }
}
