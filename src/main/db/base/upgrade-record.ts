import { z } from 'zod';
import type { Db } from './database';

/*
 * The library's note of its last upgrade (app_meta, never a setting): the version it found, when it went through and
 * how often the upgraded library has quit on purpose since. openDatabase writes it in the upgrade's last migration's
 * transaction, so a failed upgrade notes nothing and one that went through always has it; the start counts the clean
 * quits and removes the copy from before the upgrade, the way back from it, only once the upgraded library is known
 * good (library/backup/upgrade-copies.ts, the owner's item 17). Kept in the library itself, so a backup and a restore carry
 * the note with the library it is about.
 */

/** Where the note is kept (app_meta). */
export const UPGRADE_RECORD_KEY = 'upgrade.last';

const recordSchema = z.object({
  /** The version the upgrade found: its copy is `<library>.v<from>.bak`. */
  from: z.number().int().positive(),
  /** When the upgrade went through, by this computer's clock (ms since 1970). */
  at: z.number(),
  /** The upgraded library's runs that quit on purpose, each as the start after it found it. */
  cleanRuns: z.number().int().min(0),
  /**
   * The run counted last (live-state's run id), so no run is counted twice; or the run before an upgrading or
   * restored start, so it is never counted.
   */
  counted: z.string().min(1).max(64).optional(),
  /** When the first clean quit was counted, by this computer's clock: the 14 days count from it too (review2 S2). */
  firstCounted: z.number().optional(),
  /** A clock behind `at` has been logged (once). */
  skewLogged: z.literal(true).optional(),
});

export type UpgradeRecord = z.infer<typeof recordSchema>;

const UPSERT =
  'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';

/** The note; null when there is none; 'unreadable' when one is there that cannot be read. */
export function readUpgradeRecord(db: Db): UpgradeRecord | null | 'unreadable' {
  const row = db.prepare('SELECT value FROM app_meta WHERE key = ?').get(UPGRADE_RECORD_KEY) as
    { value: string } | undefined;
  if (!row) return null;
  try {
    const record = recordSchema.safeParse(JSON.parse(row.value));
    return record.success ? record.data : 'unreadable';
  } catch {
    return 'unreadable';
  }
}

export function writeUpgradeRecord(db: Db, record: UpgradeRecord): void {
  db.prepare(UPSERT).run(UPGRADE_RECORD_KEY, JSON.stringify(record));
}

/** The copy it was about has gone: nothing is left to keep. */
export function forgetUpgradeRecord(db: Db): void {
  db.prepare('DELETE FROM app_meta WHERE key = ?').run(UPGRADE_RECORD_KEY);
}
