import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetailsRow } from '../../media/playing/media-details';
import type { CopyOptions, FitResult } from '../plan/convert-service';
import type { DecodeAnswer } from './decode-hardware';
import type { MediaInfo } from '../plan/plan';
import { judgeComputer, type ProxyComputer } from './proxy-plan';
import { ProxyService, type ProxyDeps } from './proxy-service';
import { toldOf } from '../edit/video-copy-fixtures';

/*
 * N34 (alpha.27, the lead's option 2) in the service: a copy wanted only because this computer decodes the video's
 * codec in software never refuses, delays or blocks a showing (the original plays until the copy is ready); not
 * knowing the codec answer leaves today's rule exactly as it was; and today's rule still refuses where it did.
 * Node only: FFmpeg is stood in for by a fake conversion that reports what the header read would.
 */

const SOURCE_SHA = 'a'.repeat(64);
const COPY_SHA = 'b'.repeat(64);
const VP9_4K = (fps: number): { info: MediaInfo; words: string } => ({
  info: {
    container: 'matroska,webm',
    durationMs: 8000,
    video: { codec: 'vp9', pixFmt: 'yuv420p', width: 3840, height: 2160, still: false },
    audio: null,
  },
  words: `Input #0, matroska,webm, from 'placeholder.webm':\n  Duration: 00:00:08.00, start: 0.000000, bitrate: 20000 kb/s\n  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 3840x2160, SAR 1:1 DAR 16:9, ${String(fps)} fps, ${String(fps)} tbr, 1k tbn (default)\n`,
});
/** A 1080p60 VP9: within the 1080p bound, so no rule wants its copy. */
const VP9_HD = (fps: number): { info: MediaInfo; words: string } => ({
  info: {
    container: 'matroska,webm',
    durationMs: 8000,
    video: { codec: 'vp9', pixFmt: 'yuv420p', width: 1920, height: 1080, still: false },
    audio: null,
  },
  words: `Input #0, matroska,webm, from 'placeholder.webm':\n  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 1920x1080, ${String(fps)} fps, ${String(fps)} tbr, 1k tbn (default)\n`,
});
/** An 8K60 VP9: judged by the 4320p60 answer (the lead's ruling on review3/video4k's N1, S33). */
const VP9_8K: { info: MediaInfo; words: string } = {
  info: {
    container: 'matroska,webm',
    durationMs: 8000,
    video: { codec: 'vp9', pixFmt: 'yuv420p', width: 7680, height: 4320, still: false },
    audio: null,
  },
  words: `Input #0, matroska,webm, from 'placeholder.webm':\n  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv), 7680x4320, SAR 1:1 DAR 16:9, 60 fps, 60 tbr, 1k tbn (default)\n`,
};
const fast = (decodes: DecodeAnswer | null): ProxyComputer => ({
  logicalCores: 4,
  softwareVideo: false,
  decodes,
});
const TWO_CORES: ProxyComputer = { logicalCores: 2, softwareVideo: false, decodes: null };
const VP9_SOFT = fast({ 'vp9-8': false, 'h264-8': true, 'hevc-8': true });

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0).reverse()) close();
});

/** A library of one 4K VP9 and, once made, its copy; the conversion is a fake that holds until told to finish. */
function library(header: { info: MediaInfo; words: string }) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-codec-copy-'));
  cleanup.push(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  writeFileSync(join(dir, 'source.webm'), 'placeholder source');
  const rows = new Map<string, DetailsRow>();
  const row = (path: string, sha256: string): DetailsRow => ({
    name: path,
    kind: 'video',
    path,
    sha256,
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
  rows.set('source', row('source.webm', SOURCE_SHA));
  const addCopy = () => {
    writeFileSync(join(dir, 'copy.mp4'), 'placeholder copy');
    rows.set('copy', row('copy.mp4', COPY_SHA));
  };
  let finish: (() => void) | null = null;
  const queued: string[][] = [];
  let reads = 0;
  const conversions = {
    saveCopy(_source: string, _dest: string, _info: MediaInfo, copy: CopyOptions) {
      reads += 1;
      const done = (async (): Promise<FitResult> => {
        await Promise.resolve();
        const verdict = copy.inspect?.(header.info, toldOf(header.words));
        if (verdict === false) return { ok: true, copy: null };
        if (typeof verdict === 'string') return { ok: false, message: verdict };
        const tmp = join(dir, 'copy-in-progress.mp4');
        queued.push(copy.args(tmp));
        copy.progress?.(0.5);
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        writeFileSync(tmp, 'placeholder copy');
        const made: MediaInfo = {
          ...header.info,
          video: { codec: 'h264', pixFmt: 'yuv420p', width: 1920, height: 1080, still: false },
        };
        const issue = copy.validate?.(made);
        if (typeof issue === 'string' && issue) return { ok: false, message: issue };
        await copy.preparePublish?.(tmp, new AbortController().signal);
        copy.beforePublish?.(tmp, _dest);
        // Held: a folder in its place, a removal every system refuses.
        return { ok: true, copy: held ? dir : tmp };
      })();
      return { id: `job-${String(queued.length)}`, done };
    },
    cancelFile: () => true,
  };
  let kept: unknown = null;
  let saveFails = false;
  let held = false;
  const deps = (computer: () => ProxyComputer): ProxyDeps => ({
    mediaDir: dir,
    row: (id) => rows.get(id) ?? null,
    // Every video row, as the app's (video-copies-ipc.ts): a copy, once registered, is one of them.
    sourceIds: () => [...rows.keys()],
    computer,
    idle: () => true,
    conversions,
    kept: {
      load: () => kept,
      save: (value: unknown) => {
        if (saveFails) throw new Error('Placeholder: the disk is full.');
        kept = JSON.parse(JSON.stringify(value));
      },
    },
    register: () => {
      addCopy();
      return Promise.resolve('copy');
    },
  });
  const open = (computer: () => ProxyComputer) => {
    const service = new ProxyService(deps(computer));
    cleanup.push(() => {
      service.close();
    });
    service.resume();
    return service;
  };
  return {
    open,
    addCopy,
    queued,
    /** Header reads (saveCopy calls), a copy made or not. */
    reads: () => reads,
    finish: () => finish?.(),
    kept: () => kept,
    setKept: (value: unknown) => {
      kept = value;
    },
    failSaves: () => {
      saveFails = true;
    },
    /** Its work file cannot be removed yet (Windows: a scanner reads it). */
    hold: () => {
      held = true;
    },
    dropCopy: () => {
      rmSync(join(dir, 'copy.mp4'), { force: true });
    },
    /** The copy's row in Media now holds other bytes than the copy that was made (mount's NIT 1 on S2). */
    changeCopy: () => {
      rows.set('copy', row('copy.mp4', 'c'.repeat(64)));
    },
    /** The original's row in Media now holds other bytes than the file the copy was made of. */
    changeSource: () => {
      rows.set('source', row('source.webm', 'd'.repeat(64)));
    },
  };
}
/** What the list keeps of each video, by its id. */
const keptOf = (kept: unknown) =>
  new Map(((kept as { mediaId: string }[] | null) ?? []).map((item) => [item.mediaId, item]));
/** Chromium saying every codec profile asked about is power-efficient here. */
const ALL_HARDWARE: DecodeAnswer = {
  'h264-8': true,
  'hevc-8': true,
  'hevc-10': true,
  'vp9-8': true,
  'vp9-10': true,
  'av1-8': true,
  'av1-10': true,
};
/** A two-core PC with a real graphics chip (Chromium decodes video in hardware), as the app judges it. */
const TWO_CORES_REAL_GPU = judgeComputer(
  { gpu_compositing: 'enabled', video_decode: 'enabled' },
  2,
  ALL_HARDWARE,
);
const state = (service: ProxyService) => {
  const got = service.get('source');
  if (!got.ok) throw new Error(got.message);
  return got.proxy;
};

describe('a 4K60 VP9 on a computer that decodes VP9 only in software', () => {
  it('has its copy ready though its work file cannot be removed yet (Windows)', async () => {
    const lib = library(VP9_4K(60));
    lib.hold();
    const service = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'preparing', required: true });
    });
    lib.finish();
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy', message: null });
    });
    // Nor does it turn to failed once the removal has been tried.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(state(service)).toMatchObject({ state: 'ready' });
  });

  it('gets a 1080p copy while idle, and every showing plays the original until it is ready, then the copy', async () => {
    const lib = library(VP9_4K(60));
    const service = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'preparing', required: true });
    });
    // Never refused, never held: the original plays meanwhile.
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    expect(lib.queued).toHaveLength(1);
    expect(lib.queued[0]).toContain('-threads');
    lib.finish();
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({
        state: 'ready',
        readyMediaId: 'copy',
        width: 1920,
        height: 1080,
      });
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    expect(service.sourceOf('copy')).toBe('source');
  });
  it('makes none at 30 fps, nor where Chromium says VP9 is power-efficient', async () => {
    const thirty = library(VP9_4K(30));
    const atThirty = thirty.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(state(atThirty)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    });
    expect(thirty.queued).toEqual([]);
    expect(atThirty.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    const efficient = library(VP9_4K(60));
    const hardware = efficient.open(() => fast({ 'vp9-8': true, 'h264-8': true }));
    expect(state(hardware)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(hardware.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(efficient.queued).toEqual([]);
    expect(efficient.kept()).toBeNull();
  });
});

describe('an 8K60 VP9 on a computer that decodes VP9 in hardware up to 2160p only (the lead’s ruling on N1, S33)', () => {
  it('gets a 1080p copy, judged by the 4320p60 answer, and the list keeps that gate for the next run', async () => {
    const lib = library(VP9_8K);
    const service = lib.open(() => fast({ 'vp9-8': true, 'vp9-8-8k': false }));
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'preparing', required: true });
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    lib.finish();
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({
        state: 'ready',
        readyMediaId: 'copy',
        width: 1920,
        height: 1080,
      });
    });
    service.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({ readyId: 'copy', gate: 'vp9-8-8k' });
    // The next run reads that gate back, and its own answer decides.
    const again = lib.open(() => fast({ 'vp9-8': true, 'vp9-8-8k': false }));
    expect(again.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    again.close();
    const eightInHardware = lib.open(() => fast({ 'vp9-8': false, 'vp9-8-8k': true }));
    expect(eightInHardware.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    expect(lib.queued).toHaveLength(1);
  });
});

describe('the fallback when the codec answer is not known', () => {
  it('is today’s rule, unchanged: nothing is checked or made on a computer that is not slow', async () => {
    const lib = library(VP9_4K(60));
    const service = lib.open(() => fast(null));
    expect(state(service)).toMatchObject({ state: 'not-needed', required: false, readyMediaId: 'source' });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toEqual([]);
    expect(lib.kept()).toBeNull();
  });
  it('still refuses a showing on a two-core computer while its copy prepares, as today', async () => {
    const lib = library(VP9_4K(25));
    const service = lib.open(() => TWO_CORES);
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'preparing', required: true });
    });
    expect(service.readyFor('source').mediaId).toBeNull();
    lib.finish();
    await vi.waitFor(() => {
      expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    });
  });
  it('keeps a codec copy an earlier run made in use until this run is told, and for good when it cannot be (the lead’s ruling on N2)', async () => {
    const lib = library(VP9_4K(60));
    const first = await codecCopyReady(lib);
    first.close();
    let decodes: DecodeAnswer | null = null;
    const service = lib.open(() => fast(decodes));
    // Before: left out until the hidden page answered (the 4K original played, decoded in software), Media info saying
    // no copy was needed.
    expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    // Nothing is checked or made while it is not known.
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toHaveLength(1);
    // Told, this run's rule decides, as before: VP9 power-efficient here (AV1 not), the original plays; VP9 not, the copy.
    decodes = { 'vp9-8': true, 'av1-8': false };
    expect(state(service)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    decodes = { 'vp9-8': false };
    expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
  });
  it('… but not a copy today’s rule made of a video no codec verdict covers (a 4K30): that is left out, as before', async () => {
    const lib = library(VP9_4K(30));
    const first = lib.open(() => TWO_CORES);
    await vi.waitFor(() => {
      expect(state(first)).toMatchObject({ state: 'preparing', required: true });
    });
    lib.finish();
    await vi.waitFor(() => {
      expect(first.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    });
    first.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({ readyId: 'copy', gate: null });
    const service = lib.open(() => fast(null));
    expect(state(service)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
  });
  it('… and a slow run still checks again a video an earlier run’s answer left without a copy, as today’s rule does', async () => {
    const lib = library(VP9_4K(60));
    const first = lib.open(() => fast({ 'vp9-8': true, 'av1-8': false }));
    await vi.waitFor(() => {
      expect(state(first)).toMatchObject({ state: 'not-needed' });
    });
    first.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({ readyId: 'source', gate: 'vp9-8' });
    const slowRun = lib.open(() => TWO_CORES);
    await vi.waitFor(() => {
      expect(state(slowRun)).toMatchObject({ state: 'preparing', required: true });
    });
    expect(slowRun.readyFor('source').mediaId).toBeNull();
  });
  it('… and not once the file has changed since: while this run is not told, nothing is checked or kept for it', async () => {
    const lib = library(VP9_4K(60));
    const first = await codecCopyReady(lib);
    first.close();
    const service = lib.open(() => fast(null));
    expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    const kept = JSON.stringify(lib.kept());
    lib.changeSource();
    expect(state(service)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(JSON.stringify(lib.kept())).toBe(kept);
    expect(lib.queued).toHaveLength(1);
  });
});

describe('a later run with another answer', () => {
  it('leaves a codec copy out once Chromium says the codec is power-efficient, and the original plays', async () => {
    const lib = library(VP9_4K(60));
    const first = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(state(first)).toMatchObject({ state: 'preparing' });
    });
    lib.finish();
    await vi.waitFor(() => {
      expect(first.readyFor('source').mediaId).toBe('copy');
    });
    first.close();
    // Still a computer with a codec in software (AV1), so the gate is on: the VP9 copy is left out.
    const updated = lib.open(() => fast({ 'vp9-8': true, 'av1-8': false }));
    expect(state(updated)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(updated.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    updated.close();
    // A two-core run uses the same copy, as today's rule would have made it.
    const slowRun = lib.open(() => TWO_CORES);
    expect(slowRun.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
  });
  it('checks again, under today’s rule, a 4K video the codec gate left alone', async () => {
    const lib = library(VP9_4K(30));
    const first = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(state(first)).toMatchObject({ state: 'not-needed' });
    });
    first.close();
    const slowRun = lib.open(() => TWO_CORES);
    await vi.waitFor(() => {
      expect(state(slowRun)).toMatchObject({ state: 'preparing', required: true });
    });
    expect(slowRun.readyFor('source').mediaId).toBeNull();
  });
  it('reads a list kept before alpha.27 as before: its copy is used under today’s rule only', async () => {
    const lib = library(VP9_4K(60));
    lib.addCopy();
    lib.setKept([
      {
        mediaId: 'source',
        sha: SOURCE_SHA,
        required: true,
        readyId: 'copy',
        copySha: COPY_SHA,
        width: 1920,
        height: 1080,
        stopped: false,
      },
    ]);
    // What the codec gate would make of it is not known (no frame rate kept): left as a computer that is not slow
    // left it before, never checked or made again.
    const codecRun = lib.open(() => VP9_SOFT);
    expect(state(codecRun)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(codecRun.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toEqual([]);
    codecRun.close();
    const slowRun = lib.open(() => TWO_CORES);
    expect(state(slowRun)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    expect(slowRun.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
  });
});

/**
 * A codec copy, made and ready. What follows checks behaviour only, never the entry's kind: it holds whatever kind a
 * later change gives such a copy (mount's pre-read: a "preferred" copy must count in all three places).
 */
async function codecCopyReady(lib: ReturnType<typeof library>) {
  const service = lib.open(() => VP9_SOFT);
  await vi.waitFor(() => {
    expect(lib.queued).toHaveLength(1);
  });
  lib.finish();
  await vi.waitFor(() => {
    expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
  });
  return service;
}

describe('a codec copy counts wherever a copy is counted (sourceOf, the idle scan, the loader)', () => {
  it('sourceOf: it maps back to its original, so it shows with the original’s video edits', async () => {
    const lib = library(VP9_4K(60));
    const service = await codecCopyReady(lib);
    expect(service.sourceOf('copy')).toBe('source');
    expect(service.readyFor('copy')).toEqual({ mediaId: 'copy', message: null });
  });
  it('the idle scan: with every video row listed, the copy is never checked as a source of its own', async () => {
    const lib = library(VP9_4K(60));
    const service = await codecCopyReady(lib);
    // Each get() starts an idle step, which looks through the video rows for one not yet checked.
    expect(state(service)).toMatchObject({ state: 'ready' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(state(service)).toMatchObject({ state: 'ready' });
    expect(lib.queued).toHaveLength(1);
    service.close();
    expect([...keptOf(lib.kept()).keys()]).toEqual(['source']);
  });
  it('the loader: the kept list reloads it ready with the same answer, still its original’s copy', async () => {
    const lib = library(VP9_4K(60));
    const first = await codecCopyReady(lib);
    first.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({
      readyId: 'copy',
      copySha: COPY_SHA,
      stopped: false,
      oversized: true,
      gate: 'vp9-8',
    });
    const again = lib.open(() => VP9_SOFT);
    expect(again.sourceOf('copy')).toBe('source');
    expect(state(again)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    expect(again.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toHaveLength(1);
  });
});

describe('a codec copy never holds a showing: the original plays', () => {
  it('while it is being made', async () => {
    const lib = library(VP9_4K(60));
    const service = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(1);
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
  });
  it('once it is stopped', async () => {
    const lib = library(VP9_4K(60));
    const service = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(1);
    });
    expect(service.stop('source')).toBe(true);
    expect(state(service)).toMatchObject({ state: 'stopped' });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
  });
  it('once it failed because its identity could not be kept', async () => {
    const lib = library(VP9_4K(60));
    const service = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(1);
    });
    lib.failSaves();
    lib.finish();
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'failed', readyMediaId: null });
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
  });
  it('where today’s rule still holds one: a two-core computer’s stopped copy', async () => {
    const lib = library(VP9_4K(60));
    const service = lib.open(() => TWO_CORES);
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'preparing', required: true });
    });
    expect(service.stop('source')).toBe(true);
    expect(service.readyFor('source')).toEqual({
      mediaId: null,
      message: 'The lighter copy was stopped. Press Retry while idle to prepare it.',
    });
  });
});

describe('slow computers keep their copy, whatever Chromium says of codecs', () => {
  it('a two-core PC with a real graphics chip still gets one for a 4K30 video, and still waits for it', async () => {
    expect(TWO_CORES_REAL_GPU).toEqual({ logicalCores: 2, softwareVideo: false, decodes: ALL_HARDWARE });
    const lib = library(VP9_4K(30));
    const service = lib.open(() => TWO_CORES_REAL_GPU);
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'preparing', required: true });
    });
    expect(service.readyFor('source')).toEqual({
      mediaId: null,
      message: 'This video’s lighter playing copy is preparing. Wait until it is ready before showing it.',
    });
    lib.finish();
    await vi.waitFor(() => {
      expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    });
  });
  it('a copy today’s rule made is kept as it was through a run whose codec answer wants none', async () => {
    const lib = library(VP9_4K(60));
    const first = lib.open(() => TWO_CORES);
    await vi.waitFor(() => {
      expect(state(first)).toMatchObject({ state: 'preparing', required: true });
    });
    lib.finish();
    await vi.waitFor(() => {
      expect(first.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    });
    first.close();
    const made = keptOf(lib.kept()).get('source');
    expect(made).toMatchObject({ required: true, readyId: 'copy', copySha: COPY_SHA, stopped: false });
    // VP9 power-efficient, AV1 not: the gate is on, and wants no copy of this video. The original plays; the copy is
    // neither stopped, deleted nor turned into another kind.
    const codecRun = lib.open(() => fast({ 'vp9-8': true, 'av1-8': false }));
    expect(state(codecRun)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(codecRun.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    expect(codecRun.stop('source')).toBe(false);
    expect(codecRun.sourceOf('copy')).toBe('source');
    await new Promise((resolve) => setTimeout(resolve, 30));
    codecRun.close();
    expect(lib.queued).toHaveLength(1);
    expect(keptOf(lib.kept()).get('source')).toEqual(made);
    const slowRun = lib.open(() => TWO_CORES);
    expect(slowRun.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
  });
});

describe('a list kept by a later alpha, read after a downgrade to this one', () => {
  const later = (fields: Record<string, unknown>) => [
    {
      mediaId: 'source',
      sha: SOURCE_SHA,
      required: true,
      readyId: 'copy',
      copySha: COPY_SHA,
      width: 1920,
      height: 1080,
      stopped: false,
      ...fields,
    },
  ];
  it('survives an entry that names a codec profile this alpha does not know: only that gate is not known', async () => {
    const lib = library(VP9_4K(60));
    lib.addCopy();
    lib.setKept(later({ oversized: true, gate: 'placeholder-codec-8' }));
    // A two-core run uses the copy, as the list said.
    const slowRun = lib.open(() => TWO_CORES);
    expect(state(slowRun)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    expect(slowRun.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    slowRun.close();
    // A codec run cannot tell what that gate wants: the original plays, the copy is kept, nothing is made.
    const codecRun = lib.open(() => VP9_SOFT);
    expect(codecRun.sourceOf('copy')).toBe('source');
    expect(codecRun.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toEqual([]);
    codecRun.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({
      required: true,
      readyId: 'copy',
      copySha: COPY_SHA,
    });
  });
  it('survives an entry whose oversized is not a yes or no: read as a list kept before alpha.27', () => {
    const lib = library(VP9_4K(60));
    lib.addCopy();
    lib.setKept(later({ oversized: 'placeholder', gate: 'vp9-8' }));
    const slowRun = lib.open(() => TWO_CORES);
    expect(state(slowRun)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    slowRun.close();
    // Its gate was read: a codec run that decodes VP9 in software uses the copy.
    const codecRun = lib.open(() => VP9_SOFT);
    expect(codecRun.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
  });
});

describe('a way back to the original once a codec copy is ready (N34 S2)', () => {
  it('on a computer that is not slow, Stop plays the original again, keeps the copy, and Retry uses that same copy', async () => {
    const lib = library(VP9_4K(60));
    const service = await codecCopyReady(lib);
    expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy', stoppable: true });
    expect(service.stop('source')).toBe(true);
    expect(state(service)).toMatchObject({
      state: 'stopped',
      message: 'The lighter copy was stopped. Press Retry to use it again.',
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    // Still the original's copy (its video edits), never scanned as a source of its own.
    expect(service.sourceOf('copy')).toBe('source');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toHaveLength(1);
    service.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({
      stopped: true,
      readyId: 'copy',
      copySha: COPY_SHA,
    });
    // The next run keeps it stopped: the original plays, and the copy is still known as the original's.
    const again = lib.open(() => VP9_SOFT);
    expect(state(again)).toMatchObject({
      state: 'stopped',
      readyMediaId: 'copy',
      message: 'The lighter copy was stopped. Press Retry to use it again.',
    });
    expect(again.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    expect(again.sourceOf('copy')).toBe('source');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect([...keptOf(lib.kept()).keys()]).toEqual(['source']);
    // Retry: the same copy, at once, never made again.
    const retried = again.get('source', true);
    expect(retried).toMatchObject({
      ok: true,
      proxy: { state: 'ready', readyMediaId: 'copy', stoppable: true },
    });
    expect(again.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toHaveLength(1);
  });
  it('Retry makes the copy again when the stopped one is gone', async () => {
    const lib = library(VP9_4K(60));
    const service = await codecCopyReady(lib);
    expect(service.stop('source')).toBe(true);
    lib.dropCopy();
    expect(service.get('source', true)).toMatchObject({
      ok: true,
      proxy: { state: 'waiting', readyMediaId: null },
    });
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(2);
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
  });
  it('a two-core computer’s ready copy cannot be stopped: today’s rule needs it', async () => {
    const lib = library(VP9_4K(60));
    const service = lib.open(() => TWO_CORES);
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(1);
    });
    lib.finish();
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    });
    expect(state(service)).not.toHaveProperty('stoppable');
    expect(service.stop('source')).toBe(false);
    expect(state(service)).toMatchObject({ state: 'ready' });
    expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
  });
  it('a copy this run leaves out (the original already plays) is not offered, and cannot be stopped', async () => {
    const lib = library(VP9_4K(60));
    const first = await codecCopyReady(lib);
    first.close();
    const updated = lib.open(() => fast({ 'vp9-8': true, 'av1-8': false }));
    expect(state(updated)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
    expect(state(updated)).not.toHaveProperty('stoppable');
    expect(updated.stop('source')).toBe(false);
    updated.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({ stopped: false, readyId: 'copy' });
  });
  it('Retry makes the copy again when Media no longer holds the copy that was made (mount’s NIT 1)', async () => {
    const lib = library(VP9_4K(60));
    const service = await codecCopyReady(lib);
    expect(service.stop('source')).toBe(true);
    lib.changeCopy();
    expect(service.get('source', true)).toMatchObject({
      ok: true,
      proxy: { state: 'waiting', readyMediaId: null },
    });
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(2);
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
  });
  it('a copy stopped while this computer was not slow plays again on a later run that is slow (mount’s MUST-1)', async () => {
    const lib = library(VP9_4K(60));
    const first = await codecCopyReady(lib);
    expect(first.stop('source')).toBe(true);
    first.close();
    // Two cores now: today's rule needs the copy, so a showing never waits for a Retry while it is there.
    const slowRun = lib.open(() => TWO_CORES);
    expect(slowRun.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    expect(state(slowRun)).toMatchObject({ state: 'ready', readyMediaId: 'copy', message: null });
    expect(state(slowRun)).not.toHaveProperty('stoppable');
    slowRun.close();
    // Used, never kept as ready: the user's Stop is still the kept word (the lead's ruling on streamdiag's NIT 2).
    expect(keptOf(lib.kept()).get('source')).toMatchObject({
      stopped: true,
      readyId: 'copy',
      copySha: COPY_SHA,
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toHaveLength(1);
  });
  it('the user’s Stop outlasts a slow spell: on a run that is not slow again the copy is stopped, until Retry (the lead’s ruling on streamdiag’s NIT 2)', async () => {
    const lib = library(VP9_4K(60));
    const first = await codecCopyReady(lib);
    expect(first.stop('source')).toBe(true);
    first.close();
    // The slow spell: the copy plays.
    const slowRun = lib.open(() => TWO_CORES);
    expect(slowRun.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    slowRun.close();
    // Not slow again: the original plays, and the panel says the copy was stopped, as before the slow spell.
    const normal = lib.open(() => VP9_SOFT);
    expect(normal.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    expect(state(normal)).toMatchObject({
      state: 'stopped',
      readyMediaId: 'copy',
      message: 'The lighter copy was stopped. Press Retry to use it again.',
    });
    expect(normal.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    // Retry, and only Retry, uses the copy again: the same copy, never made again.
    expect(normal.get('source', true)).toMatchObject({
      ok: true,
      proxy: { state: 'ready', readyMediaId: 'copy', stoppable: true },
    });
    expect(normal.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(lib.queued).toHaveLength(1);
  });
  it('… and in the same run, once this computer turns slow (its GPU in software)', async () => {
    const lib = library(VP9_4K(60));
    let computer = VP9_SOFT;
    const service = lib.open(() => computer);
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(1);
    });
    lib.finish();
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    });
    expect(service.stop('source')).toBe(true);
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    computer = { ...VP9_SOFT, softwareVideo: true };
    expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy', message: null });
    expect(keptOf(lib.kept()).get('source')).toMatchObject({ stopped: true, readyId: 'copy' });
    // Not slow again (a test's turn: the Stop was never wiped, in this run either).
    computer = VP9_SOFT;
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    expect(state(service)).toMatchObject({
      state: 'stopped',
      message: 'The lighter copy was stopped. Press Retry to use it again.',
    });
    expect(lib.queued).toHaveLength(1);
  });
});

describe('a video no rule wants a copy of is never checked again (mount’s SHOULD-2)', () => {
  for (const [name, computer] of [
    ['a two-core computer', TWO_CORES],
    ['a computer with a codec in software', VP9_SOFT],
  ] as const)
    it(`on ${name}: one header read, however often it is asked about`, async () => {
      const lib = library(VP9_HD(60));
      const service = lib.open(() => computer);
      await vi.waitFor(() => {
        expect(state(service)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
      });
      // Each get() starts an idle step too.
      for (let tick = 0; tick < 5; tick += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(state(service)).toMatchObject({ state: 'not-needed', readyMediaId: 'source' });
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(lib.reads()).toBe(1);
      expect(lib.queued).toEqual([]);
    });
});

describe('a list kept through a round trip to alpha.25 (X7): its gate dropped, its copy’s row gone with that database', () => {
  it('the idle scan checks the video again unasked, reads its header and makes the copy again', async () => {
    const lib = library(VP9_4K(60));
    // alpha.25 keeps eight fields (no gate, no oversized), and going back to it means the database from before the
    // upgrade (alpha.25 refuses a newer one), which never held the copy alpha.27 made: no row 'copy'.
    lib.setKept([
      {
        mediaId: 'source',
        sha: SOURCE_SHA,
        required: true,
        readyId: 'copy',
        copySha: COPY_SHA,
        width: 1920,
        height: 1080,
        stopped: false,
      },
    ]);
    // Nothing asks for the video (no showing, no Media info): the idle scan alone finds it.
    const service = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(1);
    });
    expect(lib.reads()).toBe(1);
    lib.finish();
    await vi.waitFor(() => {
      expect(state(service)).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    });
    service.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({
      readyId: 'copy',
      copySha: COPY_SHA,
      gate: 'vp9-8',
    });
  });

  /** The list as alpha.25 kept it (above): eight fields, a ready copy whose row went with that database. */
  const roundTrip = () => [
    {
      mediaId: 'source',
      sha: SOURCE_SHA,
      required: true,
      readyId: 'copy',
      copySha: COPY_SHA,
      width: 1920,
      height: 1080,
      stopped: false,
    },
  ];
  it('names no copy from the moment it is read, before the scan has looked at the video again (NIT-1)', () => {
    const lib = library(VP9_4K(60));
    lib.setKept(roundTrip());
    const service = lib.open(() => VP9_SOFT);
    // The scan's header read is answered a moment later: until then, only the loader has read the entry.
    expect(lib.queued).toEqual([]);
    expect(state(service)).toMatchObject({ state: 'waiting', readyMediaId: null });
  });
  it('its remake stopped before it finishes keeps no copy: Retry prepares it, after a restart too (NIT-1)', async () => {
    const lib = library(VP9_4K(60));
    lib.setKept(roundTrip());
    const service = lib.open(() => VP9_SOFT);
    await vi.waitFor(() => {
      expect(lib.queued).toHaveLength(1);
    });
    expect(service.stop('source')).toBe(true);
    const stopped = 'The lighter copy was stopped. Press Retry while idle to prepare it.';
    expect(state(service)).toMatchObject({ state: 'stopped', message: stopped });
    service.close();
    expect(keptOf(lib.kept()).get('source')).toMatchObject({ stopped: true, readyId: null, copySha: null });
    const restarted = lib.open(() => VP9_SOFT);
    expect(state(restarted)).toMatchObject({ state: 'stopped', message: stopped });
  });
});
