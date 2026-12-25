import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { MediaStore } from './media-store';
import { runImport } from '../work/pipeline';
import { runRelink } from './relink';

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-recovered-'));
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir);
  const source = join(dir, 'Placeholder picture.png');
  writeFileSync(source, 'Placeholder picture bytes');
  const db = openDatabase(join(dir, 'library.sqlite'));
  const media = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 });
  const original = await media.importFile(source, { kind: 'media', path: source });
  if (original.outcome === 'failed') throw new Error(original.issue.message);
  const id = original.mediaId;
  const recovered: string[][] = [];
  const onRecovered = (ids: string[]) => {
    expect(db.inTransaction).toBe(false);
    recovered.push(ids);
  };
  const run = () => runImport({ db, media, runId: randomUUID(), paths: [source], options: {}, onRecovered });
  const remove = () => db.prepare("UPDATE media SET deleted_at = 'placeholder-delete' WHERE id = ?").run(id);
  const close = () => {
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  return { dir, db, media, mediaDir, source, id, recovered, onRecovered, run, remove, close };
}

describe('media recovery announces only committed publication', () => {
  it('announces a real same-id revival after COMMIT and excludes healthy duplicates and new imports', async () => {
    const t = await setup();
    try {
      await t.run();
      expect(t.recovered).toEqual([]);
      const other = join(t.dir, 'Placeholder other.png');
      writeFileSync(other, 'Placeholder other picture bytes');
      await runImport({
        db: t.db,
        media: t.media,
        runId: randomUUID(),
        paths: [other],
        options: {},
        onRecovered: t.onRecovered,
      });
      expect(t.recovered).toEqual([]);
      t.remove();
      await t.run();
      expect(t.recovered).toEqual([[t.id]]);
      expect(t.db.prepare('SELECT deleted_at FROM media WHERE id = ?').pluck().get(t.id)).toBeNull();
      await t.run();
      expect(t.recovered).toEqual([[t.id]]);
    } finally {
      t.close();
    }
  });

  it('does not announce a revival rolled back with its failed item savepoint', async () => {
    const t = await setup();
    try {
      t.remove();
      t.db.exec(`CREATE TRIGGER placeholder_fail_recovery BEFORE INSERT ON import_items
        WHEN NEW.outcome = 'imported' BEGIN SELECT RAISE(ABORT, 'Placeholder failed item'); END;`);
      const result = await t.run();
      expect(result.totals.failed).toBe(1);
      expect(t.recovered).toEqual([]);
      expect(t.db.prepare('SELECT deleted_at FROM media WHERE id = ?').pluck().get(t.id)).toBe(
        'placeholder-delete',
      );
    } finally {
      t.close();
    }
  });

  it('announces exactly the successful individual retry after a failed group COMMIT', async () => {
    const t = await setup();
    const exec = t.db.exec.bind(t.db);
    let refused = false;
    const fail = vi.spyOn(t.db, 'exec').mockImplementation((sql: string) => {
      if (sql === 'COMMIT' && !refused) {
        refused = true;
        throw new Error('Placeholder group commit failure');
      }
      return exec(sql);
    });
    try {
      t.remove();
      await t.run();
      expect(refused).toBe(true);
      expect(t.recovered).toEqual([[t.id]]);
    } finally {
      fail.mockRestore();
      t.close();
    }
  });

  it('does not announce when both group COMMIT and the individual retry roll back', async () => {
    const t = await setup();
    try {
      t.remove();
      t.db
        .exec(`CREATE TABLE placeholder_recovery_guard (id TEXT REFERENCES media(id) DEFERRABLE INITIALLY DEFERRED);
        CREATE TRIGGER placeholder_fail_commit AFTER INSERT ON import_items WHEN NEW.outcome = 'imported'
        BEGIN INSERT INTO placeholder_recovery_guard (id) VALUES ('placeholder-nonexistent'); END;`);
      const result = await t.run();
      expect(result.totals.failed).toBe(1);
      expect(t.recovered).toEqual([]);
      expect(t.db.prepare('SELECT deleted_at FROM media WHERE id = ?').pluck().get(t.id)).toBe(
        'placeholder-delete',
      );
    } finally {
      t.close();
    }
  });

  it('publishes a successful Find after its transaction and excludes failed Find work', async () => {
    const t = await setup();
    try {
      t.db.prepare("UPDATE media SET missing = 1, path = '' WHERE id = ?").run(t.id);
      await runRelink({
        db: t.db,
        media: t.media,
        runId: randomUUID(),
        folder: t.dir,
        mediaIds: [t.id],
        onRecovered: t.onRecovered,
      });
      expect(t.recovered).toEqual([[t.id]]);
      t.db
        .prepare(
          "UPDATE media SET missing = 1, path = '', source_path = '/placeholder-absent.png' WHERE id = ?",
        )
        .run(t.id);
      const absent = join(t.dir, 'Empty');
      mkdirSync(absent);
      await runRelink({
        db: t.db,
        media: t.media,
        runId: randomUUID(),
        folder: absent,
        mediaIds: [t.id],
        onRecovered: t.onRecovered,
      });
      expect(t.recovered).toEqual([[t.id]]);
    } finally {
      t.close();
    }
  });

  it('announces the same healthy row only when ordinary import actually republishes its missing owned copy', async () => {
    const t = await setup();
    try {
      const row = t.db.prepare('SELECT path, missing, deleted_at FROM media WHERE id = ?').get(t.id) as {
        path: string;
        missing: number;
        deleted_at: string | null;
      };
      expect(row).toMatchObject({ missing: 0, deleted_at: null });
      rmSync(join(t.mediaDir, row.path));
      const result = await t.run();
      expect(result.totals.failed).toBe(0);
      expect(existsSync(join(t.mediaDir, row.path))).toBe(true);
      expect(t.db.prepare('SELECT id FROM media WHERE id = ?').pluck().get(t.id)).toBe(t.id);
      expect(t.recovered).toEqual([[t.id]]);
      await t.run();
      expect(t.recovered).toEqual([[t.id]]);
    } finally {
      t.close();
    }
  });

  it('does not call an unused different-extension publication a repair of an already owned row', async () => {
    const t = await setup();
    try {
      const row = t.db.prepare('SELECT path FROM media WHERE id = ?').get(t.id) as { path: string };
      const other = join(t.dir, 'Placeholder same bytes.jpg');
      writeFileSync(other, 'Placeholder picture bytes');
      await runImport({
        db: t.db,
        media: t.media,
        runId: randomUUID(),
        paths: [other],
        options: {},
        onRecovered: t.onRecovered,
      });
      expect(t.recovered).toEqual([]);
      expect(t.db.prepare('SELECT path FROM media WHERE id = ?').pluck().get(t.id)).toBe(row.path);
      rmSync(join(t.mediaDir, row.path));
      await runImport({
        db: t.db,
        media: t.media,
        runId: randomUUID(),
        paths: [other],
        options: {},
        onRecovered: t.onRecovered,
      });
      expect(existsSync(join(t.mediaDir, row.path))).toBe(false);
      expect(t.recovered).toEqual([]);
    } finally {
      t.close();
    }
  });

  it('retains the physical publication fact through a successful individual commit retry', async () => {
    const t = await setup();
    const exec = t.db.exec.bind(t.db);
    let refused = false;
    const fail = vi.spyOn(t.db, 'exec').mockImplementation((sql: string) => {
      if (sql === 'COMMIT' && !refused) {
        refused = true;
        throw new Error('Placeholder group commit failure');
      }
      return exec(sql);
    });
    try {
      const row = t.db.prepare('SELECT path FROM media WHERE id = ?').get(t.id) as { path: string };
      rmSync(join(t.mediaDir, row.path));
      await t.run();
      expect(refused).toBe(true);
      expect(t.recovered).toEqual([[t.id]]);
    } finally {
      fail.mockRestore();
      t.close();
    }
  });

  it('does not announce a healthy-row publication whose owning item write rolled back', async () => {
    const t = await setup();
    try {
      const row = t.db.prepare('SELECT path FROM media WHERE id = ?').get(t.id) as { path: string };
      rmSync(join(t.mediaDir, row.path));
      t.db.exec(`CREATE TRIGGER placeholder_refuse_publication BEFORE INSERT ON import_items
        WHEN NEW.outcome = 'skipped' BEGIN SELECT RAISE(ABORT, 'Placeholder failed item'); END;`);
      const result = await t.run();
      expect(result.totals.failed).toBe(1);
      expect(existsSync(join(t.mediaDir, row.path))).toBe(true);
      expect(t.recovered).toEqual([]);
    } finally {
      t.close();
    }
  });

  it('does not relabel the first new publication as repair when its staged object is used again', async () => {
    const t = await setup();
    try {
      const file = join(t.dir, 'Placeholder new.png');
      writeFileSync(file, 'Placeholder unique new bytes');
      const staged = await t.media.stage(file);
      if (!staged.ok) throw new Error(staged.issue.message);
      const first = t.media.addStaged(staged.staged, { kind: 'media', path: file });
      const second = t.media.addStaged(staged.staged, { kind: 'media', path: file });
      expect(first.recovered).toBeUndefined();
      expect(second.mediaId).toBe(first.mediaId);
      expect(second.recovered).toBeUndefined();
    } finally {
      t.close();
    }
  });

  it('does not relabel a new row when the unpublished duplicate stage saves before its publisher', async () => {
    const t = await setup();
    try {
      const file = join(t.dir, 'Placeholder reordered.png');
      writeFileSync(file, 'Placeholder unique reordered bytes');
      const publisher = await t.media.stage(file);
      const duplicate = await t.media.stage(file);
      if (!publisher.ok || !duplicate.ok) throw new Error('The generated stages did not open.');
      const first = t.media.addStaged(duplicate.staged, { kind: 'media', path: file });
      const second = t.media.addStaged(publisher.staged, { kind: 'media', path: file });
      expect(first.recovered).toBeUndefined();
      expect(second.mediaId).toBe(first.mediaId);
      expect(second.recovered).toBeUndefined();
    } finally {
      t.close();
    }
  });
});
