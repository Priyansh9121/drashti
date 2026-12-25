import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LATEST_VERSION, openDatabase } from '../../db/base/database';
import { backupLibrary, checkBackup, LIBRARY_FILE, MANIFEST, MEDIA, NOTE, poolRefusal } from './backup';

/*
 * What a backup's refusals say (alpha.27 N16, from the review of security PATH-2: N1): a missing file, a folder and a
 * link are told apart. What is refused, and with which code, stays as it is. Temporary folders, placeholder names and
 * bytes only.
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

describe('why a file a scheduled backup lists is not taken from its shared media (N1)', () => {
  /** The pool, and a folder outside it. */
  const places = () => ({ pool: temp('pool'), outside: temp('pool-outside') });

  it('says a link is a link, whether its file is there or not', () => {
    const { pool, outside } = places();
    writeFileSync(join(outside, 'secret.txt'), 'Placeholder owner secret.');
    symlinkSync(join(outside, 'secret.txt'), join(pool, 'secret.txt'));
    symlinkSync(join(outside, 'gone.txt'), join(pool, 'gone.txt'));
    expect(poolRefusal(pool, 'secret.txt')).toBe(
      'The backup’s shared media holds a link, not a file: secret.txt',
    );
    expect(poolRefusal(pool, 'gone.txt')).toBe(
      'The backup’s shared media holds a link, not a file: gone.txt',
    );
  });

  it('says a folder is a folder', () => {
    const { pool } = places();
    mkdirSync(join(pool, 'secret.txt'));
    expect(poolRefusal(pool, 'secret.txt')).toBe(
      'The backup’s shared media holds a folder, not a file: secret.txt',
    );
  });

  it('says a file that is not there is missing', () => {
    const { pool } = places();
    expect(poolRefusal(pool, 'secret.txt')).toBe(
      'The backup’s shared media is missing a file it lists: secret.txt',
    );
  });

  it('says a file reached through a linked folder is reached through a link', () => {
    const { pool, outside } = places();
    writeFileSync(join(outside, 'secret.txt'), 'Placeholder owner secret.');
    linkFolder(outside, join(pool, 'sub'));
    expect(poolRefusal(pool, join('sub', 'secret.txt'))).toBe(
      `The backup’s shared media reaches a file through a link to another place: ${join('sub', 'secret.txt')}`,
    );
  });
});

describe('what a check says when a backup’s media is not inside it', () => {
  /** A scheduled backup's shape whose list of shared files is empty: no Media of its own, a note naming the pool. */
  async function pooled() {
    const source = temp('pool-source');
    const db = openDatabase(join(source, LIBRARY_FILE));
    mkdirSync(join(source, MEDIA));
    const saved = await backupLibrary(db, temp('pool-backups'), {
      mediaDir: join(source, MEDIA),
      app: '1.0.0',
      schema: LATEST_VERSION,
      now: new Date(),
    });
    db.close();
    const folder = saved.folder;
    rmSync(join(folder, MEDIA), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    const note = JSON.parse(readFileSync(join(folder, NOTE), 'utf8')) as Record<string, unknown>;
    writeFileSync(join(folder, NOTE), JSON.stringify({ ...note, media: true, mediaPool: '../Media' }));
    writeFileSync(join(folder, MANIFEST), JSON.stringify({ files: [] }));
    return folder;
  }

  it('says the media is missing when the shared Media folder is not there, not that it is a link', async () => {
    const folder = await pooled();
    expect(checkBackup(folder, LATEST_VERSION)).toEqual({
      ok: false,
      code: 'unfinished',
      message: 'The backup’s media is missing.',
    });
  });

  it('still says a shared Media folder that is a link to another place leads outside the backup', async () => {
    const folder = await pooled();
    linkFolder(temp('pool-elsewhere'), join(folder, '..', MEDIA));
    expect(checkBackup(folder, LATEST_VERSION)).toEqual({
      ok: false,
      code: 'unfinished',
      message:
        'That backup’s Media folder leads outside the backup (it is a link to another place), so it cannot be restored.',
    });
  });
});
