import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  initialEngineState,
  nothingUp,
  type EngineState,
  type SlideLayer,
} from '../../../shared/engine/state';
import { saveWaitsFor } from '../../../shared/library/save-waits';
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { log } from '../../logs/log';
import { sha256File } from '../../import/media/media-store';
import {
  combineRequestSchema,
  COMBINE_INTO_MOST,
  type CombineInto,
  type CombineJob,
} from '../../../shared/video-and-sound/video-copies';
import { CombineVideos } from './combine-service';
import { preparationInfoArgs } from '../plan/convert-service';
import { SOFTWARE } from '../making/file-encoder';
import { piecesRoom } from '../making/pieces';
import { readTrimInfo } from '../trim/trim-copy';
import { copyFf, copyFfmpeg, copyFilm, copyFixture } from '../edit/video-copy-fixtures';
import { discardUnlisted, registerProxyFile } from '../edit/video-copy-files';
import { openDatabase } from '../../db/base/database';
import { VideoEditsRepo } from '../../db/media/video-edits';
import { PLAIN_VIDEO_EDIT } from '../../../shared/video-and-sound/video-edit';
import { MediaStore } from '../../import/media/media-store';

/*
 * Combine videos… (alpha.22): two generated placeholder videos, of different sizes, rates and sound (the fixture's
 * 160 × 90 at 25 fps with no sound, then a 320 × 240 one at 30 fps with a tone), joined by the one idle worker.
 */
let fixture: Awaited<ReturnType<typeof copyFixture>>;
let combines: CombineVideos;
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0).reverse()) close();
});

async function setUp(gate: Parameters<typeof copyFixture>[0] = {}) {
  fixture = await copyFixture(gate);
  cleanup.push(() => fixture.cleanup());
  const second = join(fixture.dir, 'second.mp4');
  copyFilm(
    [
      '-f',
      'lavfi',
      '-i',
      'color=c=0x336699:s=320x240:r=30:d=1',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:r=44100:d=1',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
    ],
    second,
  );
  const hashed = await sha256File(second);
  const info = await readTrimInfo(copyFfmpeg, second);
  fixture.db
    .prepare(
      "INSERT INTO media(id,kind,name,path,sha256,bytes,duration_ms,playable) VALUES ('second','video','Placeholder second.mp4','second.mp4',?,?,?,1)",
    )
    .run(hashed.sha256, hashed.bytes, info.durationMs);
  fixture.db.prepare("UPDATE media SET name='Placeholder source.mp4' WHERE id='source'").run();
  fixture.db
    .prepare(
      "INSERT INTO media(id,kind,name,path,playable) VALUES ('still','image','Placeholder picture.png','x.png',1)",
    )
    .run();
  const hashes = { source: fixture.sha, second: hashed.sha256 };
  const work = join(fixture.dir, 'video-combine-work');
  // As the app has it: the save gate when given (alpha.22), else nothing up, on air or recording.
  const idle = () => (gate.saveBusy ? gate.saveBusy() === null : fixture.idle());
  // The system's save dialog: what it was offered, and the file it answers with (null: cancelled).
  const saving = { offered: [] as string[], answer: null as string | null };
  // Moments a test may act at (a22-review-combine S4): once FFmpeg's arguments are made (the encode starts), once the
  // new video is copied into Media (not listed yet), and whether listing it succeeds.
  const hooks: {
    encoding?: () => void;
    imported?: (mediaId: string) => void;
    publish: boolean;
    /** Each removal of a combine's own work file's copy, as it was asked (a22-review-combine2). */
    discards: Promise<unknown>[];
    /** Each start sweep of the work folder, as it was asked. */
    sweeps: Promise<unknown>[];
    /** Holds a removal asked for once the new video is listed, until the test lets it go (S3). */
    holdKept?: Promise<void>;
    /** An import or a deck's preparation is going (a22-review-combine2 R-S1). */
    importing: boolean;
    /**
     * combine27: each time a combine from a playlist put its new video there (combine-into.ts), with whether Media
     * listed it by then and the job's state then; and what that step does (resolves unless a test says).
     */
    placed: { into: CombineInto; mediaId: string; listed: number | undefined; state: string | undefined }[];
    place?: (into: CombineInto, mediaId: string) => Promise<void>;
    /** The part of a chosen video that plays (CombineDeps.points). */
    points?: (mediaId: string) => { startMs: number; endMs: number } | null;
  } = {
    publish: true,
    discards: [],
    sweeps: [],
    importing: false,
    placed: [],
  };
  const deps = {
    pickCopy: (name: string) => {
      saving.offered.push(name);
      return Promise.resolve(saving.answer);
    },
    mediaDir: fixture.dir,
    workDir: work,
    row: (id: string) => fixture.media.about(id),
    edit: (id: string) => new VideoEditsRepo(fixture.db).read(id),
    points: (id: string) => hooks.points?.(id) ?? null,
    conversions: {
      saveCopy: (...[source, dest, info, options]: Parameters<typeof fixture.conversions.saveCopy>) => {
        const args = options.args.bind(options);
        options.args = (temporary) => {
          const made = args(temporary);
          hooks.encoding?.();
          return made;
        };
        return fixture.conversions.saveCopy(source, dest, info, options);
      },
      cancelFile: (id: string) => fixture.conversions.cancelFile(id),
    },
    idle: () => idle(),
    prepareImport: async (
      file: string,
      read: Parameters<typeof registerProxyFile>[0]['info'],
      name: string,
      signal: AbortSignal,
    ) => {
      const id = await registerProxyFile({
        db: fixture.db,
        mediaDir: fixture.dir,
        file,
        info: read,
        name,
        signal,
        idle: () => idle(),
        freeBytes: () => 100 * 1024 ** 3,
        mayRemove: () => !hooks.importing,
      });
      hooks.imported?.(id);
      return id;
    },
    publishImport: (id: string) =>
      Promise.resolve(
        hooks.publish && fixture.db.prepare('UPDATE media SET listed=1 WHERE id=?').run(id).changes > 0,
      ),
    // As the app has it (video-copies-ipc.ts): what a combine copied into Media and never listed, removed.
    discardUnlisted: (
      made: { file: string } | { folder: string },
      keep?: string | null | ReadonlySet<string>,
      allowed?: () => boolean,
    ) => {
      const listed = typeof keep === 'string' || (keep instanceof Set && keep.size > 0);
      const held = listed ? hooks.holdKept : undefined;
      const asked = (held ?? Promise.resolve()).then(() =>
        discardUnlisted({
          db: fixture.db,
          mediaDir: fixture.dir,
          ...made,
          keep: keep ?? null,
          ...(allowed ? { allowed } : {}),
        }),
      );
      ('file' in made ? hooks.discards : hooks.sweeps).push(asked.catch(() => undefined));
      return asked;
    },
    importing: () => hooks.importing,
    // As the app wires it (video-copies-ipc.ts): a file it renamed into Media is never removed while an import goes.
    place: (into: CombineInto, mediaId: string) => {
      hooks.placed.push({
        into,
        mediaId,
        listed: (
          fixture.db.prepare('SELECT listed FROM media WHERE id=?').get(mediaId) as
            { listed: number } | undefined
        )?.listed,
        state: combines.list().find((j) => j.mediaId === mediaId)?.state,
      });
      return hooks.place?.(into, mediaId) ?? Promise.resolve();
    },
  };
  combines = new CombineVideos(deps);
  cleanup.push(() => combines.close());
  return { second, hashes, work, saving, hooks, deps };
}
/** Every row in Media, listed or not (the fixture's source, second and a picture to begin with). */
const rows = () => (fixture.db.prepare('SELECT COUNT(*) AS n FROM media').get() as { n: number }).n;
/** The files kept in Media's own hashed folders (`ab/<sha256>.mp4`). */
const stored = () =>
  readdirSync(fixture.dir)
    .filter((folder) => /^[0-9a-f]{2}$/u.test(folder))
    .flatMap((folder) => readdirSync(join(fixture.dir, folder)).map((file) => `${folder}/${file}`));
/** The files renamed into Media's hashed folders, not a copy still going (`….part-<uuid>`). */
const renamed = () => stored().filter((file) => !file.includes('.part-'));
/** A job that ended without a new video in Media: failed or stopped, with its words. */
async function ended(id: string, state: 'failed' | 'stopped') {
  await vi.waitFor(
    () => {
      expect(combines.list().find((j) => j.id === id)?.state).toBe(state);
    },
    { timeout: 20_000 },
  );
  return combines.list().find((j) => j.id === id);
}
/** A changed video, as Media sees it: its file replaced by other bytes (another sha256). */
const change = (mediaId: string) => {
  fixture.db.prepare('UPDATE media SET sha256=? WHERE id=?').run('0'.repeat(64), mediaId);
};
/** Two or more videos, with a transition between them (Cut unless given), and no copy saved to a file. */
const ask = (
  mediaIds: string[],
  more: Partial<{
    transition: 'dissolve' | 'fade-black' | 'cut';
    transitionMs: number;
    saveCopy: boolean;
  }> = {},
) => ({ mediaIds, transition: 'cut' as const, transitionMs: 1000, saveCopy: false, ...more });
async function started(raw: unknown) {
  const result = await combines.start(raw);
  if (!result.ok) throw new Error(result.message);
  if (!result.job) throw new Error('Nothing was queued.');
  return result.job;
}

async function settled(id: string) {
  await vi.waitFor(
    () => {
      const job = combines.list().find((j) => j.id === id);
      if (job?.state === 'failed') throw new Error(job.message ?? 'The combine failed.');
      expect(job?.state).toBe('done');
    },
    { timeout: 20_000 },
  );
  const job = combines.list().find((j) => j.id === id);
  if (!job?.mediaId) throw new Error('The combined video is not in Media.');
  return job;
}

it('joins two videos of different sizes, rates and sound into one new video in Media; the originals unchanged', async () => {
  const { second, hashes, work } = await setUp();
  const queued = { job: await started(ask(['source', 'second'])) };
  expect(queued.job).toMatchObject({
    name: 'Placeholder source + Placeholder second.mp4',
    state: 'waiting',
  });
  const job = await settled(queued.job.id);
  const row = fixture.media.about(job.mediaId ?? '');
  expect(row).toMatchObject({
    kind: 'video',
    name: 'Placeholder source + Placeholder second.mp4',
    deleted: false,
  });
  expect(
    (fixture.db.prepare('SELECT listed FROM media WHERE id=?').get(job.mediaId) as { listed: number }).listed,
  ).toBe(1);
  const made = await readTrimInfo(copyFfmpeg, join(fixture.dir, row?.path ?? ''));
  // The sum of the two (2 s + 1 s), within 0.2 s; the first one's picture; sound throughout (silence for the first).
  expect(Math.abs((made.durationMs ?? 0) - 3000)).toBeLessThanOrEqual(200);
  expect(made.video).toMatchObject({ width: 160, height: 90 });
  expect(made.audio).not.toBeNull();
  // The second video's blue shows after the first's 2 s (letterboxed into 160 × 90: its middle is blue).
  const middle = copyFf([
    '-ss',
    '2.5',
    '-i',
    join(fixture.dir, row?.path ?? ''),
    '-frames:v',
    '1',
    '-vf',
    'crop=2:2:79:44',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  ]);
  expect(middle[2] ?? 0).toBeGreaterThan(middle[0] ?? 0);
  expect((await sha256File(fixture.source)).sha256).toBe(hashes.source);
  expect((await sha256File(second)).sha256).toBe(hashes.second);
  // Side by side with nothing up (alpha.31), never more than the computer has room for.
  expect(fixture.maxActive()).toBeLessThanOrEqual(Math.max(4, piecesRoom(SOFTWARE, false).threads));
  // Nothing left behind in the work folder.
  expect(readdirSync(work)).toEqual([]);
}, 30_000);

/** One more video in Media, 4 s at 320 × 180 (all alike, so each is copied), its bytes as `spoil` leaves them. */
async function add(
  id: string,
  spoil: (bytes: Buffer) => void = () => undefined,
  size = '320x180',
  seconds = 4,
) {
  const tone = `sine=f=${String(400 + 40 * rows())}:r=48000:d=${String(seconds)}`;
  const file = join(fixture.dir, `${id}.mp4`);
  copyFf([
    ...['-f', 'lavfi', '-i', `testsrc2=s=${size}:r=25:d=${String(seconds)}`, '-f', 'lavfi', '-i', tone],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file],
  ]);
  const bytes = readFileSync(file);
  spoil(bytes);
  writeFileSync(file, bytes);
  const { sha256 } = await sha256File(file);
  fixture.db
    .prepare(
      "INSERT INTO media(id,kind,name,path,sha256,bytes,duration_ms,playable) VALUES (?,'video',?,?,?,?,?,1)",
    )
    .run(id, `Placeholder ${id}.mp4`, `${id}.mp4`, sha256, bytes.length, seconds * 1000);
}

it('takes a video as Edit Video made it; while that copy is not ready the original, and the job names it', async () => {
  await setUp();
  const edits = new VideoEditsRepo(fixture.db);
  const lengthOf = (id: string | null) => fixture.media.about(id ?? '')?.durationMs ?? 0;
  // A trim alone needs no copy any more (alpha.33); one with a fade does.
  const recipe = {
    ...PLAIN_VIDEO_EDIT,
    trim: { startMs: 0, endMs: 400 },
    fades: { ...PLAIN_VIDEO_EDIT.fades, pictureInMs: 100 },
  };
  expect(edits.save({ mediaId: 'source', revision: 0, recipe })).toMatchObject({
    edit: { state: 'preparing' },
  });
  const early = await started(ask(['source', 'second']));
  expect(early.unedited).toEqual(['Placeholder source.mp4']);
  // Its copy ready while it combines: this combine goes on with the original it took.
  const file = join(fixture.dir, 'edited.mp4');
  const film = ['-f', 'lavfi', '-i', 'color=black:s=160x90:r=25:d=0.4', '-c:v', 'libx264'];
  copyFilm([...film, '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'], file);
  const { sha256, bytes } = await sha256File(file);
  fixture.db
    .prepare(
      "INSERT INTO media(id,kind,name,path,sha256,bytes,duration_ms,playable,listed) VALUES ('edited','video','Placeholder edited.mp4','edited.mp4',?,?,400,1,0)",
    )
    .run(sha256, bytes);
  expect(edits.complete('source', 1, 'edited')).toBe(true);
  expect(Math.abs(lengthOf((await settled(early.id)).mediaId) - 3000)).toBeLessThanOrEqual(40);

  const late = await started(ask(['source', 'second']));
  expect(late).toMatchObject({
    name: 'Placeholder source + Placeholder second.mp4',
    mediaIds: ['source', 'second'],
    unedited: [],
  });
  expect(Math.abs(lengthOf((await settled(late.id)).mediaId) - 1400)).toBeLessThanOrEqual(40);

  // The copy's file gone: the original again, and it says so. A changed copy ends the combine, as a changed video does.
  renameSync(file, join(fixture.dir, 'away.mp4'));
  const lost = await started(ask(['source', 'second']));
  expect(lost.unedited).toEqual(['Placeholder source.mp4']);
  combines.stop(lost.id);
}, 60_000);

it('takes a row’s part from the original where the copy, made with a fade, holds another part', async () => {
  const { hooks } = await setUp();
  hooks.points = (id) => (id === 'source' ? { startMs: 1000, endMs: 2000 } : null);
  const edits = new VideoEditsRepo(fixture.db);
  const recipe = {
    ...PLAIN_VIDEO_EDIT,
    trim: { startMs: 0, endMs: 400 },
    fades: { ...PLAIN_VIDEO_EDIT.fades, pictureInMs: 100 },
  };
  edits.save({ mediaId: 'source', revision: 0, recipe });
  // Its copy: any other file in Media stands for it, as it must not be taken.
  expect(edits.complete('source', 1, 'second')).toBe(true);
  const job = await started(ask(['source', 'second']));
  expect(job.unedited).toEqual(['Placeholder source.mp4']);
  const { mediaId } = await settled(job.id);
  const made = fixture.media.about(mediaId ?? '')?.durationMs ?? 0;
  expect(Math.abs(made - 2000)).toBeLessThanOrEqual(40);
}, 60_000);

it('goes on after a show from what is made: no piece is made twice, and its bar never goes back', async () => {
  const gate = { why: null as string | null };
  const { hooks, work } = await setUp({ saveBusy: () => gate.why });
  await add('one');
  await add('two');
  const pieces: { name: string; made: number }[][] = [];
  hooks.encoding = () => {
    // The pieces are there and about to be joined: a video starts playing just then, the first time.
    const [folder = ''] = readdirSync(work);
    pieces.push(
      readdirSync(join(work, folder))
        .filter((name) => /^[0-9a-f]{32}\.(?:mp4|aac)$/u.test(name))
        .map((name) => ({ name, made: statSync(join(work, folder, name)).mtimeMs })),
    );
    if (pieces.length === 1) gate.why = 'a video is playing';
  };
  const { id } = await started(ask(['one', 'two'], { transition: 'dissolve' }));
  const now = () => combines.list().find((job) => job.id === id);
  await vi.waitFor(
    () => {
      expect(now()).toMatchObject({ state: 'waiting', note: 'a video is playing' });
    },
    { timeout: 20_000 },
  );
  expect(fixture.active()).toBe(0);
  const before = now()?.progress ?? 0;
  expect(before).toBeGreaterThan(0);
  gate.why = null;
  await vi.waitFor(
    () => {
      expect(now()?.progress).toBeGreaterThanOrEqual(before);
      expect(pieces).toHaveLength(2);
    },
    { timeout: 20_000, interval: 5 },
  );
  await settled(id);
  expect(pieces[0]).toHaveLength(4);
  expect(pieces[1]).toEqual(pieces[0]);
  expect(readdirSync(work)).toEqual([]);
}, 40_000);

it('a video damaged where only decoding shows it: made again without copying that one, and it alone is named', async () => {
  const { hooks, work } = await setUp();
  let joins = 0;
  hooks.encoding = () => (joins += 1);
  await add('one');
  // Inside its first picture: what FFmpeg copies still holds together.
  await add('two', (bytes) => bytes.fill(0, bytes.indexOf('mdat') + 12_000, bytes.indexOf('mdat') + 12_400));
  await add('three');
  const { id } = await started(ask(['one', 'two', 'three']));
  // Nothing holds it: it says so at once, not that it waits.
  expect(combines.list().find((one) => one.id === id)).toMatchObject({ state: 'preparing', note: null });
  // What the operator sees meanwhile, each few milliseconds.
  const seen: CombineJob[] = [];
  const looks = setInterval(() => {
    seen.push(...combines.list().filter((one) => one.id === id && one.state === 'preparing'));
  }, 5);
  const job = await settled(id);
  clearInterval(looks);
  expect(joins).toBe(2);
  // It never says all of it is done while there is more to do; and once it is known to take longer, it says so, and
  // its bar and its time begin again from what is done.
  expect(Math.max(...seen.map((one) => one.progress ?? 0))).toBeLessThan(1);
  const longer = seen.findIndex((one) => one.longer);
  expect(longer).toBeGreaterThan(0);
  expect(seen.slice(longer).every((one) => one.longer)).toBe(true);
  expect(seen[longer]?.progress).toBeLessThan(seen[longer - 1]?.progress ?? 0);
  // Joining and proving move the bar as well: it does not stand still and then jump to its end.
  expect(seen.at(-1)?.progress).toBeGreaterThan(0.8);
  expect(job.damaged).toEqual(['Placeholder two.mp4']);
  const made = await readTrimInfo(
    copyFfmpeg,
    join(fixture.dir, fixture.media.about(job.mediaId ?? '')?.path ?? ''),
  );
  expect(Math.abs((made.durationMs ?? 0) - 12_000)).toBeLessThanOrEqual(40);
  expect(readdirSync(work)).toEqual([]);
}, 40_000);

it('one that cannot be read at all is named, with what to do; Stop while pieces are made ends them all', async () => {
  const { work } = await setUp();
  await add('one');
  await add('broken', (bytes) => bytes.fill(0, 0, bytes.length));
  const job = await ended((await started(ask(['one', 'broken']))).id, 'failed');
  expect(job?.message).toBe(
    '“Placeholder broken.mp4” could not be read all through: its file may be damaged. Play it in Media to check, import it again, or leave it out, then Combine again.',
  );
  const { id } = await started(ask(['one', 'second', 'source']));
  await vi.waitFor(
    () => {
      expect(readdirSync(join(work, id)).length).toBeGreaterThan(0);
      expect(fixture.active()).toBeGreaterThan(0);
    },
    { timeout: 20_000, interval: 5 },
  );
  expect(combines.stop(id)).toBe(true);
  await vi.waitFor(() => {
    expect(fixture.active()).toBe(0);
    expect(readdirSync(work)).toEqual([]);
  });
  expect(rows()).toBe(5);
  expect(stored()).toEqual([]);
}, 40_000);

it('the disk filling, or a video’s file moved away, while pieces are made: it says so, and nothing is left', async () => {
  const disk = { free: 100 * 1024 ** 3 };
  const { work } = await setUp({ freeBytes: () => disk.free });
  await add('one');
  // Half a minute of another size: encoded for longer than the disk is looked at (each second).
  await add('long', undefined, '1280x720', 30);
  const making = async (id: string) => {
    await vi.waitFor(
      () => {
        expect(readdirSync(join(work, id)).length).toBeGreaterThan(0);
      },
      { timeout: 20_000, interval: 5 },
    );
  };
  const full = await started(ask(['one', 'long']));
  await making(full.id);
  disk.free = 1024 ** 3;
  expect((await ended(full.id, 'failed'))?.message).toMatch(
    /^Stopped: this drive has less than 2 GB free\./u,
  );
  expect([fixture.active(), readdirSync(work)]).toEqual([0, []]);
  disk.free = 100 * 1024 ** 3;
  const moved = await started(ask(['long', 'one']));
  await making(moved.id);
  // Windows moves no file while one reads it: as an operator would, once more until it goes.
  await vi.waitFor(
    () => {
      renameSync(join(fixture.dir, 'one.mp4'), join(fixture.dir, 'elsewhere.mp4'));
    },
    { timeout: 20_000, interval: 5 },
  );
  expect((await ended(moved.id, 'failed'))?.message).toBe(
    '“Placeholder one.mp4”’s file is missing. Restore it, then Combine again.',
  );
  expect([fixture.active(), readdirSync(work), stored(), rows()]).toEqual([0, [], [], 5]);
}, 60_000);

it('waits while on air and only then combines; Stop leaves nothing behind', async () => {
  const { work } = await setUp();
  fixture.activity.stream = true;
  const waiting = { job: await started(ask(['second', 'source'])) };
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(combines.list().find((j) => j.id === waiting.job.id)).toMatchObject({
    state: 'waiting',
    mediaId: null,
  });
  expect(combines.list()[0]?.note).toMatch(/Waits while the stream or recording is on/u);
  expect(fixture.media.list()).toHaveLength(3);
  const stopped = { job: await started(ask(['source', 'second'])) };
  expect(combines.stop(stopped.job.id)).toBe(true);
  expect(combines.list().find((j) => j.id === stopped.job.id)?.state).toBe('stopped');
  fixture.activity.stream = false;
  const job = await settled(waiting.job.id);
  expect(job.name).toBe('Placeholder second + Placeholder source.mp4');
  expect(combines.list().find((j) => j.id === stopped.job.id)?.state).toBe('stopped');
  expect(fixture.media.list()).toHaveLength(4);
  expect(readdirSync(work)).toEqual([]);
}, 30_000);

it('refuses one video, the same video twice, a picture and a missing file, with words for each', async () => {
  await setUp();
  expect(await combines.start(ask(['source']))).toMatchObject({
    ok: false,
    message: /two or more videos/u,
  });
  expect(await combines.start(ask(['source', 'source']))).toMatchObject({ ok: false });
  expect(await combines.start(ask(['source', 'still']))).toMatchObject({
    ok: false,
    message: /“Placeholder picture.png” is not a video/u,
  });
  expect(await combines.start(ask(['source', 'gone']))).toMatchObject({
    ok: false,
    message: /no longer in Media/u,
  });
  fixture.db.prepare("UPDATE media SET missing=1 WHERE id='second'").run();
  expect(await combines.start(ask(['source', 'second']))).toMatchObject({
    ok: false,
    message: /“Placeholder second.mp4”’s file is missing/u,
  });
  expect(combines.list()).toEqual([]);
  expect(existsSync(join(fixture.dir, 'video-combine-work'))).toBe(true);
});

/*
 * The owner, 24 Nov 2026: "transition between 2 merged videos" and "export button as well to download".
 */
it('dissolves between them: the sum less the overlap; one too short for it is cut, and the job says which', async () => {
  await setUp();
  const dissolve = await started(ask(['source', 'second'], { transition: 'dissolve', transitionMs: 500 }));
  const dissolved = await settled(dissolve.id);
  expect(dissolved.short).toEqual([]);
  const made = await readTrimInfo(
    copyFfmpeg,
    join(fixture.dir, fixture.media.about(dissolved.mediaId ?? '')?.path ?? ''),
  );
  // 2 s + 1 s, less the 0.5 s they overlap.
  expect(Math.abs((made.durationMs ?? 0) - 2500)).toBeLessThanOrEqual(200);
  expect(made.audio).not.toBeNull();
  // A 1.5 s transition is longer than the 1 s second video: a plain cut, the sum, and its name said.
  const fade = await started(ask(['source', 'second'], { transition: 'fade-black', transitionMs: 1500 }));
  expect(fade.short).toEqual(['Placeholder second.mp4']);
  const cut = await settled(fade.id);
  const plain = await readTrimInfo(
    copyFfmpeg,
    join(fixture.dir, fixture.media.about(cut.mediaId ?? '')?.path ?? ''),
  );
  expect(Math.abs((plain.durationMs ?? 0) - 3000)).toBeLessThanOrEqual(200);
  // Two files of one name, both too short: said once.
  await add('one', undefined, '320x180', 1);
  fixture.db.prepare("UPDATE media SET name='Placeholder second.mp4' WHERE id='one'").run();
  const both = await started(
    ask(['source', 'second', 'one'], { transition: 'fade-black', transitionMs: 1500 }),
  );
  expect(both.short).toEqual(['Placeholder second.mp4']);
  expect(combines.stop(both.id)).toBe(true);
}, 40_000);

it('also saves a copy to the file chosen first, with Export…’s own helper: one encode, the very bytes', async () => {
  const { saving } = await setUp();
  // Cancelled: nothing combined.
  expect(await combines.start(ask(['source', 'second'], { saveCopy: true }))).toEqual({
    ok: true,
    job: null,
  });
  expect(combines.list()).toEqual([]);
  expect(saving.offered).toEqual(['Placeholder source + Placeholder second.mp4']);
  const chosen = join(fixture.dir, 'chosen copy.mp4');
  saving.answer = chosen;
  const job = await settled((await started(ask(['source', 'second'], { saveCopy: true }))).id);
  expect(job.savedTo).toBe(chosen);
  const stored = join(fixture.dir, fixture.media.about(job.mediaId ?? '')?.path ?? '');
  expect((await sha256File(chosen)).sha256).toBe((await sha256File(stored)).sha256);
  expect(fixture.maxActive()).toBeLessThanOrEqual(Math.max(4, piecesRoom(SOFTWARE, false).threads));
}, 40_000);

/*
 * The owner's save fault (a22-save-trim, 24 Nov 2026): the Wallpaper over a still slide held every save for ever under
 * the old "nothing up" rule. A combine waits only while a video or sound plays, the stream is on air or a recording runs.
 */
it('combines with the Wallpaper over a still slide up, and waits only while a video plays', async () => {
  const still = {
    ...initialEngineState(),
    wallpaper: true,
    layers: {
      ...initialEngineState().layers,
      slide: {
        presentationId: 'placeholder-presentation',
        slideIndex: 0,
        shownAt: 1000,
        slide: { id: 'placeholder-slide', elements: [] },
      } as unknown as SlideLayer,
    },
  };
  const shown: { state: EngineState } = { state: still };
  const off = { onAir: false, recording: false };
  await setUp({ saveBusy: () => saveWaitsFor(shown.state, off, Date.now()) });
  // Something is up (the old rule's "show busy"), and nothing plays.
  fixture.activity.show = true;
  expect(nothingUp(still.layers)).toBe(false);
  expect(saveWaitsFor(still, off, Date.now())).toBeNull();
  const job = await settled((await started(ask(['source', 'second']))).id);
  expect(job.mediaId).not.toBeNull();
  // One FFmpeg at a time while anything is up, its reads too (alpha.31), so a transition on the screens stays smooth.
  expect(fixture.maxActive()).toBe(1);
  // A video playing holds the next one, in the save gate's words.
  shown.state = {
    ...still,
    layers: {
      ...still.layers,
      background: {
        kind: 'media',
        mediaId: 'placeholder-video',
        media: 'video',
        fit: 'fit',
        loop: true,
        startedAt: 1000,
      },
    },
  };
  const held = await started(ask(['second', 'source']));
  expect(held.note).toBe('Waiting: a video is playing');
  shown.state = still;
  await settled(held.id);
}, 40_000);

it('joins a short video with a cut and then dissolves into the next: three videos, one encode (a22-review-combine MUST-2)', async () => {
  await setUp();
  const third = join(fixture.dir, 'third.mp4');
  copyFf([
    '-f',
    'lavfi',
    '-i',
    'color=c=0x993333:s=320x240:r=25:d=2',
    '-f',
    'lavfi',
    '-i',
    'sine=f=660:r=48000:d=2',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-shortest',
    third,
  ]);
  const hashed = await sha256File(third);
  const info = await readTrimInfo(copyFfmpeg, third);
  fixture.db
    .prepare(
      "INSERT INTO media(id,kind,name,path,sha256,bytes,duration_ms,playable) VALUES ('third','video','Placeholder third.mp4','third.mp4',?,?,?,1)",
    )
    .run(hashed.sha256, hashed.bytes, info.durationMs);
  // 1 s, 2 s and 2 s with a 1.5 s dissolve: the first join a cut (the 1 s video is too short), the second a dissolve.
  const queued = await started(
    ask(['second', 'source', 'third'], { transition: 'dissolve', transitionMs: 1500 }),
  );
  expect(queued.short).toEqual(['Placeholder second.mp4']);
  const job = await settled(queued.id);
  const file = join(fixture.dir, fixture.media.about(job.mediaId ?? '')?.path ?? '');
  const made = await readTrimInfo(copyFfmpeg, file);
  expect(Math.abs((made.durationMs ?? 0) - 3500)).toBeLessThanOrEqual(200);
  expect(made.video).toMatchObject({ width: 320, height: 240 });
  expect(made.audio).not.toBeNull();
  // It plays: every frame and its sound decode to the end.
  copyFf(['-i', file, '-f', 'null', '-']);
}, 40_000);

/*
 * a22-review-combine S4: a combine failing late leaves nothing behind (no unlisted row in Media, no file in Media's
 * folders, nothing in the work folder), and a video changed while it was made is said to have changed.
 */
it('a video changed during the encode: the job says so, not "free disk space", and nothing is left', async () => {
  const { hooks, work } = await setUp();
  hooks.encoding = () => {
    change('second');
  };
  const job = await ended((await started(ask(['source', 'second']))).id, 'failed');
  expect(job?.message).toBe('One of the videos changed in Media. Choose them again, then Combine.');
  expect(job?.mediaId).toBeNull();
  expect(rows()).toBe(3);
  expect(stored()).toEqual([]);
  expect(readdirSync(work)).toEqual([]);
}, 30_000);

it('a video changed just after the new video was copied into Media: its row and file are removed, and it says why', async () => {
  const { hooks, work } = await setUp();
  const copied: string[] = [];
  hooks.imported = (id) => {
    copied.push(id);
    change('second');
  };
  const job = await ended((await started(ask(['source', 'second']))).id, 'failed');
  // It was copied into Media (not listed) before the change was seen.
  expect(copied).toHaveLength(1);
  expect(job?.message).toBe('One of the videos changed in Media. Choose them again, then Combine.');
  expect(rows()).toBe(3);
  expect(stored()).toEqual([]);
  expect(readdirSync(work)).toEqual([]);
}, 30_000);

it('Stop just after the new video was copied into Media leaves nothing in Media', async () => {
  const { hooks, work } = await setUp();
  const queued = { id: '' };
  hooks.imported = () => {
    expect(combines.stop(queued.id)).toBe(true);
  };
  queued.id = (await started(ask(['source', 'second']))).id;
  const job = await ended(queued.id, 'stopped');
  expect(job?.message).toBe('Stopped. Nothing was added to Media.');
  await vi.waitFor(
    () => {
      expect(rows()).toBe(3);
    },
    { timeout: 20_000 },
  );
  expect(stored()).toEqual([]);
  expect(readdirSync(work)).toEqual([]);
}, 30_000);

it('Media refusing to list the new video leaves no unlisted row or file', async () => {
  const { hooks, work } = await setUp();
  hooks.publish = false;
  const job = await ended((await started(ask(['source', 'second']))).id, 'failed');
  expect(job?.message).toMatch(/could not be added to Media/u);
  expect(rows()).toBe(3);
  expect(stored()).toEqual([]);
  expect(readdirSync(work)).toEqual([]);
}, 30_000);

it('a wait just after the copy into Media starts again and keeps exactly one new video', async () => {
  const { hooks } = await setUp();
  const copied: string[] = [];
  hooks.imported = (id) => {
    copied.push(id);
    // The stream goes on air once, at that very moment; off again a little later.
    if (copied.length === 1) {
      fixture.activity.stream = true;
      setTimeout(() => {
        fixture.activity.stream = false;
      }, 1500);
    }
  };
  const job = await settled((await started(ask(['source', 'second']))).id);
  expect(copied.length).toBeGreaterThanOrEqual(2);
  expect(rows()).toBe(4);
  const row = fixture.media.about(job.mediaId ?? '');
  expect(stored()).toEqual([row?.path]);
  expect(
    (fixture.db.prepare('SELECT listed FROM media WHERE id=?').get(job.mediaId) as { listed: number }).listed,
  ).toBe(1);
}, 40_000);

it('never removes a video already in Media: the same combine again, refused its listing, leaves the first one whole', async () => {
  const { hooks } = await setUp();
  const first = await settled((await started(ask(['source', 'second']))).id);
  const kept = fixture.media.about(first.mediaId ?? '');
  const bytes = await sha256File(join(fixture.dir, kept?.path ?? ''));
  hooks.publish = false;
  await ended((await started(ask(['source', 'second']))).id, 'failed');
  // The same bytes again (or other ones): the first video stays listed with its file; nothing else is left.
  expect(fixture.media.about(first.mediaId ?? '')).toMatchObject({ deleted: false, missing: false });
  expect(
    (fixture.db.prepare('SELECT listed FROM media WHERE id=?').get(first.mediaId) as { listed: number })
      .listed,
  ).toBe(1);
  expect((await sha256File(join(fixture.dir, kept?.path ?? ''))).sha256).toBe(bytes.sha256);
  expect(rows()).toBe(4);
  expect(stored()).toEqual([kept?.path]);
}, 40_000);

it('at the start, removes what a quit or a crash left of a combine, and nothing else', async () => {
  const { work, deps } = await setUp();
  combines.close();
  const made = (name: string, colour: string, folder: string, label?: string) =>
    (async () => {
      const file = join(folder, name);
      copyFf([
        '-f',
        'lavfi',
        '-i',
        `color=c=${colour}:s=64x36:r=25:d=0.4`,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        file,
      ]);
      return registerProxyFile({
        db: fixture.db,
        mediaDir: fixture.dir,
        file,
        info: await readTrimInfo(copyFfmpeg, file),
        ...(label ? { name: label } : {}),
        signal: new AbortController().signal,
        idle: () => true,
        freeBytes: () => 100 * 1024 ** 3,
      });
    })();
  // Left by a combine cut short (copied into Media, never listed); a finished combine (listed); a lighter playing copy
  // (unlisted, but not a combine's).
  const left = await made('.left.mp4', 'red', work, 'Placeholder left.mp4');
  const finished = await made('.finished.mp4', 'green', work, 'Placeholder finished.mp4');
  fixture.db.prepare('UPDATE media SET listed=1 WHERE id=?').run(finished);
  const lighter = await made('lighter.mp4', 'blue', fixture.dir);
  const before = {
    finished: fixture.media.about(finished)?.path,
    lighter: fixture.media.about(lighter)?.path,
  };
  expect(stored()).toHaveLength(3);
  combines = new CombineVideos(deps);
  // Chosen at the start, removed shortly (never waiting on the library's write lock).
  await vi.waitFor(() => {
    expect(fixture.db.prepare('SELECT id FROM media WHERE id=?').get(left)).toBeUndefined();
  });
  expect(fixture.media.about(finished)).not.toBeNull();
  expect(fixture.media.about(lighter)).not.toBeNull();
  expect(stored().sort()).toEqual([before.finished, before.lighter].sort());
  expect(readdirSync(work)).toEqual([]);
}, 30_000);

/*
 * a22-review-combine2: MUST-1 through the service (a row another import took up is kept), S1 (no file without a row),
 * S3 (done without waiting for a removal) and S4 (the copy goes while it waits).
 */
/** Every removal asked for so far has run. */
async function removalsDone(hooks: { discards: Promise<unknown>[] }, atLeast: number) {
  await vi.waitFor(() => {
    expect(hooks.discards.length).toBeGreaterThanOrEqual(atLeast);
  });
  await Promise.all(hooks.discards);
}

it('Stop just after the copy into Media keeps a copy a PowerPoint video took up meanwhile, with its file', async () => {
  const { hooks } = await setUp();
  const queued = { id: '' };
  const taken: { id: string | null; path: string } = { id: null, path: '' };
  hooks.imported = (id) => {
    const row = fixture.db.prepare('SELECT path, sha256, bytes FROM media WHERE id = ?').get(id) as {
      path: string;
      sha256: string;
      bytes: number;
    };
    // An imported deck's video, kept as an editable document object, has the very same bytes.
    taken.id = new MediaStore(fixture.db, { dir: fixture.dir }).addStaged(
      {
        kind: 'video',
        name: 'Placeholder object.mp4',
        rel: row.path,
        sha256: row.sha256,
        bytes: row.bytes,
        probe: { kind: 'video', playable: true, format: 'H.264 video (MP4)' },
      },
      { kind: 'drashti', path: 'Editable document object' },
    ).mediaId;
    taken.path = row.path;
    fixture.db
      .prepare("INSERT INTO app_meta(key, value) VALUES ('setting.placeholderDeckVideo', ?)")
      .run(JSON.stringify({ mediaId: taken.id }));
    expect(combines.stop(queued.id)).toBe(true);
  };
  queued.id = (await started(ask(['source', 'second']))).id;
  await ended(queued.id, 'stopped');
  await removalsDone(hooks, 1);
  expect(taken.id).not.toBeNull();
  expect(fixture.db.prepare('SELECT 1 FROM media WHERE id = ?').get(taken.id)).toBeDefined();
  expect(stored()).toEqual([taken.path]);
}, 30_000);

it("Stop while the copy into Media waits for the library's write lock leaves no file in Media", async () => {
  const { hooks } = await setUp();
  // The import worker's connection takes the write lock while the combine encodes.
  const other = openDatabase(join(fixture.dir, 'library.sqlite'));
  cleanup.push(() => {
    if (other.inTransaction) other.exec('ROLLBACK');
    other.close();
  });
  hooks.encoding = () => {
    if (!other.inTransaction) other.exec('BEGIN IMMEDIATE');
  };
  const queued = await started(ask(['source', 'second']));
  // The file is in Media's folder (renamed, not a copy still going), its row waiting for the lock: Stop then.
  await vi.waitFor(
    () => {
      expect(renamed()).toHaveLength(1);
      expect(stored()).toHaveLength(1);
    },
    { timeout: 20_000 },
  );
  expect(combines.stop(queued.id)).toBe(true);
  await ended(queued.id, 'stopped');
  other.exec('ROLLBACK');
  await removalsDone(hooks, 1);
  await vi.waitFor(() => {
    expect(stored()).toEqual([]);
  });
  expect(rows()).toBe(3);
}, 30_000);

it('a finished combine says done without waiting for the removal of what an earlier attempt left', async () => {
  const { hooks } = await setUp();
  const release: { go: () => void } = { go: () => undefined };
  hooks.holdKept = new Promise<void>((resolve) => {
    release.go = resolve;
  });
  const queued = await started(ask(['source', 'second']));
  await vi.waitFor(
    () => {
      expect(combines.list().find((j) => j.id === queued.id)?.state).toBe('done');
    },
    { timeout: 15_000 },
  );
  release.go();
  await removalsDone(hooks, 1);
  expect(rows()).toBe(4);
}, 30_000);

it('a wait just after the copy into Media removes that copy only once the gate opens again, then keeps one new video', async () => {
  const { hooks } = await setUp();
  const copied: string[] = [];
  hooks.imported = (id) => {
    copied.push(id);
    if (copied.length === 1) fixture.activity.stream = true;
  };
  const queued = await started(ask(['source', 'second']));
  await vi.waitFor(
    () => {
      expect(combines.list().find((j) => j.id === queued.id)?.state).toBe('waiting');
      expect(copied).toHaveLength(1);
    },
    { timeout: 20_000 },
  );
  // a22-review-combine2 R-S2: nothing is removed (no library-wide scan on Main) as the stream goes on air.
  expect(hooks.discards).toHaveLength(0);
  expect(rows()).toBe(4);
  fixture.activity.stream = false;
  const job = await settled(queued.id);
  // Removed as the next attempt began (the gate open), before its own copy: that copy is a new row.
  expect(copied).toHaveLength(2);
  expect(copied[1]).not.toBe(copied[0]);
  expect(fixture.db.prepare('SELECT 1 FROM media WHERE id = ?').get(copied[0])).toBeUndefined();
  const row = fixture.media.about(job.mediaId ?? '');
  expect(rows()).toBe(4);
  expect(stored()).toEqual([row?.path]);
}, 40_000);

/*
 * a22-review-combine2 re-review: R-S1, an import reuses a file or a row by its bytes in two steps without the lock, so
 * nothing unlisted is removed while an import or a deck's preparation goes (left for the next start); R-S2, nothing is
 * removed while a video or sound plays, the stream is on air or a recording goes on.
 */
it('an import going: Media refusing the listing leaves the copy for the next start, which removes it', async () => {
  const { hooks, deps } = await setUp();
  hooks.importing = true;
  hooks.publish = false;
  const queued = await started(ask(['source', 'second']));
  await ended(queued.id, 'failed');
  await removalsDone(hooks, 1);
  expect(rows()).toBe(4);
  expect(stored()).toHaveLength(1);
  // The next start, with no import going.
  combines.close();
  hooks.importing = false;
  combines = new CombineVideos(deps);
  await vi.waitFor(() => {
    expect(hooks.sweeps).toHaveLength(2);
  });
  await Promise.all(hooks.sweeps);
  expect(rows()).toBe(3);
  expect(stored()).toEqual([]);
}, 30_000);

it('Stop while the copy into Media waits for the write lock, with an import going, keeps the file (when in doubt)', async () => {
  const { hooks } = await setUp();
  const other = openDatabase(join(fixture.dir, 'library.sqlite'));
  cleanup.push(() => {
    if (other.inTransaction) other.exec('ROLLBACK');
    other.close();
  });
  hooks.encoding = () => {
    if (!other.inTransaction) other.exec('BEGIN IMMEDIATE');
  };
  const queued = await started(ask(['source', 'second']));
  await vi.waitFor(
    () => {
      expect(renamed()).toHaveLength(1);
      expect(stored()).toHaveLength(1);
    },
    { timeout: 20_000 },
  );
  // An import has just seen that file and will write its own row for it.
  hooks.importing = true;
  expect(combines.stop(queued.id)).toBe(true);
  await ended(queued.id, 'stopped');
  other.exec('ROLLBACK');
  await removalsDone(hooks, 1);
  expect(stored()).toHaveLength(1);
  expect(rows()).toBe(3);
}, 30_000);

it('Stop on air after the copy into Media removes nothing on air; the next start removes it', async () => {
  const { hooks, deps } = await setUp();
  const copied: string[] = [];
  hooks.imported = (id) => {
    copied.push(id);
    fixture.activity.stream = true;
  };
  const queued = await started(ask(['source', 'second']));
  // Waiting again, after its copy into Media (not its first wait, before anything was made).
  await vi.waitFor(
    () => {
      expect(copied).toHaveLength(1);
      expect(combines.list().find((j) => j.id === queued.id)?.state).toBe('waiting');
    },
    { timeout: 20_000 },
  );
  expect(combines.stop(queued.id)).toBe(true);
  await removalsDone(hooks, 1);
  // Still on air: the copy stays.
  expect(rows()).toBe(4);
  expect(stored()).toHaveLength(1);
  combines.close();
  fixture.activity.stream = false;
  combines = new CombineVideos(deps);
  await vi.waitFor(() => {
    expect(rows()).toBe(3);
    expect(stored()).toEqual([]);
  });
}, 30_000);

it("Stop just after the copy into Media keeps a copy a deck's preparation took up, though its editor has not saved it", async () => {
  const { hooks } = await setUp();
  const queued = { id: '' };
  const taken: { id: string | null; path: string } = { id: null, path: '' };
  hooks.imported = (id) => {
    const row = fixture.db.prepare('SELECT path, sha256, bytes FROM media WHERE id = ?').get(id) as {
      path: string;
      sha256: string;
      bytes: number;
    };
    // The deck's preparation takes the same bytes up and ends; nothing names the row until its editor saves.
    taken.id = new MediaStore(fixture.db, { dir: fixture.dir }).addStaged(
      {
        kind: 'video',
        name: 'Placeholder object.mp4',
        rel: row.path,
        sha256: row.sha256,
        bytes: row.bytes,
        probe: { kind: 'video', playable: true, format: 'H.264 video (MP4)' },
      },
      { kind: 'drashti', path: 'Editable document object' },
    ).mediaId;
    taken.path = row.path;
    expect(combines.stop(queued.id)).toBe(true);
  };
  queued.id = (await started(ask(['source', 'second']))).id;
  await ended(queued.id, 'stopped');
  await removalsDone(hooks, 1);
  expect(taken.id).not.toBeNull();
  expect(fixture.db.prepare('SELECT 1 FROM media WHERE id = ?').get(taken.id)).toBeDefined();
  expect(stored()).toEqual([taken.path]);
}, 30_000);

describe('Combine videos… from the open playlist (combine27, the owner’s O30 “A, after them”)', () => {
  const into: CombineInto = { playlistId: 'placeholder-playlist', itemIds: ['row-1', 'row-3'] };
  /** A combine from the playlist, started: Main takes a request that names its playlist. */
  const fromPlaylist = async (mediaIds: string[]) => {
    const result = await combines.start({ ...ask(mediaIds), into });
    expect(result.ok ? null : result.message, 'Main takes a request that names its playlist').toBeNull();
    if (!result.ok || !result.job) throw new Error('Nothing was queued.');
    return result.job;
  };

  it('the request may name chosen rows or append from Media (0 to100 ids, nothing else)', () => {
    const request = ask(['source', 'second']);
    expect(combineRequestSchema.safeParse({ ...request, into }).success).toBe(true);
    expect(combineRequestSchema.safeParse(request).success).toBe(true);
    expect(combineRequestSchema.safeParse({ ...request, into: { ...into, itemIds: [] } }).success).toBe(true);
    const many = Array.from({ length: COMBINE_INTO_MOST + 1 }, (_, i) => `row-${String(i)}`);
    for (const [what, wrong] of [
      ['more rows than it names', { ...into, itemIds: many }],
      ['a playlist with no id', { ...into, playlistId: '' }],
      ['a row with no id', { ...into, itemIds: [''] }],
      ['anything more', { ...into, at: 0 }],
      ['not a playlist', 'placeholder-playlist'],
    ] as const)
      expect(combineRequestSchema.safeParse({ ...request, into: wrong }).success, what).toBe(false);
    expect(
      combineRequestSchema.safeParse({ ...request, into: { ...into, itemIds: many.slice(1) } }).success,
    ).toBe(true);
  });

  it('puts the new video in its playlist once, after Media lists it and before it is done', async () => {
    const { hooks } = await setUp();
    const job = await settled((await fromPlaylist(['source', 'second'])).id);
    expect(hooks.placed).toEqual([{ into, mediaId: job.mediaId, listed: 1, state: 'preparing' }]);
  }, 30_000);

  it('Media’s own combine, stopped or refused by Media: put in no playlist', async () => {
    const { hooks } = await setUp();
    await settled((await started(ask(['source', 'second']))).id);
    const queued = { id: '' };
    hooks.imported = () => {
      expect(combines.stop(queued.id)).toBe(true);
    };
    queued.id = (await fromPlaylist(['source', 'second'])).id;
    await ended(queued.id, 'stopped');
    hooks.imported = undefined;
    hooks.publish = false;
    await ended((await fromPlaylist(['second', 'source'])).id, 'failed');
    expect(hooks.placed).toEqual([]);
  }, 60_000);

  it('the playlist step failing (the library busy) leaves the combine done, in Media', async () => {
    const { hooks } = await setUp();
    hooks.place = () => Promise.reject(new Error('Placeholder: the library is busy.'));
    const job = await settled((await fromPlaylist(['source', 'second'])).id);
    expect(hooks.placed).toHaveLength(1);
    expect(job).toMatchObject({ state: 'done', message: null });
    expect(fixture.media.about(job.mediaId ?? '')).toMatchObject({ deleted: false });
  }, 30_000);
});

it('ends one that breaks on its way in plain words and in the log, and lets the next one go (alpha.31)', async () => {
  await setUp();
  const warn = vi.spyOn(log, 'warn').mockReturnValue(undefined);
  cleanup.push(() => warn.mockRestore());
  const broke = new Error('Placeholder: it broke');
  vi.spyOn(fixture.conversions, 'saveCopy').mockImplementationOnce(() => {
    throw broke;
  });
  const { id } = await started(ask(['source', 'second']));
  expect(await ended(id, 'failed')).toMatchObject({
    message: 'The videos could not be combined, and nothing was added to Media. Try Combine again.',
    note: null,
  });
  expect(warn).toHaveBeenCalledWith(
    expect.stringMatching(
      /^Combine videos: one could not be made: Error: Placeholder: it broke \(Error at /u,
    ),
  );
  await settled((await started(ask(['source', 'second']))).id);
}, 30_000);

it('a fault as its videos are read ends the reading of the others too (alpha.31)', async () => {
  await setUp();
  const read: number[] = [];
  const { done } = fixture.conversions.saveCopy(
    fixture.source,
    join(fixture.dir, 'broken.mp4'),
    fixture.info,
    {
      ...{ args: () => [], lengthMs: 2000, inspect: () => undefined },
      alsoRead: Array.from({ length: 20 }, () => fixture.source),
      readArgs: (file, at) => {
        read.push(at);
        if (at === 4) throw new Error('Placeholder: it broke');
        return preparationInfoArgs(file);
      },
    },
  );
  expect(await done).toMatchObject({ ok: false });
  await vi.waitFor(() => {
    expect(fixture.active()).toBe(0);
  });
  // Four at once; the others of those that were being read end, and none is begun after them.
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(read.length).toBeLessThanOrEqual(8);
  expect(fixture.active()).toBe(0);
}, 30_000);
