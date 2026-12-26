import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import type * as Fs from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCHEDULED_FOLDER } from '../../shared/library/backups';
import { fileStamp } from '../../shared/words/format';
import {
  applyPendingRestore,
  backupLibrary,
  checkBackup,
  copyDamagedLibrary,
  requestRestore,
} from '../library/backup/backup';
import type { PooledHooks } from './pooled';
import { pooledBackup } from './pooled';

/*
 * pairsafe27 PS4 (backupsafe27): a scheduled backup finished (its note written) and then pruning the old ones failed.
 * The finished backup is the newest copy of the library: a failure while removing older ones (a folder, or a shared
 * media file no kept backup lists) never removes it. And the run is done (gatekeeper27 L10, the lead's 14:29 yes):
 * the removal that stopped is said by its code (the log's), and the next backup's prune removes the rest. Made-up
 * files only; the filesystem's own errors are injected.
 */

/** The next removal that matches refuses, as a busy file or a drive taken out would (EBUSY / EIO). */
const refuse = vi.hoisted(() => ({
  match: null as ((path: string) => boolean) | null,
  code: 'EBUSY',
  count: 0,
}));
/** The note that cannot be read now: kept only online (OneDrive), held, or on a bad sector. */
const unread = vi.hoisted(() => ({ note: '', code: '' }));
/** A media file whose reading stops half way (a bad sector, a lock), and a backup drive that is full. */
const media = vi.hoisted(() => ({ unread: '', code: 'EIO', driveFull: false }));
/** What cannot be looked at (stat or lstat) now. */
const unseen = vi.hoisted(() => ({ end: '' }));
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof Fs>();
  const stops = (code: string) => Object.assign(new Error('placeholder stop'), { code });
  return {
    ...actual,
    createReadStream: (...args: Parameters<typeof actual.createReadStream>) =>
      media.unread && String(args[0]).endsWith(media.unread)
        ? Readable.from(
            (function* () {
              yield Buffer.alloc(8);
              throw stops(media.code);
            })(),
          )
        : actual.createReadStream(...args),
    createWriteStream: (...args: Parameters<typeof actual.createWriteStream>) =>
      media.driveFull
        ? new Writable({
            write: (_chunk, _encoding, done) => {
              done(stops('ENOSPC'));
            },
          })
        : actual.createWriteStream(...args),
    readFileSync: (...args: Parameters<typeof actual.readFileSync>) => {
      const file = typeof args[0] === 'string' ? args[0].replaceAll('\\', '/') : '';
      if (unread.note && file.endsWith(unread.note))
        throw Object.assign(new Error('placeholder unread'), { code: unread.code });
      return actual.readFileSync(...args);
    },
  };
});
/** So many moves of a file just written are refused, as Windows does while a virus scanner or OneDrive reads it. */
const held = vi.hoisted(() => ({ times: 0 }));
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof FsPromises>();
  const look =
    <T>(real: (path: string) => Promise<T>) =>
    async (path: string) => {
      if (unseen.end && path.replaceAll('\\', '/').endsWith(unseen.end))
        throw Object.assign(new Error('placeholder unseen'), { code: 'EIO' });
      return real(path);
    };
  return {
    ...actual,
    stat: look((path) => actual.stat(path)),
    lstat: look((path) => actual.lstat(path)),
    rm: async (...args: Parameters<typeof actual.rm>) => {
      if (refuse.match?.(String(args[0]))) {
        refuse.count++;
        throw Object.assign(new Error('placeholder refusal'), { code: refuse.code });
      }
      return actual.rm(...args);
    },
    writeFile: async (...args: Parameters<typeof actual.writeFile>) => {
      if (refuse.match?.(typeof args[0] === 'string' ? args[0] : '')) {
        refuse.count++;
        throw Object.assign(new Error('placeholder refusal'), { code: refuse.code });
      }
      return actual.writeFile(...args);
    },
    rename: async (...args: Parameters<typeof actual.rename>) => {
      if (held.times > 0) {
        held.times--;
        throw Object.assign(new Error('placeholder refusal'), { code: 'EBUSY' });
      }
      return actual.rename(...args);
    },
  };
});

afterEach(() => {
  refuse.match = null;
  refuse.code = 'EBUSY';
  refuse.count = 0;
  held.times = 0;
  unread.note = '';
  unseen.end = '';
  Object.assign(media, { unread: '', code: 'EIO', driveFull: false });
});

function world() {
  const base = mkdtempSync(join(tmpdir(), 'drashti-prune-keeps-'));
  const userData = join(base, 'userData');
  const mediaDir = join(userData, 'Media');
  const drive = join(base, 'drive');
  mkdirSync(mediaDir, { recursive: true });
  mkdirSync(drive);
  const dbFile = join(userData, 'drashti.sqlite');
  const db = new Database(dbFile);
  db.pragma('journal_mode = WAL');
  db.exec(`CREATE TABLE things (name TEXT); ${MEDIA_TABLE}`);
  db.pragma('user_version = 5');
  const add = (name: string) => db.prepare('INSERT INTO things VALUES (?)').run(name);
  const file = (name: string, bytes: number) =>
    writeFileSync(join(mediaDir, name), Buffer.alloc(bytes, name.length));
  const scheduled = join(drive, SCHEDULED_FOLDER);
  const run = (day: number, keep: number) =>
    pooledBackup(
      {
        dbFile,
        mediaDir,
        root: drive,
        keep,
        app: '1.0',
        schema: 5,
        now: at(day),
        reserveBytes: 0,
      },
      hooks,
    );
  /** The backups Drashti would restore from, oldest first, by the rows their library holds. */
  const restorable = () =>
    readdirSync(scheduled)
      .filter((name) => name !== 'Media' && checkBackup(join(scheduled, name), 5).ok)
      .sort()
      .map((name) => ({ name, rows: rows(join(scheduled, name, 'drashti.sqlite')) }));
  const close = () => {
    if (db.open) db.close();
    rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  return { base, userData, mediaDir, drive, scheduled, db, add, media: file, run, restorable, close };
}

const hooks: PooledHooks = {
  gate: () => Promise.resolve(),
  throttle: () => Promise.resolve(),
  progress: () => undefined,
  cancelled: () => false,
  freeBytes: () => 100 * 1024 ** 3,
};

const at = (day: number) => new Date(Date.UTC(2026, 9, day, 21, 0));

const rows = (file: string) => {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    return (db.prepare('SELECT name FROM things ORDER BY rowid').all() as { name: string }[]).map(
      (r) => r.name,
    );
  } finally {
    db.close();
  }
};

/** As much of the library's own media table as a backup asks. */
const MEDIA_TABLE =
  'CREATE TABLE media (name TEXT, path TEXT, bytes INTEGER, missing INTEGER DEFAULT 0, deleted_at TEXT)';

const slash = (path: string) => path.replaceAll('\\', '/');

describe('a prune error after a scheduled backup finished never removes that backup (pairsafe27 PS4)', () => {
  it('keep 1: the older backup is removed, then a shared media file refuses: the new backup stays, whole and restorable', async () => {
    const w = world();
    try {
      w.add('first');
      w.media('placeholder-stale.bin', 64);
      await w.run(1, 1);
      // Gone from the library since: only the older backup lists it, so the prune removes it from the pool.
      rmSync(join(w.mediaDir, 'placeholder-stale.bin'));
      w.add('second');
      refuse.match = (path) => slash(path).endsWith('/Media/placeholder-stale.bin');
      await expect(w.run(2, 1), 'done, the stopped removal said by its code').resolves.toMatchObject({
        pruneError: 'EBUSY',
      });
      expect(refuse.count, 'the refusal came after the older backup was removed').toBe(1);
      refuse.match = null;
      expect(
        w.restorable().map((b) => b.rows),
        'one backup remains, the one just made',
      ).toEqual([['first', 'second']]);
      // And it restores in Drashti, whole: the next start puts it in place.
      w.db.close();
      const [kept] = w.restorable();
      requestRestore(w.userData, join(w.scheduled, kept?.name ?? ''));
      expect(applyPendingRestore(w.userData, { schema: 5, app: '1.0', now: at(3) })).toMatchObject({
        restored: true,
      });
      expect(rows(join(w.userData, 'drashti.sqlite'))).toEqual(['first', 'second']);
    } finally {
      w.close();
    }
  });

  it('keep 1, two older backups: the newer one is removed, the oldest refuses: the new backup stays', async () => {
    const w = world();
    try {
      w.add('first');
      w.media('placeholder-a.bin', 32);
      await w.run(1, 3);
      w.add('second');
      await w.run(2, 3);
      w.add('third');
      const [oldest] = readdirSync(w.scheduled)
        .filter((n) => n !== 'Media')
        .sort();
      refuse.match = (path) => slash(path).endsWith(`/${oldest ?? 'none'}/backup.json`);
      await expect(w.run(3, 1)).resolves.toMatchObject({ pruneError: 'EBUSY' });
      refuse.match = null;
      const left = w.restorable();
      expect(
        left.map((b) => b.rows),
        'the new backup is kept beside the oldest, whose removal refused; the one between them went',
      ).toEqual([['first'], ['first', 'second', 'third']]);
    } finally {
      w.close();
    }
  });

  it('keep 1: the first removal of an older backup refuses: the new backup stays, beside the older one', async () => {
    const w = world();
    try {
      w.add('first');
      await w.run(1, 1);
      const [older] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
      w.add('second');
      refuse.match = (path) => slash(path).endsWith(`/${older ?? 'none'}/backup.json`);
      refuse.code = 'EIO';
      await expect(w.run(2, 1)).resolves.toMatchObject({ pruneError: 'EIO' });
      refuse.match = null;
      expect(w.restorable().map((b) => b.rows)).toEqual([['first'], ['first', 'second']]);
    } finally {
      w.close();
    }
  });

  it('one that never goes keeps none of the others (alpha.31): nor the media that only they list, but its own', async () => {
    const w = world();
    try {
      w.add('first');
      w.media('placeholder-a.bin', 32);
      await w.run(1, 1);
      const [stuck] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
      refuse.match = (path) => slash(path).endsWith(`/${stuck ?? 'none'}/backup.json`);
      rmSync(join(w.mediaDir, 'placeholder-a.bin'));
      for (const day of [2, 3, 4]) {
        w.media(`placeholder-${String(day)}.bin`, 32);
        await expect(w.run(day, 1)).resolves.toMatchObject({ pruneError: 'EBUSY' });
        rmSync(join(w.mediaDir, `placeholder-${String(day)}.bin`));
      }
      expect(w.restorable(), 'the stuck one, whole, and the newest').toHaveLength(2);
      expect(readdirSync(join(w.scheduled, 'Media')).sort()).toEqual([
        'placeholder-4.bin',
        'placeholder-a.bin',
      ]);
    } finally {
      w.close();
    }
  });

  it.each(['drashti.sqlite', 'media.json', ''])(
    'one file held in an old backup (“%s”; none: the folder): what is left is no backup, and goes once let go (alpha.31)',
    async (name) => {
      const w = world();
      try {
        w.add('first');
        await w.run(1, 1);
        const [older = 'none'] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
        refuse.match = (path) => slash(path).endsWith(name ? `/${older}/${name}` : `/${older}`);
        for (const day of [2, 3]) {
          await expect(w.run(day, 1)).resolves.toMatchObject({ pruneError: 'EBUSY' });
          expect(w.restorable(), 'only the newest is a backup').toHaveLength(1);
          expect(readdirSync(join(w.scheduled, older))).toContain('.drashti-scheduled');
        }
        refuse.match = null;
        const next = await w.run(4, 1);
        expect(next.pruneError).toBeUndefined();
        expect(existsSync(join(w.scheduled, older)), 'no copy of the library stays there').toBe(false);
      } finally {
        w.close();
      }
    },
  );

  it('a backup that did not finish, one file of it held: the next one takes it away (alpha.31)', async () => {
    const w = world();
    try {
      w.add('first');
      w.media('placeholder-a.bin', 32);
      // The list of its media cannot be written, and the library's copy is held.
      refuse.match = (path) => /\/(?:media\.json|drashti\.sqlite)$/u.test(slash(path));
      await expect(w.run(1, 1), 'what stopped it is what is told').rejects.toMatchObject({ code: 'EBUSY' });
      const [left = 'none'] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
      expect(readdirSync(join(w.scheduled, left)).sort()).toEqual(['.drashti-scheduled', 'drashti.sqlite']);
      refuse.match = null;
      await expect(w.run(2, 1)).resolves.toMatchObject({ removed: 1 });
      expect(existsSync(join(w.scheduled, left))).toBe(false);
    } finally {
      w.close();
    }
  });

  it.each(['UNKNOWN', 'EBUSY', 'EIO'])(
    'an older backup whose note cannot be read now (%s) may be whole: it and all the shared media stay, until it can (alpha.31)',
    async (code) => {
      const w = world();
      try {
        w.add('first');
        w.media('placeholder-a.bin', 32);
        await w.run(1, 1);
        rmSync(join(w.mediaDir, 'placeholder-a.bin'));
        const [older = 'none'] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
        unread.note = `/${older}/backup.json`;
        unread.code = code;
        await expect(w.run(2, 1)).resolves.toMatchObject({
          removed: 0,
          poolRemoved: 0,
          pruneError: 'unread',
          unreadBackup: older,
        });
        unread.note = '';
        expect(w.restorable(), 'the older one is whole still').toHaveLength(2);
        expect(readdirSync(join(w.scheduled, 'Media'))).toEqual(['placeholder-a.bin']);
        await expect(w.run(3, 1)).resolves.toMatchObject({ removed: 2, poolRemoved: 1 });
      } finally {
        w.close();
      }
    },
  );

  it.each(['its marker', 'its folder, which OneDrive keeps,'])(
    'an older backup, %s not to be looked at now, may be whole: it and all the shared media stay (alpha.31)',
    async (what) => {
      const w = world();
      try {
        w.add('first');
        w.media('placeholder-a.bin', 32);
        await w.run(1, 1);
        rmSync(join(w.mediaDir, 'placeholder-a.bin'));
        const [older = 'none'] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
        if (what === 'its marker') unseen.end = `/${older}/.drashti-scheduled`;
        else {
          // Windows' readdir calls such a folder a link; here it is one.
          renameSync(join(w.scheduled, older), join(w.base, 'kept'));
          symlinkSync(join(w.base, 'kept'), join(w.scheduled, older), 'junction');
          unseen.end = `/${older}`;
        }
        await expect(w.run(2, 1)).resolves.toMatchObject({
          removed: 0,
          poolRemoved: 0,
          pruneError: 'unread',
          unreadBackup: older,
        });
        expect(existsSync(join(w.scheduled, older, 'backup.json'))).toBe(true);
        expect(readdirSync(join(w.scheduled, 'Media'))).toEqual(['placeholder-a.bin']);
        // A true link is nothing of Drashti's: it keeps no media.
        unseen.end = '';
        await expect(w.run(3, 1)).resolves.toMatchObject({ poolRemoved: 1 });
      } finally {
        w.close();
      }
    },
  );

  it.each(['EBUSY', 'EPERM', 'EIO', 'UNKNOWN'])(
    'a new media file that cannot be read (%s) stops no backup: it is told by name, takes nothing away, and goes with the next (alpha.31)',
    async (code) => {
      const w = world();
      try {
        w.db.exec("INSERT INTO media (name, path) VALUES ('Placeholder arti', 'ab/new.bin')");
        mkdirSync(join(w.mediaDir, 'ab'));
        w.media('placeholder-a.bin', 32);
        await w.run(1, 2);
        w.media('ab/new.bin', 48);
        w.media('placeholder-z.bin', 16);
        Object.assign(media, { unread: 'new.bin', code });
        await expect(w.run(2, 2)).resolves.toMatchObject({
          copied: 1,
          files: 2,
          removed: 0,
          poolRemoved: 0,
          mediaUnread: ['Placeholder arti'],
        });
        const shared = join(w.scheduled, 'Media');
        expect(readdirSync(shared).sort()).toEqual(['ab', 'placeholder-a.bin', 'placeholder-z.bin']);
        expect(readdirSync(join(shared, 'ab')), 'nor the half of it').toEqual([]);
        // One that is in the shared media already is not read again.
        media.unread = 'placeholder-a.bin';
        const next = await w.run(3, 2);
        expect(next).toMatchObject({ copied: 1, files: 3, poolRemoved: 0 });
        expect(next.mediaUnread).toBeUndefined();
        expect(readdirSync(join(shared, 'ab'))).toEqual(['new.bin']);
      } finally {
        w.close();
      }
    },
  );

  it('a media file cut short on this computer never takes the place of the whole one the backups share, and that comes back (alpha.31)', async () => {
    const w = world();
    try {
      const whole = Buffer.alloc(64, 5);
      const hash = createHash('sha256').update(whole).digest('hex');
      const path = `${hash.slice(0, 2)}/${hash}.mp4`;
      w.db.prepare("INSERT INTO media (name, path) VALUES ('Placeholder arti', ?)").run(path);
      const own = join(w.mediaDir, path);
      const shared = join(w.scheduled, 'Media', path);
      mkdirSync(join(w.mediaDir, hash.slice(0, 2)));
      writeFileSync(own, whole);
      await w.run(1, 1);
      // Cut short by a disk's repair: it reads without an error. The next day it cannot be read either.
      writeFileSync(own, whole.subarray(0, 32));
      for (const day of [2, 3]) {
        if (day === 3) media.unread = '.mp4';
        const kept = await w.run(day, 1);
        expect(kept).toMatchObject({ copied: 0, files: 1, poolRemoved: 0, mediaKept: ['Placeholder arti'] });
        expect(kept.mediaUnread, 'it is in the backup').toBeUndefined();
        expect(readFileSync(shared).equals(whole)).toBe(true);
      }
      media.unread = '';
      // The other way about, the shared one is what was cut short: the library's takes its place, as ever.
      writeFileSync(own, whole);
      writeFileSync(shared, whole.subarray(0, 32));
      const mended = await w.run(4, 1);
      expect(mended).toMatchObject({ copied: 1, files: 1 });
      expect(mended.mediaKept).toBeUndefined();
      expect(readFileSync(shared).equals(whole)).toBe(true);
      // Restored over one cut short, the whole one is the library's again.
      writeFileSync(own, whole.subarray(0, 32));
      await w.run(5, 1);
      w.db.close();
      const [newest] = w.restorable();
      requestRestore(w.userData, join(w.scheduled, newest?.name ?? ''));
      expect(applyPendingRestore(w.userData, { schema: 5, app: '1.0', now: at(6) })).toMatchObject({
        restored: true,
      });
      expect(readFileSync(own).equals(whole)).toBe(true);
    } finally {
      w.close();
    }
  });

  it('a media file gone from this computer, though the library still has it, keeps its shared copy, and comes back; one deleted there goes (alpha.31)', async () => {
    const w = world();
    try {
      const row = w.db.prepare('INSERT INTO media (name, path) VALUES (?, ?)');
      row.run('Placeholder arti', 'arti.mp4');
      row.run('Placeholder katha', 'katha.mp4');
      // What a library must never name, and what no backup ever had.
      row.run('Placeholder outside', '../../userData/drashti.sqlite');
      row.run('Placeholder nowhere', 'nowhere.mp4');
      w.media('arti.mp4', 32);
      w.media('katha.mp4', 16);
      await expect(w.run(1, 1)).resolves.toMatchObject({ copied: 2, files: 2 });
      w.db.exec("UPDATE media SET deleted_at = 'today' WHERE path = 'katha.mp4'");
      rmSync(join(w.mediaDir, 'arti.mp4'));
      rmSync(join(w.mediaDir, 'katha.mp4'));
      await expect(w.run(2, 1)).resolves.toMatchObject({
        files: 1,
        poolRemoved: 1,
        mediaGone: ['Placeholder arti'],
      });
      // The whole Media folder gone: no less.
      rmSync(w.mediaDir, { recursive: true });
      const newest = await w.run(3, 1);
      expect(newest).toMatchObject({ files: 1, poolRemoved: 0, mediaGone: ['Placeholder arti'] });
      expect(readdirSync(join(w.scheduled, 'Media'))).toEqual(['arti.mp4']);
      w.db.close();
      requestRestore(w.userData, join(w.scheduled, newest.folder));
      expect(applyPendingRestore(w.userData, { schema: 5, app: '1.0', now: at(4) })).toMatchObject({
        restored: true,
      });
      expect(readdirSync(w.mediaDir)).toEqual(['arti.mp4']);
    } finally {
      w.close();
    }
  });

  it('a library that cannot say which media it has stops a scheduled backup, and nothing goes; one by hand is made (alpha.31)', async () => {
    const w = world();
    try {
      w.db.exec("INSERT INTO media (name, path) VALUES ('Placeholder arti', 'arti.mp4')");
      w.media('arti.mp4', 32);
      w.media('katha.mp4', 16);
      const first = await w.run(1, 1);
      rmSync(join(w.mediaDir, 'arti.mp4'));
      w.db.exec('ALTER TABLE media RENAME COLUMN bytes TO other');
      await expect(w.run(2, 1)).rejects.toThrow('no such column');
      expect(readdirSync(w.scheduled).sort()).toEqual([first.folder, 'Media'].sort());
      expect(readdirSync(join(w.scheduled, 'Media')).sort()).toEqual(['arti.mp4', 'katha.mp4']);
      await expect(
        backupLibrary(w.db, w.drive, { mediaDir: w.mediaDir, app: '1.0', schema: 5, now: at(3) }),
      ).resolves.toMatchObject({ mediaFiles: 1 });
    } finally {
      w.close();
    }
  });

  it('a media file cut short before its first scheduled backup is copied and named, until it is whole again (alpha.31)', async () => {
    const w = world();
    try {
      const whole = Buffer.alloc(64, 5);
      const hash = createHash('sha256').update(whole).digest('hex');
      const path = `${hash.slice(0, 2)}/${hash}.mp4`;
      const row = w.db.prepare('INSERT INTO media (name, path, bytes) VALUES (?, ?, ?)');
      row.run('Placeholder arti', path, 64);
      row.run('Placeholder whole', 'whole.mp4', 16);
      row.run('Placeholder unknown', 'unknown.mp4', null);
      w.media('whole.mp4', 16);
      w.media('unknown.mp4', 16);
      const own = join(w.mediaDir, path);
      const shared = join(w.scheduled, 'Media', path);
      mkdirSync(join(w.mediaDir, hash.slice(0, 2)));
      writeFileSync(own, whole.subarray(0, 32));
      const cut = { files: 3, mediaDamaged: ['Placeholder arti'] };
      await expect(w.run(1, 1)).resolves.toMatchObject({ ...cut, copied: 3 });
      expect(readFileSync(shared)).toHaveLength(32);
      await expect(w.run(2, 1), 'and each time').resolves.toMatchObject({ ...cut, copied: 0 });
      writeFileSync(own, whole);
      const mended = await w.run(3, 1);
      expect(mended).toMatchObject({ files: 3, copied: 1 });
      expect(mended.mediaDamaged).toBeUndefined();
      expect(readFileSync(shared).equals(whole)).toBe(true);
      // Cut short now, the shared one is whole: that is what is told, once.
      writeFileSync(own, whole.subarray(0, 32));
      const kept = await w.run(4, 1);
      expect(kept).toMatchObject({ copied: 0, mediaKept: ['Placeholder arti'] });
      expect(kept.mediaDamaged).toBeUndefined();
    } finally {
      w.close();
    }
  });

  it('a shared copy that is itself cut short is said to be damaged, never kept, when none can be read here, or none is there (alpha.31)', async () => {
    const w = world();
    try {
      const whole = Buffer.alloc(64, 5);
      const hash = createHash('sha256').update(whole).digest('hex');
      const path = `${hash.slice(0, 2)}/${hash}.mp4`;
      w.db.prepare("INSERT INTO media (name, path, bytes) VALUES ('Placeholder arti', ?, 64)").run(path);
      const own = join(w.mediaDir, path);
      mkdirSync(join(w.mediaDir, hash.slice(0, 2)));
      writeFileSync(own, whole.subarray(0, 32));
      await w.run(1, 1);
      // Whole again, and not to be read that night; the next day it is gone.
      writeFileSync(own, whole);
      media.unread = '.mp4';
      for (const day of [2, 3]) {
        if (day === 3) rmSync(own);
        const made = await w.run(day, 1);
        expect(made).toMatchObject({ copied: 0, files: 1, mediaDamaged: ['Placeholder arti'] });
        expect([made.mediaKept, made.mediaGone]).toEqual([undefined, undefined]);
      }
    } finally {
      w.close();
    }
  });

  it('an older backup whose list of media cannot be read keeps all the shared media, and is named (alpha.31)', async () => {
    const w = world();
    try {
      w.media('placeholder-a.bin', 32);
      const { folder } = await w.run(1, 2);
      rmSync(join(w.mediaDir, 'placeholder-a.bin'));
      writeFileSync(join(w.scheduled, folder, 'media.json'), '{');
      await expect(w.run(2, 2)).resolves.toMatchObject({
        poolRemoved: 0,
        pruneError: 'unread',
        unreadBackup: folder,
      });
      expect(readdirSync(join(w.scheduled, 'Media'))).toEqual(['placeholder-a.bin']);
    } finally {
      w.close();
    }
  });

  it.each(['the backup just made', 'the shared media', 'a stranger’s folder'])(
    '%s not to be read now: none of the shared media goes, and no older backup is named (alpha.31)',
    async (what) => {
      const w = world();
      try {
        w.media('placeholder-a.bin', 32);
        await w.run(1, 1);
        rmSync(join(w.mediaDir, 'placeholder-a.bin'));
        if (what === 'the backup just made') unread.note = `/Drashti backup ${fileStamp(at(2))}/backup.json`;
        else if (what === 'the shared media') {
          // Windows' readdir calls such a folder a link; here it is one.
          renameSync(join(w.scheduled, 'Media'), join(w.base, 'kept'));
          symlinkSync(join(w.base, 'kept'), join(w.scheduled, 'Media'), 'junction');
          unseen.end = `/${SCHEDULED_FOLDER}/Media`;
        } else {
          mkdirSync(join(w.scheduled, 'Placeholder holiday'));
          unseen.end = '/Placeholder holiday/.drashti-scheduled';
        }
        const made = await w.run(2, 1);
        expect(made).toMatchObject({ poolRemoved: 0, pruneError: 'unread' });
        expect(made.unreadBackup).toBeUndefined();
        expect(readdirSync(join(w.scheduled, 'Media'))).toEqual(['placeholder-a.bin']);
        unread.note = '';
        unseen.end = '';
        await expect(w.run(3, 1), 'read again, it goes').resolves.toMatchObject({ poolRemoved: 1 });
      } finally {
        w.close();
      }
    },
  );

  it('a cut Trim made, its name no hash, never takes the shared copy’s place once it is cut short here; whole, it does (alpha.31)', async () => {
    const w = world();
    try {
      w.db.exec(
        "INSERT INTO media (name, path, bytes) VALUES ('Placeholder cut', 'Placeholder (0-10).mp4', 64)",
      );
      const name = 'Placeholder (0-10).mp4';
      const shared = join(w.scheduled, 'Media', name);
      w.media(name, 64);
      await w.run(1, 1);
      w.media(name, 32);
      for (const day of [2, 3]) {
        const kept = await w.run(day, 1);
        expect(kept).toMatchObject({ copied: 0, files: 1, poolRemoved: 0, mediaKept: ['Placeholder cut'] });
        expect(kept.mediaDamaged, 'the backup’s own is whole').toBeUndefined();
        expect(readFileSync(shared)).toHaveLength(64);
      }
      // The other way about, the shared one is what was cut short: the library's takes its place, as ever.
      w.media(name, 64);
      writeFileSync(shared, Buffer.alloc(32));
      const mended = await w.run(4, 1);
      expect(mended).toMatchObject({ copied: 1, files: 1 });
      expect(mended.mediaKept).toBeUndefined();
      expect(readFileSync(shared)).toHaveLength(64);
    } finally {
      w.close();
    }
  });

  it('songs’ drawn shapes, made again as they play, are left out; an older backup that lists one keeps it, and restores (alpha.31)', async () => {
    const w = world();
    try {
      const shape = `video-analysis/${'ab'.repeat(32)}-song-v1.json`;
      mkdirSync(join(w.mediaDir, 'video-analysis'));
      w.media('placeholder-a.bin', 32);
      const older = join(w.scheduled, (await w.run(1, 2)).folder);
      const shared = join(w.scheduled, 'Media');
      // As one made before this has it.
      mkdirSync(join(shared, 'video-analysis'));
      writeFileSync(join(shared, shape), '{}');
      writeFileSync(join(older, 'media.json'), JSON.stringify({ files: ['placeholder-a.bin', shape] }));
      w.media(shape, 16);
      await expect(w.run(2, 2)).resolves.toMatchObject({ copied: 0, files: 1, poolRemoved: 0 });
      w.db.close();
      requestRestore(w.userData, older);
      expect(applyPendingRestore(w.userData, { schema: 5, app: '1.0', now: at(3) })).toMatchObject({
        restored: true,
      });
      expect(readFileSync(join(w.mediaDir, shape), 'utf8')).toBe('{}');
    } finally {
      w.close();
    }
  });

  it('control: a full backup drive still refuses the whole, and the older backup stays', async () => {
    const w = world();
    try {
      w.add('first');
      await w.run(1, 1);
      w.media('placeholder-a.bin', 32);
      media.driveFull = true;
      await expect(w.run(2, 1)).rejects.toMatchObject({ code: 'ENOSPC' });
      expect(w.restorable()).toHaveLength(1);
    } finally {
      w.close();
    }
  });

  it('by hand: what stopped it is told, though what is half done cannot be removed (alpha.31)', async () => {
    const w = world();
    try {
      refuse.match = () => true;
      const check = () => Promise.reject(Object.assign(new Error('placeholder full'), { code: 'ENOSPC' }));
      const options = { mediaDir: null, app: '1.0', schema: 5, now: at(1), check };
      await expect(backupLibrary(w.db, w.drive, options)).rejects.toMatchObject({ code: 'ENOSPC' });
      w.db.close();
      await expect(copyDamagedLibrary(w.db, w.drive, at(1))).rejects.toThrow('not open');
      expect(refuse.count, 'each clean-up was refused').toBe(2);
      expect(readdirSync(w.drive).every((name) => /not finished|damaged/u.test(name))).toBe(true);
    } finally {
      w.close();
    }
  });

  it.each([
    ['is not there', null],
    ['was cut short', '\0\0\0'],
  ])(
    'an older backup whose note %s did not finish: it goes, and the media only it lists',
    async (_, text) => {
      const w = world();
      try {
        w.add('first');
        w.media('placeholder-a.bin', 32);
        await w.run(1, 1);
        rmSync(join(w.mediaDir, 'placeholder-a.bin'));
        const [older = 'none'] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
        const note = join(w.scheduled, older, 'backup.json');
        if (text === null) rmSync(note);
        else writeFileSync(note, text);
        await expect(w.run(2, 1)).resolves.toMatchObject({ removed: 1, poolRemoved: 1 });
        expect(existsSync(join(w.scheduled, older))).toBe(false);
      } finally {
        w.close();
      }
    },
  );

  it('a file just copied, held for a moment on Windows, stops no backup (alpha.31)', async () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    const w = world();
    try {
      w.media('placeholder-a.bin', 32);
      Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
      // Longer than a small file's own waits (175 ms) last.
      held.times = 4;
      await expect(w.run(1, 1)).resolves.toMatchObject({ copied: 1, files: 1 });
      expect(held.times).toBe(0);
    } finally {
      if (platform) Object.defineProperty(process, 'platform', platform);
      w.close();
    }
  });

  it('once removals work again, the next backup prunes as ever: the one kept goes then, and the newest stays', async () => {
    const w = world();
    try {
      w.add('first');
      await w.run(1, 1);
      w.add('second');
      const [older] = readdirSync(w.scheduled).filter((n) => n !== 'Media');
      refuse.match = (path) => slash(path).endsWith(`/${older ?? 'none'}/backup.json`);
      await expect(w.run(2, 1)).resolves.toMatchObject({ pruneError: 'EBUSY' });
      refuse.match = null;
      w.add('third');
      const next = await w.run(3, 1);
      expect(next).toMatchObject({ removed: 2 });
      expect(next.pruneError, 'nothing stopped this time').toBeUndefined();
      expect(w.restorable().map((b) => b.rows)).toEqual([['first', 'second', 'third']]);
    } finally {
      w.close();
    }
  });

  it('control: a backup that did not finish (its media list refused) is still removed, and the older one stays', async () => {
    const w = world();
    try {
      w.add('first');
      w.media('placeholder-a.bin', 32);
      await w.run(1, 1);
      w.add('second');
      const before = readdirSync(w.scheduled);
      refuse.match = (path) =>
        slash(path).endsWith('/media.json') && !before.some((n) => slash(path).includes(`/${n}/`));
      refuse.code = 'ENOSPC';
      await expect(w.run(2, 1)).rejects.toMatchObject({ code: 'ENOSPC' });
      refuse.match = null;
      expect(readdirSync(w.scheduled).sort(), 'nothing half done is left').toEqual(before.sort());
      expect(w.restorable().map((b) => b.rows)).toEqual([['first']]);
      expect(existsSync(join(w.scheduled, 'Media', 'placeholder-a.bin'))).toBe(true);
    } finally {
      w.close();
    }
  });

  it('control: a backup whose own note is refused did not finish: it is removed, and the older one stays', async () => {
    const w = world();
    try {
      w.add('first');
      await w.run(1, 1);
      w.add('second');
      const before = readdirSync(w.scheduled);
      refuse.match = (path) =>
        slash(path).endsWith('/backup.json') && !before.some((n) => slash(path).includes(`/${n}/`));
      refuse.code = 'ENOSPC';
      await expect(w.run(2, 1)).rejects.toMatchObject({ code: 'ENOSPC' });
      expect(refuse.count).toBe(1);
      refuse.match = null;
      expect(readdirSync(w.scheduled).sort(), 'nothing half done is left').toEqual(before.sort());
      expect(w.restorable().map((b) => b.rows)).toEqual([['first']]);
    } finally {
      w.close();
    }
  });
});
