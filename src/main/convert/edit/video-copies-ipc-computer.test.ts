import { availableParallelism } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import { decodeHardware } from '../lighter-copies/decode-hardware';
import type { ProxyComputer } from '../lighter-copies/proxy-plan';
import { registerVideoCopies, type VideoCopyIpcDeps } from './video-copies-ipc';

/*
 * N34 (alpha.27), mount's SHOULD-1: the wire from the run's codec answer (decode-hardware.ts, told by the HEVC page)
 * to the automatic copies' judgement of this computer, in the app's own video-copies-ipc.ts. Without it N34 is off on
 * every computer while every other unit stays green. The copies' services and IPC are stood in for: no app runs.
 */

const { made } = vi.hoisted(() => ({ made: { computer: null as null | (() => ProxyComputer) } }));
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

describe('the automatic copies judge this computer with the run’s codec answer', () => {
  it('takes the answer the HEVC page told, where Chromium says how it decodes video', () => {
    let status: unknown = { gpu_compositing: 'enabled', video_decode: 'enabled' };
    const copies = registerVideoCopies({
      mediaDir: 'placeholder-media',
      gpuStatus: () => status,
    } as unknown as VideoCopyIpcDeps);
    const computer = made.computer;
    if (!computer) throw new Error('The copies were not made.');
    // Not told yet: today's rule alone.
    expect(computer()).toEqual({ logicalCores: availableParallelism(), softwareVideo: false, decodes: null });
    decodeHardware.tell({ 'vp9-8': false, 'h264-8': true });
    expect(computer()).toEqual({
      logicalCores: availableParallelism(),
      softwareVideo: false,
      decodes: { 'vp9-8': false, 'h264-8': true },
    });
    // A test's status says only how it draws: today's rule, whatever the page said.
    status = { gpu_compositing: 'enabled' };
    expect(computer()).toEqual({ logicalCores: availableParallelism(), softwareVideo: false, decodes: null });
    copies.close();
  });
});
