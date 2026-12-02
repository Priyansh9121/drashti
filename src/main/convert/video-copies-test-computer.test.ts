import { describe, expect, it, vi } from 'vitest';
import { switchesFor } from '../switches';
import { DECODE_PROFILE_NAMES } from './decode-hardware';
import { codecGateOn, codecWants, slowComputer, type ProxyComputer } from './proxy-plan';
import { copiesTestComputer, registerVideoCopies, type VideoCopyIpcDeps } from './video-copies-ipc';

/*
 * N34 S2 (alpha.27): DRASHTI_TEST_DECODE_HARDWARE=none, the tests-only switch tests/e2e/video-copies.spec.ts starts
 * Drashti with, so that a 4K60 video gets its codec copy, which can then be stopped, on every runner. A runner is
 * judged by its cores (two or fewer: slow, and CI's Windows runners include two-core ones), its graphics chip and
 * Chromium's answer; under the switch the lighter copies judge one fixed computer instead: four cores, a graphics chip,
 * no codec it is asked about in hardware. The lead's conditions: never a packaged Drashti (the same gate as
 * DRASHTI_TEST_GPU_SAID), and only "none" acts. Here on a stood-in two-core runner that draws and decodes video in
 * software, the copies' services and IPC stood in for: no app runs.
 */

const { made } = vi.hoisted(() => ({ made: { computer: null as null | (() => ProxyComputer) } }));
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  availableParallelism: () => 2,
}));
vi.mock('../ipc/handle', () => ({ handle: vi.fn() }));
vi.mock('./convert-service', () => ({ AFTER_START_MS: 60_000 }));
vi.mock('./proxy-service', () => ({
  ProxyService: vi.fn(function ProxyService(deps: { computer: () => ProxyComputer }) {
    made.computer = deps.computer;
    return { resume: vi.fn(), close: vi.fn() };
  }),
}));
vi.mock('./clip-export-service', () => ({
  ClipExports: vi.fn(function ClipExports() {
    return { resume: vi.fn(), close: vi.fn() };
  }),
}));
vi.mock('./combine-service', () => ({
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
    for (const value of [undefined, '', 'None', 'NONE', ' none', 'none ', '1', 'all', 'h264-8', 'none,h264-8'])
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
    const judged = copiesJudge({ testComputer: copiesTestComputer(false, switchesFor(false, { [SWITCH]: 'none' })) });
    expect(judged).toEqual({ logicalCores: 4, softwareVideo: false, decodes: NO_CODEC_IN_HARDWARE });
    expect(slowComputer(judged)).toBe(false);
  });
});
