import { describe, expect, it, vi } from 'vitest';
import { NO_COUNTS, type ImportItemReport } from '../../shared/library/import';
import { openDatabase } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { PresentationRepo } from '../db/library/presentations';
import { addToFolderParts, freeName, makeFolderPlaylist } from './folder-playlist';

/* A Dropbox folder as one playlist (Session 26c): made-up decks and videos, three folders deep. */

function setup() {
  const db = openDatabase(':memory:');
  const repo = new PlaylistRepo(db);
  const presentations = new PresentationRepo(db);
  const lib = presentations.ensureLibrary('Default');
  const deck = (name: string) =>
    presentations.insert({ libraryId: lib, name, groups: [{ name: 'Pages', slides: [{ elements: [] }] }] });
  const media = (id: string, kind: string, name: string) =>
    db.prepare('INSERT INTO media (id, kind, name, path) VALUES (?, ?, ?, ?)').run(id, kind, name, `${id}.x`);
  return { db, repo, deck, media };
}

const report = (
  sourcePath: string,
  target: ImportItemReport['target'],
  outcome: ImportItemReport['outcome'] = 'imported',
): ImportItemReport => ({
  id: sourcePath,
  sourcePath,
  format: 'media',
  outcome,
  name: null,
  target,
  counts: NO_COUNTS,
  message: null,
  issues: [],
});

const shown = (repo: PlaylistRepo, id: string) =>
  repo.itemsOf(id).map((i) => (i.kind === 'header' ? `# ${i.label}` : i.label));

describe('a Dropbox folder as one playlist', () => {
  it('goes folder by folder: each folder’s videos then decks, A→Z, a header before each subfolder', () => {
    const { repo, deck, media } = setup();
    const welcome = deck('Welcome');
    const katha = deck('Katha 10');
    const katha2 = deck('Katha 2');
    media('v1', 'video', 'Opening.mp4');
    media('v2', 'video', 'Clip b.mp4');
    media('v3', 'video', 'Clip A.mp4');
    const root = '/saved/Folder';
    const files = [
      { path: `${root}/Welcome.pptx`, relative: 'Welcome.pptx' },
      { path: `${root}/Opening.mp4`, relative: 'Opening.mp4' },
      { path: `${root}/Week 1/Decks/Katha 10.pptx`, relative: 'Week 1/Decks/Katha 10.pptx' },
      { path: `${root}/Week 1/Decks/Katha 2.pptx`, relative: 'Week 1/Decks/Katha 2.pptx' },
      // A video Drashti imported as a 1080p copy: the copy's path, the original's place.
      { path: '/work/0/Clip b.mp4', relative: 'Week 1/Videos/Clip b.mp4' },
      { path: `${root}/Week 1/Videos/Clip A.mp4`, relative: 'Week 1/Videos/Clip A.mp4' },
      { path: `${root}/Week 2/Broken.pptx`, relative: 'Week 2/Broken.pptx' },
    ];
    const items = [
      report(`${root}/Welcome.pptx`, { kind: 'presentation', id: welcome }),
      report(`${root}/Opening.mp4`, { kind: 'media', id: 'v1' }),
      report(`${root}/Week 1/Decks/Katha 10.pptx`, { kind: 'presentation', id: katha }),
      report(`${root}/Week 1/Decks/Katha 2.pptx`, { kind: 'presentation', id: katha2 }),
      report('/work/0/Clip b.mp4', { kind: 'media', id: 'v2' }),
      report(`${root}/Week 1/Videos/Clip A.mp4`, { kind: 'media', id: 'v3' }),
      // One file that failed does not stop the rest: no part for its folder.
      report(`${root}/Week 2/Broken.pptx`, null, 'failed'),
    ];
    repo.create('Folder', null, false);
    const made = makeFolderPlaylist(repo, 'Folder', items, files);
    expect(made?.name).toBe('Folder (2)');
    expect(repo.tree()[0]?.id).toBe(made?.id);
    expect(shown(repo, made?.id ?? '')).toEqual([
      'Opening.mp4',
      'Welcome',
      '# Week 1 › Decks',
      'Katha 2',
      'Katha 10',
      '# Week 1 › Videos',
      'Clip A.mp4',
      'Clip b.mp4',
    ]);
  });

  it('makes no playlist when nothing came in', () => {
    const { repo } = setup();
    expect(makeFolderPlaylist(repo, 'Empty', [], [])).toBeNull();
    expect(repo.tree()).toEqual([]);
  });

  it('puts the PDFs and pictures, added later, at the end of their folder’s part, items moved by hand staying put', () => {
    const { repo, deck, media } = setup();
    const katha = deck('Katha');
    media('v1', 'video', 'Opening.mp4');
    media('v2', 'video', 'Clip.mp4');
    const root = '/saved/F';
    const made = makeFolderPlaylist(
      repo,
      'F',
      [
        report(`${root}/Opening.mp4`, { kind: 'media', id: 'v1' }),
        report(`${root}/Week 1/Katha.pptx`, { kind: 'presentation', id: katha }),
        report(`${root}/Week 1/Clip.mp4`, { kind: 'media', id: 'v2' }),
      ],
      [
        { path: `${root}/Opening.mp4`, relative: 'Opening.mp4' },
        { path: `${root}/Week 1/Katha.pptx`, relative: 'Week 1/Katha.pptx' },
        { path: `${root}/Week 1/Clip.mp4`, relative: 'Week 1/Clip.mp4' },
      ],
    );
    const id = made?.id ?? '';
    expect(shown(repo, id)).toEqual(['Opening.mp4', '# Week 1', 'Clip.mp4', 'Katha']);
    const pdf = deck('Notes');
    media('p1', 'image', 'Darshan.jpg');
    media('p2', 'image', 'Cover.png');
    media('p3', 'image', 'Later.png');
    const added = addToFolderParts(
      repo,
      id,
      [
        report(`${root}/Week 1/Notes.pdf`, { kind: 'presentation', id: pdf }),
        report(`${root}/Darshan.jpg`, { kind: 'media', id: 'p1' }),
        report(`${root}/Week 1/Cover.png`, { kind: 'media', id: 'p2' }),
        report(`${root}/Week 3/Later.png`, { kind: 'media', id: 'p3' }),
      ],
      [
        { path: `${root}/Week 1/Notes.pdf`, relative: 'Week 1/Notes.pdf' },
        { path: `${root}/Darshan.jpg`, relative: 'Darshan.jpg' },
        { path: `${root}/Week 1/Cover.png`, relative: 'Week 1/Cover.png' },
        { path: `${root}/Week 3/Later.png`, relative: 'Week 3/Later.png' },
      ],
    );
    expect(added).toBe(4);
    expect(shown(repo, id)).toEqual([
      'Opening.mp4',
      'Darshan.jpg',
      '# Week 1',
      'Clip.mp4',
      'Katha',
      'Notes',
      'Cover.png',
      '# Week 3',
      'Later.png',
    ]);
  });

  it('puts hundreds of files into their folders’ parts in a few writes, one gone from the library left out (alpha.33)', () => {
    const { repo, media } = setup();
    const id = repo.create('Placeholder folder', null, false) ?? '';
    const names = Array.from({ length: 300 }, (_, n) => String(n).padStart(3, '0'));
    for (const n of names) media(n, 'image', `${n}.jpg`);
    // Every third in the top folder, in Week 1 (there already, with a row after it) and in Week 2 (new).
    const folderOf = (n: string) => ['', 'Week 1/', 'Week 2/'][Number(n) % 3] ?? '';
    const files = names.map((n) => ({
      path: `/saved/${folderOf(n)}${n}.jpg`,
      relative: `${folderOf(n)}${n}.jpg`,
    }));
    const reports = files.map((f, n) => report(f.path, { kind: 'media', id: names[n] ?? '' }));
    repo.addItems(id, null, [
      { kind: 'header', label: 'Week 1' },
      { kind: 'header', label: 'Placeholder part of the operator’s' },
    ]);
    const jpgs = (rest: number, but?: string) =>
      names.filter((n) => Number(n) % 3 === rest && n !== but).map((n) => `${n}.jpg`);
    const expected = (but?: string) => [
      ...jpgs(0, but),
      '# Week 1',
      ...jpgs(1, but),
      '# Placeholder part of the operator’s',
      '# Week 2',
      ...jpgs(2, but),
    ];
    const add = vi.spyOn(repo, 'addItems');
    const read = vi.spyOn(repo, 'itemsOf');
    expect(addToFolderParts(repo, id, reports, files)).toBe(300);
    // The files, and the new folders’ headers.
    expect([add.mock.calls.length, read.mock.calls.length]).toEqual([2, 1]);
    expect(shown(repo, id)).toEqual(expected());

    repo.removeItems(repo.itemsOf(id).flatMap((i) => (i.kind === 'media' ? [i.id] : [])));
    repo.removeItems(repo.itemsOf(id).flatMap((i) => (i.label === 'Week 2' ? [i.id] : [])));
    const gone = reports.map((r, n) => (n === 150 ? report(r.sourcePath, { kind: 'media', id: 'gone' }) : r));
    expect(addToFolderParts(repo, id, gone, files)).toBe(299);
    expect(shown(repo, id)).toEqual(expected('150'));
  });

  it('a file deleted from the library as the folder came in costs only itself, in a new playlist and in one there already (alpha.33)', () => {
    const { db, repo, media } = setup();
    const root = '/saved/F';
    const some = (names: string[]) => {
      for (const name of names) media(name, 'image', name);
      return [
        names.map((name) => report(`${root}/${name}`, { kind: 'media', id: name })),
        names.map((name) => ({ path: `${root}/${name}`, relative: name })),
      ] as const;
    };
    const gone = (name: string) =>
      db.prepare("UPDATE media SET deleted_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").run(name);
    const first = some(['A.png', 'B.png', 'C.png', 'D.png', 'E.png']);
    gone('B.png');
    const id = makeFolderPlaylist(repo, 'F', ...first)?.id ?? '';
    expect(shown(repo, id)).toEqual(['A.png', 'C.png', 'D.png', 'E.png']);
    const later = some(['F.png', 'G.png', 'H.png']);
    gone('H.png');
    expect(addToFolderParts(repo, id, ...later)).toBe(2);
    expect(shown(repo, id)).toEqual(['A.png', 'C.png', 'D.png', 'E.png', 'F.png', 'G.png']);
  });

  it('writes a large folder’s files a part at a time, never one by one: Next waits behind each write (alpha.33)', () => {
    const { repo, media } = setup();
    const root = '/saved/F';
    media('v1', 'video', 'Opening.mp4');
    const files = Array.from({ length: 300 }, (_, i) => `Week ${String(i % 10)}/${String(i)}.png`);
    files.forEach((relative) => media(relative, 'image', relative));
    const items = files.map((relative) => report(`${root}/${relative}`, { kind: 'media', id: relative }));
    const given = files.map((relative) => ({ path: `${root}/${relative}`, relative }));
    const id = repo.create('F', null, false) ?? '';
    repo.addItems(id, null, [
      { kind: 'media', mediaId: 'v1' },
      { kind: 'header', label: 'Week 3' },
    ]);
    const writes = vi.spyOn(repo, 'addItems');
    expect(addToFolderParts(repo, id, items, given)).toBe(300);
    expect(writes.mock.calls.length).toBeLessThanOrEqual(2);
    expect(shown(repo, id).filter((row) => row.startsWith('#'))).toHaveLength(10);
  });

  it('puts files into hundreds of parts at once, one gone from the library too, and makes no header for a folder with none left (alpha.33)', () => {
    const { repo, media } = setup();
    const id = repo.create('F', null, false) ?? '';
    const weeks = Array.from({ length: 200 }, (_, n) => `Week ${String(n)}`);
    repo.addItems(
      id,
      null,
      weeks.map((label) => ({ kind: 'header', label })),
    );
    const files = [...weeks, 'New', 'Empty'].map((week) => ({
      path: `/saved/${week}/A.png`,
      relative: `${week}/A.png`,
    }));
    for (const f of files) if (f.relative !== 'Empty/A.png') media(f.relative, 'image', f.relative);
    const moves = vi.spyOn(repo, 'moveItems');
    const reads = vi.spyOn(repo, 'itemsOf');
    const reports = files.map((f) => report(f.path, { kind: 'media', id: f.relative }));
    expect(addToFolderParts(repo, id, reports, files)).toBe(201);
    expect([moves.mock.calls.length, reads.mock.calls.length]).toEqual([1, 1]);
    expect(shown(repo, id)).toEqual([...weeks, 'New'].flatMap((week) => [`# ${week}`, `${week}/A.png`]));
  });

  it('names a playlist made by itself apart from one the operator deleted, when asked (alpha.15: Simple Mode’s)', () => {
    const { repo } = setup();
    const deleted = repo.create('Sabha, 30 Oct 2026', null, false) ?? '';
    repo.create('Sabha, 30 Oct 2026 (2)', null, false);
    expect(freeName(repo, 'Sabha, 30 Oct 2026', true)).toBe('Sabha, 30 Oct 2026 (3)');
    repo.remove([deleted]);
    expect(repo.removedNames()).toEqual(['Sabha, 30 Oct 2026']);
    // Deleted (Undo could bring it back): its name stays taken for a playlist Drashti makes by itself.
    expect(freeName(repo, 'Sabha, 30 Oct 2026', true)).toBe('Sabha, 30 Oct 2026 (3)');
    expect(freeName(repo, 'sabha, 30 oct 2026', true)).toBe('sabha, 30 oct 2026 (3)');
    // A folder's or a phone's playlist, made as the operator asks: named as before.
    expect(freeName(repo, 'Sabha, 30 Oct 2026')).toBe('Sabha, 30 Oct 2026');
    // Gone for good (30 days after): free again.
    repo.purgeRemoved(new Date(Date.now() + 60_000).toISOString());
    expect(repo.removedNames()).toEqual([]);
    expect(freeName(repo, 'Sabha, 30 Oct 2026', true)).toBe('Sabha, 30 Oct 2026');
  });
});
