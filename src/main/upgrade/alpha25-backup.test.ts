import Database from 'better-sqlite3';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SCHEDULED_FOLDER } from '../../shared/library/backups';
import type { PooledHooks } from '../backup/pooled';
import { pooledBackup } from '../backup/pooled';
import { LATEST_VERSION, openDatabase } from '../db/base/database';
import { DeviceRepo } from '../db/show/devices';
import { schemaVersion } from '../db/base/migrate';
import { UPGRADE_RECORD_KEY } from '../db/base/upgrade-record';
import {
  applyPendingRestore,
  checkBackup,
  LIBRARY_FILE,
  MEDIA,
  readNote,
  requestRestore,
} from '../library/backup/backup';
import { keepAccessAfterRestore } from '../library/backup/restore-access';
import { hashToken } from '../network/server/tokens';
import {
  ALPHA25,
  ALPHA25_MEDIA_FILES,
  ALPHA25_SCHEMA,
  writeAlpha25Library,
  writeAlpha25Media,
} from './testing/alpha25';
import { changedSince, librarySnapshot, rowsOf } from './testing/snapshot';

/*
 * A scheduled backup alpha.25 made the evening before the update (its library at schema 94, with its media in the
 * shared folder beside it), restored by this build after the update: refused nowhere, its library upgraded as it
 * opens with nothing lost but announcements from phones, its media back byte for byte, and who may connect today's
 * (SEC-6): the phone paired since kept, the phone removed since refused, the node as it is. Made-up files only.
 */

let base: string;
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'drashti-a25-backup-'));
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const hooks: PooledHooks = {
  gate: () => Promise.resolve(),
  throttle: () => Promise.resolve(),
  progress: () => undefined,
  cancelled: () => false,
  freeBytes: () => 100 * 1024 ** 3,
};

const NEW_PHONE_TOKEN = 'placeholder-new-phone-token-ffffffffffffff';

describe('a scheduled backup alpha.25 made', () => {
  it('restores after the update: upgraded, nothing lost but what was taken out, its media back, today’s phones kept', async () => {
    // alpha.25's computer, and the backup it made to the drive at 23:00.
    const userData = join(base, 'userData');
    const mediaDir = join(userData, MEDIA);
    mkdirSync(mediaDir, { recursive: true });
    const dbFile = join(userData, LIBRARY_FILE);
    const lib = writeAlpha25Library(dbFile);
    writeAlpha25Media(mediaDir);
    const raw = new Database(dbFile, { readonly: true });
    const before = librarySnapshot(raw);
    raw.close();
    const drive = join(base, 'drive');
    mkdirSync(drive);
    const made = await pooledBackup(
      {
        dbFile,
        mediaDir,
        root: drive,
        keep: 7,
        app: ALPHA25,
        schema: ALPHA25_SCHEMA,
        now: new Date(2026, 11, 2, 23),
        reserveBytes: 0,
      },
      hooks,
    );
    const folder = join(drive, SCHEDULED_FOLDER, made.folder);
    expect(readNote(folder)).toMatchObject({
      app: ALPHA25,
      schema: ALPHA25_SCHEMA,
      media: true,
      scheduled: true,
      mediaPool: '../Media',
    });

    // The update: this build opens the library (upgrading it), a new phone is paired, the stage tablet removed, and
    // a picture changed on disk.
    const updated = openDatabase(dbFile);
    const phones = new DeviceRepo(updated);
    const added = phones.add({
      name: 'Placeholder new phone',
      kind: 'remote',
      tokenHash: hashToken(NEW_PHONE_TOKEN),
    });
    expect(phones.remove(lib.devices.stage)).toBe(true);
    updated.close();
    writeFileSync(join(mediaDir, ALPHA25_MEDIA_FILES.picture.path), Buffer.alloc(10, 1));

    // Restore Library…, from that backup: checked as this build checks one, then put in place at the restart.
    expect(checkBackup(folder, LATEST_VERSION)).toMatchObject({ ok: true, media: true });
    requestRestore(userData, folder);
    const outcome = applyPendingRestore(userData, {
      schema: LATEST_VERSION,
      app: 'this build',
      now: new Date(2026, 11, 3, 9),
    });
    if (!outcome.restored) throw new Error(`not restored: ${String(outcome.message)}`);
    expect(outcome.media).toBe(true);

    const db = openDatabase(dbFile);
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect(keepAccessAfterRestore(db, join(userData, 'Backups', outcome.keptIn, LIBRARY_FILE))).toEqual({
      ok: true,
      phones: 2,
      nodes: 1,
      refused: 1,
    });

    // Everything alpha.25 kept is back as it was, but announcements' queue (gone) and the phones (today's).
    const { gone, changed } = changedSince(db, before);
    expect(gone).toEqual(['announcements']);
    // And the upgrade's own note: one row added to app_meta, none lost (OLDBAK, db/base/upgrade-record.ts).
    expect(Object.keys(changed).sort()).toEqual(['app_meta', 'network_devices']);
    expect(changed['app_meta']?.lost).toEqual([]);
    const noted = changed['app_meta']?.added.map((row) => (JSON.parse(row) as unknown[])[0]);
    expect(noted).toEqual([UPGRADE_RECORD_KEY]);
    expect(
      new DeviceRepo(db)
        .list()
        .map((d) => d.id)
        .sort(),
    ).toEqual([lib.devices.remote, added.id].sort());
    const devices = before.get('network_devices');
    if (!devices) throw new Error('no devices table');
    // The Remote phone paired before the backup and still paired today is exactly the row alpha.25 kept.
    expect(rowsOf(db, 'network_devices', devices.columns)).toContain(
      devices.rows.find((row) => (JSON.parse(row) as unknown[])[0] === lib.devices.remote),
    );
    db.close();

    // The backup's media, byte for byte (the picture changed after the backup comes back as it was).
    for (const file of Object.values(ALPHA25_MEDIA_FILES))
      expect(
        readFileSync(join(mediaDir, file.path)).equals(Buffer.alloc(file.bytes, file.fill)),
        file.path,
      ).toBe(true);
  });
});
