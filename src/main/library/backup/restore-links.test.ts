import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LATEST_VERSION, openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import {
  applyPendingRestore,
  backupLibrary,
  checkBackup,
  LIBRARY_FILE,
  MANIFEST,
  MEDIA,
  NOTE,
  requestRestore,
} from './backup';
import { MediaRemoval } from '../media/media-removal';

/*
 * A backup made by someone else (security audit PATH-1, PATH-2): its library and its media folder are theirs, so
 * neither may reach a file of the owner's outside Drashti's media folder. The start-up purge of deleted media never
 * follows a hash or a link out of Media, a restore never brings a link in, and a backup's shared media pool is only
 * the Media folder beside it. Temporary folders, placeholder names and bytes only.
 */

const made: string[] = [];
const temp = (name: string) => {
  const dir = mkdtempSync(join(tmpdir(), `drashti-${name}-`));
  made.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A folder link (a junction on Windows, which needs no special rights). */
const linkFolder = (target: string, at: string) => {
  symlinkSync(target, at, 'junction');
};

const isThere = (path: string) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};

/** A library whose media rows are deleted (so the next start purges them), as a restored backup may hold. */
function deletedRows(rows: { id: string; path: string; sha256: string }[]) {
  const db = openDatabase(':memory:');
  const insert = db.prepare(
    "INSERT INTO media (id, kind, name, path, sha256, deleted_at) VALUES (?, 'image', ?, ?, ?, '2026-10-01T00:00:00.000Z')",
  );
  for (const r of rows) insert.run(r.id, `Placeholder ${r.id}.png`, r.path, r.sha256);
  return { db, removal: new MediaRemoval(db, { onScreens: () => new Set() }) };
}

describe('PATH-1: the start-up purge of deleted media', () => {
  it('never takes a hash from the library as a path out of Media', async () => {
    const base = temp('purge-hash');
    const media = join(base, 'media');
    mkdirSync(join(media, 'stills'), { recursive: true });
    mkdirSync(join(base, 'outside'));
    const victim = join(base, 'outside', 'victim.jpg');
    writeFileSync(victim, 'Placeholder owner picture.');
    writeFileSync(join(media, 'x.png'), 'Placeholder media.');
    const { db, removal } = deletedRows([{ id: 'x', path: 'x.png', sha256: '../../outside/victim' }]);
    try {
      await removal.purge(media, new Set());
      expect(existsSync(victim)).toBe(true);
      // The row's own file in Media still goes.
      expect(existsSync(join(media, 'x.png'))).toBe(false);
    } finally {
      db.close();
    }
  });

  it('never follows a link in Media to a file outside it', async () => {
    const base = temp('purge-link');
    const media = join(base, 'media');
    mkdirSync(media);
    mkdirSync(join(base, 'outside'));
    const victim = join(base, 'outside', 'victim.txt');
    writeFileSync(victim, 'Placeholder owner document.');
    linkFolder(join(base, 'outside'), join(media, 'd'));
    const { db, removal } = deletedRows([{ id: 'd', path: 'd/victim.txt', sha256: 'ab' }]);
    try {
      await removal.purge(media, new Set());
      expect(existsSync(victim)).toBe(true);
    } finally {
      db.close();
    }
  });

  it('still removes a deleted item’s own file and still frame inside Media', async () => {
    const base = temp('purge-own');
    const media = join(base, 'media');
    mkdirSync(join(media, 'aa'), { recursive: true });
    mkdirSync(join(media, 'stills'));
    writeFileSync(join(media, 'aa', 'pic.png'), 'Placeholder media.');
    writeFileSync(join(media, 'stills', 'aa.jpg'), 'Placeholder still.');
    const { db, removal } = deletedRows([{ id: 'pic', path: 'aa/pic.png', sha256: 'aa' }]);
    try {
      expect(await removal.purge(media, new Set())).toBe(1);
      expect(existsSync(join(media, 'aa', 'pic.png'))).toBe(false);
      expect(existsSync(join(media, 'stills', 'aa.jpg'))).toBe(false);
    } finally {
      db.close();
    }
  });
});

/** A finished backup made by Drashti from a placeholder library, and an empty data folder to restore it into. */
async function madeBackup() {
  const source = temp('restore-source');
  const db = openDatabase(join(source, LIBRARY_FILE));
  const repo = new PresentationRepo(db);
  repo.insert({
    libraryId: repo.ensureLibrary('Default'),
    name: 'Placeholder From Backup',
    groups: [{ name: 'G', slides: [{ elements: [] }] }],
  });
  mkdirSync(join(source, MEDIA));
  writeFileSync(join(source, MEDIA, 'kept.txt'), 'Placeholder media.');
  const saved = await backupLibrary(db, temp('restore-backups'), {
    mediaDir: join(source, MEDIA),
    app: '1.0.0',
    schema: LATEST_VERSION,
    now: new Date(),
  });
  db.close();
  const current = temp('restore-current');
  openDatabase(join(current, LIBRARY_FILE)).close();
  return { folder: saved.folder, current };
}

const restore = (current: string, from: string) => {
  requestRestore(current, from);
  return applyPendingRestore(current, { schema: LATEST_VERSION, app: '1.0.0', now: new Date() });
};

describe('PATH-1: restoring a backup whose Media holds a link', () => {
  it('brings the backup’s files in, but never its links', async () => {
    const { folder, current } = await madeBackup();
    const outside = temp('restore-outside');
    writeFileSync(join(outside, 'victim.txt'), 'Placeholder owner document.');
    linkFolder(outside, join(folder, MEDIA, 'd'));
    expect(restore(current, folder)).toMatchObject({ restored: true, media: true });
    expect(readFileSync(join(current, MEDIA, 'kept.txt'), 'utf8')).toBe('Placeholder media.');
    expect(isThere(join(current, MEDIA, 'd'))).toBe(false);
    expect(existsSync(join(outside, 'victim.txt'))).toBe(true);
  });
});

describe('PATH-2: a backup’s shared media pool', () => {
  /** A scheduled backup's shape: no Media of its own, a note naming the pool and a list of the files it needs. */
  async function pooled(pool: string) {
    const { folder, current } = await madeBackup();
    rmSync(join(folder, MEDIA), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    const note = JSON.parse(readFileSync(join(folder, NOTE), 'utf8')) as Record<string, unknown>;
    writeFileSync(join(folder, NOTE), JSON.stringify({ ...note, media: true, mediaPool: pool }));
    writeFileSync(join(folder, MANIFEST), JSON.stringify({ files: ['secret.txt'] }));
    return { folder, current };
  }

  it('is only the Media folder beside the backup', async () => {
    const { folder } = await pooled('../outside');
    mkdirSync(join(folder, '..', 'outside'));
    writeFileSync(join(folder, '..', 'outside', 'secret.txt'), 'Placeholder owner secret.');
    expect(checkBackup(folder, LATEST_VERSION)).toMatchObject({ ok: false, code: 'unfinished' });
  });

  it('is refused when that Media folder is a link to another place', async () => {
    const { folder } = await pooled('../Media');
    const outside = temp('pool-outside');
    writeFileSync(join(outside, 'secret.txt'), 'Placeholder owner secret.');
    linkFolder(outside, join(folder, '..', MEDIA));
    expect(checkBackup(folder, LATEST_VERSION)).toMatchObject({ ok: false, code: 'unfinished' });
  });

  it('never copies a linked file in the pool into the library', async () => {
    const { folder, current } = await pooled('../Media');
    const outside = temp('pool-file-outside');
    writeFileSync(join(outside, 'secret.txt'), 'Placeholder owner secret.');
    mkdirSync(join(folder, '..', MEDIA));
    symlinkSync(join(outside, 'secret.txt'), join(folder, '..', MEDIA, 'secret.txt'));
    const outcome = restore(current, folder);
    expect(outcome.restored).toBe(false);
    expect(existsSync(join(current, MEDIA, 'secret.txt'))).toBe(false);
  });

  it('still restores a pooled backup whose files are plain files in the Media folder beside it', async () => {
    const { folder, current } = await pooled('../Media');
    mkdirSync(join(folder, '..', MEDIA));
    writeFileSync(join(folder, '..', MEDIA, 'secret.txt'), 'Placeholder shared media.');
    expect(restore(current, folder)).toMatchObject({ restored: true, media: true });
    expect(readFileSync(join(current, MEDIA, 'secret.txt'), 'utf8')).toBe('Placeholder shared media.');
  });
});
