import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as Os from 'node:os';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetailsRow } from '../../media/playing/media-details';
import { switchesFor } from '../../app/switches';
import type { CopyOptions, FitResult } from '../plan/convert-service';
import { DECODE_PROFILE_NAMES } from '../lighter-copies/decode-hardware';
import type { MediaInfo } from '../plan/plan';
import { codecGateOn, codecWants, slowComputer, type ProxyComputer } from '../lighter-copies/proxy-plan';
import type * as ProxyServiceModule from '../lighter-copies/proxy-service';
import type { ProxyDeps } from '../lighter-copies/proxy-service';
import { copiesTestComputer, registerVideoCopies, type VideoCopyIpcDeps } from './video-copies-ipc';
import { toldOf } from './video-copy-fixtures';

/*
 * N34 S2 (alpha.27): DRASHTI_TEST_DECODE_HARDWARE=none, the tests-only switch tests/e2e/video-edit/video-copies.spec.ts starts
 * Drashti with, so that a 4K60 video gets its codec copy, which can then be stopped, on every runner. A runner is
 * judged by its cores (two or fewer: slow, and CI's Windows runners include two-core ones), its graphics chip and
 * Chromium's answer; under the switch the lighter copies judge one fixed computer instead: four cores, a graphics chip,
 * no codec it is asked about in hardware. The lead's conditions: never a packaged Drashti (the same gate as
 * DRASHTI_TEST_GPU_SAID), and only "none" acts. Here on a stood-in two-core runner that draws and decodes video in
 * software: the copies' IPC and services stood in for, then the app's own copy service on the spec's file (FFmpeg a
 * fake that reports its header): no app runs.
 */

const { made } = vi.hoisted(() => ({ made: { computer: null as null | (() => ProxyComputer) } }));
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof Os>()),
  availableParallelism: () => 2,
}));
vi.mock('../../ipc/handle', () => ({ handle: vi.fn() }));
vi.mock('../plan/convert-service', () => ({ AFTER_START_MS: 60_000 }));
vi.mock('../lighter-copies/proxy-service', () => ({
  ProxyService: vi.fn(function ProxyService(deps: { computer: () => ProxyComputer }) {
    made.computer = deps.computer;
    return { resume: vi.fn(), close: vi.fn() };
  }),
}));
vi.mock('../clips/clip-export-service', () => ({
  ClipExports: vi.fn(function ClipExports() {
    return { resume: vi.fn(), close: vi.fn() };
  }),
}));
vi.mock('../combine/combine-service', () => ({
  CombineVideos: vi.fn(function CombineVideos() {
    return { close: vi.fn() };
  }),
}));
vi.mock('./video-copy-files', () => ({
  copyRequests: () => ({ load: () => null, save: () => undefined }),
  discardUnlisted: vi.fn(),
  registerProxyFile: vi.fn(),
  unlistedMadeFrom: vi.fn(),
}));

const SWITCH = 'DRASHTI_TEST_DECODE_HARDWARE';
const NO_CODEC_IN_HARDWARE = Object.fromEntries(DECODE_PROFILE_NAMES.map((name) => [name, false]));
const SOFTWARE_RUNNER = { gpu_compositing: 'disabled_software', video_decode: 'disabled_software' };

/** The computer the lighter copies judge, through the app's own registerVideoCopies, on the stood-in runner. */
function copiesJudge(deps: Partial<VideoCopyIpcDeps>): ProxyComputer {
  const copies = registerVideoCopies({
    mediaDir: 'placeholder-media',
    gpuStatus: () => SOFTWARE_RUNNER,
    ...deps,
  } as unknown as VideoCopyIpcDeps);
  copies.close();
  if (!made.computer) throw new Error('The copies were not made.');
  return made.computer();
}

describe('DRASHTI_TEST_DECODE_HARDWARE=none (tests only, N34 S2)', () => {
  it('is ignored by a packaged Drashti', () => {
    // A packaged Drashti's switches give no DRASHTI_TEST_*, and the switch's own gate asks packaged() too.
    expect(copiesTestComputer(true, switchesFor(true, { [SWITCH]: 'none' }))).toBeNull();
    expect(copiesTestComputer(true, () => 'none')).toBeNull();
    expect(copiesJudge({ testComputer: copiesTestComputer(true, () => 'none') })).toEqual({
      logicalCores: 2,
      softwareVideo: true,
      decodes: null,
    });
  });
  it('acts on "none" alone', () => {
    for (const value of [
      undefined,
      '',
      'None',
      'NONE',
      ' none',
      'none ',
      '1',
      'all',
      'h264-8',
      'none,h264-8',
    ])
      expect(copiesTestComputer(false, switchesFor(false, { [SWITCH]: value })), String(value)).toBeNull();
  });
  it('makes one computer: not slow, and every codec it is asked about in software', () => {
    const computer = copiesTestComputer(false, switchesFor(false, { [SWITCH]: 'none' }));
    expect(computer).toEqual({ logicalCores: 4, softwareVideo: false, decodes: NO_CODEC_IN_HARDWARE });
    if (!computer) throw new Error('The switch made no computer.');
    expect(slowComputer(computer)).toBe(false);
    expect(codecGateOn(computer)).toBe(true);
    for (const name of DECODE_PROFILE_NAMES) expect(codecWants(name, computer), name).toBe(true);
  });
  it('is what the copies judge, through registerVideoCopies, on a two-core runner drawing and decoding in software', () => {
    // Without it, today's rule on this runner: slow.
    const runner = copiesJudge({});
    expect(runner).toEqual({ logicalCores: 2, softwareVideo: true, decodes: null });
    expect(slowComputer(runner)).toBe(true);
    // With it, the one computer, whatever the runner.
    const judged = copiesJudge({
      testComputer: copiesTestComputer(false, switchesFor(false, { [SWITCH]: 'none' })),
    });
    expect(judged).toEqual({ logicalCores: 4, softwareVideo: false, decodes: NO_CODEC_IN_HARDWARE });
    expect(slowComputer(judged)).toBe(false);
  });
});

/** The spec's own file: 3840 × 2160 H.264 at 60 fps, as FFmpeg reads it. */
const SPEC_FILE: MediaInfo = {
  container: 'mov,mp4,m4a,3gp,3g2,mj2',
  durationMs: 500,
  video: { codec: 'h264', pixFmt: 'yuv420p', width: 3840, height: 2160, still: false },
  audio: null,
};
const SPEC_WORDS =
  "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'placeholder.mp4':\n  Duration: 00:00:00.50, start: 0.000000, bitrate: 900 kb/s\n  Stream #0:0[0x1](und): Video: h264 (Constrained Baseline) (avc1 / 0x31637661), yuv420p(progressive), 3840x2160, 60 fps, 60 tbr, 15360 tbn (default)\n";

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0).reverse()) close();
});

/** The app's own copy service (not the stand-in) on the spec's file, its conversion a fake that holds until told. */
async function copyService(computer: ProxyComputer) {
  const { ProxyService } = await vi.importActual<typeof ProxyServiceModule>(
    '../lighter-copies/proxy-service',
  );
  const dir = mkdtempSync(join(tmpdir(), 'drashti-test-computer-'));
  cleanup.push(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  writeFileSync(join(dir, 'source.mp4'), 'placeholder source');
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
    durationMs: 500,
    importedAt: null,
    importedFrom: null,
    convertedTo: null,
    copyOf: null,
    playCount: 0,
    lastPlayedAt: null,
  });
  const rows = new Map([['source', row('source.mp4', 'a'.repeat(64))]]);
  let finish: (() => void) | null = null;
  let started = 0;
  const conversions = {
    saveCopy(_source: string, _dest: string, _info: MediaInfo, copy: CopyOptions) {
      const done = (async (): Promise<FitResult> => {
        await Promise.resolve();
        const verdict = copy.inspect?.(SPEC_FILE, toldOf(SPEC_WORDS));
        if (verdict === false) return { ok: true, copy: null };
        if (typeof verdict === 'string') return { ok: false, message: verdict };
        started += 1;
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        const tmp = join(dir, 'copy-in-progress.mp4');
        writeFileSync(tmp, 'placeholder copy');
        const issue = copy.validate?.({
          ...SPEC_FILE,
          video: { codec: 'h264', pixFmt: 'yuv420p', width: 1920, height: 1080, still: false },
        });
        if (typeof issue === 'string' && issue) return { ok: false, message: issue };
        await copy.preparePublish?.(tmp, new AbortController().signal);
        copy.beforePublish?.(tmp, _dest);
        return { ok: true, copy: tmp };
      })();
      return { id: 'job-1', done };
    },
    cancelFile: () => true,
  };
  const deps: ProxyDeps = {
    mediaDir: dir,
    row: (id) => rows.get(id) ?? null,
    sourceIds: () => [...rows.keys()],
    computer: () => computer,
    idle: () => true,
    conversions,
    kept: { load: () => null, save: () => undefined },
    register: () => {
      writeFileSync(join(dir, 'copy.mp4'), 'placeholder copy');
      rows.set('copy', row('copy.mp4', 'b'.repeat(64)));
      return Promise.resolve('copy');
    },
  };
  const service = new ProxyService(deps);
  cleanup.push(() => {
    service.close();
  });
  service.resume();
  return { service, started: () => started, finish: () => finish?.() };
}

describe('under DRASHTI_TEST_DECODE_HARDWARE=none, the spec’s file gets a ready copy that can be stopped', () => {
  it('on a two-core runner drawing and decoding in software: made, ready, stopped for the original, used again', async () => {
    const judged = copiesJudge({
      testComputer: copiesTestComputer(false, switchesFor(false, { [SWITCH]: 'none' })),
    });
    const { service, started, finish } = await copyService(judged);
    const status = () => {
      const got = service.get('source');
      if (!got.ok) throw new Error(got.message);
      return got.proxy;
    };
    await vi.waitFor(() => {
      expect(started()).toBe(1);
    });
    // Not ready yet: on a computer that is not slow, the original plays meanwhile.
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    finish();
    await vi.waitFor(() => {
      expect(status()).toMatchObject({ state: 'ready', readyMediaId: 'copy', width: 1920, height: 1080 });
    });
    expect(status()).toMatchObject({ required: true, stoppable: true });
    expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    expect(service.stop('source')).toBe(true);
    expect(service.readyFor('source')).toEqual({ mediaId: 'source', message: null });
    expect(service.get('source', true)).toMatchObject({
      ok: true,
      proxy: { state: 'ready', readyMediaId: 'copy', stoppable: true },
    });
    expect(service.readyFor('source')).toEqual({ mediaId: 'copy', message: null });
    expect(started()).toBe(1);
  });
  it('without it, that runner is slow: its copy is made too, but cannot be stopped (the e2e could not reach Stop)', async () => {
    const runner = copiesJudge({});
    const { service, started, finish } = await copyService(runner);
    await vi.waitFor(() => {
      expect(started()).toBe(1);
    });
    finish();
    await vi.waitFor(() => {
      expect(service.get('source')).toMatchObject({
        ok: true,
        proxy: { state: 'ready', readyMediaId: 'copy' },
      });
    });
    expect(service.get('source')).toMatchObject({ ok: true, proxy: { state: 'ready' } });
    expect(service.get('source')).not.toHaveProperty('proxy.stoppable');
    expect(service.stop('source')).toBe(false);
  });
});
