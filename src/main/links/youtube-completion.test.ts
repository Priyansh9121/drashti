import {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { FromWorker, ToWorker } from './protocol';
import { PROGRESS_MARK } from './youtube';
import type { ToolRun } from './youtube-run';
import { youtubeWorker } from './youtube-worker';

// Real work-directory entries and the existing ToolRun boundary: the download bytes can be complete
// while yt-dlp is still waiting for its FFmpeg child. No external process or network is needed here.
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function setup(captions = false) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-youtube-completion-'));
  roots.push(root);
  const workDir = join(root, '.drashti-youtube-placeholder');
  const file = join(workDir, 'download.mp3');
  const heard: FromWorker[] = [];
  const runs: { close: (code: number | null) => void; stop: () => void; stops: number }[] = [];
  const worker = youtubeWorker(
    (message) => heard.push(message),
    () => 100 * 1024 ** 3,
    (_launch, _args, _cwd, onLine): ToolRun => {
      let close: (code: number | null) => void = () => undefined;
      const done = new Promise<{ code: number | null; errors: string }>((resolve) => {
        close = (code) => {
          resolve({ code, errors: '' });
        };
      });
      const run = {
        close,
        stops: 0,
        stop: () => {
          run.stops++;
        },
      };
      runs.push(run);
      onLine(`${PROGRESS_MARK} 1000 1000 NA`);
      return { pid: null, done, stop: run.stop };
    },
  );
  const request: Extract<ToWorker, { type: 'yt-download' }> = {
    type: 'yt-download',
    link: 'https://www.youtube.com/watch?v=AAAAAAAAAAA',
    workDir,
    cwd: root,
    keepFree: 2 * 1024 ** 3,
    choice: { type: 'mp3', height: null },
    captions: captions ? [{ language: 'en', source: 'en', kind: 'creator' }] : [],
    launch: { command: 'unused', prefix: [], env: {}, deno: 'unused', ffmpeg: 'unused' },
  };
  worker.download(request);
  return { root, workDir, file, worker, heard, runs };
}

const completed = (heard: FromWorker[]) => heard.some((message) => message.type === 'yt-downloaded');
const failed = (heard: FromWorker[]) => heard.some((message) => message.type === 'failed');

describe('MP3 postprocessing and publication', () => {
  it('waits for postprocessor close after the final file and full download progress exist', async () => {
    const t = setup();
    writeFileSync(t.file, 'finished placeholder MP3');
    await Promise.resolve();
    expect(completed(t.heard)).toBe(false);
    t.runs[0]?.close(0);
    await Promise.resolve();
    expect(t.heard.find((message) => message.type === 'yt-downloaded')).toEqual({
      type: 'yt-downloaded',
      file: t.file,
      bytes: 24,
    });
  });

  it.each(['missing', 'empty', 'directory', 'hardlink'] as const)(
    'refuses a %s MP3 result after successful process close',
    async (kind) => {
      const t = setup();
      const original = join(t.root, 'operator.mp3');
      writeFileSync(original, 'operator-owned sound');
      if (kind === 'missing') writeFileSync(join(t.workDir, 'download.m4a'), 'unprocessed audio');
      if (kind === 'empty') writeFileSync(t.file, '');
      if (kind === 'directory') mkdirSync(t.file);
      if (kind === 'hardlink') linkSync(original, t.file);
      t.runs[0]?.close(0);
      await Promise.resolve();
      expect(completed(t.heard)).toBe(false);
      expect(failed(t.heard)).toBe(true);
      expect(readFileSync(original, 'utf8')).toBe('operator-owned sound');
    },
  );

  it('Stop during postprocessing kills the current run and ignores its late success', async () => {
    const t = setup();
    writeFileSync(t.file, 'finished placeholder MP3');
    t.worker.stop();
    expect(t.runs[0]?.stops).toBe(1);
    t.runs[0]?.close(0);
    await Promise.resolve();
    expect(completed(t.heard)).toBe(false);
    expect(failed(t.heard)).toBe(false);
  });

  it('holds a download part without publication, then resumes and publishes once after close', async () => {
    const t = setup();
    // Download-part-only holds can resume; an MP3 from a killed encode has not proved completion.
    writeFileSync(join(t.workDir, 'download.m4a.part'), 'partial download');
    t.worker.hold(true);
    expect(t.runs[0]?.stops).toBe(1);
    t.runs[0]?.close(null);
    await Promise.resolve();
    expect(completed(t.heard)).toBe(false);
    expect(t.runs).toHaveLength(1);
    t.worker.hold(false);
    expect(t.runs).toHaveLength(2);
    writeFileSync(t.file, 'finished placeholder MP3');
    t.runs[1]?.close(0);
    await Promise.resolve();
    expect(t.heard.filter((message) => message.type === 'yt-downloaded')).toHaveLength(1);
  });

  it('refuses an unproven MP3 left by killed extraction instead of resuming into a no-overwrite skip', async () => {
    const t = setup();
    writeFileSync(t.file, 'incomplete encoded sound');
    t.worker.hold(true);
    t.runs[0]?.close(null);
    await Promise.resolve();
    t.worker.hold(false);
    expect(t.runs).toHaveLength(1);
    expect(completed(t.heard)).toBe(false);
    const failure = t.heard.find((message) => message.type === 'failed');
    expect(failure).toMatchObject({ type: 'failed', code: 'processing' });
    expect(failure?.type === 'failed' ? failure.message : '').toMatch(/try again/iu);
    expect(readFileSync(t.file, 'utf8')).toBe('incomplete encoded sound');
  });

  it.each(['edited', 'ctime-only', 'replaced', 'empty', 'directory', 'hardlink'] as const)(
    'refuses a final MP3 %s while caption processing waits, without touching its replacement',
    async (change) => {
      const t = setup(true);
      const original = 'completed original MP3';
      writeFileSync(t.file, original);
      if (change === 'ctime-only') utimesSync(t.file, 10_000, 10_000);
      const before = lstatSync(t.file, { bigint: true });
      t.runs[0]?.close(0);
      await Promise.resolve();
      expect(t.runs).toHaveLength(2);
      expect(completed(t.heard)).toBe(false);
      const outside = join(t.root, 'operator.mp3');
      writeFileSync(outside, 'operator sound');
      if (change === 'edited' || change === 'ctime-only') {
        if (change === 'ctime-only') await new Promise((resolve) => setTimeout(resolve, 5));
        writeFileSync(t.file, 'x'.repeat(original.length));
        utimesSync(t.file, 10_000, change === 'ctime-only' ? 10_000 : 2);
        if (change === 'ctime-only') {
          const after = lstatSync(t.file, { bigint: true });
          expect(after.dev).toBe(before.dev);
          expect(after.ino).toBe(before.ino);
          expect(after.size).toBe(before.size);
          expect(after.mtimeNs).toBe(before.mtimeNs);
          expect(after.ctimeNs).not.toBe(before.ctimeNs);
        }
      } else {
        renameSync(t.file, join(t.workDir, 'accepted-original.mp3'));
        if (change === 'replaced') writeFileSync(t.file, original);
        if (change === 'empty') writeFileSync(t.file, '');
        if (change === 'directory') mkdirSync(t.file);
        if (change === 'hardlink') linkSync(outside, t.file);
      }
      t.runs[1]?.close(0);
      await Promise.resolve();
      expect(completed(t.heard)).toBe(false);
      expect(failed(t.heard)).toBe(true);
      expect(readFileSync(outside, 'utf8')).toBe('operator sound');
      if (change === 'replaced') expect(readFileSync(t.file, 'utf8')).toBe(original);
      if (change === 'edited') expect(readFileSync(t.file, 'utf8')).toBe('x'.repeat(original.length));
    },
  );
});
