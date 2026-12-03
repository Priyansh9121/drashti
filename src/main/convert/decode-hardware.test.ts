import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  askDecodeHardware,
  DECODE_HARDWARE_SCRIPT,
  DECODE_PROFILE_NAMES,
  DECODE_PROFILES,
  DecodeHardware,
  decodeHardwareLine,
  decodeProfileOf,
  decodeSizeOf,
} from './decode-hardware';

/*
 * N34 (alpha.27, the lead's option 2): which codecs this computer decodes in hardware, asked once a run in the HEVC
 * question's own hidden page. The question is one fixed piece of code: its media types are an allow-listed set,
 * never anything from a file's metadata or its path.
 */

/** The question exactly as it is asked: a change to it is a change to this pin. */
const PINNED = `Promise.all([['video/mp4; codecs="avc1.640034"', 3840, 2160, 20000000], ['video/mp4; codecs="hvc1.1.6.L156.B0"', 3840, 2160, 20000000], ['video/mp4; codecs="hvc1.2.4.L156.B0"', 3840, 2160, 20000000], ['video/mp4; codecs="vp09.00.52.08"', 3840, 2160, 20000000], ['video/mp4; codecs="vp09.02.52.10"', 3840, 2160, 20000000], ['video/mp4; codecs="av01.0.13M.08"', 3840, 2160, 20000000], ['video/mp4; codecs="av01.0.13M.10"', 3840, 2160, 20000000], ['video/mp4; codecs="avc1.64003E"', 7680, 4320, 80000000], ['video/mp4; codecs="hvc1.1.6.L186.B0"', 7680, 4320, 80000000], ['video/mp4; codecs="hvc1.2.4.L186.B0"', 7680, 4320, 80000000], ['video/mp4; codecs="vp09.00.62.08"', 7680, 4320, 80000000], ['video/mp4; codecs="vp09.02.62.10"', 7680, 4320, 80000000], ['video/mp4; codecs="av01.0.17M.08"', 7680, 4320, 80000000], ['video/mp4; codecs="av01.0.17M.10"', 7680, 4320, 80000000]].map(([contentType, width, height, bitrate]) => navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType, width, height, bitrate, framerate: 60 } }).then((said) => (typeof said.powerEfficient === 'boolean' ? said.powerEfficient : null), () => null)))`;

/**
 * What CI's machines said at 2160p60 (n-video4k.md): Windows decodes everything in software; the Mac VM only HEVC in
 * hardware. Their 4320p60 answers (the -8k half) are placeholders of the same kind: hevc-page.spec.ts logs CI's own.
 */
const WINDOWS_CI = [
  false,
  false,
  false,
  false,
  false,
  false,
  false,
  false,
  false,
  false,
  false,
  false,
  false,
  false,
];
const MAC_VM = [
  false,
  true,
  null,
  false,
  false,
  false,
  false,
  false,
  false,
  null,
  false,
  false,
  false,
  false,
];

describe('the decode question is fixed', () => {
  it('is exactly the pinned code, with no part made at run time', () => {
    expect(DECODE_HARDWARE_SCRIPT).toBe(PINNED);
    // Written out whole in its source: a template literal with no substitution, not built from anything.
    const source = readFileSync(join(__dirname, 'decode-hardware.ts'), 'utf8');
    const declared = /export const DECODE_HARDWARE_SCRIPT =\s*`([^`]*)`;/u.exec(source);
    expect(declared?.[1]).toBe(PINNED);
    expect(declared?.[1]).not.toContain('${');
  });
  it('asks of the allow-listed media types only, in their order', () => {
    const asked = [...DECODE_HARDWARE_SCRIPT.matchAll(/'(video\/[^']*)'/gu)].map((m) => m[1]);
    expect(asked).toEqual(DECODE_PROFILE_NAMES.map((name) => DECODE_PROFILES[name]));
    expect(Object.keys(DECODE_PROFILES)).toEqual([...DECODE_PROFILE_NAMES]);
    for (const type of asked) expect(type).toMatch(/^video\/mp4; codecs="[a-z0-9]+(\.[A-Za-z0-9]+)+"$/u);
  });
  it('asks each at its size: 2160p60 at 20 Mb/s, and -8k at 4320p60 at 80 Mb/s (the lead’s ruling on N1, S33)', () => {
    const asked = [...DECODE_HARDWARE_SCRIPT.matchAll(/\['(video\/[^']*)', (\d+), (\d+), (\d+)\]/gu)].map(
      (m) => [m[1], Number(m[2]), Number(m[3]), Number(m[4])],
    );
    expect(asked).toEqual(
      DECODE_PROFILE_NAMES.map((name) => {
        const { width, height, bitrate } = decodeSizeOf(name);
        return [DECODE_PROFILES[name], width, height, bitrate];
      }),
    );
    expect(DECODE_PROFILE_NAMES.filter((name) => decodeSizeOf(name).height === 4320)).toEqual([
      'h264-8-8k',
      'hevc-8-8k',
      'hevc-10-8k',
      'vp9-8-8k',
      'vp9-10-8k',
      'av1-8-8k',
      'av1-10-8k',
    ]);
    expect(decodeSizeOf('vp9-8')).toEqual({ width: 3840, height: 2160, bitrate: 20_000_000 });
  });
  it('runs that code and nothing else, once', async () => {
    const run = vi.fn(() => Promise.resolve(MAC_VM));
    await askDecodeHardware(run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(PINNED);
  });
});

describe("the page's answer", () => {
  it("is each profile's power efficiency, as Chromium said it", async () => {
    expect(await askDecodeHardware(() => Promise.resolve(WINDOWS_CI))).toEqual({
      'h264-8': false,
      'hevc-8': false,
      'hevc-10': false,
      'vp9-8': false,
      'vp9-10': false,
      'av1-8': false,
      'av1-10': false,
      'h264-8-8k': false,
      'hevc-8-8k': false,
      'hevc-10-8k': false,
      'vp9-8-8k': false,
      'vp9-10-8k': false,
      'av1-8-8k': false,
      'av1-10-8k': false,
    });
    // A profile Chromium could not say (null) is left unknown: it adds no case.
    expect(await askDecodeHardware(() => Promise.resolve(MAC_VM))).toEqual({
      'h264-8': false,
      'hevc-8': true,
      'vp9-8': false,
      'vp9-10': false,
      'av1-8': false,
      'av1-10': false,
      'h264-8-8k': false,
      'hevc-8-8k': false,
      'vp9-8-8k': false,
      'vp9-10-8k': false,
      'av1-8-8k': false,
      'av1-10-8k': false,
    });
  });
  it('is not known (null) when the page fails, says something else, or is too late: the rule stays as it was', async () => {
    const said = (value: unknown) => () => Promise.resolve(value);
    expect(await askDecodeHardware(() => Promise.reject(new Error('Placeholder page gone')))).toBeNull();
    expect(
      await askDecodeHardware(() => {
        throw new Error('Placeholder: object has been destroyed');
      }),
    ).toBeNull();
    expect(await askDecodeHardware(said(null))).toBeNull();
    expect(await askDecodeHardware(said('probably'))).toBeNull();
    expect(await askDecodeHardware(said(WINDOWS_CI.slice(1)))).toBeNull();
    expect(await askDecodeHardware(said([...WINDOWS_CI, false]))).toBeNull();
    expect(await askDecodeHardware(said(['probably', ...WINDOWS_CI.slice(1)]))).toBeNull();
    expect(await askDecodeHardware(() => new Promise<unknown>(() => undefined), 20)).toBeNull();
  });
});

describe('the answer kept for the run', () => {
  it('is null until told, then the first answer for good', () => {
    const kept = new DecodeHardware();
    expect(kept.now).toBeNull();
    kept.tell(null);
    expect(kept.now).toBeNull();
    kept.tell({ 'vp9-8': false });
    kept.tell({ 'vp9-8': true });
    expect(kept.now).toEqual({ 'vp9-8': false });
    expect(Object.isFrozen(kept.now)).toBe(true);
  });
});

describe("the answer's line in the log", () => {
  it('names every profile as Chromium said it, or that it could not be told', () => {
    expect(decodeHardwareLine({ 'h264-8': true, 'vp9-8': false, 'vp9-8-8k': false, 'av1-10-8k': true })).toBe(
      'Video codecs this computer decodes at 2160p60, and at 4320p60 (-8k), as Chromium said (power-efficient = hardware): h264-8 hardware, hevc-8 not said, hevc-10 not said, vp9-8 software, vp9-10 not said, av1-8 not said, av1-10 not said, h264-8-8k not said, hevc-8-8k not said, hevc-10-8k not said, vp9-8-8k software, vp9-10-8k not said, av1-8-8k not said, av1-10-8k hardware',
    );
    expect(decodeHardwareLine(null)).toBe(
      'Which video codecs this computer decodes in hardware could not be told: lighter copies keep the whole-computer rule',
    );
  });
});

describe('the profile a video is asked by', () => {
  it('is its codec and bit depth, only among those asked', () => {
    expect(decodeProfileOf('h264', 'yuv420p')).toBe('h264-8');
    expect(decodeProfileOf('h264', 'yuvj420p')).toBe('h264-8');
    expect(decodeProfileOf('hevc', 'yuv420p')).toBe('hevc-8');
    expect(decodeProfileOf('hevc', 'yuv420p10le')).toBe('hevc-10');
    expect(decodeProfileOf('vp9', 'yuv420p')).toBe('vp9-8');
    expect(decodeProfileOf('vp9', 'yuv420p10le')).toBe('vp9-10');
    expect(decodeProfileOf('av1', 'yuv420p')).toBe('av1-8');
    expect(decodeProfileOf('av1', 'yuv420p10be')).toBe('av1-10');
    // Taller than 2160p: by the 4320p60 answer (the lead's ruling on N1, S33).
    expect(decodeProfileOf('h264', 'yuv420p', true)).toBe('h264-8-8k');
    expect(decodeProfileOf('hevc', 'yuv420p10le', true)).toBe('hevc-10-8k');
    expect(decodeProfileOf('vp9', 'yuv420p', true)).toBe('vp9-8-8k');
    expect(decodeProfileOf('av1', 'yuv420p10be', true)).toBe('av1-10-8k');
    expect(decodeProfileOf('vp9', 'yuva420p', true)).toBeNull();
    expect(decodeProfileOf('h264', 'yuv420p10le', true)).toBeNull();
    // Not asked: none (Chromium decodes a VP9 with transparency in software whatever it says of VP9).
    expect(decodeProfileOf('vp9', 'yuva420p')).toBeNull();
    expect(decodeProfileOf('h264', 'yuv420p10le')).toBeNull();
    expect(decodeProfileOf('hevc', 'yuv422p10le')).toBeNull();
    expect(decodeProfileOf('vp8', 'yuv420p')).toBeNull();
    expect(decodeProfileOf('prores', 'yuv422p10le')).toBeNull();
  });
});
