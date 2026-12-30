import type * as Files from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { StreamPipeline } from './pipeline';

/*
 * The room left on a recording's drive is looked at every second. A network folder gone away, or a disk that has to
 * spin up, answers after many seconds, and the worker that asked and waited gave the encoder nothing meanwhile: the
 * stream itself stood still for the recording's drive.
 */

const GB = 1024 ** 3;
const drive = vi.hoisted(() => ({ free: 9, waitedFor: 0 }));
vi.mock('node:fs', async (original) => {
  const own = await original<typeof Files>();
  const statfsSync = () => {
    drive.waitedFor++;
    return { bavail: drive.free, bsize: 1024 ** 3 };
  };
  return { ...own, statfsSync, default: { ...own, statfsSync } };
});

let dir = '';
let pipeline: StreamPipeline | null = null;
afterEach(async () => {
  pipeline?.stop();
  await pipeline?.allGone();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

it('the worker never waits for a recording’s drive to say its room, and still stops as it fills', async () => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-slow-drive-'));
  const answers: ((free: number) => void)[] = [];
  const p = new StreamPipeline({
    status: () => undefined,
    log: () => undefined,
    stallWatch: null,
    freeBytesLater: () => new Promise((resolve) => answers.push(resolve)),
  });
  pipeline = p;
  p.record(join(dir, 'Placeholder recording.mkv'), 2 * GB);
  expect(p.status().recording).toMatchObject({ state: 'recording', freeBytes: 9 * GB });
  drive.waitedFor = 0;
  const everySecond = () => {
    (p as unknown as { tick: () => void }).tick();
  };
  for (let second = 0; second < 5; second++) everySecond();
  expect(drive.waitedFor, 'never waited for').toBe(0);
  expect(answers, 'asked once until it answers').toHaveLength(1);
  expect(p.status().recording).toMatchObject({ state: 'recording', freeBytes: 9 * GB });
  answers[0]?.(GB);
  await vi.waitFor(() => expect(p.status().recording.state).toBe('off'));
  expect(p.status().recording.message).toContain('only 1.0 GB is free');
});

it('a drive that never answers does not hide the next one: the recording after it, on another drive, still stops as that fills', async () => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-slow-drive-'));
  const answers: ((free: number) => void)[] = [];
  const p = new StreamPipeline({
    status: () => undefined,
    log: () => undefined,
    stallWatch: null,
    freeBytesLater: () => new Promise((resolve) => answers.push(resolve)),
  });
  pipeline = p;
  const everySecond = () => {
    (p as unknown as { tick: () => void }).tick();
  };
  p.record(join(dir, 'Placeholder on a drive that hangs.mkv'), 2 * GB);
  everySecond();
  p.stopRecording();
  p.record(join(dir, 'Placeholder on another.mkv'), 2 * GB);
  everySecond();
  expect(answers, 'each drive asked').toHaveLength(2);
  // The first drive's word, come at last, says nothing of this one.
  answers[0]?.(GB);
  await Promise.resolve();
  expect(p.status().recording.state).toBe('recording');
  answers[1]?.(GB);
  await vi.waitFor(() => expect(p.status().recording.state).toBe('off'));
  expect(p.status().recording.message).toContain('only 1.0 GB is free');
});
