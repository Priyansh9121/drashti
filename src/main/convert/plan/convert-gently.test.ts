import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type Db, openDatabase } from '../../db/base/database';
import { type ConvertDeps, ConvertService, type CopyOptions } from './convert-service';
import { convertArgs, type ConvertTarget, type MediaInfo } from './plan';

/*
 * The library's own conversions (an import's "Converting…") on an older computer (alpha.33): on one core while somebody
 * is there or the processor is held back, as every other file Drashti makes by itself; never stopped for being slow; and
 * never what holds up all the others when one breaks.
 */
vi.mock(import('node:child_process'), async (importOriginal) => ({
  ...(await importOriginal()),
  spawn: vi.fn(),
}));

const INFO: MediaInfo = {
  durationMs: 1000,
  video: { codec: 'hevc', pixFmt: 'yuv420p10le', width: 3840, height: 2160, still: false },
  audio: { codec: 'aac' },
};
vi.mock('./read-info', () => ({ PROBE_MS: 30_000, readInfo: () => Promise.resolve(INFO) }));

const MANY = String(Math.min(8, availableParallelism()));
interface Going {
  args: string[];
  kill: ReturnType<typeof vi.fn>;
  /** FFmpeg's progress: so many ms are written. */
  told(ms: number): void;
  close(code: number | null): void;
}
let dir = '';
let db: Db;
let service: ConvertService | null = null;
let going: Going[] = [];

beforeEach(() => {
  going = [];
  dir = mkdtempSync(join(tmpdir(), 'drashti-convert-gently-'));
  db = openDatabase(join(dir, 'library.sqlite'));
  for (const id of ['a', 'b']) {
    writeFileSync(join(dir, `${id}.mov`), 'Placeholder source bytes');
    db.prepare(
      "INSERT INTO media (id, kind, name, path, playable) VALUES (?, 'video', 'Placeholder clip.mov', ?, 0)",
    ).run(id, `${id}.mov`);
  }
  vi.mocked(spawn).mockImplementation((_file, args) => {
    const child = Object.assign(new EventEmitter(), {
      ...{ stdout: new EventEmitter(), stderr: new EventEmitter(), exitCode: null, signalCode: null },
      kill: vi.fn(() => true),
    });
    const list = [...(args as string[])];
    writeFileSync(list.at(-1) ?? '', `Placeholder bytes ${String(going.length)}`);
    going.push({
      args: list,
      kill: child.kill,
      told: (ms) =>
        child.stderr.emit('data', Buffer.from(`out_time_us=${String(ms * 1000)}\nprogress=continue\n`)),
      close: (code) => {
        Object.assign(child, code === null ? { signalCode: 'SIGTERM' } : { exitCode: code });
        child.emit('exit', code);
        child.emit('close', code);
      },
    });
    return child as unknown as ReturnType<typeof spawn>;
  });
});
afterEach(() => {
  service?.close();
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const start = (more: Partial<ConvertDeps> = {}) =>
  (service = new ConvertService({
    ...{ db, mediaDir: dir, ffmpegPath: () => 'placeholder-ffmpeg', busy: () => null, showBusy: () => false },
    ...{ freeBytes: () => 100 * 1024 ** 3, changed: () => undefined, libraryChanged: () => undefined },
    ...{ log: () => undefined, limits: { afterImportMs: 0 } },
    ...more,
  }));
const imported = (mediaId: string) => ({
  items: [
    {
      issues: [
        {
          ...{ severity: 'info' as const, code: 'converting-media', message: 'Placeholder.' },
          fix: { kind: 'convert-media' as const, mediaId, advice: 'Placeholder advice.' },
        },
      ],
    },
  ],
});
const begun = async (count: number): Promise<Going> => {
  await vi.waitFor(() => expect(going).toHaveLength(count), { timeout: 3000 });
  const last = going[count - 1];
  if (!last) throw new Error('FFmpeg did not start.');
  return last;
};
/** The threads its reading, its filters and its encoding have. */
const threads = ({ args }: Going) =>
  args.flatMap((arg, at) => (/^-(?:filter_)?threads$/u.test(arg) ? [args[at + 1]] : []));

it('converts an imported video on one core while somebody is there, and begins it again so as they come back', async () => {
  let gently = false;
  const converting = start({ gently: () => gently });
  converting.convertImported(imported('a'));
  const alone = await begun(1);
  expect(threads(alone)).toEqual([MANY, MANY, MANY]);
  // Somebody comes back: what ran on every core stops at once, and begins again on one, once.
  gently = true;
  converting.activityChanged();
  expect(alone.kill).toHaveBeenCalledOnce();
  alone.close(null);
  const beside = await begun(2);
  expect(threads(beside)).toEqual(['1', '1', '1']);
  // They go, and come back again: it goes on as it is.
  for (gently of [false, true]) converting.activityChanged();
  expect(beside.kill).not.toHaveBeenCalled();
  beside.close(0);
  await vi.waitFor(() => expect(converting.list()[0]?.state).toBe('done'));
  // One somebody asked for (Convert) goes as fast as it can.
  converting.convert(['b']);
  const asked = await begun(3);
  expect(threads(asked)).toEqual([MANY, MANY, MANY]);
  converting.activityChanged();
  expect(asked.kill).not.toHaveBeenCalled();
  asked.close(0);
  await vi.waitFor(() => expect(converting.list()[1]?.state).toBe('done'));
}, 15_000);

it.each(['mp4', 'webm-alpha', 'm4a', 'jpeg', 'png'] as ConvertTarget[])(
  'writes its command for %s for one thread, which a file made with nothing up has more of',
  (target) => {
    const args = convertArgs(target, '/in', '/out', INFO);
    expect(args.slice(args.indexOf('-threads'), args.indexOf('-i'))).toContain('1');
    expect(args.slice(args.indexOf('-i'))).toContain('-threads');
    expect(args.at(-1)).toBe('/out');
  },
);

it('a slow computer’s conversion goes on past its time while it gets on, and one that stands still is stopped', async () => {
  const converting = start({ limits: { workMs: () => 300 } });
  converting.convert(['a', 'b']);
  const slow = await begun(1);
  for (let ms = 50; ms <= 1000; ms += 50) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    slow.told(ms);
  }
  expect(slow.kill).not.toHaveBeenCalled();
  slow.close(0);
  await vi.waitFor(() => expect(converting.list()[0]?.state).toBe('done'));
  // The next writes a little, then nothing more.
  const stuck = await begun(2);
  stuck.told(100);
  await vi.waitFor(() => expect(stuck.kill).toHaveBeenCalledWith('SIGKILL'), { timeout: 3000 });
  stuck.close(null);
  await vi.waitFor(() => expect(converting.list()[1]).toMatchObject({ state: 'failed', retryable: true }));
  expect(converting.list()[1]?.message).toMatch(/^Stopped: converting it took longer than /u);
}, 15_000);

it('one that cannot even be begun fails in plain words, and the next goes on', async () => {
  // Windows refuses a program a scanner holds or has emptied as it is started, at once (spawn UNKNOWN).
  const works = vi.mocked(spawn).getMockImplementation();
  vi.mocked(spawn).mockImplementationOnce(() => {
    throw Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' });
  });
  if (works) vi.mocked(spawn).mockImplementation(works);
  const lost = vi.fn();
  process.on('unhandledRejection', lost);
  try {
    const converting = start();
    converting.convert(['a', 'b']);
    (await begun(1)).close(0);
    await vi.waitFor(() => expect(converting.list()[1]?.state).toBe('done'));
    expect(converting.list()[0]).toMatchObject({ state: 'failed', retryable: true });
    expect(converting.list()[0]?.message).toContain('convert');
    expect(lost).not.toHaveBeenCalled();
  } finally {
    process.off('unhandledRejection', lost);
  }
}, 15_000);

it('a drive pulled out while a part is saved to it ends that save alone: nothing breaks in Drashti’s own clock', async () => {
  const out = join(dir, 'Placeholder stick');
  const gone = { now: false };
  const freeBytes = vi.fn((at: string) => {
    // As the system says it of a folder that is no longer there (statfsSync).
    if (gone.now && at === out) throw Object.assign(new Error('ENOENT: statfs'), { code: 'ENOENT' });
    return 100 * 1024 ** 3;
  });
  const broke = vi.fn();
  process.on('uncaughtException', broke);
  try {
    const converting = start({ freeBytes });
    const saved = converting.saveCopy(join(dir, 'a.mov'), join(out, 'Placeholder part.mp4'), INFO, {
      args: (tmp) => ['-i', join(dir, 'a.mov'), tmp],
      lengthMs: 1000,
    });
    const saving = await begun(1);
    gone.now = true;
    freeBytes.mockClear();
    await vi.waitFor(() => expect(freeBytes.mock.calls.length).toBeGreaterThanOrEqual(2), { timeout: 5000 });
    expect(broke).not.toHaveBeenCalled();
    saving.close(1);
    await expect(saved.done).resolves.toMatchObject({ ok: false });
    expect(existsSync(join(out, 'Placeholder part.mp4'))).toBe(false);
  } finally {
    process.off('uncaughtException', broke);
  }
}, 15_000);

it.each(['a conversion', 'a lighter copy'])(
  'a save somebody asked for never waits for %s Drashti makes by itself, which begins again after it',
  async (what) => {
    const converting = start({ gently: () => true, saveBusy: () => null });
    const copy = (name: string, more: Partial<CopyOptions>) =>
      converting.saveCopy(join(dir, 'a.mov'), join(dir, name), INFO, {
        args: (tmp) => ['-i', join(dir, 'a.mov'), tmp],
        lengthMs: 1000,
        ...more,
      });
    const lighter =
      what === 'a lighter copy'
        ? copy('Placeholder lighter.mp4', { waitForShow: true, background: true })
        : null;
    if (!lighter) converting.convertImported(imported('a'));
    const long = await begun(1);
    // An editor's waveform, say, waits its turn as before.
    const other = copy('Placeholder other.mp4', { waitForShow: true });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(long.kill).not.toHaveBeenCalled();
    const trim = copy('Placeholder trim.mp4', { waitForPlaying: true });
    await vi.waitFor(() => expect(long.kill).toHaveBeenCalledOnce(), { timeout: 3000 });
    long.close(null);
    (await begun(2)).close(0);
    (await begun(3)).close(0);
    for (const { done } of [other, trim]) await expect(done).resolves.toMatchObject({ ok: true });
    (await begun(4)).close(0);
    if (lighter) await expect(lighter.done).resolves.toMatchObject({ ok: true });
    else await vi.waitFor(() => expect(converting.list()[0]?.state).toBe('done'));
  },
  15_000,
);

it.each(['a conversion', 'a lighter copy'])(
  'a save asked for in the last seconds of %s, as its finished file is checked, throws none of its hours away',
  async (what) => {
    const converting = start({ gently: () => true, saveBusy: () => null });
    const copy = (name: string, more: Partial<CopyOptions>) =>
      converting.saveCopy(join(dir, 'a.mov'), join(dir, name), INFO, {
        args: (tmp) => ['-i', join(dir, 'a.mov'), tmp],
        lengthMs: 1000,
        ...more,
      });
    let checked = (): void => undefined;
    const checking = new Promise<void>((resolve) => (checked = resolve));
    const lighter =
      what === 'a lighter copy'
        ? copy('Placeholder lighter.mp4', {
            ...{ waitForShow: true, background: true, preparePublish: () => checking },
          })
        : null;
    if (!lighter) converting.convertImported(imported('a'));
    (await begun(1)).close(0);
    // Its FFmpeg has ended; the file is read once more.
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    const trim = copy('Placeholder trim.mp4', { waitForPlaying: true });
    checked();
    (await begun(2)).close(0);
    await expect(trim.done).resolves.toMatchObject({ ok: true });
    if (lighter) await expect(lighter.done).resolves.toMatchObject({ ok: true });
    else expect(converting.list()[0]?.state).toBe('done');
    expect(going).toHaveLength(2);
  },
  15_000,
);
