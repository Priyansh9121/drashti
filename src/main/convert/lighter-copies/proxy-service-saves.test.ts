import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { log } from '../../logs/log';
import type { DetailsRow } from '../../media/playing/media-details';
import type { CopyOptions, FitResult } from '../plan/convert-service';
import type { MediaInfo } from '../plan/plan';
import type { ProxyComputer } from './proxy-plan';
import { ProxyService, type ProxyDeps } from './proxy-service';
import { toldOf } from '../edit/video-copy-fixtures';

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

/**
 * A library of VIDEOS 1080p videos, none of which wants a copy, and the list kept from a run before (`kept`); every
 * write of the kept list and every ask for the video list is counted.
 */
function library(computer: ProxyComputer, kept: unknown = null) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-proxy-saves-'));
  cleanup.push(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  const rows = new Map<string, DetailsRow>();
  /** One more 1080p video in Media, its file on disk. */
  const add = (index: number) => {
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
  };
  for (let index = 0; index < VIDEOS; index += 1) add(index);
  let reads = 0;
  let asks = 0;
  let idle = true;
  const conversions = {
    saveCopy(_source: string, _dest: string, _info: MediaInfo, copy: CopyOptions) {
      reads += 1;
      const done = (async (): Promise<FitResult> => {
        await Promise.resolve();
        const verdict = copy.inspect?.(HD, toldOf(HD_WORDS));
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
    sourceIds: () => {
      asks += 1;
      return [...rows.keys()];
    },
    computer: () => computer,
    idle: () => idle,
    conversions,
    kept: {
      load: () => kept,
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
  const busy = (now: boolean) => {
    idle = !now;
  };
  return { service, conversions, saves, reads: () => reads, asks: () => asks, add, busy, close };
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
    const written = lib.saves.length;
    lib.close();
    expect(lastSaved(lib.saves)).toHaveLength(read);
    // streamdiag's NIT 3: with their answers, in exactly one write; a second close writes nothing.
    expect(lastSaved(lib.saves).every((entry) => entry.readyId === entry.mediaId)).toBe(true);
    expect(lib.saves).toHaveLength(written + 1);
    lib.service.close();
    expect(lib.saves).toHaveLength(written + 1);
  });
});

it('one whose copy cannot even be asked for fails in plain words and in the log, and the next is read (alpha.31)', async () => {
  vi.useFakeTimers();
  const lib = library(TWO_CORES);
  const warn = vi.spyOn(log, 'warn').mockReturnValue(undefined);
  cleanup.push(() => warn.mockRestore());
  const broke = new Error('Placeholder: it broke');
  vi.spyOn(lib.conversions, 'saveCopy').mockImplementationOnce(() => {
    throw broke;
  });
  lib.service.resume();
  await vi.advanceTimersByTimeAsync(5000);
  expect(lib.service.get('v0')).toMatchObject({
    proxy: {
      state: 'failed',
      message: 'Drashti could not keep this lighter copy. Check its file and free space, then Retry.',
    },
  });
  expect(warn).toHaveBeenCalledWith(
    expect.stringMatching(/^A lighter copy could not be kept: Error: Placeholder: it broke \(Error at /u),
  );
  expect(lib.reads()).toBeGreaterThan(1);
});

describe('once every video is read, the idle scan rests (review3/video4k N3 on N34)', () => {
  /** The 40 videos read, one a second, and one pass more that finds nothing new. */
  const scanned = async () => {
    vi.useFakeTimers();
    const lib = library(CODEC_RUN);
    lib.service.resume();
    for (let second = 0; second < VIDEOS + 2; second += 1) await vi.advanceTimersByTimeAsync(1000);
    expect(lib.reads()).toBe(VIDEOS);
    return lib;
  };
  it('asks for the video list at most once a minute while idle, not every second', async () => {
    const lib = await scanned();
    const asked = lib.asks();
    // Before: the 10,000-row SELECT once a second, 120 more in these two minutes.
    await vi.advanceTimersByTimeAsync(120_000);
    expect(lib.asks() - asked).toBeGreaterThan(0);
    expect(lib.asks() - asked).toBeLessThanOrEqual(2);
    expect(lib.reads()).toBe(VIDEOS);
  });
  it('reads a video added after the scan within a minute, unasked', async () => {
    const lib = await scanned();
    lib.add(VIDEOS);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lib.reads()).toBe(VIDEOS + 1);
  });
});

describe('the scan’s writes are timed on the monotonic clock (streamdiag NIT 2 on proxysaves)', () => {
  it('a wall clock set back an hour holds no write: within 30 s more of idle, everything read is written', async () => {
    vi.useFakeTimers();
    const lib = library(CODEC_RUN);
    lib.service.resume();
    await vi.advanceTimersByTimeAsync(2000);
    // The first write comes at the scan's second step, as before.
    expect(lib.saves).toHaveLength(1);
    for (let second = 2; second < VIDEOS + 2; second += 1) await vi.advanceTimersByTimeAsync(1000);
    expect(lib.reads()).toBe(VIDEOS);
    vi.setSystemTime(Date.now() - 3_600_000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(lastSaved(lib.saves)).toHaveLength(VIDEOS);
    expect(lastSaved(lib.saves).every((entry) => entry.readyId === entry.mediaId)).toBe(true);
  });
});

describe('what the scan read is written once the computer is busy (streamdiag NIT 1 on proxysaves)', () => {
  it('10 s of scan, then a show: the first busy step writes everything read, and nothing more is read', async () => {
    vi.useFakeTimers();
    const lib = library(CODEC_RUN);
    lib.service.resume();
    for (let second = 0; second < 10; second += 1) await vi.advanceTimersByTimeAsync(1000);
    const read = lib.reads();
    expect(read).toBeGreaterThan(5);
    // Before: held until the show ended (the next idle step), a copy's own write, or close.
    lib.busy(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(lib.reads()).toBe(read);
    expect(lastSaved(lib.saves)).toHaveLength(read);
    expect(lastSaved(lib.saves).every((entry) => entry.readyId === entry.mediaId)).toBe(true);
    const written = lib.saves.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lib.saves).toHaveLength(written);
  });
});

describe('a rule change re-checks videos with the list written together (streamdiag NIT 4 on proxysaves)', () => {
  it(`${String(VIDEOS)} videos left without a copy, now wanted by this run's rule: re-checked, the list written at most twice`, async () => {
    vi.useFakeTimers();
    // Kept by a run whose rule left them not needed; this run decodes their profile (vp9-8) in software.
    const kept = Array.from({ length: VIDEOS }, (_, index) => ({
      mediaId: `v${String(index)}`,
      sha: String(index).padStart(64, '0'),
      required: false,
      readyId: `v${String(index)}`,
      copySha: null,
      width: 1920,
      height: 1080,
      stopped: false,
      oversized: true,
      gate: 'vp9-8',
    }));
    const lib = library(CODEC_RUN, kept);
    lib.service.resume();
    for (let second = 0; second < VIDEOS + 2; second += 1) await vi.advanceTimersByTimeAsync(1000);
    expect(lib.reads()).toBe(VIDEOS);
    // Before: again() wrote the whole list once per video re-checked (40), besides the answers' own writes.
    expect(lib.saves.length).toBeGreaterThan(0);
    expect(lib.saves.length).toBeLessThanOrEqual(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(lastSaved(lib.saves)).toHaveLength(VIDEOS);
    expect(lastSaved(lib.saves).every((entry) => entry.readyId === entry.mediaId)).toBe(true);
  });
});

/*
 * The lead's scannow (alpha.27, plays-anything:138): a video that lands mid-session (an import finished, a conversion's
 * copy published) waited for the idle scan's minute (SCAN_AGAIN_MS), and on a slow computer it went up as it was until
 * then, then met "preparing". Now Main tells the service (noticed()), and the scan reads the list at once, with the
 * minute's scan kept as the backstop.
 */
describe('a video that lands mid-session is read at once, not at the next minute (scannow)', () => {
  /** The 40 videos read, one a second, and one pass more that finds nothing new: the scan rests for a minute. */
  const scanned = async () => {
    vi.useFakeTimers();
    const lib = library(CODEC_RUN);
    lib.service.resume();
    for (let second = 0; second < VIDEOS + 2; second += 1) await vi.advanceTimersByTimeAsync(1000);
    expect(lib.reads()).toBe(VIDEOS);
    return lib;
  };
  it('read within 2 s of noticed(), with no wait for the minute', async () => {
    const lib = await scanned();
    lib.add(VIDEOS);
    lib.service.noticed();
    await vi.advanceTimersByTimeAsync(2000);
    // Before: VIDEOS, until the minute's scan.
    expect(lib.reads()).toBe(VIDEOS + 1);
  });
  it('many notices at once read the new video once, and ask for the list at most twice', async () => {
    const lib = await scanned();
    const asked = lib.asks();
    lib.add(VIDEOS);
    for (let notice = 0; notice < 10; notice += 1) lib.service.noticed();
    await vi.advanceTimersByTimeAsync(2000);
    expect(lib.reads()).toBe(VIDEOS + 1);
    expect(lib.asks() - asked).toBeGreaterThan(0);
    expect(lib.asks() - asked).toBeLessThanOrEqual(2);
    // And the scan rests again: nothing more read or asked in the next minute but the minute's own pass.
    const after = lib.asks();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(lib.reads()).toBe(VIDEOS + 1);
    expect(lib.asks() - after).toBeLessThanOrEqual(1);
  });
  it('while the computer is busy (a show up), a notice reads nothing; once idle, the video is read within 2 s', async () => {
    const lib = await scanned();
    lib.busy(true);
    lib.add(VIDEOS);
    lib.service.noticed();
    await vi.advanceTimersByTimeAsync(5000);
    expect(lib.reads()).toBe(VIDEOS);
    lib.busy(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(lib.reads()).toBe(VIDEOS + 1);
  });
  it('before the scan has begun (Drashti’s first seconds), a notice does no work: the first step reads the list', async () => {
    vi.useFakeTimers();
    const lib = library(CODEC_RUN);
    lib.service.noticed();
    await vi.advanceTimersByTimeAsync(5000);
    expect(lib.asks()).toBe(0);
    expect(lib.reads()).toBe(0);
    lib.service.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(lib.reads()).toBe(1);
  });
});
