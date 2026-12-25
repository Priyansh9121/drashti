import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { mediaInUse } from './media-uses';
import {
  beginMediaRepointSession,
  MEDIA_REPOINT_PREFIX,
  recordMediaRepoint,
  resolveMediaRepoint,
} from './media-repoints';

function setup() {
  const db = openDatabase(':memory:');
  for (const id of ['placeholder-a', 'placeholder-b', 'placeholder-c'])
    db.prepare("INSERT INTO media (id, kind, name, path) VALUES (?, 'image', ?, ?)").run(id, id, `${id}.png`);
  const aliases = () =>
    db
      .prepare('SELECT key, value FROM app_meta WHERE key LIKE ? ORDER BY key')
      .all(`${MEDIA_REPOINT_PREFIX}%`);
  return { db, aliases };
}

describe('trusted session media repoints', () => {
  it('flattens two deleting merges and holds the final file for earlier Undo owners', () => {
    const { db, aliases } = setup();
    try {
      db.transaction(() => {
        recordMediaRepoint(db, 'placeholder-a', 'placeholder-b');
        db.prepare("DELETE FROM media WHERE id = 'placeholder-a'").run();
      })();
      db.transaction(() => {
        recordMediaRepoint(db, 'placeholder-b', 'placeholder-c');
        db.prepare("DELETE FROM media WHERE id = 'placeholder-b'").run();
      })();
      expect(resolveMediaRepoint(db, 'placeholder-a')).toBe('placeholder-c');
      expect(aliases()).toEqual([
        { key: MEDIA_REPOINT_PREFIX + 'placeholder-a', value: '"placeholder-c"' },
        { key: MEDIA_REPOINT_PREFIX + 'placeholder-b', value: '"placeholder-c"' },
      ]);
      expect(
        mediaInUse(db, '/placeholder-media', [{ id: 'placeholder-c', path: 'placeholder-c.png' }]),
      ).toEqual(new Set(['placeholder-c']));
    } finally {
      db.close();
    }
  });

  it('clears only session aliases before a new run; saved stage refs and persisted cut settings stay owned', () => {
    const { db, aliases } = setup();
    try {
      recordMediaRepoint(db, 'placeholder-a', 'placeholder-b');
      db.prepare(
        "INSERT INTO app_meta (key, value) VALUES ('setting.stage.background-undo', ?), ('setting.playlist-trim-resets', ?)",
      ).run('[]', '"placeholder-c"');
      db.prepare(
        "INSERT INTO stage_layouts (id, name, definition) VALUES ('placeholder-stage', 'Placeholder stage', ?)",
      ).run(
        JSON.stringify({
          background: '#123456',
          backgroundMedia: { mediaId: 'placeholder-c', kind: 'image', fit: 'fit' },
          boxes: [],
        }),
      );
      beginMediaRepointSession(db);
      expect(aliases()).toEqual([]);
      expect(resolveMediaRepoint(db, 'placeholder-a')).toBe('placeholder-a');
      expect(db.prepare("SELECT COUNT(*) FROM app_meta WHERE key LIKE 'setting.%'").pluck().get()).toBe(2);
      expect(
        mediaInUse(db, '/placeholder-media', [
          { id: 'placeholder-b', path: 'placeholder-b.png' },
          { id: 'placeholder-c', path: 'placeholder-c.png' },
        ]),
      ).toEqual(new Set(['placeholder-c']));
    } finally {
      db.close();
    }
  });

  it('rolls back alias and ownership with the actual failed outer merge transaction', () => {
    const { db, aliases } = setup();
    try {
      expect(() =>
        db.transaction(() => {
          recordMediaRepoint(db, 'placeholder-a', 'placeholder-b');
          throw new Error('Placeholder merge failure');
        })(),
      ).toThrow('Placeholder merge failure');
      expect(aliases()).toEqual([]);
      expect(
        mediaInUse(db, '/placeholder-media', [{ id: 'placeholder-b', path: 'placeholder-b.png' }]),
      ).toEqual(new Set());
    } finally {
      db.close();
    }
  });

  it('requires existing validated scalar ids, and refuses a cyclic merge atomically', () => {
    const { db, aliases } = setup();
    try {
      for (const id of ['', '../placeholder-a', 'a'.repeat(129)])
        expect(() => recordMediaRepoint(db, id, 'placeholder-b')).toThrow();
      expect(() => recordMediaRepoint(db, 'placeholder-a', 'placeholder-absent')).toThrow();
      expect(aliases()).toEqual([]);
      recordMediaRepoint(db, 'placeholder-a', 'placeholder-b');
      const before = aliases();
      expect(() => recordMediaRepoint(db, 'placeholder-b', 'placeholder-a')).toThrow('cycle');
      expect(aliases()).toEqual(before);
    } finally {
      db.close();
    }
  });

  it('refuses malformed, nested, oversized or cyclic stored values without adopting them', () => {
    const { db } = setup();
    try {
      const write = db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)');
      for (const value of [
        '{',
        '{"mediaId":"placeholder-b"}',
        '["placeholder-b"]',
        'null',
        '"' + 'a'.repeat(129) + '"',
        '"../placeholder-b"',
      ]) {
        write.run(MEDIA_REPOINT_PREFIX + 'placeholder-a', value);
        expect(resolveMediaRepoint(db, 'placeholder-a')).toBe('placeholder-a');
      }
      write.run(MEDIA_REPOINT_PREFIX + 'placeholder-a', '"placeholder-b"');
      write.run(MEDIA_REPOINT_PREFIX + 'placeholder-b', '"placeholder-a"');
      expect(resolveMediaRepoint(db, 'placeholder-a')).toBe('placeholder-a');
      expect(() => recordMediaRepoint(db, 'placeholder-c', 'placeholder-a')).toThrow();
    } finally {
      db.close();
    }
  });

  it('drops only persisted session alias ownership after a real library close/reopen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-repoint-restart-'));
    const file = join(dir, 'library.sqlite');
    let db = openDatabase(file);
    try {
      for (const id of ['placeholder-a', 'placeholder-b', 'placeholder-c'])
        db.prepare("INSERT INTO media (id, kind, name, path) VALUES (?, 'image', ?, ?)").run(
          id,
          id,
          id + '.png',
        );
      recordMediaRepoint(db, 'placeholder-a', 'placeholder-b');
      db.prepare(
        "INSERT INTO stage_layouts (id, name, definition) VALUES ('placeholder-stage', 'Placeholder stage', ?)",
      ).run(
        JSON.stringify({
          background: '#123456',
          backgroundMedia: { mediaId: 'placeholder-c', kind: 'image', fit: 'fit' },
          boxes: [],
        }),
      );
      db.close();
      db = openDatabase(file);
      const rows = [
        { id: 'placeholder-b', path: 'placeholder-b.png' },
        { id: 'placeholder-c', path: 'placeholder-c.png' },
      ];
      expect(mediaInUse(db, dir, rows)).toEqual(new Set(['placeholder-b', 'placeholder-c']));
      beginMediaRepointSession(db);
      expect(mediaInUse(db, dir, rows)).toEqual(new Set(['placeholder-c']));
      expect(resolveMediaRepoint(db, 'placeholder-a')).toBe('placeholder-a');
    } finally {
      if (db.open) db.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  it('does not rewrite an unrelated terminal alias during another real merge', () => {
    const { db } = setup();
    try {
      db.prepare(
        "INSERT INTO media (id, kind, name, path) VALUES ('placeholder-d', 'image', 'Placeholder D', 'd.png')",
      ).run();
      db.exec(`CREATE TABLE placeholder_alias_writes (key TEXT NOT NULL);
        CREATE TRIGGER placeholder_alias_insert AFTER INSERT ON app_meta
          WHEN NEW.key LIKE 'session.media-repoint.%'
          BEGIN INSERT INTO placeholder_alias_writes (key) VALUES (NEW.key); END;
        CREATE TRIGGER placeholder_alias_update AFTER UPDATE ON app_meta
          WHEN NEW.key LIKE 'session.media-repoint.%'
          BEGIN INSERT INTO placeholder_alias_writes (key) VALUES (NEW.key); END;`);
      recordMediaRepoint(db, 'placeholder-a', 'placeholder-b');
      db.prepare('DELETE FROM placeholder_alias_writes').run();
      recordMediaRepoint(db, 'placeholder-c', 'placeholder-d');
      const writes = db.prepare('SELECT key FROM placeholder_alias_writes ORDER BY rowid').pluck().all();
      expect(writes).toEqual([MEDIA_REPOINT_PREFIX + 'placeholder-c']);
      expect(resolveMediaRepoint(db, 'placeholder-a')).toBe('placeholder-b');
      expect(resolveMediaRepoint(db, 'placeholder-c')).toBe('placeholder-d');
    } finally {
      db.close();
    }
  });
});
