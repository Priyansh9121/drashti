import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Db, openDatabase } from '../../db/base/database';
import type { DetailsRow } from '../../media/playing/media-details';
import { registerEditedFile } from '../edit/edit-files';
import { VideoAnalysisService } from '../edit/video-analysis';
import { registerProxyFile } from '../edit/video-copy-files';
import { ConvertService } from './convert-service';
import type { MediaInfo } from './plan';

/*
 * Finished work put in its place on a Windows PC, where a virus scanner can hold a new file for a moment: the move is
 * tried again after state-file.ts's waits, never the whole work thrown away for one refusal. A refusal that stays ends
 * as it did. FFmpeg and Windows' answers are stood in for, so it is the same on every system.
 */

const moves = vi.hoisted(() => ({ refused: 0, tried: 0 }));
/** Windows' answer to a move while something holds the file, `moves.refused` times. */
const held = vi.hoisted(() => (to: unknown) => {
  // The list of what is asked for is no finished work.
  if (String(to).endsWith('requests.json')) return;
  moves.tried++;
  if (moves.refused-- > 0) throw Object.assign(new Error('Placeholder: held.'), { code: 'EPERM' });
});
vi.mock(import('node:fs'), async (original) => {
  const actual = await original();
  return {
    ...actual,
    renameSync: (from, to) => {
      held(to);
      actual.renameSync(from, to);
    },
  };
});
vi.mock(import('node:fs/promises'), async (original) => {
  const actual = await original();
  return {
    ...actual,
    rename: async (from, to) => {
      held(to);
      await actual.rename(from, to);
    },
  };
});
vi.mock(import('node:child_process'), async (original) => ({ ...(await original()), spawn: vi.fn() }));
vi.mock('./read-info', () => ({
  PROBE_MS: 30_000,
  readInfo: () => Promise.resolve({ durationMs: 1000, video: null, audio: { codec: 'wmav2' } }),
}));

const MADE = 'Placeholder finished bytes';
const platform = Object.getOwnPropertyDescriptor(process, 'platform') ?? {};
const info: MediaInfo = {
  durationMs: 1000,
  video: { codec: 'h264', pixFmt: 'yuv420p', width: 64, height: 48, still: false },
  audio: null,
};
let dir = '';
let db: Db;
let service: ConvertService;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-kept-through-lock-'));
  mkdirSync(join(dir, 'Media'));
  writeFileSync(join(dir, 'made.mp4'), MADE);
  writeFileSync(join(dir, 'Media', 'sound.wma'), 'Placeholder source');
  db = openDatabase(':memory:');
  db.prepare(
    "INSERT INTO media (id, kind, name, path, playable) VALUES ('m', 'audio', 'Placeholder.wma', 'sound.wma', 0)",
  ).run();
  // An FFmpeg that is done at once.
  vi.mocked(spawn).mockImplementation((_command, args) => {
    writeFileSync(String((args as string[]).at(-1)), MADE);
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: () => true,
    });
    setImmediate(() => child.emit('close', 0));
    return child as unknown as ReturnType<typeof spawn>;
  });
  service = new ConvertService({
    db,
    mediaDir: join(dir, 'Media'),
    ffmpegPath: () => 'placeholder-ffmpeg',
    busy: () => null,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  moves.tried = 0;
});
afterEach(() => {
  Object.defineProperty(process, 'platform', platform);
  service.close();
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const converted = async () => {
  expect(service.convert(['m'])).toMatchObject({ ok: true });
  await vi.waitFor(() => expect(['done', 'failed']).toContain(service.list()[0]?.state), { timeout: 5000 });
  return service.list()[0];
};
const saved = (waitForShow: boolean) =>
  service.saveCopy(join(dir, 'made.mp4'), join(dir, 'Saved.mp4'), info, {
    args: (tmp) => [tmp],
    lengthMs: 1000,
    waitForShow,
  }).done;
const registered = {
  'an edited video': () =>
    registerEditedFile({
      db,
      mediaDir: join(dir, 'Media'),
      file: join(dir, 'made.mp4'),
      name: 'Placeholder edited',
      info,
      signal: new AbortController().signal,
      idle: () => true,
      freeBytes: () => 100 * 1024 ** 3,
      write: (_guard, run) => Promise.resolve(run()),
    }),
  'a lighter playing copy': () =>
    registerProxyFile({
      db,
      mediaDir: join(dir, 'Media'),
      file: join(dir, 'made.mp4'),
      info,
      idle: () => true,
      freeBytes: () => 100 * 1024 ** 3,
      signal: new AbortController().signal,
    }),
};
/** A song's waveform, made by the stand-in, as its time line is given it. */
const analysed = async () => {
  const made = join(dir, 'waveform.json');
  writeFileSync(made, JSON.stringify({ durationMs: 1000, peaks: [[-0.5, 0.5]] }));
  const analysis = new VideoAnalysisService({
    mediaDir: dir,
    row: () =>
      ({
        kind: 'audio',
        path: 'made.mp4',
        sha256: 'a'.repeat(64),
        deleted: false,
        missing: false,
        durationMs: 1000,
      }) as unknown as DetailsRow,
    conversions: {
      saveCopy: () => ({ id: 'job', done: Promise.resolve({ ok: true, copy: made }) }),
      cancelFile: () => true,
    },
  });
  const now = () => {
    const result = analysis.get('song');
    return result.ok ? result.analysis : null;
  };
  await vi.waitFor(() => expect(['ready', 'failed']).toContain(now()?.state), { timeout: 5000 });
  const end = now();
  analysis.close();
  return end;
};
/** Every file in Media: the source, and what was kept. */
const inMedia = () =>
  readdirSync(join(dir, 'Media'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
    .sort();

describe('a new file held for a moment as it is put in its place: the work is kept', () => {
  beforeEach(() => {
    moves.refused = 2;
  });
  afterEach(() => {
    expect(moves.tried, 'refused twice, then taken').toBe(3);
  });

  it('a conversion', async () => {
    expect(await converted()).toMatchObject({ state: 'done', message: null });
    expect(inMedia()).toEqual([MADE, 'Placeholder source']);
  });
  it.each([true, false])('a video saved to a folder (waiting for the show: %s)', async (waitForShow) => {
    expect(await saved(waitForShow)).toEqual({ ok: true, copy: join(dir, 'Saved.mp4') });
    expect(readFileSync(join(dir, 'Saved.mp4'), 'utf8')).toBe(MADE);
  });
  it.each(Object.entries(registered))('%s', async (_what, register) => {
    await register();
    expect(inMedia()).toEqual([MADE, 'Placeholder source']);
  });
  it('a song’s waveform', async () => {
    expect(await analysed()).toMatchObject({ state: 'ready', waveform: { peaks: [[-0.5, 0.5]] } });
  });
});

describe('a file that stays refused ends as it did: the reason said, nothing half-made left', () => {
  beforeEach(() => {
    moves.refused = Number.POSITIVE_INFINITY;
  });
  afterEach(() => {
    expect(inMedia()).toEqual(['Placeholder source']);
    expect(readdirSync(dir).filter((name) => name.startsWith('Saved'))).toEqual([]);
  });

  it('a conversion', async () => {
    const end = await converted();
    expect(end).toMatchObject({ state: 'failed' });
    expect(end?.message).toMatch(/^The converted file could not be kept\. /u);
    expect(end?.retryable).not.toBe(true);
  });
  it.each([true, false])('a video saved to a folder (waiting for the show: %s)', async (waitForShow) => {
    expect(await saved(waitForShow)).toEqual({
      ok: false,
      message: 'Drashti could not save it there: choose another folder.',
    });
  });
  it.each(Object.entries(registered))('%s', async (_what, register) => {
    await expect(register()).rejects.toMatchObject({ code: 'EPERM' });
    expect(db.prepare("SELECT count(*) FROM media WHERE id <> 'm'").pluck().get()).toBe(0);
  });
  it('a song’s waveform', async () => {
    expect(await analysed()).toMatchObject({
      state: 'failed',
      message: 'The video could not be prepared. Check its file, then try again.',
    });
  });
});
