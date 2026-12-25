import { describe, expect, it } from 'vitest';
import type { DecodeAnswer } from './decode-hardware';
import type { MediaInfo } from '../plan/plan';
import {
  codecGate,
  frameRateOf,
  judgeComputer,
  proxyArgs,
  proxyPlan,
  type ProxyComputer,
} from './proxy-plan';

/*
 * N34 (alpha.27, the lead's option 2): a computer that is not slow as a whole may still decode one codec only in
 * software. Its automatic 1080p copy is made only when Chromium says that codec is NOT power-efficient here, the
 * video is taller than 1440p and it runs at over 30 frames a second. Today's rule (the whole GPU in software, or two
 * cores or fewer) stays as it is: the new gate only adds cases.
 */

const video = (codec: string, width: number, height: number, pixFmt = 'yuv420p'): MediaInfo => ({
  durationMs: 8000,
  container: 'mov,mp4,m4a,3gp,3g2,mj2',
  video: { codec, pixFmt, width, height, still: false },
  audio: null,
});
const fast = (decodes: DecodeAnswer | null | undefined): ProxyComputer => ({
  logicalCores: 4,
  softwareVideo: false,
  ...(decodes === undefined ? {} : { decodes }),
});
const slow = { logicalCores: 2, softwareVideo: false };
const PROFILE = { h264: 'h264-8', hevc: 'hevc-8', vp9: 'vp9-8', av1: 'av1-8' } as const;

describe('the decision table: codec × taller than 1440p × over 30 fps × power-efficient', () => {
  const codecs = ['h264', 'hevc', 'vp9', 'av1'] as const;
  const sizes = [
    { name: '3840×2160', width: 3840, height: 2160, tall: true },
    { name: 'upright 2160×3840', width: 2160, height: 3840, tall: true },
    { name: 'DCI 4096×2160', width: 4096, height: 2160, tall: true },
    { name: '2560×1440 (1440p itself)', width: 2560, height: 1440, tall: false },
    { name: '3440×1440 (wide 1440p)', width: 3440, height: 1440, tall: false },
  ];
  const rates = [
    { fps: 60, over: true },
    { fps: 59.94, over: true },
    { fps: 50, over: true },
    { fps: 30, over: false },
    { fps: 29.97, over: false },
    { fps: 25, over: false },
    { fps: null, over: false },
  ];
  const efficiency = [
    { said: false, name: 'not power-efficient' },
    { said: true, name: 'power-efficient' },
    { said: undefined, name: 'not said for this profile' },
  ];
  for (const codec of codecs)
    for (const size of sizes)
      for (const rate of rates)
        for (const efficient of efficiency) {
          const wanted = efficient.said === false && size.tall && rate.over;
          it(`${codec} ${size.name} at ${String(rate.fps)} fps, ${efficient.name}: ${wanted ? 'a copy' : 'none'}`, () => {
            const decodes: DecodeAnswer =
              efficient.said === undefined ? {} : { [PROFILE[codec]]: efficient.said };
            const plan = proxyPlan(video(codec, size.width, size.height), fast(decodes), rate.fps);
            if (wanted)
              expect(plan).toEqual({
                width: size.width >= size.height ? 1920 : 1080,
                height: size.width >= size.height ? (size.width === 4096 ? 1012 : 1080) : 1920,
                target: 'mp4',
              });
            else expect(plan).toBeNull();
          });
        }
  it('asks by bit depth: a 10-bit VP9 by VP9 profile 2, not by the 8-bit answer', () => {
    const tenBit = video('vp9', 3840, 2160, 'yuv420p10le');
    expect(proxyPlan(tenBit, fast({ 'vp9-8': false, 'vp9-10': true }), 60)).toBeNull();
    expect(proxyPlan(tenBit, fast({ 'vp9-8': true, 'vp9-10': false }), 60)).not.toBeNull();
    expect(codecGate(tenBit, 60)).toBe('vp9-10');
  });
  it('asks of a video taller than 2160p by its 4320p60 answer: a decoder that stops at 2160p leaves no 8K60 in software (the lead’s ruling on N1, S33)', () => {
    const eight = video('vp9', 7680, 4320);
    expect(codecGate(eight, 60)).toBe('vp9-8-8k');
    // Power-efficient at 2160p60 but not at 4320p60: a copy. Before, the 2160p60 answer judged it, and none was made.
    expect(proxyPlan(eight, fast({ 'vp9-8': true, 'vp9-8-8k': false }), 60)).toEqual({
      width: 1920,
      height: 1080,
      target: 'mp4',
    });
    expect(proxyPlan(eight, fast({ 'vp9-8': false, 'vp9-8-8k': true }), 60)).toBeNull();
    // Its 4320p60 answer not said: no case, whatever the 2160p60 one.
    expect(proxyPlan(eight, fast({ 'vp9-8': false }), 60)).toBeNull();
    // Upright, 10-bit, and 5K (its shorter side 2880) the same; 2160p itself (DCI 4096 × 2160 too) keeps the 2160p60
    // answer; 30 fps or less, none.
    expect(codecGate(video('hevc', 4320, 7680, 'yuv420p10le'), 60)).toBe('hevc-10-8k');
    expect(codecGate(video('av1', 5120, 2880), 50)).toBe('av1-8-8k');
    expect(codecGate(video('h264', 4096, 2160), 60)).toBe('h264-8');
    expect(codecGate(video('vp9', 7680, 4320), 30)).toBeNull();
  });
  it('adds no case for a profile that is not asked about (transparency, 4:2:2, VP8)', () => {
    const none = fast({ 'vp9-8': false, 'hevc-10': false, 'h264-8': false });
    expect(proxyPlan(video('vp9', 3840, 2160, 'yuva420p'), none, 60)).toBeNull();
    expect(proxyPlan(video('hevc', 3840, 2160, 'yuv422p10le'), none, 60)).toBeNull();
    expect(proxyPlan(video('vp8', 3840, 2160), none, 60)).toBeNull();
    expect(codecGate(video('vp9', 3840, 2160, 'yuva420p'), 60)).toBeNull();
  });
  it('never makes a still, a missing picture or a sound a copy', () => {
    const none = fast({ 'h264-8': false });
    const still = video('h264', 3840, 2160);
    if (still.video) still.video.still = true;
    expect(proxyPlan(still, none, 60)).toBeNull();
    expect(proxyPlan({ ...video('h264', 3840, 2160), video: null }, none, 60)).toBeNull();
  });
});

describe('the fallback: not known, today’s rule alone', () => {
  it('a computer whose answer is not known (null, or never asked) makes no copy of its own', () => {
    for (const decodes of [null, undefined])
      for (const codec of ['h264', 'hevc', 'vp9', 'av1'])
        expect(proxyPlan(video(codec, 3840, 2160), fast(decodes), 60)).toBeNull();
  });
  it('today’s rule is unchanged: two cores or software decoding make every oversized video a copy, whatever its codec or rate', () => {
    for (const computer of [
      slow,
      { logicalCores: 8, softwareVideo: true },
      { ...slow, decodes: { 'vp9-8': true } },
    ])
      for (const fps of [null, 25, 60])
        expect(proxyPlan(video('vp9', 3840, 2160), computer, fps)).toEqual({
          width: 1920,
          height: 1080,
          target: 'mp4',
        });
    expect(proxyPlan(video('h264', 1920, 1080), slow, 60)).toBeNull();
    expect(proxyPlan(video('h264', 3840, 2160), { logicalCores: 8, softwareVideo: false })).toBeNull();
  });
  it("a codec's copy is the same copy today's rule makes, and its arguments are made without refusing", () => {
    const source = video('vp9', 3840, 2160);
    const codec = fast({ 'vp9-8': false });
    expect(proxyArgs('placeholder original.webm', 'placeholder copy.mp4', source, codec, 60)).toEqual(
      proxyArgs('placeholder original.webm', 'placeholder copy.mp4', source, slow),
    );
    expect(() => proxyArgs('placeholder original.webm', 'placeholder copy.mp4', source, codec, 30)).toThrow(
      'This video does not need a smaller playing copy.',
    );
  });
});

describe('the frame rate, from FFmpeg’s words about the source', () => {
  const words = (stream: string) =>
    `Input #0, matroska,webm, from 'placeholder.webm':\n  Duration: 00:00:08.00, start: 0.000000, bitrate: 20000 kb/s\n${stream}\n`;
  it('is the first video stream’s fps', () => {
    expect(
      frameRateOf(
        words(
          '  Stream #0:0(eng): Video: vp9 (Profile 0), yuv420p(tv, bt709), 3840x2160, SAR 1:1 DAR 16:9, 59.94 fps, 59.94 tbr, 1k tbn (default)',
        ),
      ),
    ).toBe(59.94);
    expect(
      frameRateOf(
        words(
          '  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(progressive), 3840x2160, 40000 kb/s, 60 fps, 60 tbr, 15360 tbn (default)\n  Stream #0:1: Video: mjpeg, yuvj420p, 320x180, 25 fps, 25 tbr, 90k tbn (attached pic)',
        ),
      ),
    ).toBe(60);
    expect(frameRateOf(words('  Stream #0:0: Video: h264, yuv420p, 3840x2160, 1k fps, 1k tbr, 1k tbn'))).toBe(
      1000,
    );
    expect(frameRateOf(words('  Stream #0:0: Video: vp9, yuv420p, 3840x2160, 25 fps, 25 tbr, 1k tbn'))).toBe(
      25,
    );
  });
  it('is not known (null) where FFmpeg gives none: the gate then adds nothing', () => {
    expect(frameRateOf(words('  Stream #0:0: Video: png, rgb24, 3840x2160'))).toBeNull();
    expect(frameRateOf(words('  Stream #0:0: Video: h264, yuv420p, 3840x2160, 25 tbr, 1k tbn'))).toBeNull();
    expect(frameRateOf(words('  Stream #0:0: Audio: aac, 48000 Hz, stereo'))).toBeNull();
    expect(frameRateOf('')).toBeNull();
  });
});

describe('this computer, as the copies judge it', () => {
  const answer: DecodeAnswer = { 'vp9-8': false };
  it('keeps today’s reading of Chromium’s status', () => {
    expect(judgeComputer({ gpu_compositing: 'enabled', video_decode: 'disabled_software' }, 8, null)).toEqual(
      {
        logicalCores: 8,
        softwareVideo: true,
        decodes: null,
      },
    );
    expect(
      judgeComputer({ gpu_compositing: 'unavailable_software', video_decode: 'enabled' }, 8, null),
    ).toMatchObject({ softwareVideo: true });
    expect(judgeComputer({ gpu_compositing: 'enabled', video_decode: 'enabled' }, 2, null)).toMatchObject({
      logicalCores: 2,
      softwareVideo: false,
    });
    expect(judgeComputer(null, 4, answer)).toEqual({ logicalCores: 4, softwareVideo: false, decodes: null });
    expect(judgeComputer('enabled', 4, answer)).toMatchObject({ softwareVideo: false, decodes: null });
  });
  it('takes the codec answer only where Chromium says how it decodes video', () => {
    expect(judgeComputer({ gpu_compositing: 'enabled', video_decode: 'enabled' }, 4, answer)).toEqual({
      logicalCores: 4,
      softwareVideo: false,
      decodes: answer,
    });
    // A test's status (DRASHTI_TEST_GPU_COMPOSITING) says only how it draws: today's rule alone, as
    // video4k-playback.spec.ts needs ("no automatic 1080p lighter copy replaces the original").
    expect(judgeComputer({ gpu_compositing: 'enabled' }, 4, answer)).toEqual({
      logicalCores: 4,
      softwareVideo: false,
      decodes: null,
    });
  });
});

describe('slow computers keep their copy, whatever Chromium says of codecs', () => {
  const every = (efficient: boolean): DecodeAnswer => ({
    'h264-8': efficient,
    'hevc-8': efficient,
    'hevc-10': efficient,
    'vp9-8': efficient,
    'vp9-10': efficient,
    'av1-8': efficient,
    'av1-10': efficient,
  });
  const machines = [
    { name: 'the whole GPU in software', computer: { logicalCores: 8, softwareVideo: true } },
    { name: 'one core', computer: { logicalCores: 1, softwareVideo: false } },
    { name: 'two cores with a real graphics chip', computer: { logicalCores: 2, softwareVideo: false } },
  ];
  const answers = [
    { name: 'every codec in hardware', decodes: every(true) },
    { name: 'none in hardware', decodes: every(false) },
    { name: 'not known', decodes: null },
  ];
  const files = [
    { codec: 'h264', width: 3840, height: 2160, fps: 60, plan: { width: 1920, height: 1080 } },
    { codec: 'hevc', width: 3840, height: 2160, fps: 25, plan: { width: 1920, height: 1080 } },
    { codec: 'vp9', width: 2560, height: 1440, fps: 30, plan: { width: 1920, height: 1080 } },
    { codec: 'av1', width: 2160, height: 3840, fps: null, plan: { width: 1080, height: 1920 } },
    { codec: 'h264', width: 1920, height: 1200, fps: 60, plan: { width: 1728, height: 1080 } },
    { codec: 'prores', width: 4096, height: 2160, fps: 60, plan: { width: 1920, height: 1012 } },
    { codec: 'h264', width: 1920, height: 1080, fps: 60, plan: null },
  ];
  for (const machine of machines)
    for (const answer of answers)
      it(`${machine.name}, ${answer.name}: today’s copy of every video above 1080p`, () => {
        const computer: ProxyComputer = { ...machine.computer, decodes: answer.decodes };
        for (const file of files) {
          const info = video(file.codec, file.width, file.height);
          expect(proxyPlan(info, computer, file.fps)).toEqual(
            file.plan ? { ...file.plan, target: 'mp4' } : null,
          );
          // The same plan today's rule makes without any codec facts.
          expect(proxyPlan(info, computer, file.fps)).toEqual(proxyPlan(info, machine.computer));
        }
      });
  it('judges a two-core PC with a real graphics chip slow, whatever Chromium says of its codecs', () => {
    const computer = judgeComputer({ gpu_compositing: 'enabled', video_decode: 'enabled' }, 2, every(true));
    expect(computer).toEqual({ logicalCores: 2, softwareVideo: false, decodes: every(true) });
    expect(proxyPlan(video('vp9', 2560, 1440), computer, 30)).toEqual({
      width: 1920,
      height: 1080,
      target: 'mp4',
    });
    expect(proxyPlan(video('h264', 3840, 2160), computer, 60)).toEqual({
      width: 1920,
      height: 1080,
      target: 'mp4',
    });
  });
});
