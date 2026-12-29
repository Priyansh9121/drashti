import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { FileActions } from './file-actions';
import { NAMED_COPIES_DIR, NamedCopies } from './named-copies';

const HASH = 'ab12'.repeat(16);
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function setup(free = 1024 ** 4) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-named-copies-'));
  roots.push(root);
  const mediaDir = join(root, 'Media');
  const file = join(mediaDir, 'ab', `${HASH}.mp4`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, 'placeholder film', { mode: 0o600 });
  // As a file of the library is: there long before anyone asks for it.
  utimesSync(file, new Date('2026-12-01'), new Date('2026-12-01'));
  const dir = join(root, NAMED_COPIES_DIR);
  return { root, mediaDir, file, dir, copies: new NamedCopies(dir, () => free) };
}

it('gives a file its real name outside Media, once; nothing done to it reaches the library', async () => {
  const { file, dir, copies } = setup();
  const copy = await copies.of(file, 'Placeholder કથા.mp4');
  expect(basename(copy)).toBe('Placeholder કથા.mp4');
  expect(dirname(dirname(copy))).toBe(dir);
  expect(readFileSync(copy, 'utf8')).toBe('placeholder film');
  expect(await copies.of(file, 'Placeholder કથા.mp4')).toBe(copy);
  // Written over: the library's is as it was, and the next one asked for is whole.
  writeFileSync(copy, 'changed');
  expect(readFileSync(file, 'utf8')).toBe('placeholder film');
  const next = await copies.of(file, 'Placeholder કથા.mp4');
  expect(next).not.toBe(copy);
  // Moved away to a stick: made again.
  renameSync(next, join(dir, 'taken.mp4'));
  expect(readFileSync(await copies.of(file, 'Placeholder કથા.mp4'), 'utf8')).toBe('placeholder film');
  expect(existsSync(file)).toBe(true);
});

it('a name no disk takes, or with another ending, still gives a file that opens', async () => {
  const { file, copies } = setup();
  expect(basename(await copies.of(file, 'Placeholder: 1/2?.mp4'))).toBe('Placeholder_ 1_2_.mp4');
  expect(basename(await copies.of(file, 'Placeholder no. 5'))).toBe('Placeholder no. 5.mp4');
  expect(basename(await copies.of(file, '../..'))).toMatch(/\.mp4$/u);
});

it('says so when there is no room, and leaves nothing', async () => {
  const { file, dir, copies } = setup(1024);
  // Where the disk clones there is nothing to make room for.
  const made = await copies.of(file, 'Placeholder.mp4').catch((error: unknown) => String(error));
  if (made.includes('Not enough free space')) expect(readdirSync(dir)).toEqual([]);
  else expect(readFileSync(made, 'utf8')).toBe('placeholder film');
});

it('a long video is there at once with no room for another, and the library’s stays as it was', async () => {
  const { file, copies } = setup(1024);
  truncateSync(file, 65 * 1024 * 1024);
  utimesSync(file, new Date('2026-12-01'), new Date('2026-12-01'));
  const was = statSync(file);
  const copy = await copies.of(file, 'Placeholder long.mp4');
  expect(statSync(copy).size).toBe(was.size);
  rmSync(copy);
  const now = statSync(file);
  expect([now.size, now.mtimeMs, now.mode]).toEqual([was.size, was.mtimeMs, was.mode]);
});

it('at the next start what was made goes, but never one changed since, nor a folder something was put in', async () => {
  const { file, dir, copies } = setup();
  const plain = await copies.of(file, 'Placeholder plain.mp4');
  const changed = await copies.of(file, 'Placeholder changed.mp4');
  const joined = await copies.of(file, 'Placeholder joined.mp4');
  await new Promise((done) => setTimeout(done, 20));
  writeFileSync(changed, 'a person’s own work');
  writeFileSync(join(dirname(joined), 'Placeholder notes.txt'), 'theirs');
  writeFileSync(join(dir, 'Placeholder theirs.txt'), 'theirs');
  await new NamedCopies(dir).tidy();
  expect([plain, changed, joined].map((f) => existsSync(f))).toEqual([false, true, true]);
  expect(existsSync(dirname(plain))).toBe(false);
  expect(existsSync(join(dir, 'Placeholder theirs.txt'))).toBe(true);
  expect(existsSync(file)).toBe(true);
  // No folder yet: nothing to do.
  await new NamedCopies(join(dir, 'none')).tidy();
});

it('Show in Finder never leads into Media, nor to a file called by its hash', async () => {
  const { root, mediaDir, file, copies } = setup();
  const db = openDatabase(':memory:');
  try {
    const actions = new FileActions(db, { mediaDir, livePresentation: () => null });
    const own = join(root, 'Placeholder original.mp4');
    const carried = join(root, `${HASH}.mp4`);
    for (const path of [own, carried]) writeFileSync(path, 'placeholder film');
    const add = db.prepare(
      "INSERT INTO media (id, kind, name, path, source_path) VALUES (?, 'video', ?, ?, ?)",
    );
    const rel = `ab/${HASH}.mp4`;
    add.run('own', 'Placeholder.mp4', rel, own);
    add.run('gone', 'Placeholder gone.mp4', rel, '/nowhere/Placeholder.mp4');
    add.run('carried', 'Placeholder carried.mp4', rel, carried);
    add.run('from-media', 'Placeholder inside.mp4', rel, file);
    add.run('hashed', `${HASH}.mp4`, rel, null);
    add.run('missing', 'Placeholder missing.mp4', '', null);
    const shown = (id: string) => actions.fileToTake(id, copies);
    // The person's own file, while it is there.
    expect(await shown('own')).toBe(own);
    for (const [id, name] of [
      ['gone', 'Placeholder gone.mp4'],
      ['carried', 'Placeholder carried.mp4'],
      ['from-media', 'Placeholder inside.mp4'],
    ] as const) {
      const path = await shown(id);
      expect(basename(path ?? '')).toBe(name);
      expect(path?.startsWith(mediaDir)).toBe(false);
    }
    expect(basename((await shown('hashed')) ?? '')).toMatch(/^Video, .+\.mp4$/u);
    expect(await shown('missing')).toBeNull();
    expect(await shown('unknown')).toBeNull();
  } finally {
    db.close();
  }
});
