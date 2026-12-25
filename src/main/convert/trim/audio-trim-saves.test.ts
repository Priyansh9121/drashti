import { mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CopyOptions, FitResult } from '../plan/convert-service';
import type { MediaInfo } from '../plan/plan';
import { TrimSaves } from './trim-saves';

let directory: string;
beforeEach(async () => {
  directory = await realpath(await mkdtemp(join(tmpdir(), 'drashti-audio-save-')));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

async function fixture() {
  const source = join(directory, 'original.wav');
  await writeFile(source, 'Placeholder owned original audio');
  let present = true,
    destination: string | null = join(directory, 'Placeholder part.m4a');
  const info: MediaInfo = { durationMs: 5000, video: null, audio: { codec: 'pcm_s16le' }, container: 'wav' };
  const jobs: { copy: CopyOptions; destination: string; finish: (result: FitResult) => void }[] = [];
  const video = vi.fn(() => null),
    pickDest = vi.fn(() => Promise.resolve(destination));
  const saveCopy = vi.fn((_source: string, output: string, _info: MediaInfo, copy: CopyOptions) => {
    let finish: (result: FitResult) => void = () => undefined;
    const done = new Promise<FitResult>((resolve) => {
      finish = resolve;
    });
    jobs.push({ copy, destination: output, finish });
    return { id: `save-${String(jobs.length)}`, done };
  });
  const importFile = vi.fn(() => Promise.resolve(true)),
    cancelFile = vi.fn(() => true);
  const deps = {
    video,
    media: () =>
      Promise.resolve(
        present ? { kind: 'audio' as const, path: source, name: 'Placeholder tone.WAV' } : null,
      ),
    audioCurrent: () => present,
    ffmpegPath: () => '/not-launched-ffmpeg',
    readInfo: () => Promise.resolve(info),
    pickDest,
    saveCopy,
    importFile,
    cancelFile,
    changed: vi.fn(),
    log: vi.fn(),
  };
  const saves = new TrimSaves(deps);
  const request = {
    mediaId: 'source',
    kind: 'audio' as const,
    startMs: 311,
    endMs: 1447,
    addToLibrary: false,
  };
  return {
    source,
    saves,
    deps,
    jobs,
    request,
    pickDest,
    video,
    saveCopy,
    importFile,
    cancelFile,
    remove: () => {
      present = false;
    },
    choose: (value: string | null) => {
      destination = value;
    },
  };
}

describe('Save as M4A uses real audio ownership', () => {
  it('saves a decoded audio-only copy with existing idle, priority, space and cancellation controls', async () => {
    const x = await fixture();
    expect(await x.saves.save(x.request)).toMatchObject({ ok: true, job: { state: 'waiting' } });
    expect(x.video).not.toHaveBeenCalled();
    expect(x.pickDest).toHaveBeenCalledWith('Placeholder tone (0m 01s).m4a', 'audio');
    const job = x.jobs[0];
    if (!job) throw new Error('No saved audio job');
    expect(job.copy).toMatchObject({
      mediaKind: 'audio',
      temporaryExtension: 'm4a',
      lengthMs: 1136,
      waitForPlaying: true,
      strictPriority: true,
    });
    const args = job.copy.args(join(directory, '.part.m4a'));
    expect(args).toEqual(
      expect.arrayContaining(['-ss', '0.311', '-t', '1.136', '-map', '0:a:0', '-vn', 'aac', '192k']),
    );
    expect(args).not.toContain('0:v:0');
    expect(args).not.toContain('copy');
    expect(x.saves.stop('save-1')).toBe(true);
    expect(x.cancelFile).toHaveBeenCalledExactlyOnceWith('save-1');
    job.finish({ ok: false, stopped: true, message: 'Stopped.' });
    await vi.waitFor(() => expect(x.saves.list()[0]?.state).toBe('stopped'));
    expect(x.importFile).not.toHaveBeenCalled();
  });

  it('never overwrites an existing saved file and imports only a successful requested copy', async () => {
    const x = await fixture();
    await writeFile(join(directory, 'Placeholder part.m4a'), 'Placeholder previous saved audio');
    await x.saves.save({ ...x.request, addToLibrary: true });
    const job = x.jobs[0];
    if (!job) throw new Error('No saved audio job');
    expect(job.destination).toBe(join(directory, 'Placeholder part (2).m4a'));
    await job.copy.preparePublish?.(join(directory, '.part.m4a'), new AbortController().signal);
    expect(() => job.copy.beforePublish?.(join(directory, '.part.m4a'), job.destination)).not.toThrow();
    job.finish({ ok: true, copy: job.destination });
    await vi.waitFor(() =>
      expect(x.saves.list()[0]).toMatchObject({ state: 'done', path: job.destination, added: true }),
    );
    expect(x.importFile).toHaveBeenCalledExactlyOnceWith(job.destination);
  });

  it('refuses a source changed during the chooser, without queueing or importing', async () => {
    const x = await fixture();
    x.pickDest.mockImplementationOnce(async () => {
      const replacement = join(directory, 'replacement.wav');
      await writeFile(replacement, 'Placeholder replacement audio');
      await rename(replacement, x.source);
      return join(directory, 'chosen.m4a');
    });
    expect((await x.saves.save(x.request)).ok).toBe(false);
    expect(x.saveCopy).not.toHaveBeenCalled();
    expect(x.importFile).not.toHaveBeenCalled();
  });

  it('refuses source replacement, stopped preparation and authoritative removal before publication', async () => {
    const x = await fixture();
    await x.saves.save(x.request);
    const copy = x.jobs[0]?.copy;
    if (!copy) throw new Error('No saved audio job');
    const aborted = new AbortController();
    aborted.abort();
    await expect(copy.preparePublish?.('', aborted.signal)).rejects.toThrow();
    const replacement = join(directory, 'replacement.wav');
    await writeFile(replacement, 'Placeholder replacement audio');
    await rename(replacement, x.source);
    await expect(copy.preparePublish?.('', new AbortController().signal)).rejects.toThrow();
    expect(() => copy.beforePublish?.('', '')).toThrow();

    const y = await fixture();
    await y.saves.save(y.request);
    const removed = y.jobs[0]?.copy;
    if (!removed) throw new Error('No saved audio job');
    y.remove();
    await expect(removed.preparePublish?.('', new AbortController().signal)).rejects.toThrow();
    expect(() => removed.beforePublish?.('', '')).toThrow();
    expect(y.importFile).not.toHaveBeenCalled();
  });

  it('rejects mismatched kind and out-of-source bounds, and cancels a closed chooser without a job', async () => {
    const x = await fixture();
    expect((await x.saves.save({ ...x.request, kind: 'video' })).ok).toBe(false);
    expect((await x.saves.save({ ...x.request, endMs: 5100 })).ok).toBe(false);
    expect(x.saveCopy).not.toHaveBeenCalled();
    x.choose(null);
    expect(await x.saves.save(x.request)).toEqual({ ok: true, job: null });
    expect(x.saves.list()).toEqual([]);
  });
});
