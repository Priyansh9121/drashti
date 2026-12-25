import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Db } from '../../db/base/database';
import { LATEST_VERSION, openDatabase } from '../../db/base/database';
import { DeviceRepo } from '../../db/show/devices';
import { MIGRATIONS, schemaVersion } from '../../db/base/migrate';
import { applyPendingRestore, backupLibrary, LIBRARY_FILE, requestRestore } from './backup';
import { keepAccessAfterRestore } from './restore-access';

/*
 * Announcements from phones were taken out after alpha.25 (migration 95). A backup alpha.25 made (schema 94) with its
 * queue of announcements, an Announcements phone and the poster link still restores: the restored library is upgraded
 * as it opens, the queue and those devices go, and who may connect is today's Remote and Stage phones, as for any
 * restore (SEC-6). Made-up token hashes and placeholder names only.
 */

const hash = (c: string) => c.repeat(64);

function device(db: Db, id: string, kind: string, token: string, poster = 0): void {
  db.prepare('INSERT INTO network_devices (id, name, kind, token_hash, poster) VALUES (?, ?, ?, ?, ?)').run(
    id,
    `Placeholder ${id}`,
    kind,
    hash(token),
    poster,
  );
}

/** An alpha.25 library (schema 94) as a backup holds it, then a library of today restored over by it. */
async function restoredFromAlpha25() {
  const old = mkdtempSync(join(tmpdir(), 'drashti-a25-library-'));
  const v94 = openDatabase(
    join(old, LIBRARY_FILE),
    MIGRATIONS.filter((m) => m.version <= 94),
  );
  device(v94, 'phone-a', 'remote', 'a');
  device(v94, 'tablet-b', 'stage', 'b');
  device(v94, 'sender', 'announcements', 's');
  device(v94, 'poster', 'announcements', 'p', 1);
  const announcement = v94.prepare(
    `INSERT INTO announcements (id, text, sent_text, from_name, minutes, device_id, device_name, status, sent_at)
     VALUES (?, 'Placeholder words', 'Placeholder words', 'Placeholder volunteer', 5, ?, ?, ?, '2026-11-01T11:00:00.000Z')`,
  );
  announcement.run('a-1', 'sender', 'Placeholder sender', 'waiting');
  announcement.run('a-2', 'poster', 'Placeholder poster', 'showing');
  expect(schemaVersion(v94)).toBe(94);
  const saved = await backupLibrary(v94, mkdtempSync(join(tmpdir(), 'drashti-a25-backups-')), {
    mediaDir: null,
    app: '1.0.0-alpha.25',
    schema: 94,
    now: new Date(2026, 11, 1, 9),
  });
  v94.close();

  const dir = mkdtempSync(join(tmpdir(), 'drashti-a25-today-'));
  const today = openDatabase(join(dir, LIBRARY_FILE));
  device(today, 'phone-a', 'remote', 'a');
  device(today, 'phone-c', 'remote', 'c');
  today.close();

  requestRestore(dir, saved.folder);
  const outcome = applyPendingRestore(dir, {
    schema: LATEST_VERSION,
    app: '1.0.0',
    now: new Date(2026, 11, 2, 9),
  });
  if (!outcome.restored) throw new Error(`not restored: ${String(outcome.message)}`);
  return { dir, kept: join(dir, 'Backups', outcome.keptIn, LIBRARY_FILE) };
}

describe('restoring an alpha.25 backup after announcements were taken out', () => {
  it('upgrades the restored library: the queue, the Announcements phone and the poster go; today’s phones are kept', async () => {
    const { dir, kept } = await restoredFromAlpha25();
    const db = openDatabase(join(dir, LIBRARY_FILE));
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    expect(
      db
        .prepare("SELECT name FROM sqlite_master WHERE name IN ('announcements', 'announcements_by_status')")
        .all(),
    ).toEqual([]);
    // As restored and upgraded: the backup's Remote and Stage devices only.
    expect(db.prepare('SELECT id FROM network_devices ORDER BY id').all()).toEqual([
      { id: 'phone-a' },
      { id: 'tablet-b' },
    ]);
    // Then who may connect is today's (SEC-6): A kept, C paired since, B removed since.
    expect(keepAccessAfterRestore(db, kept)).toEqual({ ok: true, phones: 2, nodes: 0, refused: 1 });
    expect(
      new DeviceRepo(db)
        .list()
        .map((d) => d.id)
        .sort(),
    ).toEqual(['phone-a', 'phone-c']);
    expect(
      db
        .prepare("SELECT count(*) AS n FROM network_devices WHERE kind = 'announcements' OR poster <> 0")
        .get(),
    ).toEqual({ n: 0 });
    db.close();
  });
});
