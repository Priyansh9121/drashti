import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { type Db, openDatabase } from '../base/database';
import { countStatements } from '../testing/count-statements';
import { fillLargeLibrary, type LargeLibrary } from '../testing/large-library';
import { PlaylistRepo } from './playlists';

/* The list of playlists is kept between two changes, and never given as it was before one (alpha.33). */

let dir: string;
let db: Db;
let library: LargeLibrary;
let repo: PlaylistRepo;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-kept-tree-'));
  db = openDatabase(join(dir, 'drashti.sqlite'));
  library = fillLargeLibrary(db, 0.03);
  repo = new PlaylistRepo(db);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** What is given is what a repo that kept nothing reads. */
const asRead = () => {
  for (const templates of [false, true])
    expect(repo.tree(templates)).toEqual(new PlaylistRepo(db).tree(templates));
};

it('is read once while nothing is written', () => {
  repo.tree();
  repo.tree(true);
  const { answer, asked } = countStatements(db, () => [repo.tree(), repo.tree(true), repo.tree()]);
  expect(answer[2]).toBe(answer[0]);
  expect(asked.by.map(([sql]) => sql)).toEqual([expect.stringContaining('data_version')]);
});

it('is read again after everything that changes it', () => {
  const media = [{ kind: 'media' as const, mediaId: library.media[1] ?? '' }];
  const row = () => repo.itemsOf('list-001')[0]?.id ?? '';
  const changes: (() => unknown)[] = [
    () => repo.create('Placeholder new', null, false),
    () => repo.create('Placeholder folder', null, true),
    () => repo.createSmart('Placeholder smart', '/Placeholder'),
    () => repo.createRepeat('Placeholder round', null),
    () => repo.createAtTop('Placeholder top'),
    () => repo.rename('list-001', 'Placeholder other'),
    () => repo.addItems('list-001', null, media),
    () => repo.addToFolder('folder-00', media),
    () => repo.addSlot('list-001', 0, 'Placeholder slot', null),
    () => repo.removeItems([row()]),
    () => repo.setPlayOptions('list-001', { shuffle: true, repeatAll: true, crossfadeMs: 800 }),
    () => repo.moveItems('list-001', [row()], 5),
    () => repo.duplicate('list-001'),
    () => repo.markFromFolder('list-001'),
    () => repo.saveAsTemplate('list-001', 'Placeholder template', []),
    () => repo.remove(['list-002', 'folder-00']),
    () => repo.restore(['list-002', 'folder-00']),
    () => repo.remove(['list-002']),
    () => repo.purgeRemoved('9999-01-01T00:00:00Z'),
  ];
  for (const change of changes) {
    const before = [repo.tree(), repo.tree(true)];
    expect(change()).not.toBeNull();
    asRead();
    expect([repo.tree(), repo.tree(true)]).not.toBe(before);
  }
});

it('is read again after an import’s write from its own process', () => {
  repo.tree();
  const importing = openDatabase(join(dir, 'drashti.sqlite'));
  new PlaylistRepo(importing).rename('list-001', 'Placeholder brought in');
  importing.close();
  expect(repo.tree().find((node) => node.id === 'list-001')?.name).toBe('Placeholder brought in');
});

it('is never kept as it stood in a change that was taken back', () => {
  const before = repo.tree();
  expect(() =>
    db.transaction(() => {
      repo.rename('list-001', 'Placeholder never');
      expect(repo.tree().find((node) => node.id === 'list-001')?.name).toBe('Placeholder never');
      throw new Error('taken back');
    })(),
  ).toThrow('taken back');
  expect(repo.tree()).toEqual(before);
  asRead();
});

it('is never one library’s for another: a backup put back in its place, or a second library open beside it', () => {
  const file = join(dir, 'drashti.sqlite');
  const backup = join(dir, 'backup.sqlite');
  db.prepare('VACUUM INTO ?').run(backup);
  const was = repo.tree();
  repo.rename('list-001', 'Placeholder since the backup');
  const since = repo.tree();
  expect(since).not.toEqual(was);
  // Beside it, open at once.
  const other = openDatabase(backup);
  expect(new PlaylistRepo(other).tree()).toEqual(was);
  other.close();
  expect(repo.tree()).toEqual(since);
  // As a restore does: this library closed, the backup in its place, and Drashti's start opens that.
  db.close();
  for (const left of [file, `${file}-wal`, `${file}-shm`]) rmSync(left, { force: true });
  renameSync(backup, file);
  db = openDatabase(file);
  repo = new PlaylistRepo(db);
  expect(repo.tree()).toEqual(was);
  asRead();
});
