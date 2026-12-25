import type * as ChildProcesses from 'node:child_process';
import { afterEach, expect, it, vi } from 'vitest';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { copyFixture } from '../edit/video-copy-fixtures';
import { manyThreads, type Piece, type PiecesDone } from './pieces';
import type { CopyOptions } from '../plan/convert-service';

/*
 * A save made by one FFmpeg (Edit Video, Export clip…, a lighter copy, a video's analysis; the owner, 24 Dec 2026:
 * "basically all other windows should be fast and efficient as well"): on every thread it has use for while nothing is
 * up, on one beside a show, as before.
 */
const asked = vi.hoisted((): string[][] => []);
/** What FFmpeg says too, by the end of the name of the file it writes. */
const says = vi.hoisted((): Record<string, string> => ({}));
vi.mock('node:child_process', async (importOriginal) => {
  const real = await importOriginal<typeof ChildProcesses>();
  return {
    ...real,
    spawn: (file: string, args: string[], options: object) => {
      if (args.includes('-progress')) asked.push(args);
      const child = real.spawn(file, args, options);
      const [, words] = Object.entries(says).find(([name]) => args.at(-1)?.endsWith(name)) ?? [];
      if (words) queueMicrotask(() => child.stderr?.emit('data', Buffer.from(words)));
      return child;
    },
  };
});

const MANY = String(Math.min(8, availableParallelism()));
let fixture: Awaited<ReturnType<typeof copyFixture>>;
afterEach(() => {
  fixture.cleanup();
  asked.length = 0;
});

/** The 2 s placeholder encoded anew, no faster than it plays. */
const save = (more: Partial<CopyOptions> = {}) =>
  fixture.conversions.saveCopy(fixture.source, join(fixture.dir, 'saved.mp4'), fixture.info, {
    args: (tmp) => [
      ...['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:2', '-nostdin', '-y'],
      ...['-threads', '1', '-readrate', '1', '-i', fixture.source, '-c:v', 'libx264', '-threads:v', '1', tmp],
    ],
    ...{ lengthMs: 2000, waitForPlaying: true, strictPriority: true },
    validate: (info) => {
      expect(info.durationMs).toBe(2000);
    },
    ...more,
  });
const threads = () => asked.map((args) => ['-threads', '-threads:v'].map((of) => args[args.indexOf(of) + 1]));

it('has every thread with nothing up, and begins again on one as a slide goes up; it is whole either way', async () => {
  fixture = await copyFixture({ saveBusy: () => null });
  const { done } = save();
  await vi.waitFor(() => {
    expect(fixture.active()).toBe(1);
    expect(asked).toHaveLength(1);
  });
  fixture.activity.show = true;
  fixture.conversions.activityChanged();
  expect(await done).toMatchObject({ ok: true });
  expect(threads()).toEqual([
    [MANY, MANY],
    ['1', '1'],
  ]);
  // The slide stays up: the next has one thread from its start, and never two at once.
  expect(await save().done).toMatchObject({ ok: true });
  expect(threads().at(-1)).toEqual(['1', '1']);
  expect(fixture.maxActive()).toBe(1);
});

it('is made once when nothing goes up; stopped, it is not begun again', async () => {
  fixture = await copyFixture({ saveBusy: () => null });
  expect(await save().done).toMatchObject({ ok: true });
  expect(threads()).toEqual([[MANY, MANY]]);
  const second = save();
  await vi.waitFor(() => {
    expect(asked).toHaveLength(2);
  });
  fixture.conversions.cancelFile(second.id);
  expect(await second.done).toMatchObject({ ok: false, stopped: true });
  expect(asked).toHaveLength(2);
});

it('a video the chip cannot read is not called damaged; a complaint after 30 lines of that is still heard', async () => {
  fixture = await copyFixture({ saveBusy: () => null });
  const noChip = [
    '[hevc @ 0x1] Failed setup for format d3d11: hwaccel initialisation returned error.',
    '[AVHWDeviceContext @ 0x2] Cannot load nvcuda.dll',
    '    Last message repeated 1 times',
  ];
  const chipOnly = `${Array.from({ length: 10 }, () => noChip.join('\n')).join('\n')}\n`;
  Object.assign(says, {
    'sound.part': chipOnly,
    'lost.part': `${chipOnly}[h264 @ 0x1] hardware accelerator failed to decode picture\n`,
  });
  const done: PiecesDone = { moments: new Map(), damaged: new Set(), slow: false };
  const pieces = ['sound', 'lost'].map((name, at): Piece => ({
    ...{ name, from: [at], lengthS: 0.2, work: 1, oneThread: true },
    args: (dest) => [
      ...['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:2', '-nostdin', '-y'],
      ...['-f', 'lavfi', '-i', 'color=black:s=64x48:r=25:d=0.2', '-c:v', 'libx264', '-f', 'mp4', dest],
    ],
    whole: () => true,
    instead: () => [],
  }));
  await save({
    pieces: {
      ...{ folder: join(fixture.dir, 'work'), done, list: () => pieces },
      // Nothing is joined here.
      made: () => Promise.reject(new Error('Placeholder: far enough.')),
      ...{ proof: () => ({ off: [] }), again: () => false, failed: () => null },
    },
  }).done;
  expect([...done.moments.keys()].sort()).toEqual(['lost', 'sound']);
  expect([...done.damaged]).toEqual([1]);
});

it('gives the readers of a clip of several parts one thread each still', () => {
  const args = ['-filter_complex_threads', '1', '-threads', '1', '-i', 'a', '-threads', '1', '-i', 'b'];
  expect(manyThreads([...args, '-c:v', 'libx264', '-threads', '1', '-map', '1', 'c'], 6)).toEqual([
    ...args,
    ...['-c:v', 'libx264', '-threads', '6', '-map', '1', 'c'],
  ]);
});
