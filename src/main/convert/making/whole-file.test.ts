import type * as ChildProcesses from 'node:child_process';
import { afterEach, expect, it, vi } from 'vitest';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { copyFixture } from '../edit/video-copy-fixtures';
import { manyThreads } from './pieces';
import type { CopyOptions } from '../plan/convert-service';

/*
 * A save made by one FFmpeg (Edit Video, Export clip…, a lighter copy, a video's analysis; the owner, 24 Dec 2026:
 * "basically all other windows should be fast and efficient as well"): on every thread it has use for while nothing is
 * up, on one beside a show, as before.
 */
const asked = vi.hoisted((): string[][] => []);
vi.mock('node:child_process', async (importOriginal) => {
  const real = await importOriginal<typeof ChildProcesses>();
  return {
    ...real,
    spawn: (file: string, args: string[], options: object) => {
      if (args.includes('-progress')) asked.push(args);
      return real.spawn(file, args, options);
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

it('gives the readers of a clip of several parts one thread each still', () => {
  const args = ['-filter_complex_threads', '1', '-threads', '1', '-i', 'a', '-threads', '1', '-i', 'b'];
  expect(manyThreads([...args, '-c:v', 'libx264', '-threads', '1', '-map', '1', 'c'], 6)).toEqual([
    ...args,
    ...['-c:v', 'libx264', '-threads', '6', '-map', '1', 'c'],
  ]);
});
