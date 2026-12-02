import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetailsRow } from '../media/media-details';
import type { CopyOptions, FitResult } from './convert-service';
import type { MediaInfo } from './plan';
import type { ProxyComputer } from './proxy-plan';
import { ProxyService, type ProxyDeps } from './proxy-service';

/*
 * review3/video4k's N3 on N34 (alpha.27): the idle scan reads each video's header, and wrote the whole kept list twice
 * per video (on adding it, then on its answer): about N² × 250 B for N videos in a first scan, now on most computers
 * (any with one codec profile in software), not only slow ones. The scan's own writes are now made together, at most
 * once every 30 s while idle, and on close; a copy's own writes stay immediate. Node only, with a fake conversion.
 */

const VIDEOS = 40;
const HD: MediaInfo = {
  container: 'mov,mp4,m4a,3gp,3g2,mj2',
  durationMs: 8000,
  video: { codec: 'h264', pixFmt: 'yuv420p', width: 1920, height: 1080, still: false },
  audio: null,
};
const HD_WORDS =
  "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'placeholder.mp4':\n  Stream #0:0: Video: h264 (High), yuv420p(tv), 1920x1080, 60 fps, 60 tbr\n";
const CODEC_RUN: ProxyComputer = { logicalCores: 4, softwareVideo: false, decodes: { 'vp9-8': false } };
const TWO_CORES: ProxyComputer = { logicalCores: 2, softwareVideo: false };

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0).reverse()) close();
  vi.useRealTimers();
});

/** A library of VIDEOS 1080p videos, none of which wants a copy; every write of the kept list is counted. */
function library(computer: ProxyComputer) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-proxy-saves-'));
  cleanup.push(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const rows = new Map<string, DetailsRow>();
  for (let index = 0; index < VIDEOS; index += 1) {
    const path = `video-${String(index)}.mp4`;
    writeFileSync(join(dir, path), 'placeholder video');
    rows.set(`v${String(index)}`, {
      name: path,
      kind: 'video',
      path,
      sha256: String(index).padStart(64, '0'),
      bytes: 1,
      missing: false,
      deleted: false,
      playable: true,
      format: null,
      durationMs: 8000,
      importedAt: null,
      importedFrom: null,
      convertedTo: null,
      copyOf: null,
      playCount: 0,
      lastPlayedAt: null,
    });
  }
  let reads = 0;
  const conversions = {
    saveCopy(_source: string, _dest: string, _info: MediaInfo, copy: CopyOptions) {
      reads += 1;
      const done = (async (): Promise<FitResult> => {
        await Promise.resolve();
        const verdict = copy.inspect?.(HD, { words: HD_WORDS, more: [] });
        return verdict === false
          ? { ok: true, copy: null }
          : { ok: false, message: 'Placeholder: not expected.' };
      })();
      return { id: `job-${String(reads)}`, done };
    },
    cancelFile: () => true,
  };
  const saves: unknown[] = [];
  const deps: ProxyDeps = {
    mediaDir: dir,
    row: (id) => rows.get(id) ?? null,
    sourceIds: () => [...rows.keys()],
    computer: () => computer,
    idle: () => true,
    conversions: conversions as unknown as ProxyDeps['conversions'],
    kept: {
      load: () => null,
      save: (value: unknown) => {
        saves.push(JSON.parse(JSON.stringify(value)));
      },
    },
    register: () => Promise.reject(new Error('Placeholder: no copy is made here.')),
  };
  const service = new ProxyService(deps);
  let open = true;
  const close = () => {
    if (open) service.close();
    open = false;
  };
  cleanup.push(close);
  return { service, saves, reads: () => reads, close };
}
const lastSaved = (saves: unknown[]) =>
  (saves[saves.length - 1] ?? []) as { mediaId: string; readyId: string }[];

describe('the idle scan writes the kept list together, not once or twice per video', () => {
  for (const [name, computer] of [
    ['a computer with a codec in software', CODEC_RUN],
    ['a two-core computer', TWO_CORES],
  ] as const)
    it(`on ${name}: ${String(VIDEOS)} videos read in ${String(VIDEOS)} s, the list written at most twice`, async () => {
      vi.useFakeTimers();
      const lib = library(computer);
      lib.service.resume();
      for (let second = 0; second < VIDEOS + 2; second += 1) await vi.advanceTimersByTimeAsync(1000);
      expect(lib.reads()).toBe(VIDEOS);
      // Before: two writes per video (80). Now: the first at the scan's first step, then once each 30 s.
      expect(lib.saves.length).toBeGreaterThan(0);
      expect(lib.saves.length).toBeLessThanOrEqual(2);
      // Within 30 s more of idle, everything read is written, with no close.
      await vi.advanceTimersByTimeAsync(30_000);
      expect(lastSaved(lib.saves)).toHaveLength(VIDEOS);
      expect(lastSaved(lib.saves).every((entry) => entry.readyId === entry.mediaId)).toBe(true);
      expect(lib.saves.length).toBeLessThanOrEqual(3);
    });
  it('loses nothing read when Drashti closes before the next write', async () => {
    vi.useFakeTimers();
    const lib = library(CODEC_RUN);
    lib.service.resume();
    for (let second = 0; second < 10; second += 1) await vi.advanceTimersByTimeAsync(1000);
    const read = lib.reads();
    expect(read).toBeGreaterThan(5);
    lib.close();
    expect(lastSaved(lib.saves)).toHaveLength(read);
  });
});
