import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../base/database';
import { DeviceRepo } from '../show/devices';
import { LATEST_VERSION, MIGRATIONS, schemaVersion } from '../base/migrate';

/*
 * Announcements from phones taken out (after alpha.25, migration 095): a library as alpha.25 left it (schema 94) opens
 * and upgrades, its queue of announcements gone, and every Announcements phone and the poster link with it, so no
 * token of theirs is let in again; its Remote and Stage devices stay paired as they were. Made-up token hashes and
 * placeholder names only.
 */

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-announcements-out-'));
});
afterEach(() => {
  // SQLite is closed by each test before the folder goes (Windows keeps open files).
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const hash = (c: string) => c.repeat(64);

describe('announcements from phones taken out (migration 95)', () => {
  it('upgrades an alpha.25 library: the queue, the Announcements phones and the poster link go; Remote and Stage stay', () => {
    const file = join(dir, 'library.sqlite');
    const v94 = openDatabase(
      file,
      MIGRATIONS.filter((m) => m.version <= 94),
    );
    const device = v94.prepare(
      'INSERT INTO network_devices (id, name, kind, token_hash, poster, paired_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    device.run('d-remote', 'Placeholder phone', 'remote', hash('a'), 0, '2026-11-01T10:00:00.000Z', null);
    device.run('d-stage', 'Placeholder tablet', 'stage', hash('b'), 0, '2026-11-01T10:01:00.000Z', null);
    device.run(
      'd-sender',
      'Placeholder sender',
      'announcements',
      hash('c'),
      0,
      '2026-11-01T10:02:00.000Z',
      null,
    );
    device.run(
      'd-poster',
      'Placeholder poster',
      'announcements',
      hash('d'),
      1,
      '2026-11-01T10:03:00.000Z',
      null,
    );
    const announcement = v94.prepare(
      `INSERT INTO announcements (id, text, sent_text, from_name, minutes, device_id, device_name, status, sent_at)
       VALUES (?, 'Placeholder words', 'Placeholder words', 'Placeholder volunteer', 5, ?, ?, ?, '2026-11-01T11:00:00.000Z')`,
    );
    announcement.run('a-1', 'd-sender', 'Placeholder sender', 'waiting');
    announcement.run('a-2', 'd-poster', 'Placeholder poster', 'showing');
    announcement.run('a-3', null, 'Placeholder removed phone', 'ended');
    expect(schemaVersion(v94)).toBe(94);
    v94.close();

    const db = openDatabase(file);
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    expect(MIGRATIONS.some((m) => m.version === 95 && m.name === 'announcements from phones taken out')).toBe(
      true,
    );
    // The queue is gone, its index with it.
    expect(
      db
        .prepare("SELECT name FROM sqlite_master WHERE name IN ('announcements', 'announcements_by_status')")
        .all(),
    ).toEqual([]);
    // Only Remote and Stage devices are left, each as it was.
    expect(db.prepare('SELECT id, kind, poster, token_hash FROM network_devices ORDER BY id').all()).toEqual([
      { id: 'd-remote', kind: 'remote', poster: 0, token_hash: hash('a') },
      { id: 'd-stage', kind: 'stage', poster: 0, token_hash: hash('b') },
    ]);
    const repo = new DeviceRepo(db);
    expect(repo.list().map((d) => [d.id, d.kind])).toEqual([
      ['d-remote', 'remote'],
      ['d-stage', 'stage'],
    ]);
    expect(repo.get('d-sender')).toBeNull();
    expect(repo.get('d-poster')).toBeNull();
    db.close();
  });

  it('opens a new library at the latest schema with no announcements table, and pairs only Remote and Stage', () => {
    const db = openDatabase(join(dir, 'library.sqlite'));
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'announcements'").all()).toEqual([]);
    // Should a row of the old kind ever be there (the table keeps migration 18's shape), Drashti never reads it.
    db.prepare(
      "INSERT INTO network_devices (id, name, kind, token_hash, poster) VALUES ('d-old', 'Placeholder old', 'announcements', ?, 0)",
    ).run(hash('e'));
    const repo = new DeviceRepo(db);
    expect(repo.list()).toEqual([]);
    expect(repo.get('d-old')).toBeNull();
    db.close();
  });
});
