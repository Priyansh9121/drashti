import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../db/base/database';
import { openDatabase } from '../../db/base/database';
import { ComingRepo } from '../../db/media/coming';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { WallpaperRepo } from '../../db/show/wallpapers';
import { AudioPlaylistRepo } from '../../db/media/audio-playlists';
import { MemoryPlaylistSource } from '../../engine/show/playlist-source';
import { ShowEngine } from '../../engine/show/show-engine';
import { makeSource, RecordingTransport, textSlide } from '../../engine/show/testing';
import { MediaRemoval, sweepQuiet, trashedTrimsNotice, TrimCleanup } from './media-removal';

it('trashes only an unused Trim copy with the bytes Drashti wrote', async () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-unused-trims-'));
  const db = openDatabase(':memory:');
  try {
    const mediaDir = join(root, 'Media');
    const trashDir = join(root, 'Trash');
    mkdirSync(mediaDir);
    mkdirSync(trashDir);
    // Each kind of use keeps its cut (TM-6 pins the ones beyond the first review's seven: a sound in music or a
    // kirtan, a wallpaper, a slide's cue, either side of a conversion, another cut's original, a setting).
    const ids = [
      'unused',
      'playlist',
      'undo',
      'slide',
      'live',
      'replaced',
      'path-alias',
      'audio',
      'kirtan-sound',
      'wallpaper',
      'cue',
      'conversion',
      'converted-from',
      'cut-original',
      'setting',
      'stage-background',
      'z-late',
    ];
    db.exec(
      "INSERT INTO media (id, kind, name, path) VALUES ('original', 'video', 'Original', 'original.mp4')",
    );
    writeFileSync(join(mediaDir, 'original.mp4'), 'Placeholder original.');
    for (const id of ids) {
      const path = `${id}.mp4`;
      const bytes = `Placeholder ${id}.`;
      const sha = createHash('sha256').update(bytes).digest('hex');
      db.prepare(
        "INSERT INTO media (id, kind, name, path, sha256, source_kind) VALUES (?, 'video', ?, ?, ?, 'drashti')",
      ).run(id, path, path, sha);
      db.prepare(
        "INSERT INTO trimmed_videos (media_id, original_id, start_ms, end_ms, source_markers) VALUES (?, 'original', 0, 1000, '{}')",
      ).run(id);
      writeFileSync(join(mediaDir, path), id === 'replaced' ? 'Placeholder replacement.' : bytes);
    }
    db.exec(`
      INSERT INTO playlists (id, name) VALUES ('p', 'Placeholder playlist'), ('other', 'Placeholder duplicate');
      INSERT INTO playlist_items (id, playlist_id, position, kind, media_id) VALUES
        ('current', 'other', 0, 'media', 'playlist'), ('old', 'p', 0, 'media', 'undo');
      UPDATE playlist_items SET deleted_at = '2026-11-12T00:00:00Z' WHERE id = 'old';
      INSERT INTO libraries (id, name) VALUES ('library', 'Placeholder library');
      INSERT INTO presentations (id, library_id, name) VALUES ('d', 'library', 'Placeholder deck');
      INSERT INTO slide_groups (id, presentation_id, name, position) VALUES ('g', 'd', 'Placeholder group', 0);
      INSERT INTO slides (id, group_id, position) VALUES ('s', 'g', 0);
      INSERT INTO elements (id, slide_id, position, kind, x, y, width, height, props) VALUES
        ('e', 's', 0, 'video', 0, 0, 10, 10, '{"mediaId":"slide","fit":"fit"}');
      INSERT INTO audio_playlists (id, name) VALUES ('music', 'Placeholder music');
      INSERT INTO audio_playlist_tracks (id, playlist_id, media_id, position) VALUES ('track', 'music', 'audio', 0);
      INSERT INTO kirtans (presentation_id, audio_media_id) VALUES ('d', 'kirtan-sound');
      INSERT INTO wallpapers (id, name, position) VALUES ('wall', 'Placeholder wallpaper', 0);
      INSERT INTO wallpaper_pictures (wallpaper_id, position, media_id) VALUES ('wall', 0, 'wallpaper');
      INSERT INTO slide_cues (id, slide_id, position, kind, media_id) VALUES ('c', 's', 0, 'background', 'cue');
      INSERT INTO media_conversions (id, original_id, converted_id) VALUES ('conv', 'original', 'conversion');
      INSERT INTO media (id, kind, name, path, converted_from) VALUES
        ('converted', 'video', 'Placeholder converted', 'converted.mp4', 'converted-from');
      INSERT INTO media (id, kind, name, path) VALUES ('cut-of-cut', 'video', 'Placeholder cut of a cut', 'cc.mp4');
      INSERT INTO trimmed_videos (media_id, original_id, start_ms, end_ms, source_markers) VALUES
        ('cut-of-cut', 'cut-original', 0, 500, '{}');
      INSERT INTO app_meta (key, value) VALUES ('setting.placeholder', '{"pinned":["setting"]}');
      INSERT INTO stage_layouts (id, name, definition, source_kind, position) VALUES
        ('stage-layout', 'Placeholder stage', '{"background":"#123456","backgroundMedia":{"mediaId":"stage-background","kind":"video","fit":"fit"},"boxes":[]}', 'drashti', 0);
    `);
    db.prepare("INSERT INTO media (id, kind, name, path) VALUES ('alias', 'video', 'Alias', ?)").run(
      join(mediaDir, 'path-alias.mp4'),
    );
    const removal = new MediaRemoval(db, { onScreens: () => new Set(['live']) });
    expect(removal.usage(['stage-background']).stageLayouts).toEqual({
      names: ['Placeholder stage'],
      count: 1,
    });
    const trash = vi.fn((file: string) => {
      renameSync(file, join(trashDir, basename(file)));
      // The operator can add a slide reference while the first move is in progress.
      db.prepare('UPDATE elements SET props = ? WHERE id = ?').run(
        JSON.stringify({ mediaId: 'slide', other: 'z-late' }),
        'e',
      );
      return Promise.resolve();
    });

    const gone = await removal.trashUnusedTrims(mediaDir, trash, () => true, new AbortController().signal);
    expect(trash.mock.calls.map(([file]) => basename(file))).toEqual(['unused.mp4']);
    expect(existsSync(join(trashDir, 'unused.mp4'))).toBe(true);
    expect(existsSync(join(mediaDir, 'unused.mp4'))).toBe(false);
    expect(db.prepare("SELECT path, missing FROM media WHERE id = 'unused'").get()).toEqual({
      path: '',
      missing: 1,
    });
    for (const id of [...ids.filter((id) => id !== 'unused'), 'original'])
      expect(existsSync(join(mediaDir, `${id}.mp4`)), id).toBe(true);
    expect(gone).toEqual(['unused.mp4']);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

it('keeps unused-cut work off startup and pauses it while a show or stream is up', async () => {
  vi.useFakeTimers();
  try {
    let quiet = true;
    const sweep = vi.fn(
      (signal: AbortSignal) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => resolve(), { once: true });
        }),
    );
    const cleanup = new TrimCleanup(() => quiet, sweep, vi.fn());
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sweep).not.toHaveBeenCalled();

    quiet = false;
    cleanup.open();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sweep).not.toHaveBeenCalled();

    quiet = true;
    cleanup.activityChanged();
    expect(sweep).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sweep).toHaveBeenCalledTimes(1);
    const [active] = sweep.mock.calls[0] ?? [];
    quiet = false;
    cleanup.activityChanged();
    expect(active?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sweep).toHaveBeenCalledTimes(1);

    quiet = true;
    cleanup.activityChanged();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sweep).toHaveBeenCalledTimes(2);
    cleanup.close();
    expect(sweep.mock.calls[1]?.[0].aborted).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

/*
 * The sweep never moves a cut that the show could put up again (review HIGH-1 of d487b875): Oops, Put it back and
 * Back bring back what was up earlier in this run, and a restart after a crash puts back the show saved last.
 */

/** Placeholder cuts of one original: `held` (no row uses it any more) and `newer` (its row's cut now), with files. */
function earlierCuts(ids: readonly string[] = ['held', 'newer']) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-held-trims-'));
  const db = openDatabase(':memory:');
  const mediaDir = join(root, 'Media');
  const trashDir = join(root, 'Trash');
  mkdirSync(mediaDir);
  mkdirSync(trashDir);
  db.exec(
    "INSERT INTO media (id, kind, name, path) VALUES ('original', 'video', 'Original', 'original.mp4')",
  );
  writeFileSync(join(mediaDir, 'original.mp4'), 'Placeholder original.');
  for (const id of ids) {
    const bytes = `Placeholder ${id} cut.`;
    db.prepare(
      "INSERT INTO media (id, kind, name, path, sha256, source_kind) VALUES (?, 'video', ?, ?, ?, 'drashti')",
    ).run(id, `${id}.mp4`, `${id}.mp4`, createHash('sha256').update(bytes).digest('hex'));
    db.prepare(
      "INSERT INTO trimmed_videos (media_id, original_id, start_ms, end_ms, source_markers) VALUES (?, 'original', 0, 1000, '{}')",
    ).run(id);
    writeFileSync(join(mediaDir, `${id}.mp4`), bytes);
  }
  db.exec(`
    INSERT INTO playlists (id, name) VALUES ('p', 'Placeholder playlist');
    INSERT INTO playlist_items (id, playlist_id, position, kind, media_id) VALUES ('cut-row', 'p', 0, 'media', 'newer');
  `);
  const trash = vi.fn((file: string) => {
    renameSync(file, join(trashDir, basename(file)));
    return Promise.resolve();
  });
  return {
    db,
    mediaDir,
    trash,
    exists: (id: string) => existsSync(join(mediaDir, `${id}.mp4`)),
    trashed: () => readdirSync(trashDir),
    close: () => {
      db.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

/** The show: the playlist row went up while it still played `held`; its newer cut was taken in after. */
function showOfHeldCut() {
  const source = makeSource();
  source.set('words', [textSlide('slide', 'Placeholder words')], []);
  const playlists = new MemoryPlaylistSource();
  const rows = (mediaId: string) => [
    { id: 'cut-row', kind: 'media' as const, mediaId, media: 'video' as const, label: 'Placeholder cut' },
    { id: 'words-row', kind: 'presentation' as const, presentationId: 'words', arrangementId: undefined },
  ];
  playlists.set('p', rows('held'));
  const engine = new ShowEngine(source, new RecordingTransport(), () => 1000, playlists);
  expect(engine.dispatch({ type: 'playItem', playlistId: 'p', itemId: 'cut-row' }).ok).toBe(true);
  expect(engine.current.layers.background).toMatchObject({ mediaId: 'held' });
  playlists.set('p', rows('newer'));
  return engine;
}

it.each([
  ['Put it back', { type: 'clearAll' }, { type: 'putBack' }],
  ['Oops', { type: 'clearLayer', layer: 'background' }, { type: 'oops' }],
] as const)('keeps a cut that %s could put up again', async (_name, off, back) => {
  const x = earlierCuts();
  try {
    const engine = showOfHeldCut();
    expect(engine.dispatch(off).ok).toBe(true);
    expect(engine.current.layers.background).toBeNull();
    expect(sweepQuiet(engine)).toBe(false);

    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    const quiet = () => sweepQuiet(engine);
    expect(await removal.trashUnusedTrims(x.mediaDir, x.trash, quiet, new AbortController().signal)).toEqual(
      [],
    );
    expect(x.trash).not.toHaveBeenCalled();
    expect(engine.dispatch(back).ok).toBe(true);
    expect(engine.current.layers.background).toMatchObject({ mediaId: 'held' });
    expect(x.exists('held')).toBe(true);
  } finally {
    x.close();
  }
});

it('waits until nothing earlier in the run can come back, then moves the cut no row uses', async () => {
  const x = earlierCuts();
  try {
    const engine = showOfHeldCut();
    expect(engine.dispatch({ type: 'next' }).ok).toBe(true);
    expect(sweepQuiet(engine)).toBe(false);
    // Oops twice takes the run back to before the cut went up: nothing is left for Oops, Put it back or Back.
    expect(engine.dispatch({ type: 'oops' }).ok).toBe(true);
    expect(engine.dispatch({ type: 'oops' }).ok).toBe(true);
    expect(engine.current.layers.background).toBeNull();
    expect(engine.remembersEarlier).toBe(false);
    expect(sweepQuiet(engine)).toBe(true);

    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    const quiet = () => sweepQuiet(engine);
    expect(await removal.trashUnusedTrims(x.mediaDir, x.trash, quiet, new AbortController().signal)).toEqual([
      'held.mp4',
    ]);
    expect(x.trashed()).toEqual(['held.mp4']);
    expect(x.exists('newer')).toBe(true);
  } finally {
    x.close();
  }
});

it('keeps a cut that the show saved last would put back after a crash', async () => {
  const x = earlierCuts();
  try {
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set(), putBack: () => new Set(['held']) });
    expect(
      await removal.trashUnusedTrims(x.mediaDir, x.trash, () => true, new AbortController().signal),
    ).toEqual([]);
    expect(x.trash).not.toHaveBeenCalled();
    expect(x.exists('held')).toBe(true);
  } finally {
    x.close();
  }
});

/*
 * The move itself (TM-7, TM-5; review LOW of 21d583a7 and LOW-4 of d487b875): the cut's row is marked gone in the same
 * turn as its last check, then it moves; a move that fails puts the mark back; one that goes takes the cut's own still
 * frame, sharpened and blurred copies with it, as the purge does for deleted media.
 */

const rowOf = (db: Db, id: string) =>
  db.prepare('SELECT path, missing, deleted_at, sha256 FROM media WHERE id = ?').get(id) as
    { path: string; missing: number; deleted_at: string | null; sha256: string } | undefined;

/** Each cut's files made from it, kept by its sha256 (stills/, sharpened/, blurred/). */
function derivedOf(x: ReturnType<typeof earlierCuts>, id: string): string[] {
  const sha = rowOf(x.db, id)?.sha256 ?? '';
  const files = [`stills/${sha}.jpg`, `sharpened/${sha}-50.jpg`, `blurred/${sha}.jpg`];
  for (const file of files) {
    mkdirSync(join(x.mediaDir, file, '..'), { recursive: true });
    writeFileSync(join(x.mediaDir, file), 'Placeholder derived file.');
  }
  return files;
}

it('marks a cut gone in the same turn as its last check, before it moves, so nothing can take it up meanwhile', async () => {
  const x = earlierCuts();
  try {
    const playlists = new PlaylistRepo(x.db);
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    let atMove: ReturnType<typeof rowOf>;
    let added: string[] = [];
    const trash = vi.fn(async (file: string) => {
      atMove = rowOf(x.db, 'held');
      // An operator adding the cut to a playlist while it moves: it reads as gone already.
      added = playlists.addItems('p', null, [{ kind: 'media', mediaId: 'held' }]);
      await x.trash(file);
    });
    const gone = await removal.trashUnusedTrims(x.mediaDir, trash, () => true, new AbortController().signal);
    expect(atMove).toMatchObject({ path: '', missing: 1 });
    expect(atMove?.deleted_at).toBeTypeOf('string');
    expect(added).toEqual([]);
    expect(x.trashed()).toEqual(['held.mp4']);
    expect(rowOf(x.db, 'held')).toMatchObject({ path: '', missing: 1 });
    expect(gone).toEqual(['held.mp4']);
  } finally {
    x.close();
  }
});

it('puts the mark back, and keeps the cut and its files, when the move to the Trash fails', async () => {
  const x = earlierCuts();
  try {
    const derived = derivedOf(x, 'held');
    const before = rowOf(x.db, 'held');
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    const trash = vi.fn(() => Promise.reject(new Error('Placeholder: the Trash cannot be reached.')));
    expect(
      await removal.trashUnusedTrims(x.mediaDir, trash, () => true, new AbortController().signal),
    ).toEqual([]);
    expect(trash).toHaveBeenCalledOnce();
    expect(rowOf(x.db, 'held')).toEqual(before);
    expect(x.exists('held')).toBe(true);
    for (const file of derived) expect(existsSync(join(x.mediaDir, file)), file).toBe(true);
    // The next start tries it again.
    expect(
      await removal.trashUnusedTrims(x.mediaDir, x.trash, () => true, new AbortController().signal),
    ).toEqual(['held.mp4']);
  } finally {
    x.close();
  }
});

it('takes a moved cut’s still frame, sharpened and blurred copies with it, and no other video’s', async () => {
  const x = earlierCuts();
  try {
    const held = derivedOf(x, 'held');
    const newer = derivedOf(x, 'newer');
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    const gone = await removal.trashUnusedTrims(
      x.mediaDir,
      x.trash,
      () => true,
      new AbortController().signal,
    );
    expect(x.trashed()).toEqual(['held.mp4']);
    for (const file of held) expect(existsSync(join(x.mediaDir, file)), file).toBe(false);
    for (const file of newer) expect(existsSync(join(x.mediaDir, file)), file).toBe(true);
    expect(gone).toEqual(['held.mp4']);
  } finally {
    x.close();
  }
});

/*
 * A quit in the middle of a cut's move (FT-8): TM-7 marked its row gone, but its file stayed in Media, named by
 * nothing. The next quiet start's sweep finds it and finishes the job; a file it cannot be sure of stays.
 */

/** A cut's row marked gone as TM-7's move marks it, its file left where it was (Drashti quit before the move). */
function leftBehind(x: ReturnType<typeof earlierCuts>, id = 'held') {
  x.db
    .prepare("UPDATE media SET path = '', missing = 1, deleted_at = ? WHERE id = ?")
    .run(new Date().toISOString(), id);
  expect(x.exists(id)).toBe(true);
}

const heldByNone = { held: () => new Set<string>() };

it('finishes moving a cut a quit left in Media: its row gone, its file named by nothing (FT-8)', async () => {
  const x = earlierCuts();
  try {
    const held = derivedOf(x, 'held');
    const newer = derivedOf(x, 'newer');
    leftBehind(x);
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    const sweep = () =>
      removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, heldByNone);
    expect(await sweep()).toEqual(['held.mp4']);
    expect(x.trashed()).toEqual(['held.mp4']);
    for (const file of held) expect(existsSync(join(x.mediaDir, file)), file).toBe(false);
    for (const file of newer) expect(existsSync(join(x.mediaDir, file)), file).toBe(true);
    expect(x.exists('newer')).toBe(true);
    expect(existsSync(join(x.mediaDir, 'original.mp4'))).toBe(true);
    expect(rowOf(x.db, 'held')).toMatchObject({ path: '', missing: 1 });
    // Done: the next start finds nothing more.
    expect(await sweep()).toEqual([]);
    expect(x.trash).toHaveBeenCalledOnce();
  } finally {
    x.close();
  }
});

it('removes a gone cut’s derivatives if its video reached the Trash before the quit', async () => {
  const x = earlierCuts();
  try {
    const held = derivedOf(x, 'held');
    const newer = derivedOf(x, 'newer');
    leftBehind(x);
    await x.trash(join(x.mediaDir, 'held.mp4'));
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    expect(
      await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, heldByNone),
    ).toEqual([]);
    expect(x.trash).toHaveBeenCalledOnce();
    for (const file of held) expect(existsSync(join(x.mediaDir, file)), file).toBe(false);
    for (const file of newer) expect(existsSync(join(x.mediaDir, file)), file).toBe(true);
  } finally {
    x.close();
  }
});

it.each([false, true])(
  'checks managed folders for a gone cut with no original folder (duplicate: %s)',
  async (duplicate) => {
    const x = earlierCuts();
    try {
      const bytes = Buffer.byteLength('Placeholder held cut.');
      x.db.prepare("UPDATE media SET bytes = ? WHERE id = 'held'").run(bytes);
      x.db
        .prepare("UPDATE media SET path = '', deleted_at = 'earlier', missing = 1 WHERE id = 'original'")
        .run();
      leftBehind(x);
      mkdirSync(join(x.mediaDir, 'ab'));
      const cut = join(x.mediaDir, 'ab', 'held.mp4');
      renameSync(join(x.mediaDir, 'held.mp4'), cut);
      if (duplicate) writeFileSync(join(x.mediaDir, 'held.mp4'), 'Placeholder held cut.');
      const log = vi.fn<(message: string) => void>();
      const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
      expect(
        await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, {
          ...heldByNone,
          log,
        }),
      ).toEqual(duplicate ? [] : ['held.mp4']);
      expect(existsSync(cut)).toBe(duplicate);
      if (duplicate) {
        expect(log).toHaveBeenCalledWith(
          expect.stringContaining('the bytes of cut held are in more than one file'),
        );
        expect(x.exists('held')).toBe(true);
      }
    } finally {
      x.close();
    }
  },
);

// LOW-1 (review of 50566755): dragging a gone cut back from the Trash imports its bytes, and the import's copy waits at
// a path named by them (media-store.ts) until its row comes back there; if the cut's bytes begin as its original's do,
// that copy is in the folder FT-8 reads. A file named by its own bytes is an import's copy (Trim never names one so).
it('leaves a file named by its own bytes, as an import names its copy, even with a gone cut’s bytes (LOW-1)', async () => {
  const x = earlierCuts();
  try {
    const { sha256 } = x.db.prepare("SELECT sha256 FROM media WHERE id = 'held'").get() as { sha256: string };
    mkdirSync(join(x.mediaDir, 'ab'));
    renameSync(join(x.mediaDir, 'original.mp4'), join(x.mediaDir, 'ab', 'original.mp4'));
    x.db.prepare("UPDATE media SET path = 'ab/original.mp4' WHERE id = 'original'").run();
    // The cut went to the Trash; the operator drags it back, and the import's copy is not yet named by its row.
    leftBehind(x);
    renameSync(join(x.mediaDir, 'held.mp4'), join(x.mediaDir, 'ab', `${sha256}.mp4`));
    const log = vi.fn<(message: string) => void>();
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    expect(
      await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, {
        ...heldByNone,
        log,
      }),
    ).toEqual([]);
    expect(x.trash).not.toHaveBeenCalled();
    expect(existsSync(join(x.mediaDir, 'ab', `${sha256}.mp4`))).toBe(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('an import’s copy'));
  } finally {
    x.close();
  }
});

it('looks only in the folder Trim wrote the cut into, and never at a hidden part or a link', async () => {
  const x = earlierCuts();
  const outside = mkdtempSync(join(tmpdir(), 'drashti-left-trims-outside-'));
  try {
    const bytes = 'Placeholder held cut.';
    // The original in a folder of its own, as Media keeps it: Trim writes its cuts beside it.
    mkdirSync(join(x.mediaDir, 'ab'));
    renameSync(join(x.mediaDir, 'original.mp4'), join(x.mediaDir, 'ab', 'original.mp4'));
    renameSync(join(x.mediaDir, 'held.mp4'), join(x.mediaDir, 'ab', 'held.mp4'));
    x.db.prepare("UPDATE media SET path = 'ab/original.mp4' WHERE id = 'original'").run();
    x.db.prepare("UPDATE media SET path = 'ab/held.mp4' WHERE id = 'held'").run();
    // Marked gone as TM-7 marks it, its file left in the original's folder.
    x.db
      .prepare("UPDATE media SET path = '', missing = 1, deleted_at = ? WHERE id = 'held'")
      .run(new Date().toISOString());
    expect(existsSync(join(x.mediaDir, 'ab', 'held.mp4'))).toBe(true);
    writeFileSync(join(x.mediaDir, 'held elsewhere.mp4'), bytes);
    writeFileSync(join(x.mediaDir, 'ab', '.11111111-1111-4111-8111-111111111111.mp4'), bytes);
    writeFileSync(join(outside, 'linked.mp4'), bytes);
    symlinkSync(join(outside, 'linked.mp4'), join(x.mediaDir, 'ab', 'held link.mp4'));
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    expect(
      await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, heldByNone),
    ).toEqual(['held.mp4']);
    expect(x.trashed()).toEqual(['held.mp4']);
    expect(readdirSync(join(x.mediaDir, 'ab')).sort()).toEqual([
      '.11111111-1111-4111-8111-111111111111.mp4',
      'held link.mp4',
      'original.mp4',
    ]);
    expect(existsSync(join(x.mediaDir, 'held elsewhere.mp4'))).toBe(true);
    expect(existsSync(join(outside, 'linked.mp4'))).toBe(true);
  } finally {
    rmSync(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    x.close();
  }
});

it.each([
  [
    'a row names it',
    (x: ReturnType<typeof earlierCuts>) => {
      x.db.prepare("UPDATE media SET path = 'held.mp4' WHERE id = 'newer'").run();
    },
    {},
  ],
  ['Trim’s records hold it (a copy waiting to be taken in)', () => undefined, { held: ['held.mp4'] }],
  ['Trim’s records hold it, by another case of its name', () => undefined, { held: ['HELD.mp4'] }],
] as const)('leaves a cut’s file when %s', async (_why, change, over: { held?: readonly string[] }) => {
  const x = earlierCuts();
  try {
    leftBehind(x);
    change(x);
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    expect(
      await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, {
        held: () => new Set(over.held ?? []),
      }),
    ).toEqual([]);
    expect(x.trash).not.toHaveBeenCalled();
    expect(x.exists('held')).toBe(true);
  } finally {
    x.close();
  }
});

it.each([
  ['its path in Media', (_media: string): string => 'held.mp4'],
  ['its full path', (media: string): string => join(realpathSync.native(media), 'held.mp4')],
  ['its full path as Media is named', (media: string): string => join(media, 'held.mp4')],
] as const)(
  'leaves a cut’s file that Trim’s records come to hold, by %s, before it moves (review of c01f5fcf)',
  async (_form, path) => {
    const x = earlierCuts();
    try {
      leftBehind(x);
      // Held by none as the folder is read (one look), then by Trim's records at the last check before the move.
      const held = vi.fn(() => new Set([path(x.mediaDir)]));
      held.mockReturnValueOnce(new Set());
      const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
      expect(
        await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, { held }),
      ).toEqual([]);
      expect(held.mock.calls.length).toBeGreaterThan(1);
      expect(x.trash).not.toHaveBeenCalled();
      expect(x.exists('held')).toBe(true);
    } finally {
      x.close();
    }
  },
);

it('leaves a file it cannot be sure of, and says why: other bytes, two files with the same bytes, no known folder', async () => {
  const x = earlierCuts(['held', 'twice', 'lost', 'newer']);
  try {
    const log = vi.fn();
    // `held`: a file of the same length in its place, other bytes.
    const length = Buffer.byteLength('Placeholder held cut.');
    x.db.prepare("UPDATE media SET bytes = ? WHERE id = 'held'").run(length);
    leftBehind(x, 'held');
    writeFileSync(join(x.mediaDir, 'held.mp4'), 'Placeholder HELD cut.');
    // `twice`: its bytes in two files, so which is the cut cannot be known.
    leftBehind(x, 'twice');
    writeFileSync(join(x.mediaDir, 'twice copy.mp4'), 'Placeholder twice cut.');
    // `lost`: cut from an original whose own file went for good: the folder it was written into is not known.
    x.db.exec(`
      INSERT INTO media (id, kind, name, path, missing, deleted_at) VALUES ('gone-original', 'video', 'Gone', '', 1, 'earlier');
      UPDATE trimmed_videos SET original_id = 'gone-original' WHERE media_id = 'lost';
    `);
    leftBehind(x, 'lost');
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    expect(
      await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, new AbortController().signal, {
        ...heldByNone,
        log,
      }),
    ).toEqual([]);
    expect(x.trash).not.toHaveBeenCalled();
    expect(x.exists('held')).toBe(true);
    expect(x.exists('twice')).toBe(true);
    expect(existsSync(join(x.mediaDir, 'twice copy.mp4'))).toBe(true);
    expect(x.exists('lost')).toBe(true);
    // Why, by the cut's id where there is one: never a file's name or path (the log's rule).
    const said = log.mock.calls.map(([message]) => String(message));
    expect(said).toEqual(
      expect.arrayContaining([
        expect.stringContaining('the folder it was written into is not known'),
        expect.stringContaining('no earlier Trim cut whose row is gone has its bytes'),
        expect.stringMatching(/the bytes of cut twice are in more than one file/u),
        expect.stringMatching(/the bytes of cut lost, .*folder/u),
      ]),
    );
    for (const message of said) expect(message).not.toMatch(/\.mp4|Placeholder/u);
  } finally {
    x.close();
  }
});

it('waits for a quiet moment, and stops when the show starts', async () => {
  const x = earlierCuts();
  try {
    leftBehind(x);
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    expect(
      await removal.trashLeftTrims(
        x.mediaDir,
        x.trash,
        () => false,
        new AbortController().signal,
        heldByNone,
      ),
    ).toEqual([]);
    const stopped = new AbortController();
    stopped.abort();
    expect(await removal.trashLeftTrims(x.mediaDir, x.trash, () => true, stopped.signal, heldByNone)).toEqual(
      [],
    );
    expect(x.trash).not.toHaveBeenCalled();
    expect(x.exists('held')).toBe(true);
  } finally {
    x.close();
  }
});

it('keeps the still frame and copies when an import of the same bytes brings the row back while the file moves', async () => {
  const x = earlierCuts();
  try {
    const held = derivedOf(x, 'held');
    leftBehind(x);
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    const trash = vi.fn(async (file: string) => {
      // The import keeps its own copy, at a path of its own (media-store.ts).
      x.db
        .prepare(
          "UPDATE media SET deleted_at = NULL, path = 'he/held-import.mp4', missing = 0 WHERE id = 'held'",
        )
        .run();
      await x.trash(file);
    });
    expect(
      await removal.trashLeftTrims(x.mediaDir, trash, () => true, new AbortController().signal, heldByNone),
    ).toEqual(['held.mp4']);
    for (const file of held) expect(existsSync(join(x.mediaDir, file)), file).toBe(true);
  } finally {
    x.close();
  }
});

it.each([
  [
    'darwin',
    ['Placeholder trimmed.mp4'],
    'An earlier Trim cut that nothing uses any more went to the Trash: “Placeholder trimmed.mp4”. Take it back from there if you need it.',
  ],
  [
    'win32',
    ['Placeholder trimmed.mp4', 'Placeholder trimmed (2).mp4'],
    'Earlier Trim cuts that nothing uses any more went to the Recycle Bin: “Placeholder trimmed.mp4” and “Placeholder trimmed (2).mp4”. Take them back from there if you need them.',
  ],
] as const)(
  'tells the operator which earlier cuts went to the Trash (TM-4), on %s',
  (platform, names, text) => {
    expect(trashedTrimsNotice(names, platform)).toBe(text);
    expect(trashedTrimsNotice([], platform)).toBeNull();
  },
);

/** Count the whole-library JSON passes (one `json_tree` statement run over every document). */
function countJsonPasses(db: Db): () => number {
  let passes = 0;
  const prepare = db.prepare.bind(db);
  vi.spyOn(db, 'prepare').mockImplementation((source: string) => {
    const statement = prepare(source);
    if (!source.includes('json_tree')) return statement;
    return new Proxy(statement, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key);
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          if (key === 'all') passes++;
          return Reflect.apply(value, target, args) as unknown;
        };
      },
    });
  });
  return () => passes;
}

it('reads the library’s JSON at most twice in a sweep, though the library changes all the while', async () => {
  const x = earlierCuts(['a-unused', 'b-unused', 'c-unused', 'd-on-slide', 'newer']);
  try {
    x.db.exec(`
      INSERT INTO libraries (id, name) VALUES ('library', 'Placeholder library');
      INSERT INTO presentations (id, library_id, name) VALUES ('d', 'library', 'Placeholder deck');
      INSERT INTO slide_groups (id, presentation_id, name, position) VALUES ('g', 'd', 'Placeholder group', 0);
      INSERT INTO slides (id, group_id, position) VALUES ('s', 'g', 0);
      INSERT INTO elements (id, slide_id, position, kind, x, y, width, height, props) VALUES
        ('e', 's', 0, 'video', 0, 0, 10, 10, '{"mediaId":"d-on-slide","fit":"fit"}');
    `);
    const passes = countJsonPasses(x.db);
    // Bookkeeping (a phone seen, a length learned) writes to the library whenever the sweep looks up.
    const seen = x.db.prepare("UPDATE media SET bytes = coalesce(bytes, 0) + 1 WHERE id = 'original'");
    const quiet = () => seen.run().changes === 1;
    const removal = new MediaRemoval(x.db, { onScreens: () => new Set() });
    const gone = await removal.trashUnusedTrims(x.mediaDir, x.trash, quiet, new AbortController().signal);
    expect(passes()).toBeLessThanOrEqual(2);
    expect(x.trashed()).toHaveLength(gone.length);
    expect(x.trashed()).not.toContain('d-on-slide.mp4');
    expect(x.exists('d-on-slide')).toBe(true);
    expect(x.exists('newer')).toBe(true);
  } finally {
    vi.restoreAllMocks();
    x.close();
  }
});

/* Deleting media with Undo (Session 26a): a made-up library that uses one picture everywhere. */

function library(over: { live?: string[] } = {}) {
  const db = openDatabase(':memory:');
  db.exec(`
    INSERT INTO media (id, kind, name, path, sha256) VALUES
      ('pic', 'image', 'Placeholder darshan.png', 'aa/pic.png', 'aa'),
      ('snd', 'audio', 'Placeholder dhun.mp3', 'bb/snd.mp3', 'bb'),
      ('other', 'image', 'Other.png', 'cc/other.png', 'cc');
    INSERT INTO libraries (id, name) VALUES ('lib', 'Default');
    INSERT INTO presentations (id, library_id, name) VALUES ('p1', 'lib', 'Placeholder Katha'),
      ('p2', 'lib', 'Placeholder Background'), ('p3', 'lib', 'Placeholder Removed');
    UPDATE presentations SET deleted_at = '2026-10-01T00:00:00.000Z' WHERE id = 'p3';
    INSERT INTO slide_groups (id, presentation_id, name, position) VALUES ('g1', 'p1', 'G', 0), ('g2', 'p2', 'G', 0),
      ('g3', 'p3', 'G', 0);
    INSERT INTO slides (id, group_id, position) VALUES ('s1', 'g1', 0), ('s2', 'g2', 0), ('s3', 'g3', 0);
    INSERT INTO elements (id, slide_id, position, kind, x, y, width, height, props) VALUES
      ('e1', 's1', 0, 'image', 0, 0, 10, 10, '{"mediaId":"pic","fit":"fill"}'),
      ('e3', 's3', 0, 'image', 0, 0, 10, 10, '{"mediaId":"pic","fit":"fill"}');
    INSERT INTO slide_cues (id, slide_id, position, kind, media_id) VALUES ('c2', 's2', 0, 'background', 'pic');
    INSERT INTO playlists (id, name) VALUES ('pl1', 'Sunday'), ('pl2', 'Youth');
    INSERT INTO playlist_items (id, playlist_id, position, kind, media_id) VALUES
      ('i1', 'pl1', 0, 'media', 'pic'), ('i2', 'pl2', 0, 'media', 'pic'), ('i3', 'pl2', 1, 'media', 'other');
    INSERT INTO audio_playlists (id, name) VALUES ('mu', 'Before sabha');
    INSERT INTO audio_playlist_tracks (id, playlist_id, media_id, position) VALUES ('t1', 'mu', 'snd', 0);
    INSERT INTO props (id, name, definition) VALUES ('pr', 'Placeholder prop',
      '{"elements":[{"id":"x","kind":"image","mediaId":"pic"}]}');
    INSERT INTO themes (id, name, definition) VALUES ('th', 'Placeholder theme',
      '{"background":{"kind":"media","mediaId":"pic","media":"image","fit":"fill","loop":false}}');
    INSERT INTO macros (id, name, actions) VALUES ('ma', 'Placeholder macro',
      '[{"kind":"background","mediaId":"pic"}]');
  `);
  const removal = new MediaRemoval(db, {
    onScreens: () => new Set(over.live ?? []),
  });
  return {
    db,
    removal,
    media: new MediaRepo(db),
    playlists: new PlaylistRepo(db),
    music: new AudioPlaylistRepo(db),
  };
}

const itemIds = (playlists: PlaylistRepo, id: string) => playlists.itemsOf(id).map((i) => i.id);

describe('deleting media from the library', () => {
  it('says where it is used: slides, playlists, music, themes, and on the screens', () => {
    const { removal } = library({ live: ['pic'] });
    const usage = removal.usage(['pic']);
    // A removed presentation does not count.
    expect(usage.presentations).toEqual({ names: ['Placeholder Background', 'Placeholder Katha'], count: 2 });
    expect(usage.playlists).toEqual({ names: ['Sunday', 'Youth'], count: 2 });
    expect(usage.music.count).toBe(0);
    expect(usage.themes.names).toEqual(['Placeholder theme']);
    // A library's macros (Session 44), props and idle rotation (Session 55) are kept as they were, and no longer
    // counted: they are gone from the window.
    expect(usage).not.toHaveProperty('macros');
    expect(usage).not.toHaveProperty('props');
    expect(usage).not.toHaveProperty('idle');
    expect(usage.live).toBe(true);
    expect(removal.usage(['snd']).music).toEqual({ names: ['Before sabha'], count: 1 });
    expect(removal.usage(['other']).presentations.count).toBe(0);
  });

  it('says the wallpapers it is in (Session 55, Part 6), and nothing of them when it is in none', () => {
    const { db, removal } = library();
    const walls = new WallpaperRepo(db);
    walls.create('Placeholder evening', ['pic']);
    const gone = walls.create('Placeholder deleted', ['pic']);
    walls.remove(gone);
    expect(removal.usage(['pic']).wallpapers).toEqual({ names: ['Placeholder evening'], count: 1 });
    expect(removal.usage(['snd'])).not.toHaveProperty('wallpapers');
  });

  it('says the playlists whose rows hold a trimmed copy of it (their Reset needs it), and nothing of them when none do', () => {
    // rc1 review of the owner's item 5 (8 Dec 2026): Delete on a video's row takes the video out of the Library where
    // nothing else uses it; a row elsewhere holding a cut made from it (Trim) still needs it to Reset or trim longer.
    const { db, removal } = library();
    db.exec(`
      INSERT INTO media (id, kind, name, path, sha256) VALUES
        ('vid', 'video', 'Placeholder katha.mp4', 'dd/vid.mp4', 'dd'),
        ('cut', 'video', 'Placeholder katha.mp4', 'ee/cut.mp4', 'ee'),
        ('gone-cut', 'video', 'Placeholder katha.mp4', 'ff/gone-cut.mp4', 'ff');
      INSERT INTO trimmed_videos (media_id, original_id, start_ms, end_ms, source_markers) VALUES
        ('cut', 'vid', 0, 1000, '{}'), ('gone-cut', 'vid', 0, 500, '{}');
      INSERT INTO playlist_items (id, playlist_id, position, kind, media_id) VALUES
        ('i4', 'pl1', 1, 'media', 'vid'), ('i5', 'pl2', 2, 'media', 'cut'), ('i6', 'pl1', 2, 'media', 'gone-cut');
      UPDATE playlist_items SET deleted_at = '2026-12-08T00:00:00.000Z' WHERE id = 'i6';
    `);
    const usage = removal.usage(['vid']);
    expect(usage.playlists).toEqual({ names: ['Sunday'], count: 1 });
    // A deleted row's cut does not count; the cut's own row in Youth does.
    expect(usage.cuts).toEqual({ names: ['Youth'], count: 1 });
    expect(removal.usage(['pic'])).not.toHaveProperty('cuts');
    expect(removal.usage(['cut'])).not.toHaveProperty('cuts');
  });

  it('takes it out of the media list, playlists and music; Undo puts back just what it took', () => {
    const { db, removal, media, playlists, music } = library();
    // Taken out of a playlist by hand before: Undo of the deletion must not bring that back.
    db.prepare("UPDATE playlist_items SET deleted_at = '2026-10-02T00:00:00.000Z' WHERE id = 'i2'").run();
    expect(removal.remove(['pic', 'snd', 'nothing'])).toEqual(['pic', 'snd']);
    expect(removal.remove(['pic'])).toEqual([]);
    expect(media.list().map((m) => m.id)).toEqual(['other']);
    expect(itemIds(playlists, 'pl1')).toEqual([]);
    expect(itemIds(playlists, 'pl2')).toEqual(['i3']);
    expect(music.list()[0]?.tracks).toEqual([]);
    // Everything else treats it as a missing file.
    expect(media.kindAndName('pic')).toBeNull();
    expect(media.kindAndFile('pic')?.missing).toBe(true);
    expect(media.file('pic')).toMatchObject({ path: 'aa/pic.png', deleted: true });
    // It cannot be added anywhere while deleted.
    expect(playlists.addItems('pl1', null, [{ kind: 'media', mediaId: 'pic' }])).toEqual([]);
    expect(music.addTracks('mu', ['snd'], null)).toBe(0);

    expect(removal.restore(['pic', 'snd'])).toEqual(['pic', 'snd']);
    expect(
      media
        .list()
        .map((m) => m.id)
        .sort(),
    ).toEqual(['other', 'pic', 'snd']);
    expect(itemIds(playlists, 'pl1')).toEqual(['i1']);
    expect(itemIds(playlists, 'pl2')).toEqual(['i3']);
    expect(music.list()[0]?.tracks.map((t) => t.id)).toEqual(['t1']);
    expect(media.file('pic')?.deleted).toBe(false);
  });

  it('removes the file only at the next start, never one on the screens; the row stays a missing file', async () => {
    const { db, removal, media } = library();
    const dir = mkdtempSync(join(tmpdir(), 'drashti-media-removal-'));
    for (const rel of [
      'aa/pic.png',
      'stills/aa.jpg',
      'sharpened/aa-50.jpg',
      'cc/other.png',
      'sharpened/cc-50.png',
    ]) {
      mkdirSync(join(dir, rel, '..'), { recursive: true });
      writeFileSync(join(dir, rel), 'placeholder');
    }
    removal.remove(['pic', 'other']);
    // 'other' is up on the screens again after a restart: it stays until the next start.
    expect(await removal.purge(dir, new Set(['other']))).toBe(1);
    expect(existsSync(join(dir, 'aa/pic.png'))).toBe(false);
    expect(existsSync(join(dir, 'stills/aa.jpg'))).toBe(false);
    // Its sharpened copy goes with it (Session 26f).
    expect(existsSync(join(dir, 'sharpened/aa-50.jpg'))).toBe(false);
    expect(existsSync(join(dir, 'cc/other.png'))).toBe(true);
    expect(existsSync(join(dir, 'sharpened/cc-50.png'))).toBe(true);
    expect(media.file('pic')).toMatchObject({ path: '', missing: true, deleted: true });
    // Slides still point at it, as at any missing file; it can no longer be undone.
    expect(db.prepare("SELECT count(*) AS n FROM elements WHERE id = 'e1'").get()).toEqual({ n: 1 });
    expect(removal.restore(['pic'])).toEqual([]);
    expect(removal.restore(['other'])).toEqual(['other']);
  });

  it('never removes a file of the owner’s outside Drashti’s data folder (Session 55, Part 14), whatever its row says', async () => {
    const { db, removal } = library();
    const dir = mkdtempSync(join(tmpdir(), 'drashti-media-removal-'));
    const owner = mkdtempSync(join(tmpdir(), 'drashti-media-removal-owner-'));
    const kept = join(owner, 'Placeholder owner clip.mp4');
    const climbing = join(owner, 'Placeholder climbing.png');
    writeFileSync(kept, 'placeholder');
    writeFileSync(climbing, 'placeholder');
    // A row pointing at the owner's own file by its full path, and one whose path climbs out of the media folder.
    const out = join('..', owner.split(/[\\/]/u).at(-1) ?? '', 'Placeholder climbing.png');
    db.prepare(
      `INSERT INTO media (id, kind, name, path, sha256) VALUES ('own', 'video', 'Placeholder own.mp4', ?, 'dd'),
         ('climb', 'image', 'Placeholder climbing.png', ?, 'ee')`,
    ).run(kept, out);
    expect(removal.remove(['own', 'climb'])).toEqual(['own', 'climb']);
    expect(await removal.purge(dir, new Set())).toBe(0);
    expect(existsSync(kept)).toBe(true);
    expect(existsSync(climbing)).toBe(true);
  });
});

it('purges only a deleted original’s display copies, keeping the other pictures and malformed cache names', async () => {
  const { db, removal } = library();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-display-purge-'));
  const sha = 'a1'.repeat(32);
  const other = 'b2'.repeat(32);
  const names = [
    `v1-${sha}-1920x1080.png`,
    `v1-${sha}-3840x2160.jpg`,
    `v1-${other}-1920x1080.png`,
    `v1-${sha}-not-a-size.png`,
  ];
  try {
    db.prepare('UPDATE media SET sha256 = ? WHERE id = ?').run(sha, 'pic');
    mkdirSync(join(dir, 'aa'), { recursive: true });
    mkdirSync(join(dir, 'display'));
    writeFileSync(join(dir, 'aa/pic.png'), 'Placeholder original.');
    for (const name of names) writeFileSync(join(dir, 'display', name), 'Placeholder cache.');
    removal.remove(['pic']);
    expect(await removal.purge(dir, new Set())).toBe(1);
    expect(names.map((name) => existsSync(join(dir, 'display', name)))).toEqual([false, false, true, true]);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

it('startup purge leaves a file and its derived copy alone when its snapshotted row was revived', async () => {
  const { removal, media } = library();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-revived-purge-'));
  for (const rel of ['aa/pic.png', 'stills/aa.jpg']) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), 'placeholder');
  }
  removal.remove(['pic']);
  const keep = new Set<string>();
  vi.spyOn(keep, 'has').mockImplementation((id) => {
    if (id === 'pic') expect(removal.restore(['pic'])).toEqual(['pic']);
    return false;
  });
  try {
    expect(await removal.purge(dir, keep)).toBe(0);
    expect(existsSync(join(dir, 'aa/pic.png'))).toBe(true);
    expect(existsSync(join(dir, 'stills/aa.jpg'))).toBe(true);
    expect(media.file('pic')).toMatchObject({ path: 'aa/pic.png', missing: false, deleted: false });
  } finally {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

it('brings back a file deleted while it is still being copied, or while its drive is out, with its rows (alpha.33)', () => {
  const db = openDatabase(':memory:');
  try {
    const coming = new ComingRepo(db);
    const row = { kind: 'video' as const, bytes: 9, playable: true, format: 'Placeholder' };
    coming.add([
      { ...row, id: 'copying', name: 'Placeholder a.mp4', source: '/placeholder/a.mp4' },
      { ...row, id: 'away', name: 'Placeholder b.mp4', source: '/placeholder/b.mp4' },
    ]);
    coming.away('away', true);
    const playlists = new PlaylistRepo(db);
    const list = playlists.create('Placeholder', null, false) ?? '';
    playlists.addItems(list, null, [
      { kind: 'media', mediaId: 'copying' },
      { kind: 'media', mediaId: 'away' },
    ]);
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    removal.remove(['copying', 'away']);
    expect(playlists.itemsOf(list)).toEqual([]);
    expect(removal.restore(['copying', 'away'])).toEqual(['copying', 'away']);
    expect(playlists.itemsOf(list)).toHaveLength(2);
    expect(coming.all().map((r) => [r.id, r.deleted])).toEqual([['copying', false]]);
  } finally {
    db.close();
  }
});
