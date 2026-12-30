import { createHash, randomUUID } from 'node:crypto';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_COUNTS, type ImportItemReport, type ImportOptions } from '../../shared/library/import';
import type { SmartPlaylistView } from '../../shared/playlists/playlists';
import { openDatabase, type Db } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { PresentationRepo } from '../db/library/presentations';
import { MediaRemoval } from '../library/media/media-removal';
import type { RunFollower } from '../import/work/import-service';
import { type SmartFolderDeps, SmartFolders } from './smart-folders';

/*
 * A smart playlist following a folder (Session 26c): a temporary folder of made-up files, a stand-in for
 * the import (a deck is a presentation per file, replaced in place when its bytes change; media is one
 * item per content, as Drashti's media is), and a clock the test moves.
 */

let root: string;
const services: SmartFolders[] = [];
/** A scan that went wrong says so in the log, and nothing else does: none is expected. */
const warnings: string[] = [];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'drashti-smart-'));
});

afterEach(async () => {
  for (const s of services.splice(0)) s.stop();
  expect(warnings.splice(0)).toEqual([]);
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const put = async (relative: string, content: string) => {
  const path = join(root, 'Sabha', ...relative.split('/'));
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
};

const gone = (relative: string) => rm(join(root, 'Sabha', ...relative.split('/')));

const putBytes = async (relative: string, bytes: Buffer) => {
  const path = join(root, 'Sabha', ...relative.split('/'));
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
};

/** An MP4 as an editor exports one (its movie box at the end), made byte by byte: whole, or its first `cut` bytes. */
function exportedMp4(cut?: number): Buffer {
  const box = (type: string, bytes: number) => {
    const b = Buffer.alloc(8 + bytes, 1);
    b.writeUInt32BE(8 + bytes, 0);
    b.write(type, 4, 'latin1');
    return b;
  };
  const ftyp = Buffer.concat([
    box('ftyp', 0).subarray(0, 8),
    Buffer.from('isom\0\0\x02\0isomavc1', 'latin1'),
  ]);
  ftyp.writeUInt32BE(ftyp.length, 0);
  const whole = Buffer.concat([ftyp, box('free', 0), box('mdat', 6000), box('moov', 400)]);
  return cut === undefined ? whole : whole.subarray(0, cut);
}

function setup(
  db: Db = openDatabase(':memory:'),
  maxFiles?: number,
  air = { on: false },
  turn?: () => Promise<void> | null,
  write?: SmartFolderDeps['write'],
  more: (db: Db) => Partial<SmartFolderDeps> = () => ({}),
) {
  const playlists = new PlaylistRepo(db);
  const presentations = new PresentationRepo(db);
  const lib = presentations.ensureLibrary('Default');
  const reports = new Map<string, ImportItemReport[]>();
  const decks = new Map<string, { id: string; sha: string }>();
  const imports: { paths: string[]; options: ImportOptions }[] = [];
  const views: SmartPlaylistView[][] = [];
  const clock = { now: 1_000_000 };
  /** While set, an import waits for it (a look held part-way). */
  const held: { gate: Promise<void> | null } = { gate: null };
  /** Files the import's process stops at, everything after them in the same import never read. */
  const stopsAt = new Set<string>();
  /**
   * How an import goes: `first`, what happens as it starts; `cancel`, stopped before its first file; `queued`,
   * cancelled while it still waited its turn, so with no report; `free`, what is
   * free on the library's drive.
   */
  const how = { first: () => Promise.resolve(), cancel: false, queued: false, free: 1024 ** 4 };
  /** While set, an import tells as each of its files is in, and waits for it before the next. */
  const each: { gate: (() => Promise<void>) | null; items: ImportItemReport[] } = { gate: null, items: [] };
  const importFiles = async (paths: string[], options: ImportOptions, follow?: RunFollower) => {
    imports.push({ paths, options });
    if (held.gate) await held.gate;
    await how.first();
    const items: ImportItemReport[] = (each.items = []);
    if (how.queued)
      return { ok: false as const, message: 'Placeholder: cancelled.', ended: 'cancelled' as const };
    if (how.cancel) paths = [];
    for (const path of paths) {
      if (each.gate) {
        follow?.came?.('going');
        follow?.at?.(basename(path));
        await each.gate();
      }
      // A Keynote deck saved as a package is a folder: its own file inside.
      const bytes = await readFile(path)
        .catch(() => readFile(join(path, 'Index.zip')))
        .catch(() => null);
      const name = basename(path);
      if (stopsAt.has(name))
        return { ok: false as const, message: 'Placeholder: the import stopped.', ended: 'stopped' as const };
      const base = { id: randomUUID(), sourcePath: path, counts: NO_COUNTS, message: null, issues: [] };
      if (!bytes || bytes.toString() === 'broken') {
        items.push({ ...base, format: 'media', outcome: 'failed', name, target: null });
        continue;
      }
      if (how.free < 2 * 1024 ** 3) {
        const fix = { kind: 'free-space' as const, neededBytes: 2 * 1024 ** 3 - how.free };
        const issues = [{ severity: 'error' as const, code: 'no-space', message: 'Placeholder', fix }];
        items.push({ ...base, format: 'media', outcome: 'failed', name, target: null, issues });
        continue;
      }
      const sha = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
      if (/\.(pdf|pptx|key)$/iu.test(path)) {
        const earlier = decks.get(path);
        const deck = () => ({
          libraryId: lib,
          name: name.replace(/\.\w+$/u, ''),
          groups: [{ name: sha, slides: [{ elements: [] }] }],
        });
        if (earlier?.sha === sha) {
          items.push({
            ...base,
            format: 'pictures',
            outcome: 'skipped',
            name,
            target: { kind: 'presentation', id: earlier.id },
          });
        } else if (earlier && options.onConflict === 'replace') {
          presentations.replace(earlier.id, deck());
          decks.set(path, { id: earlier.id, sha });
          items.push({
            ...base,
            format: 'pictures',
            outcome: 'replaced',
            name,
            target: { kind: 'presentation', id: earlier.id },
          });
        } else {
          const id = presentations.insert(deck());
          decks.set(path, { id, sha });
          items.push({
            ...base,
            format: 'pictures',
            outcome: 'imported',
            name,
            target: { kind: 'presentation', id },
          });
        }
        continue;
      }
      const kind = /\.(mp4|mov)$/iu.test(path) ? 'video' : /\.(mp3|wav)$/iu.test(path) ? 'audio' : 'image';
      db.prepare('INSERT OR IGNORE INTO media (id, kind, name, path) VALUES (?, ?, ?, ?)').run(
        sha,
        kind,
        name,
        `${sha}.x`,
      );
      items.push({ ...base, format: 'media', outcome: 'imported', name, target: { kind: 'media', id: sha } });
    }
    const runId = randomUUID();
    reports.set(runId, items);
    return { ok: true as const, runId };
  };
  const importNotice = vi.fn();
  const service = new SmartFolders({
    db,
    playlists,
    importFiles,
    cameSoFar: (_runId, from) => each.items.slice(from),
    report: (runId) => ({
      status: how.cancel ? 'cancelled' : 'done',
      items: reports.get(runId) ?? [],
    }),
    freeBytes: () => how.free,
    importNotice,
    changed: () => undefined,
    views: (v) => views.push(v),
    log: (level, message) => {
      if (level === 'warn') warnings.push(message);
    },
    now: () => clock.now,
    scanMs: 3_600_000,
    settleMs: 3000,
    // The test looks at the folder itself, when it says; nothing looks again by itself.
    schedule: () => () => undefined,
    ...(maxFiles === undefined ? {} : { maxFiles }),
    onAir: () => air.on,
    ...(turn ? { turn } : {}),
    ...(write ? { write } : {}),
    ...more(db),
  });
  services.push(service);
  /** One look at the folder now, and one once what it found has settled. */
  const settle = async (id: string) => {
    await service.scan(id);
    clock.now += 3000;
    await service.scan(id);
  };
  const shown = (id: string) =>
    playlists
      .itemsOf(id)
      .map((i) =>
        i.kind === 'header' ? `# ${i.label}` : `${i.label}${'gone' in i && i.gone ? ' (gone)' : ''}`,
      );
  const view = (id: string) => service.views().find((v) => v.playlistId === id);
  return {
    db,
    playlists,
    presentations,
    service,
    imports,
    reports,
    importNotice,
    views,
    clock,
    held,
    each,
    stopsAt,
    how,
    settle,
    shown,
    view,
  };
}

const folder = () => join(root, 'Sabha');

describe('a smart playlist following a folder', () => {
  it('fills itself in the folder’s order, with headers, once each file has held still', async () => {
    await put('Opening.mp4', 'video one');
    await put('Welcome.pptx', 'deck one');
    await put('Week 1/Notes.pdf', 'pdf one');
    await put('Week 1/Darshan.jpg', 'picture one');
    await put('Week 1/Clip.mp4', 'video two');
    await put('Week 1/Talk.mp3', 'sound one');
    await put('Week 1/readme.txt', 'not taken: lyrics are not media');
    await put('.hidden.jpg', 'never');
    const { service, playlists, settle, shown, imports, view } = setup();
    const made = await service.create(folder());
    expect(made.ok).toBe(true);
    const id = made.ok ? made.id : '';
    expect(playlists.tree()[0]).toMatchObject({ id, name: 'Sabha', kind: 'smart' });
    // Seen once: nothing goes in before its size has held still.
    expect(imports).toEqual([]);
    expect(view(id)).toMatchObject({ state: 'following', adding: 6, missing: 0 });
    await settle(id);
    expect(imports).toHaveLength(1);
    expect(imports[0]?.options).toEqual({ onConflict: 'replace', automatic: true });
    expect(shown(id)).toEqual([
      'Opening.mp4',
      'Welcome',
      '# Week 1',
      'Clip.mp4',
      'Notes',
      'Darshan.jpg',
      'Talk.mp3',
    ]);
    expect(view(id)).toMatchObject({ adding: 0 });
  });

  it('is made at its turn, the folder read before it: never while another program holds the library (alpha.31)', async () => {
    await put('Opening.mp4', 'video one');
    let free: () => void = () => undefined;
    const turn = new Promise<void>((resolve) => {
      free = resolve;
    });
    let asked = false;
    const { service, playlists } = setup(undefined, undefined, undefined, () => {
      asked = true;
      return turn;
    });
    const made = service.create(folder());
    await vi.waitFor(() => {
      expect(asked).toBe(true);
    });
    expect(playlists.tree()).toEqual([]);
    free();
    expect(await made).toMatchObject({ ok: true });
    expect(playlists.tree()).toHaveLength(1);
  });

  it('takes a video only once it is whole: one still being copied (its own boxes run past its end) waits, named as still being copied, then joins (Q60-31)', async () => {
    // A copy that stalled past the settle time: the first 3,000 bytes, its media data's box saying 6,008.
    await putBytes('Talk.mp4', exportedMp4(3000));
    const { service, settle, imports, view } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    expect(imports).toEqual([]);
    expect(view(id)).toMatchObject({ state: 'following', copying: ['Talk.mp4'] });
    // Held still for longer: still not whole, still waiting.
    await settle(id);
    expect(imports).toEqual([]);
    // Whole now: taken.
    await putBytes('Talk.mp4', exportedMp4());
    await settle(id);
    expect(imports).toHaveLength(1);
    expect(view(id)).toMatchObject({ copying: [] });
  });

  it('a file that grows all evening (a recording in the folder) has the next import’s process made ready once, not at every look (alpha.33)', async () => {
    await put('Talk.mkv', 'x');
    let asked = 0;
    const { service, clock, imports } = setup(undefined, undefined, undefined, undefined, undefined, () => ({
      importSoon: () => {
        asked++;
      },
    }));
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    for (let look = 2; look <= 20; look++) {
      await put('Talk.mkv', 'x'.repeat(look));
      clock.now += 3000;
      await service.scan(id);
    }
    expect(imports).toEqual([]);
    expect(asked).toBe(1);
    // Another file: ready for that one too.
    await put('Clip.mp4', 'video one');
    await service.scan(id);
    expect(asked).toBe(2);
  });

  it('one that stays not whole, unchanged for 2 minutes (its copy stopped, or it is damaged): never taken by itself, named so on the line; whole later, it joins (Q60-31)', async () => {
    await putBytes('Talk.mp4', exportedMp4(3000));
    const { service, settle, imports, view, clock } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    expect(view(id)).toMatchObject({ copying: ['Talk.mp4'], stalled: [] });
    clock.now += 2 * 60_000;
    await service.scan(id);
    expect(imports).toEqual([]);
    expect(view(id)).toMatchObject({ copying: [], stalled: ['Talk.mp4'] });
    // Its copy carries on: whole now, it joins.
    await putBytes('Talk.mp4', exportedMp4());
    await settle(id);
    expect(imports).toHaveLength(1);
    expect(view(id)).toMatchObject({ copying: [], stalled: [] });
  });

  it('a deck the import’s process stops at each time holds up none of the others: left alone after three, said once, and joins once it changes (alpha.31)', async () => {
    await put('Opening.mp4', 'video one');
    await put('Week 1/Old.pptx', 'a deck that stops it');
    await put('Week 1/Welcome.pptx', 'deck one');
    await put('Week 1/Darshan.jpg', 'picture one');
    const { service, settle, shown, imports, stopsAt, importNotice, view } = setup();
    stopsAt.add('Old.pptx');
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    for (let i = 0; i < 4; i++) await settle(id);
    expect([...shown(id)].sort()).toEqual(['# Week 1', 'Darshan.jpg', 'Opening.mp4', 'Welcome']);
    // Four files, then a half, then each: the deck three times in all, and never again as it is.
    expect(imports.filter(({ paths }) => paths.some((path) => basename(path) === 'Old.pptx'))).toHaveLength(
      3,
    );
    const said = importNotice.mock.calls.filter(([notice]) => 'refused' in (notice as object));
    expect(said).toEqual([
      [
        {
          refused: [
            {
              name: 'Old.pptx',
              reason:
                'Drashti could not read it: the import stopped at it each time. It is left where it is; a new copy of it may work.',
            },
          ],
        },
      ],
    ]);
    expect(view(id)).toMatchObject({ adding: 0 });
    stopsAt.clear();
    await put('Week 1/Old.pptx', 'a new copy of the deck');
    await settle(id);
    expect(shown(id)).toContain('Old');
    expect(warnings.splice(0)).toEqual(
      Array(3).fill('Smart playlists: files from a followed folder could not be imported'),
    );
  });

  it('waits while the stream is on air or recording, then adds what held still (Session 28)', async () => {
    await put('Opening.mp4', 'video one');
    const air = { on: true };
    const { service, settle, shown, imports, view } = setup(undefined, undefined, air);
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    expect(imports).toEqual([]);
    expect(view(id)).toMatchObject({ state: 'waiting', adding: 1 });
    air.on = false;
    await service.scan(id);
    expect(imports).toHaveLength(1);
    expect(shown(id)).toEqual(['Opening.mp4']);
    expect(view(id)).toMatchObject({ state: 'following', adding: 0 });
  });

  it('adds a new file at the end of its folder’s part once it holds still, an item moved by hand staying put', async () => {
    await put('Opening.mp4', 'video one');
    await put('Week 1/Clip.mp4', 'video two');
    const { service, playlists, settle, shown, clock } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    expect(shown(id)).toEqual(['Opening.mp4', '# Week 1', 'Clip.mp4']);
    // Moved by hand: Clip first.
    const clip = playlists.itemsOf(id).find((i) => i.label === 'Clip.mp4');
    playlists.moveItems(id, [clip?.id ?? ''], 0);
    expect(shown(id)).toEqual(['Clip.mp4', 'Opening.mp4', '# Week 1']);
    // A file still being copied: its size changes between looks, so it waits.
    await put('Week 1/Big.mp4', 'part');
    await service.scan(id);
    clock.now += 3000;
    await put('Week 1/Big.mp4', 'part and more');
    await service.scan(id);
    expect(shown(id)).toEqual(['Clip.mp4', 'Opening.mp4', '# Week 1']);
    clock.now += 3000;
    await service.scan(id);
    await put('Later.jpg', 'picture');
    await put('Week 2/Next.pptx', 'deck two');
    await settle(id);
    expect(shown(id)).toEqual([
      'Clip.mp4',
      'Opening.mp4',
      'Later.jpg',
      '# Week 1',
      'Big.mp4',
      '# Week 2',
      'Next',
    ]);
  });

  it('marks a file that is gone as missing, unmarks it when it is back, and removes the missing with one call', async () => {
    await put('A.jpg', 'picture a');
    await put('Sub/B.jpg', 'picture b');
    const { service, playlists, settle, shown, view } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    await rename(join(folder(), 'A.jpg'), join(root, 'A.jpg'));
    await gone('Sub/B.jpg');
    await service.scan(id);
    expect(shown(id)).toEqual(['A.jpg (gone)', '# Sub', 'B.jpg (gone)']);
    expect(view(id)).toMatchObject({ missing: 2 });
    // Put back as it was: no longer missing, and nothing imported again.
    await rename(join(root, 'A.jpg'), join(folder(), 'A.jpg'));
    await service.scan(id);
    expect(shown(id)).toEqual(['A.jpg', '# Sub', 'B.jpg (gone)']);
    // Taken out, and Undo brings it back, missing still.
    const removed = service.removeMissing(id);
    expect(removed).toHaveLength(1);
    expect(shown(id)).toEqual(['A.jpg', '# Sub']);
    expect(view(id)).toMatchObject({ missing: 0 });
    playlists.restoreItems(removed);
    service.itemsRestored(removed);
    expect(shown(id)).toEqual(['A.jpg', '# Sub', 'B.jpg (gone)']);
    expect(view(id)).toMatchObject({ missing: 1 });
    service.removeMissing(id);
    // A file with the old one's name later is a new one: it joins its part.
    await put('Sub/B.jpg', 'picture b again');
    await settle(id);
    expect(shown(id)).toEqual(['A.jpg', '# Sub', 'B.jpg']);
  });

  it('replaces a changed file’s item in place: a deck keeps its presentation, a picture points at the new one', async () => {
    await put('Talk.pptx', 'deck one');
    await put('Cover.jpg', 'picture one');
    await put('Last.mp4', 'video');
    const { service, playlists, settle, shown, imports } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    const before = playlists.itemsOf(id);
    expect(shown(id)).toEqual(['Last.mp4', 'Talk', 'Cover.jpg']);
    await put('Talk.pptx', 'deck one, changed');
    await put('Cover.jpg', 'picture one, changed');
    await settle(id);
    const after = playlists.itemsOf(id);
    expect(after.map((i) => i.id)).toEqual(before.map((i) => i.id));
    const talk = (items: typeof after) => items.find((i) => i.label === 'Talk');
    const cover = (items: typeof after) => items.find((i) => i.label === 'Cover.jpg');
    expect(talk(after)).toMatchObject({
      presentationId: (talk(before) as { presentationId: string }).presentationId,
    });
    expect((cover(after) as { mediaId: string }).mediaId).not.toBe(
      (cover(before) as { mediaId: string }).mediaId,
    );
    expect(
      imports
        .at(-1)
        ?.paths.map((p) => basename(p))
        .sort(),
    ).toEqual(['Cover.jpg', 'Talk.pptx']);
  });

  it('says when the folder is gone, keeps its items, and carries on when it is back', async () => {
    await put('A.jpg', 'picture a');
    const { service, settle, shown, view } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    await rename(folder(), join(root, 'Away'));
    await service.scan(id);
    expect(view(id)).toMatchObject({ state: 'folder-gone' });
    expect(shown(id)).toEqual(['A.jpg']);
    await rename(join(root, 'Away'), folder());
    await put('B.jpg', 'picture b');
    await settle(id);
    expect(view(id)).toMatchObject({ state: 'following', missing: 0 });
    expect(shown(id)).toEqual(['A.jpg', 'B.jpg']);
  });

  it.skipIf(process.platform === 'win32')(
    'a folder that will not open is not a folder of missing files: nothing for Remove missing to take out (alpha.33)',
    async () => {
      const { service, settle, shown, view } = setup();
      await put('Opening.mp4', 'video one');
      await put('Week 1/Clip.mp4', 'video two');
      await put('Week 1/Katha.pdf', 'deck two');
      const made = await service.create(folder());
      if (!made.ok) throw new Error(made.message);
      await settle(made.id);
      const all = ['Opening.mp4', '# Week 1', 'Clip.mp4', 'Katha'];
      expect(shown(made.id)).toEqual(all);
      const inside = join(folder(), 'Week 1');
      await chmod(inside, 0);
      await settle(made.id);
      expect(view(made.id)).toMatchObject({ state: 'following', missing: 0 });
      await chmod(inside, 0o755);
      // The followed folder itself, as macOS answers once it no longer lets Drashti in: there, but not to be read.
      await chmod(folder(), 0o111);
      await settle(made.id);
      expect(view(made.id)).toMatchObject({ state: 'folder-gone', missing: 0 });
      expect(service.removeMissing(made.id)).toEqual([]);
      await chmod(folder(), 0o755);
      await gone('Opening.mp4');
      await settle(made.id);
      expect(view(made.id)).toMatchObject({ state: 'following', missing: 1 });
      expect(shown(made.id)).toEqual(['Opening.mp4 (gone)', ...all.slice(1)]);
    },
  );

  it('a look asked for while one is going waits for it, then looks again (a file can arrive meanwhile)', async () => {
    await put('A.jpg', 'picture a');
    const { service, settle, shown, view, clock, held } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    // A look held part-way, in its import of A.
    let open: () => void = () => undefined;
    held.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    await service.scan(id);
    clock.now += 3000;
    const first = service.scan(id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // B arrives while it is going, and another look is asked for.
    await put('B.jpg', 'picture b');
    const second = service.scan(id);
    held.gate = null;
    open();
    await Promise.all([first, second]);
    // The second look began after the first had ended: it saw B, waiting to hold still.
    expect(shown(id)).toEqual(['A.jpg']);
    expect(view(id)).toMatchObject({ adding: 1 });
    clock.now += 3000;
    await settle(id);
    expect(shown(id)).toEqual(['A.jpg', 'B.jpg']);
  });

  it('a file that will not import is not tried again until it changes', async () => {
    await put('Bad.jpg', 'broken');
    await put('Good.jpg', 'fine');
    const { service, settle, shown, imports, reports, importNotice } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    expect(shown(id)).toEqual(['Good.jpg']);
    const [runId] = reports.keys();
    expect(runId).toBeDefined();
    expect(importNotice).toHaveBeenCalledWith({ runId });
    await settle(id);
    expect(imports).toHaveLength(1);
    expect(importNotice).toHaveBeenCalledTimes(1);
    await put('Bad.jpg', 'mended now');
    await settle(id);
    expect(shown(id)).toEqual(['Good.jpg', 'Bad.jpg']);
  });

  it('an import cancelled leaves its files for the next start, never out for good; not taken up again at once (alpha.31)', async () => {
    await put('One.jpg', 'picture one');
    const db = openDatabase(':memory:');
    const first = setup(db);
    const made = await first.service.create(folder());
    const id = made.ok ? made.id : '';
    await first.settle(id);
    await put('One.jpg', 'picture one, changed');
    await put('Two.jpg', 'picture two');
    first.how.cancel = true;
    await first.settle(id);
    first.how.cancel = false;
    await first.settle(id);
    expect(first.imports).toHaveLength(2);
    const [was] = first.playlists.itemsOf(id);
    first.service.stop();
    // Drashti started again.
    const next = setup(db);
    await next.service.start();
    await next.settle(id);
    expect(next.shown(id)).toEqual(['One.jpg', 'Two.jpg']);
    const [now] = next.playlists.itemsOf(id);
    expect(now?.id).toBe(was?.id);
    expect(now).not.toMatchObject({ mediaId: was?.kind === 'media' ? was.mediaId : '' });
  });

  it('a Cancel after a file stopped the import holds for every file it had tried with it, too (alpha.31)', async () => {
    await put('One.jpg', 'picture one');
    const { service, settle, shown, how, imports, stopsAt } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    for (const name of ['A.jpg', 'B.jpg', 'C.jpg', 'D.jpg']) await put(name, `picture ${name}`);
    stopsAt.add('A.jpg');
    const from = imports.length;
    how.first = () => {
      how.cancel = imports.length === from + 2;
      return Promise.resolve();
    };
    for (let i = 0; i < 4; i++) await settle(id);
    expect(imports.slice(from).map((i) => i.paths.length)).toEqual([4, 2]);
    expect(shown(id)).toEqual(['One.jpg']);
    // A changed one is a new file, as ever.
    await put('C.jpg', 'picture C, changed');
    await settle(id);
    expect(shown(id)).toEqual(['One.jpg', 'C.jpg']);
    expect(warnings.splice(0), 'the one import that stopped').toEqual([
      'Smart playlists: files from a followed folder could not be imported',
    ]);
  });

  it('a Cancel before an import had its turn holds for one put back after it was taken out, and one that waited for room (alpha.31)', async () => {
    await put('One.jpg', 'picture one');
    await put('Back.jpg', 'picture back');
    const { service, settle, shown, how, imports } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    await rename(join(folder(), 'Back.jpg'), join(root, 'Back.jpg'));
    await service.scan(id);
    service.removeMissing(id);
    how.free = 1024 ** 3;
    await put('Room.jpg', 'picture for which there is no room');
    await settle(id);
    // The one comes back as it was, there is room for the other, and the operator cancels before they had their turn.
    await rename(join(root, 'Back.jpg'), join(folder(), 'Back.jpg'));
    how.free = 1024 ** 4;
    how.queued = true;
    const from = imports.length;
    await settle(id);
    how.queued = false;
    for (let i = 0; i < 3; i++) await settle(id);
    expect(imports.slice(from).map((i) => i.paths.map((path) => basename(path)).toSorted())).toEqual([
      ['Back.jpg', 'Room.jpg'],
    ]);
    expect(shown(id)).toEqual(['One.jpg']);
  });

  it('a stick pulled out while its files are brought in: back in, they join (alpha.31)', async () => {
    await put('One.jpg', 'picture one');
    await put('Two.jpg', 'picture two');
    const { service, settle, shown, view, how, imports } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    how.first = () => rename(folder(), `${folder()} out`);
    await settle(id);
    how.first = () => Promise.resolve();
    expect(imports).toHaveLength(1);
    await service.scan(id);
    expect([shown(id), view(id)?.state]).toEqual([[], 'folder-gone']);
    await rename(`${folder()} out`, folder());
    await settle(id);
    expect(shown(id)).toEqual(['One.jpg', 'Two.jpg']);
  });

  it('no room for its files: not tried again while the drive is as full, and brought in once there is room (alpha.31)', async () => {
    await put('One.jpg', 'picture one');
    const { service, settle, shown, imports, how } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    how.free = 1024 ** 3;
    await settle(id);
    await settle(id);
    expect([shown(id), imports.length]).toEqual([[], 1]);
    how.free = 3 * 1024 ** 3;
    await settle(id);
    expect([shown(id), imports.length]).toEqual([['One.jpg'], 2]);
  });

  it('takes a Keynote deck saved as a package as the deck it is, never the pictures inside it (alpha.31)', async () => {
    await put('Clip.mp4', 'video one');
    await put('Talk.key/Index.zip', 'deck one');
    await put('Talk.key/preview.jpg', 'inside one');
    await put('Talk.key/Data/one.jpg', 'inside two');
    const { service, settle, shown, imports, playlists } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    expect(shown(id)).toEqual(['Clip.mp4', 'Talk']);
    const items = playlists.itemsOf(id);
    // Changed inside: the deck again, in its place.
    await put('Talk.key/Data/one.jpg', 'inside two, changed');
    await settle(id);
    expect(imports.map((i) => i.paths.map((path) => basename(path)))).toEqual([
      ['Clip.mp4', 'Talk.key'],
      ['Talk.key'],
    ]);
    expect(playlists.itemsOf(id).map((i) => i.id)).toEqual(items.map((i) => i.id));
  });

  it('refuses a folder of more than the most files, and stops adding when one grows past it', async () => {
    for (let i = 0; i < 4; i++) await put(`P${String(i)}.jpg`, `picture ${String(i)}`);
    const { service, playlists, settle, shown, view } = setup(openDatabase(':memory:'), 3);
    const refused = await service.create(folder());
    expect(refused.ok ? '' : refused.message).toContain('a smart playlist follows at most 3');
    expect(playlists.tree()).toEqual([]);
    await gone('P3.jpg');
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    expect(shown(id)).toEqual(['P0.jpg', 'P1.jpg', 'P2.jpg']);
    await put('P3.jpg', 'picture 3');
    await gone('P0.jpg');
    await put('P4.jpg', 'picture 4');
    await settle(id);
    // Past the most: nothing added, and nothing marked missing either (which files count is not known).
    expect(view(id)).toMatchObject({ state: 'too-many', adding: 0 });
    expect(shown(id)).toEqual(['P0.jpg', 'P1.jpg', 'P2.jpg']);
    await gone('P4.jpg');
    await settle(id);
    expect(view(id)).toMatchObject({ state: 'following', missing: 1 });
    expect(shown(id)).toEqual(['P0.jpg (gone)', 'P1.jpg', 'P2.jpg', 'P3.jpg']);
  });

  it('catches up when Drashti starts again: files added, changed and taken away while it was closed', async () => {
    await put('A.jpg', 'picture a');
    await put('Sub/B.jpg', 'picture b');
    const db = openDatabase(':memory:');
    const first = setup(db);
    const made = await first.service.create(folder());
    const id = made.ok ? made.id : '';
    await first.settle(id);
    first.service.stop();
    expect(first.shown(id)).toEqual(['A.jpg', '# Sub', 'B.jpg']);
    await gone('A.jpg');
    await put('Sub/B.jpg', 'picture b, changed');
    await put('Sub/C.jpg', 'picture c');
    const second = setup(db);
    await second.service.start();
    second.clock.now += 3000;
    await second.service.scan(id);
    expect(second.shown(id)).toEqual(['A.jpg (gone)', '# Sub', 'B.jpg', 'C.jpg']);
    expect(second.view(id)).toMatchObject({ missing: 1 });
    second.service.stop();
  });

  it('stops following a deleted smart playlist, and follows it again when it is brought back', async () => {
    await put('A.jpg', 'picture a');
    const { service, playlists, settle, shown } = setup();
    const made = await service.create(folder());
    const id = made.ok ? made.id : '';
    await settle(id);
    playlists.remove([id]);
    await service.refresh();
    expect(service.views()).toEqual([]);
    await put('B.jpg', 'picture b');
    playlists.restore([id]);
    await service.refresh();
    await settle(id);
    expect(shown(id)).toEqual(['A.jpg', 'B.jpg']);
  });

  it('never brings back by itself what the operator took out or deleted, however its file changes, here or at a restart; Undo lets it in again (alpha.15)', async () => {
    await put('Talk.pptx', 'deck one');
    await put('Cover.jpg', 'picture one');
    await put('Clip.mp4', 'video one');
    await put('Darshan.jpg', 'picture two');
    const db = openDatabase(':memory:');
    const first = setup(db);
    const made = await first.service.create(folder());
    const id = made.ok ? made.id : '';
    await first.settle(id);
    const item = (label: string) => first.playlists.itemsOf(id).find((i) => i.label === label);
    const talk = item('Talk') as { id: string; presentationId: string };
    const cover = item('Cover.jpg') as { id: string; mediaId: string };
    const clip = item('Clip.mp4') as { id: string };
    // The deck deleted from the library (its card stays, marked), the picture deleted from the library (its row goes
    // with it), and the video's row taken out of the playlist (the library keeps the video).
    first.presentations.remove([talk.presentationId]);
    const media = new MediaRemoval(db, { onScreens: () => new Set() });
    expect(media.remove([cover.mediaId])).toEqual([cover.mediaId]);
    first.playlists.removeItems([clip.id]);
    // Every file changes (a cloud folder fetching them again), while Drashti runs.
    for (const [name, content] of [
      ['Talk.pptx', 'deck one, fetched again'],
      ['Cover.jpg', 'picture one, fetched again'],
      ['Clip.mp4', 'video one, fetched again'],
      ['Darshan.jpg', 'picture two, fetched again'],
    ] as const)
      await put(name, content);
    const imported = first.imports.length;
    await first.settle(id);
    expect(first.imports.slice(imported).flatMap((r) => r.paths.map((p) => basename(p)))).toEqual([
      'Darshan.jpg',
    ]);
    expect(first.view(id)).toMatchObject({ adding: 0 });
    first.service.stop();
    // And at a restart, after they changed again while Drashti was closed.
    await put('Talk.pptx', 'deck one, fetched once more');
    await put('Cover.jpg', 'picture one, fetched once more');
    const second = setup(db);
    await second.service.start();
    second.clock.now += 3000;
    await second.service.scan(id);
    expect(second.imports).toEqual([]);
    expect(second.presentations.get(talk.presentationId)).toBeNull();
    expect(second.playlists.itemsOf(id).map((i) => i.id)).toEqual([talk.id, item('Darshan.jpg')?.id]);
    // Undo: each is back, and the next look takes its file as it is now, in place.
    second.presentations.restore([talk.presentationId]);
    expect(media.restore([cover.mediaId])).toEqual([cover.mediaId]);
    second.playlists.restoreItems([clip.id]);
    await second.settle(id);
    expect(second.imports.flatMap((r) => r.paths.map((p) => basename(p))).sort()).toEqual([
      'Clip.mp4',
      'Cover.jpg',
      'Talk.pptx',
    ]);
    expect(
      second.playlists
        .itemsOf(id)
        .map((i) => i.id)
        .sort(),
    ).toEqual([talk.id, cover.id, clip.id, item('Darshan.jpg')?.id].sort());
    second.service.stop();
  });
});

describe('files and folders dropped on Drashti (Session 56, the owner’s item 5)', () => {
  /** A folder of its own under the test's, with these files in it (none: an empty folder). */
  const folderWith = async (name: string, files: Record<string, string>) => {
    const dir = join(root, name);
    await mkdir(dir, { recursive: true });
    for (const [relative, content] of Object.entries(files)) {
      const path = join(dir, ...relative.split('/'));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content);
    }
    return dir;
  };

  it('makes each folder a smart playlist following it, at once, named after it; files are given back in the order dropped', async () => {
    const week = await folderWith('Placeholder Week 1', {
      'Clip.mp4': 'video one',
      'Talks/Notes.pdf': 'pdf one',
    });
    const empty = await folderWith('Placeholder Later', {});
    const loose = join(root, 'Placeholder loose.jpg');
    await writeFile(loose, 'picture one');
    const { service, playlists, settle, shown } = setup();
    const dropped = await service.fromDrop([loose, week, empty, join(root, 'Placeholder not there.mp4')]);
    expect(dropped.problems).toEqual([]);
    expect(dropped.files).toEqual([loose, join(root, 'Placeholder not there.mp4')]);
    expect(dropped.made).toHaveLength(2);
    const [weekId = '', emptyId = ''] = dropped.made;
    // Smart playlists at the top of the list (the last made first), each following its folder.
    expect(playlists.tree().slice(0, 2)).toMatchObject([
      { id: emptyId, name: 'Placeholder Later', kind: 'smart' },
      { id: weekId, name: 'Placeholder Week 1', kind: 'smart' },
    ]);
    expect(service.views().map((v) => v.folder)).toEqual([week, empty]);
    await settle(weekId);
    expect(shown(weekId)).toEqual(['Clip.mp4', '# Talks', 'Notes']);
  });

  it('gives back a Keynote deck saved as a package, and a folder of only lyrics or the other program’s files, for the import as before', async () => {
    const deck = await folderWith('Placeholder talk.key', {
      'Index.zip': 'deck inside',
      'Data/one.jpg': 'inside',
    });
    const lyrics = await folderWith('Placeholder lyrics', { 'Kirtan.txt': 'words', 'Old/Song.pro6': 'old' });
    const both = await folderWith('Placeholder both', { 'Kirtan.txt': 'words', 'Hall.jpg': 'picture' });
    const { service, playlists } = setup();
    const dropped = await service.fromDrop([deck, lyrics, both]);
    expect(dropped.files).toEqual([deck, lyrics]);
    expect(dropped.made).toHaveLength(1);
    expect(playlists.tree().map((n) => n.name)).toEqual(['Placeholder both']);
  });

  it('says why a folder too big to follow made none', async () => {
    const big = await folderWith('Placeholder big', { 'a.jpg': '1', 'b.jpg': '2', 'c.jpg': '3' });
    const { service, playlists } = setup(undefined, 2);
    const dropped = await service.fromDrop([big]);
    expect(dropped.made).toEqual([]);
    expect(dropped.files).toEqual([]);
    expect(dropped.problems).toHaveLength(1);
    expect(dropped.problems[0]).toContain('a smart playlist follows at most 2');
    expect(playlists.tree()).toEqual([]);
  });
});

/*
 * combine27 (the owner's O30; the lead's 21:55 ruling): a video combined from a smart playlist is saved into its folder
 * too, beside the last chosen video's file, and the follower never takes it in a second time. Main never trusts where
 * the window said the videos came from: the folder is the followed folder's own, and a place outside it gets no copy.
 */
describe('a video combined from a smart playlist (combine27)', () => {
  /** A followed folder of two videos, taken in; a row by its label. */
  const followed = async (maxFiles?: number) => {
    await put('Opening.mp4', 'video one');
    await put('Week 1/Clip.mp4', 'video two');
    const t = setup(openDatabase(':memory:'), maxFiles);
    const made = await t.service.create(folder());
    const id = made.ok ? made.id : '';
    await t.settle(id);
    const rowOf = (label: string) => t.playlists.itemsOf(id).find((i) => i.label === label)?.id ?? '';
    return { ...t, id, rowOf };
  };

  it('is saved beside the last chosen video’s file, remembered with its new row, and never imported again', async () => {
    const t = await followed();
    expect(t.shown(t.id)).toEqual(['Opening.mp4', '# Week 1', 'Clip.mp4']);
    const dir = await t.service.combineFolder(t.id, t.rowOf('Clip.mp4'));
    expect(dir).toBe(await realpath(join(folder(), 'Week 1')));
    // What Main does at the finish (combine-into.ts): the copy, the row right after the chosen ones, then kept.
    t.db
      .prepare(
        "INSERT INTO media (id, kind, name, path) VALUES ('made', 'video', 'Opening + Clip.mp4', 'made.mp4')",
      )
      .run();
    const file = join(dir ?? folder(), 'Opening + Clip.mp4');
    await writeFile(file, 'combined');
    const [row = ''] = t.playlists.addItems(t.id, 3, [{ kind: 'media', mediaId: 'made' }]);
    expect(await t.service.kept(t.id, file, row)).toBe(true);
    const { size, mtimeMs } = await stat(file);
    expect(
      t.db.prepare('SELECT relative, size, mtime_ms, state FROM smart_files WHERE item_id = ?').all(row),
    ).toEqual([{ relative: 'Week 1/Opening + Clip.mp4', size, mtime_ms: Math.round(mtimeMs), state: 'ok' }]);
    // Looks past the settle time, and a restart's catch-up: nothing taken in again, the row stays where it was put.
    const imported = t.imports.length;
    await t.settle(t.id);
    t.clock.now += 60_000;
    await t.settle(t.id);
    expect(t.imports).toHaveLength(imported);
    expect(t.shown(t.id)).toEqual(['Opening.mp4', '# Week 1', 'Clip.mp4', 'Opening + Clip.mp4']);
    expect(t.view(t.id)).toMatchObject({ state: 'following', adding: 0, missing: 0 });
  });

  it('the followed folder itself when no chosen row is left, or the row is no file of the folder’s', async () => {
    const t = await followed();
    const top = await realpath(folder());
    expect(await t.service.combineFolder(t.id, null)).toBe(top);
    expect(await t.service.combineFolder(t.id, t.rowOf('Opening.mp4'))).toBe(top);
    t.db
      .prepare("INSERT INTO media (id, kind, name, path) VALUES ('other', 'video', 'Other.mp4', 'other.mp4')")
      .run();
    const [byHand = ''] = t.playlists.addItems(t.id, null, [{ kind: 'media', mediaId: 'other' }]);
    expect(await t.service.combineFolder(t.id, byHand)).toBe(top);
  });

  it('at the most files a smart playlist follows: no copy, so the follower is never pushed past it', async () => {
    const t = await followed(3);
    expect(await t.service.combineFolder(t.id, null)).toBe(await realpath(folder()));
    await put('Later.jpg', 'picture');
    expect(await t.service.combineFolder(t.id, null)).toBeNull();
  });

  it('no copy for another playlist, a place outside the folder, or a folder gone; nothing outside it is remembered', async () => {
    const t = await followed();
    expect(await t.service.combineFolder('placeholder-unknown', null)).toBeNull();
    const plain = t.playlists.create('Placeholder plain', null, false) ?? '';
    expect(await t.service.combineFolder(plain, null)).toBeNull();
    // A file's place that climbs out of the followed folder (the lead's condition a).
    await mkdir(join(root, 'Outside'), { recursive: true });
    t.db
      .prepare('UPDATE smart_files SET relative = ? WHERE item_id = ?')
      .run('../Outside/Clip.mp4', t.rowOf('Clip.mp4'));
    expect(await t.service.combineFolder(t.id, t.rowOf('Clip.mp4'))).toBeNull();
    const outside = join(root, 'Outside', 'Opening + Clip.mp4');
    await writeFile(outside, 'combined');
    expect(await t.service.kept(t.id, outside, t.rowOf('Opening.mp4'))).toBe(false);
    expect(await t.service.kept(plain, join(folder(), 'Opening.mp4'), t.rowOf('Opening.mp4'))).toBe(false);
    expect(
      t.db.prepare("SELECT COUNT(*) AS n FROM smart_files WHERE relative LIKE '%Opening + Clip%'").get(),
    ).toEqual({ n: 0 });
    await rm(folder(), { recursive: true });
    expect(await t.service.combineFolder(t.id, null)).toBeNull();
  });
});

describe('a smart playlist whose files have their rows before they are copied (alpha.33)', () => {
  /** Stands for import/instant: a row for each video, picture and sound; those of a cancelled import go again. */
  const early = (cancelled: { on: boolean }) => (db: Db) => {
    const given: string[] = [];
    return {
      rowsAtOnce: (paths: readonly string[]) =>
        Promise.resolve(
          paths
            .filter((p) => /\.(mp4|png)$/u.test(p))
            .map((path) => {
              const [id, name] = [randomUUID(), basename(path)];
              const kind = path.endsWith('.mp4') ? ('video' as const) : ('image' as const);
              db.prepare("INSERT INTO media (id, kind, name, path) VALUES (?, ?, ?, '')").run(id, kind, name);
              given.push(id);
              return { id, path, name, kind, unplayable: null, format: null, note: null };
            }),
        ),
      rowsSettled: () => {
        if (cancelled.on) for (const id of given) db.prepare('DELETE FROM media WHERE id = ?').run(id);
        return Promise.resolve();
      },
    };
  };

  it('has them all to use while the import has not begun its first, in the folder’s order', async () => {
    const t = setup(undefined, undefined, undefined, undefined, undefined, early({ on: false }));
    await put('b.mp4', 'b');
    await put('a.mp4', 'a');
    await put('deck.pdf', 'deck');
    const made = await t.service.create(join(root, 'Sabha'));
    const id = made.ok ? made.id : '';
    let seen: string[] = [];
    t.how.first = () => {
      seen = t.shown(id);
      return Promise.resolve();
    };
    await t.settle(id);
    expect(seen).toEqual(['a.mp4', 'b.mp4']);
    expect(t.shown(id)).toEqual(['a.mp4', 'b.mp4', 'deck']);
    // Looked at again, each is remembered: nothing comes twice.
    await t.settle(id);
    expect(t.imports).toHaveLength(1);
    expect(t.shown(id)).toHaveLength(3);
  });

  it('after a Cancel, a file whose row went again is not one taken out by hand: changed, it comes in', async () => {
    const cancelled = { on: true };
    const t = setup(undefined, undefined, undefined, undefined, undefined, early(cancelled));
    await put('a.mp4', 'a');
    const made = await t.service.create(join(root, 'Sabha'));
    const id = made.ok ? made.id : '';
    t.how.cancel = true;
    await t.settle(id);
    expect(t.shown(id)).toEqual([]);
    [t.how.cancel, cancelled.on] = [false, false];
    await t.settle(id);
    expect(t.shown(id), 'it does not begin again by itself').toEqual([]);
    await put('a.mp4', 'a changed');
    await t.settle(id);
    expect(t.shown(id)).toEqual(['a.mp4']);
  });
});

describe('a smart playlist as its files come in (alpha.33)', () => {
  /** Steps an import file by file: each `next` lets the one it is at come in. */
  const stepped = (t: ReturnType<typeof setup>) => {
    let go: (() => void) | null = null;
    t.each.gate = () => new Promise((resolve) => (go = resolve));
    return async () => {
      await vi.waitFor(() => expect(go).not.toBeNull());
      const let1 = go;
      go = null;
      let1?.();
    };
  };

  it('shows each file at once, in the folder’s order, and has it as a row as soon as it is in', async () => {
    await put('Beta.mp4', 'video two');
    await put('Alpha.mp4', 'video one');
    await put('Notes.pdf', 'pdf one');
    await put('Week 1/Clip.mp4', 'video three');
    const t = setup();
    const made = await t.service.create(folder());
    if (!made.ok) throw new Error(made.message);
    const { id } = made;
    const all = ['Alpha.mp4', 'Beta.mp4', 'Notes.pdf', 'Week 1/Clip.mp4'];
    expect(t.view(id)).toMatchObject({ adding: 4, coming: all, now: null });
    const next = stepped(t);
    t.clock.now += 3000;
    const over = t.service.scan(id);
    await vi.waitFor(() => expect(t.view(id)).toMatchObject({ coming: all, now: 'Alpha.mp4' }));
    await next();
    await vi.waitFor(() => expect(t.shown(id)).toEqual(['Alpha.mp4']));
    await vi.waitFor(() =>
      expect(t.view(id)).toMatchObject({ adding: 3, coming: all.slice(1), now: 'Beta.mp4' }),
    );
    for (let i = 0; i < 3; i++) await next();
    await over;
    expect(t.shown(id)).toEqual(['Alpha.mp4', 'Beta.mp4', 'Notes', '# Week 1', 'Clip.mp4']);
    expect(t.view(id)).toMatchObject({ adding: 0, coming: [], now: null });
    expect(t.imports).toHaveLength(1);
    // Each is remembered with its row: nothing is taken again.
    await t.settle(id);
    expect(t.imports).toHaveLength(1);
  });

  it('never has a file twice that was in before the import stopped at another', async () => {
    for (const name of ['A.mp4', 'B.mp4', 'C.mp4', 'D.mp4']) await put(name, `video ${name}`);
    const t = setup();
    t.stopsAt.add('C.mp4');
    t.each.gate = () => Promise.resolve();
    const made = await t.service.create(folder());
    if (!made.ok) throw new Error(made.message);
    await t.settle(made.id);
    warnings.splice(0);
    expect(t.shown(made.id)).toEqual(['A.mp4', 'B.mp4', 'D.mp4']);
  });

  it('takes a file that has lain there a while after half a second, not the whole wait for its size to hold still', async () => {
    await put('Old.mp4', 'video one');
    await put('New.mp4', 'video two');
    const t = setup();
    t.clock.now = Date.now();
    const then = new Date(t.clock.now - 3_600_000);
    await utimes(join(folder(), 'Old.mp4'), then, then);
    const made = await t.service.create(folder());
    if (!made.ok) throw new Error(made.message);
    expect(t.imports).toEqual([]);
    t.clock.now += 500;
    await t.service.scan(made.id);
    expect(t.shown(made.id)).toEqual(['Old.mp4']);
    expect(t.view(made.id)).toMatchObject({ coming: ['New.mp4'] });
  });

  it('writes what came in only in its turn, never while the import holds the library; none is lost', async () => {
    for (const name of ['A.mp4', 'B.mp4', 'C.mp4']) await put(name, `video ${name}`);
    const turns: (() => void)[] = [];
    let direct = 0;
    const t = setup(undefined, undefined, undefined, undefined, (allowed, write) =>
      new Promise<void>((resolve) => turns.push(resolve)).then(() => {
        expect(allowed()).toBe(true);
        direct++;
        write();
      }),
    );
    const made = await t.service.create(folder());
    if (!made.ok) throw new Error(made.message);
    const next = stepped(t);
    t.clock.now += 3000;
    const over = t.service.scan(made.id);
    await next();
    await vi.waitFor(() => expect(turns.length).toBeGreaterThan(0));
    // The library is not free yet: nothing is written, and the import goes on.
    await next();
    await next();
    expect(t.shown(made.id)).toEqual([]);
    for (let i = 0; i < 6; i++) {
      turns.splice(0).forEach((go) => go());
      await new Promise((r) => setTimeout(r, 20));
    }
    await over;
    expect(direct).toBeGreaterThan(0);
    expect(t.shown(made.id)).toEqual(['A.mp4', 'B.mp4', 'C.mp4']);
  });

  it('a library held by another program as they come in: each joins at the import’s end', async () => {
    for (const name of ['A.mp4', 'B.mp4']) await put(name, `video ${name}`);
    let refused = 0;
    const t = setup(undefined, undefined, undefined, undefined, (_allowed, write) => {
      if (refused++ === 0) return Promise.reject(new Error('Placeholder: busy'));
      write();
      return Promise.resolve();
    });
    t.each.gate = () => new Promise((r) => setTimeout(r, 20));
    const made = await t.service.create(folder());
    if (!made.ok) throw new Error(made.message);
    await t.settle(made.id);
    expect(refused).toBeGreaterThan(1);
    expect(t.shown(made.id)).toEqual(['A.mp4', 'B.mp4']);
  });

  it('never takes one still being copied from a server whose clock is behind', async () => {
    await put('Copying.png', 'half');
    const file = join(folder(), 'Copying.png');
    const behind = async () => {
      const then = new Date(t.clock.now - 120_000);
      await utimes(file, then, then);
    };
    const t = setup();
    t.clock.now = Date.now();
    await behind();
    const made = await t.service.create(folder());
    if (!made.ok) throw new Error(made.message);
    // Looked at again at once, a moment before more of it comes.
    await t.service.scan(made.id);
    expect(t.imports).toEqual([]);
    t.clock.now += 200;
    await put('Copying.png', 'half and the rest');
    await behind();
    await t.service.scan(made.id);
    expect(t.imports).toEqual([]);
    t.clock.now += 500;
    await t.service.scan(made.id);
    expect(t.shown(made.id)).toEqual(['Copying.png']);
  });
});
