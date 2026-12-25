import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, type Db } from '../../db/base/database';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { ConvertService } from '../plan/convert-service';
import { type MediaInfo, parseFfmpegInfo } from '../plan/plan';
import { queueTrimCopy } from './trim-copy';

let directory: string, db: Db;
const services: ConvertService[] = [];
const ffmpeg = testFfmpeg({ linux: true });
beforeEach(() => {
  expect(ffmpegHere(ffmpeg), 'The existing pinned FFmpeg is required.').toBe(true);
  directory = realpathSync.native(mkdtempSync(join(tmpdir(), 'drashti-audio-worker-')));
  db = openDatabase(':memory:');
});
afterEach(() => {
  for (const service of services.splice(0)) service.close();
  db.close();
  rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function fixture(free = 100 * 1024 ** 3) {
  const source = join(directory, 'original.wav');
  const generated = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'sine=f=997:r=48000:d=2',
      '-c:a',
      'pcm_s16le',
      source,
    ],
    { env: ffmpegEnv(), windowsHide: true },
  );
  expect(generated.status, generated.stderr.toString()).toBe(0);
  let busy: string | null = null;
  const started = vi.fn<(pid: number | undefined, part?: string) => void>(),
    ended = vi.fn<(pid: number | undefined) => void>();
  const service = new ConvertService({
    db,
    mediaDir: directory,
    ffmpegPath: () => ffmpeg,
    busy: () => null,
    saveBusy: () => busy,
    freeBytes: () => free,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
    children: { started, ended },
  });
  services.push(service);
  const info: MediaInfo = { durationMs: 2000, video: null, audio: { codec: 'pcm_s16le' }, container: 'wav' };
  const input = {
    kind: 'audio' as const,
    path: source,
    name: 'Placeholder worker.wav',
    info,
    startMs: 311,
    endMs: 1447,
  };
  return {
    source,
    service,
    input,
    started,
    ended,
    hold: (value: string | null) => {
      busy = value;
      service.activityChanged();
    },
  };
}

describe('audio Trim through the actual conversion worker', () => {
  it('waits for playing audio, encodes and validates AAC, then publishes its own M4A while preserving the source', async () => {
    const x = fixture(),
      original = readFileSync(x.source),
      waiting = vi.fn();
    x.hold('Waiting: a sound is playing');
    const queued = queueTrimCopy(x.service, { ...x.input, waiting }, join(directory, 'work'));
    expect(waiting).toHaveBeenCalledWith('Waiting: a sound is playing');
    expect(x.started).not.toHaveBeenCalled();
    expect(readdirSync(directory)).toEqual(['original.wav']);
    x.hold(null);
    const result = await queued.done;
    expect(result.ok).toBe(true);
    if (!result.ok || !result.copy) throw new Error('No completed audio copy');
    expect(basename(result.copy)).toBe('Placeholder worker trimmed.m4a');
    const probe = spawnSync(ffmpeg, ['-hide_banner', '-i', result.copy], {
      env: ffmpegEnv(),
      windowsHide: true,
    });
    const info = parseFfmpegInfo(probe.stderr.toString());
    expect(info.audio?.codec).toBe('aac');
    expect(info.video).toBeNull();
    expect(Math.abs((info.durationMs ?? 0) - 1136)).toBeLessThanOrEqual(10);
    expect(x.started).toHaveBeenCalledTimes(2); // encode, then the actual worker's output validation probe
    for (const call of x.started.mock.calls) expect(String(call[1])).toMatch(/\.[0-9a-f-]+\.m4a$/u);
    expect(x.ended).toHaveBeenCalledTimes(2);
    expect(readdirSync(directory).filter((name) => name.startsWith('.'))).toEqual([]);
    expect(readFileSync(x.source)).toEqual(original);
  });

  it('cancels during actual post-encode preparation, closes its part and publishes nothing', async () => {
    const x = fixture();
    let reached = false;
    const queued = queueTrimCopy(
      {
        saveCopy: (source, destination, info, copy) =>
          x.service.saveCopy(source, destination, info, {
            ...copy,
            preparePublish: (_temporary, signal) =>
              new Promise<void>((_resolve, reject) => {
                reached = true;
                signal.addEventListener(
                  'abort',
                  () => reject(new Error('Stopped at the owned preparation boundary.')),
                  { once: true },
                );
              }),
          }),
      },
      x.input,
      join(directory, 'work'),
    );
    await vi.waitFor(() => expect(reached).toBe(true), { timeout: 15_000 });
    expect(x.service.cancelFile(queued.id)).toBe(true);
    expect(await queued.done).toMatchObject({ ok: false, stopped: true });
    expect(readdirSync(directory)).toEqual(['original.wav']);
    expect(x.ended).toHaveBeenCalledTimes(2);
  });

  it('refuses insufficient estimated AAC output space before launching an encoder', async () => {
    const x = fixture(2 * 1024 ** 3);
    const result = await queueTrimCopy(x.service, x.input, join(directory, 'work')).done;
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.message).toContain('2 GB free');
    expect(x.started).not.toHaveBeenCalled();
    expect(readdirSync(directory)).toEqual(['original.wav']);
  });
});
