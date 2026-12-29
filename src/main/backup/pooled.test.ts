import Database from 'better-sqlite3';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SCHEDULED_FOLDER } from '../../shared/library/backups';
import { indexesAnewAtStart } from '../db/library/background-rebuild';
import { openDatabase } from '../db/base/database';
import { PresentationRepo } from '../db/library/presentations';
import { SearchIndex } from '../db/library/search';
import { applyPendingRestore, checkBackup, requestRestore } from '../library/backup/backup';
import type { PooledHooks } from './pooled';
import { MARKER, pooledBackup } from './pooled';

/* Scheduled backups into a shared media folder: made, kept, pruned, restored (made-up files only). */

function world() {
  const base = mkdtempSync(join(tmpdir(), 'drashti-pooled-'));
  const userData = join(base, 'userData');
  const mediaDir = join(userData, 'Media');
  const drive = join(base, 'drive');
  mkdirSync(mediaDir, { recursive: true });
  mkdirSync(drive);
  const dbFile = join(userData, 'drashti.sqlite');
  const db = new Database(dbFile);
  db.pragma('journal_mode = WAL');
  db.exec(
    `CREATE TABLE things (name TEXT);
     CREATE TABLE media (name TEXT, path TEXT, bytes INTEGER, missing INTEGER DEFAULT 0, deleted_at TEXT)`,
  );
  db.pragma('user_version = 5');
  const add = (name: string) => db.prepare('INSERT INTO things VALUES (?)').run(name);
  const media = (name: string, bytes: number) =>
    writeFileSync(join(mediaDir, name), Buffer.alloc(bytes, name.length));
  return { base, userData, mediaDir, drive, dbFile, db, add, media };
}

const hooks = (over: Partial<PooledHooks> = {}): PooledHooks => ({
  gate: () => Promise.resolve(),
  throttle: () => Promise.resolve(),
  progress: () => undefined,
  cancelled: () => false,
  freeBytes: () => 100 * 1024 ** 3,
  ...over,
});

const at = (day: number) => new Date(Date.UTC(2026, 9, day, 21, 0));

describe('scheduled backups into a shared media folder', () => {
  it('copy each media file once, list what each needs, keep the newest, and leave everything else alone', async () => {
    const w = world();
    w.media('a1.png', 1000);
    w.media('b2.mp4', 5000);
    w.add('first');
    const run = (day: number, keep = 2) =>
      pooledBackup(
        {
          dbFile: w.dbFile,
          mediaDir: w.mediaDir,
          root: w.drive,
          keep,
          app: '1.0',
          schema: 5,
          now: at(day),
          reserveBytes: 0,
        },
        hooks(),
      );
    const one = await run(1);
    expect(one).toMatchObject({ copied: 2, files: 2, removed: 0 });
    const scheduled = join(w.drive, SCHEDULED_FOLDER);
    const pool = join(scheduled, 'Media');
    const inode = statSync(join(pool, 'b2.mp4')).ino;
    // Something of the admin's own beside it: never touched.
    writeFileSync(join(scheduled, 'Notes of the admin.txt'), 'placeholder');
    mkdirSync(join(scheduled, 'Old hand backup'));
    // The next one copies only what is new.
    w.media('c3.jpg', 300);
    w.add('second');
    const two = await run(2);
    expect(two).toMatchObject({ copied: 1, files: 3 });
    expect(statSync(join(pool, 'b2.mp4')).ino).toBe(inode);
    // A file gone from the library stays while a kept backup lists it...
    const { rmSync } = await import('node:fs');
    rmSync(join(w.mediaDir, 'a1.png'));
    const three = await run(3);
    expect(existsSync(join(pool, 'a1.png'))).toBe(true);
    // ...and goes once none does (keep 2: the first two are gone now).
    const four = await run(4);
    expect(four.removed).toBe(1);
    expect(existsSync(join(pool, 'a1.png'))).toBe(false);
    expect(existsSync(join(pool, 'b2.mp4'))).toBe(true);
    const folders = readdirSync(scheduled).sort();
    expect(folders).toEqual(
      [three.folder, four.folder, 'Media', 'Notes of the admin.txt', 'Old hand backup'].sort(),
    );
    expect(four.folder).toMatch(/^Drashti backup \d{4}-\d{2}-\d{2} \d{2}-\d{2}$/u);
    const newest = join(scheduled, four.folder);
    expect(readdirSync(newest).sort()).toEqual([MARKER, 'backup.json', 'drashti.sqlite', 'media.json']);
    expect(JSON.parse(readFileSync(join(newest, 'media.json'), 'utf8'))).toEqual({
      files: ['b2.mp4', 'c3.jpg'],
    });
  });

  it('backups made while the clock stood years ahead never push out the good ones made since (alpha.31)', async () => {
    const w = world();
    w.add('first');
    const run = async (now: Date) =>
      (
        await pooledBackup(
          {
            dbFile: w.dbFile,
            mediaDir: w.mediaDir,
            root: w.drive,
            keep: 3,
            app: '1.0',
            schema: 5,
            now,
            reserveBytes: 0,
          },
          hooks(),
        )
      ).folder;
    const there = () =>
      readdirSync(join(w.drive, SCHEDULED_FOLDER))
        .filter((f) => f.startsWith('Drashti backup'))
        .sort();
    const before = [await run(at(1)), await run(at(2))];
    const wrong = await run(new Date(Date.UTC(2036, 9, 3, 21, 0)));
    expect(there()).toEqual([...before, wrong].sort());
    const since = [await run(at(4)), await run(at(5)), await run(at(6))];
    expect(there(), 'the last three, by the right clock').toEqual(since.sort());
    // The clock years behind: the one just made, and the newest of the others.
    const behind = await run(new Date(Date.UTC(2001, 0, 1, 21, 0)));
    expect(there()).toEqual([behind, ...since.slice(1)].sort());
    w.db.close();
    rmSync(w.base, { recursive: true, force: true });
  });

  it('restore like a backup made by hand, the media from the shared folder', async () => {
    const w = world();
    w.media('a1.png', 1000);
    w.add('kept');
    const made = await pooledBackup(
      {
        dbFile: w.dbFile,
        mediaDir: w.mediaDir,
        root: w.drive,
        keep: 3,
        app: '1.0',
        schema: 5,
        now: at(1),
        reserveBytes: 0,
      },
      hooks(),
    );
    const folder = join(w.drive, SCHEDULED_FOLDER, made.folder);
    const check = checkBackup(folder, 5);
    expect(check).toMatchObject({ ok: true, media: true });
    w.add('after the backup');
    w.db.close();
    requestRestore(w.userData, folder);
    const restored = applyPendingRestore(w.userData, { schema: 5, app: '1.0', now: at(2) });
    expect(restored).toMatchObject({ restored: true, media: true });
    const back = new Database(w.dbFile, { readonly: true });
    expect(back.prepare('SELECT name FROM things').pluck().all()).toEqual(['kept']);
    back.close();
    expect(readFileSync(join(w.mediaDir, 'a1.png')).length).toBe(1000);
    // A pool missing a listed file is refused before anything changes.
    const { rmSync } = await import('node:fs');
    rmSync(join(w.drive, SCHEDULED_FOLDER, 'Media', 'a1.png'));
    expect(checkBackup(folder, 5)).toMatchObject({ ok: false, code: 'unfinished' });
  });

  it('stop cleanly: no room, the folder gone, or cancelled; nothing half-made is left', async () => {
    const w = world();
    w.media('a1.png', 4000);
    const options = {
      dbFile: w.dbFile,
      mediaDir: w.mediaDir,
      root: w.drive,
      keep: 3,
      app: '1.0',
      schema: 5,
      now: at(1),
      reserveBytes: 0,
    };
    await expect(pooledBackup(options, hooks({ freeBytes: () => 1000 }))).rejects.toMatchObject({
      code: 'no-room',
    });
    await expect(
      pooledBackup({ ...options, root: join(w.drive, 'unplugged') }, hooks()),
    ).rejects.toMatchObject({
      code: 'no-folder',
    });
    let checks = 0;
    await expect(pooledBackup(options, hooks({ cancelled: () => ++checks > 1 }))).rejects.toMatchObject({
      code: 'cancelled',
    });
    const scheduled = join(w.drive, SCHEDULED_FOLDER);
    expect(readdirSync(scheduled).filter((n) => n !== 'Media')).toEqual([]);
    // A folder cut short by a stop (marker, no note) is cleared by the next backup.
    mkdirSync(join(scheduled, 'Drashti backup 2026-09-30 21-00'));
    writeFileSync(join(scheduled, 'Drashti backup 2026-09-30 21-00', MARKER), '{}');
    const ok = await pooledBackup(options, hooks());
    expect(ok.removed).toBe(1);
    expect(readdirSync(scheduled).filter((n) => n !== 'Media')).toEqual([ok.folder]);
  });

  it('are made while Drashti writes to the library all the time (alpha.33)', async () => {
    const w = world();
    const fill = w.db.prepare('INSERT INTO things VALUES (hex(randomblob(4000)))');
    w.db.transaction(() => {
      for (let i = 0; i < 400; i++) fill.run();
    })();
    let writes = 0;
    let busy = true;
    const write = () => {
      if (!busy) return;
      w.add(`Placeholder ${String(++writes)}`);
      setImmediate(write);
    };
    write();
    try {
      const made = await Promise.race([
        pooledBackup(
          {
            dbFile: w.dbFile,
            mediaDir: null,
            root: w.drive,
            keep: 2,
            app: '1.0.0',
            schema: 5,
            now: at(6),
            reserveBytes: 0,
          },
          hooks(),
        ),
        new Promise<string>((resolve) => setTimeout(resolve, 5000, 'never made')),
      ]);
      expect(made).toMatchObject({ files: 0 });
      expect(writes).toBeGreaterThan(0);
    } finally {
      busy = false;
      w.db.close();
      rmSync(w.base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  it('wait at the gate while told to, and keep to the speed it is given', async () => {
    const w = world();
    w.media('a1.png', 3000);
    let open = false;
    let waited = 0;
    let throttled = 0;
    const done = pooledBackup(
      {
        dbFile: w.dbFile,
        mediaDir: w.mediaDir,
        root: w.drive,
        keep: 3,
        app: '1.0',
        schema: 5,
        now: at(1),
        reserveBytes: 0,
      },
      hooks({
        gate: async () => {
          while (!open) {
            waited++;
            await new Promise((r) => setTimeout(r, 5));
          }
        },
        throttle: (n) => {
          throttled += n;
          return Promise.resolve();
        },
      }),
    );
    // Until it has waited at the gate a while (a fixed 50 ms was too short on a slow Windows runner, which
    // reached the gate only after it had opened: CI run 38514733328).
    for (const end = Date.now() + 10_000; waited < 3 && Date.now() < end;)
      await new Promise((r) => setTimeout(r, 5));
    expect(waited).toBeGreaterThan(1);
    expect(existsSync(join(w.drive, SCHEDULED_FOLDER, 'Media', 'a1.png'))).toBe(false);
    open = true;
    await done;
    expect(throttled).toBe(3000);
  });

  it('a library a failing disk has damaged is never backed up over the good backups (alpha.31)', async () => {
    const w = world();
    for (let n = 0; n < 3000; n++) w.add(`placeholder presentation ${String(n)}`);
    const run = (day: number) =>
      pooledBackup(
        {
          dbFile: w.dbFile,
          mediaDir: w.mediaDir,
          root: w.drive,
          keep: 2,
          app: '1.0',
          schema: 5,
          now: at(day),
          reserveBytes: 0,
        },
        hooks(),
      );
    const good = [(await run(1)).folder, (await run(2)).folder];
    w.db.close();
    // One page in its middle no longer holds what was written there: SQLite opens it and copies it as it is.
    const file = openSync(w.dbFile, 'r+');
    writeSync(file, Buffer.alloc(4096, 7), 0, 4096, Math.floor(statSync(w.dbFile).size / 4096 / 2) * 4096);
    closeSync(file);
    for (const day of [3, 4, 5]) await expect(run(day)).rejects.toMatchObject({ code: 'damaged' });
    const scheduled = join(w.drive, SCHEDULED_FOLDER);
    expect(
      readdirSync(scheduled)
        .filter((name) => name !== 'Media')
        .sort(),
    ).toEqual(good.sort());
    for (const folder of good) {
      const kept = new Database(join(scheduled, folder, 'drashti.sqlite'), { readonly: true });
      expect(kept.prepare('SELECT count(*) AS n FROM things').get()).toEqual({ n: 3000 });
      kept.close();
    }
  });

  /** One backup of that library, on day `day`. */
  const backUp = (w: ReturnType<typeof world>, day: number) =>
    pooledBackup(
      {
        dbFile: w.dbFile,
        mediaDir: w.mediaDir,
        root: w.drive,
        keep: 2,
        app: '1.0',
        schema: 5,
        now: at(day),
        reserveBytes: 0,
      },
      hooks(),
    );

  it('a backup drive that spoils the copy of a whole library is blamed itself, never the library (alpha.31)', async () => {
    const w = world();
    for (let n = 0; n < 3000; n++) w.add(`placeholder presentation ${String(n)}`);
    const copied = vi.spyOn(Database.prototype, 'backup');
    copied.mockImplementationOnce((to: string) => {
      w.db.pragma('wal_checkpoint(TRUNCATE)');
      const bytes = readFileSync(w.dbFile);
      bytes.fill(7, 5 * 4096, 6 * 4096);
      writeFileSync(to, bytes);
      return Promise.resolve({ totalPages: 1, remainingPages: 0 });
    });
    try {
      await expect(backUp(w, 1)).rejects.toMatchObject({
        code: 'bad-copy',
        message: expect.stringContaining('The library itself is whole') as string,
      });
    } finally {
      copied.mockRestore();
    }
    await expect(backUp(w, 2), 'and the next one is made').resolves.toMatchObject({ removed: 0 });
  });

  it('a copy that cannot be read at all is no damage: its own error is told (alpha.31)', async () => {
    const w = world();
    w.add('placeholder');
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on its own connection below
    const real = Database.prototype.pragma;
    const pragma = vi.spyOn(Database.prototype, 'pragma').mockImplementation(function (
      this: Database.Database,
      ...asked: Parameters<typeof real>
    ) {
      if (asked[0].startsWith('quick_check'))
        throw Object.assign(new Error('disk I/O error'), { code: 'SQLITE_IOERR_READ' });
      return real.apply(this, asked);
    });
    try {
      await expect(backUp(w, 1)).rejects.toMatchObject({ code: 'SQLITE_IOERR_READ' });
    } finally {
      pragma.mockRestore();
    }
  });

  it('a search index alone damaged: the backup is made, says so, and the next start’s index is whole again (alpha.31)', async () => {
    const w = world();
    w.db.close();
    rmSync(w.dbFile);
    const db = openDatabase(w.dbFile);
    const presentations = new PresentationRepo(db);
    const libraryId = presentations.ensureLibrary('Default');
    for (let n = 0; n < 50; n++)
      presentations.insert({ libraryId, name: `Placeholder song ${String(n)}`, groups: [] });
    expect(await backUp(w, 1)).not.toHaveProperty('indexesDamaged');
    db.unsafeMode(true);
    db.prepare('UPDATE search_fts_data SET block = zeroblob(length(block)) WHERE id > 10').run();
    db.unsafeMode(false);
    expect(await backUp(w, 2)).toMatchObject({ indexesDamaged: true });

    indexesAnewAtStart(db);
    const index = new SearchIndex(db);
    const turns: (() => void)[] = [];
    expect(
      index.rebuildSoonIfStale({ soon: (run) => turns.push(run) }),
      'built again at the next start',
    ).not.toBeNull();
    for (let turn = turns.shift(); turn; turn = turns.shift()) turn();
    expect(index.search('song 7').hits.map((hit) => hit.name)).toContain('Placeholder song 7');
    expect(db.pragma('quick_check(1)', { simple: true })).toBe('ok');
    db.close();
    expect(await backUp(w, 3)).not.toHaveProperty('indexesDamaged');
  });
});
