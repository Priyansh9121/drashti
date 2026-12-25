import { describe, expect, it } from 'vitest';
import { PLAIN_VIDEO_EDIT } from '../../../shared/video-and-sound/video-edit';
import { clipExportArgs } from '../clips/clip-export-plan';
import { combinePlan, type CombineInput } from '../combine/combine-plan';
import { editPlan } from '../edit/edit-plan';
import { convertArgs, keyframeGapArgs, parseFfmpegInfo, type MediaInfo } from '../plan/plan';
import { proxyArgs } from '../lighter-copies/proxy-plan';

/*
 * A keyframe about every 2 s in every video Drashti encodes with x264 (a28-seek, alpha.28 item 18). x264's own
 * default is one every 250 frames (10 s at 25 fps), and a 15 s jump decodes every frame from the keyframe before
 * where it lands: on a slower computer's decoder Drashti's own copies stood still the longest. Copies of the picture
 * as it is (stream copy) and VP9 encodes are left as they were.
 */

/** The two numbers after -g and -keyint_min, or null where the command has none. */
function interval(args: readonly string[]): { most: string; least: string } | null {
  const g = args.indexOf('-g');
  const min = args.indexOf('-keyint_min');
  if (g < 0 && min < 0) return null;
  return { most: args[g + 1] ?? '', least: args[min + 1] ?? '' };
}

function words(rate: string, size = '1920x1080'): string {
  return [
    "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'placeholder.mp4':",
    '  Duration: 00:01:30.00, start: 0.000000, bitrate: 8000 kb/s',
    `  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(progressive), ${size} [SAR 1:1 DAR 16:9], 7800 kb/s, ${rate} fps, ${rate} tbr, 90k tbn (default)`,
    '  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s (default)',
  ].join('\n');
}

const picture = (fps?: number): NonNullable<MediaInfo['video']> => ({
  codec: 'h264',
  pixFmt: 'yuv420p',
  width: 1920,
  height: 1080,
  still: false,
  ...(fps === undefined ? {} : { fps }),
});
const info = (fps?: number, codec = 'h264', pixFmt = 'yuv420p'): MediaInfo => ({
  container: 'matroska,webm',
  durationMs: 90_000,
  video: { ...picture(fps), codec, pixFmt },
  audio: { codec: 'aac' },
});

describe('a keyframe about every 2 s in Drashti’s own x264 encodes (a28-seek)', () => {
  it('reads a video’s frame rate from FFmpeg’s words, and none for a still', () => {
    expect(parseFfmpegInfo(words('25')).video?.fps).toBe(25);
    expect(parseFfmpegInfo(words('29.97')).video?.fps).toBe(29.97);
    expect(parseFfmpegInfo(words('59.94')).video?.fps).toBe(59.94);
    const still = parseFfmpegInfo(
      [
        "Input #0, png_pipe, from 'placeholder.png':",
        '  Stream #0:0: Video: png, rgb24(pc), 64x48, 25 tbn',
      ].join('\n'),
    );
    expect(still.video?.still).toBe(true);
    expect(still.video?.fps).toBeUndefined();
  });

  it('asks twice the frame rate as the longest gap and the frame rate as the shortest, 30 a second when unknown', () => {
    expect(keyframeGapArgs(25)).toEqual(['-g', '50', '-keyint_min', '25']);
    expect(keyframeGapArgs(29.97)).toEqual(['-g', '60', '-keyint_min', '30']);
    expect(keyframeGapArgs(30)).toEqual(['-g', '60', '-keyint_min', '30']);
    expect(keyframeGapArgs(59.94)).toEqual(['-g', '120', '-keyint_min', '60']);
    for (const unknown of [undefined, null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(keyframeGapArgs(unknown)).toEqual(['-g', '60', '-keyint_min', '30']);
    // Never scene cuts off: x264 still adds its own keyframe at a cut.
    expect(keyframeGapArgs(25)).not.toContain('-sc_threshold');
  });

  it('a converted copy re-encoded to MP4 carries it; a picture copied as it is, and a VP9 copy, do not', () => {
    const encoded = convertArgs('mp4', '/in.mkv', '/out.mp4', info(25, 'mpeg4'));
    expect(encoded).toContain('libx264');
    expect(interval(encoded)).toEqual({ most: '50', least: '25' });
    expect(interval(convertArgs('mp4', '/in.avi', '/out.mp4', info(undefined, 'mpeg4')))).toEqual({
      most: '60',
      least: '30',
    });
    // An H.264 picture in a container it can be copied from is copied, not encoded: nothing to ask.
    const copied = convertArgs('mp4', '/in.mkv', '/out.mp4', info(25));
    expect(copied).toContain('copy');
    expect(interval(copied)).toBeNull();
    expect(
      interval(convertArgs('webm-alpha', '/in.mov', '/out.webm', info(25, 'prores', 'yuva444p10le'))),
    ).toBeNull();
  });

  it('a lighter playing copy (display copy) carries it at its own frame rate', () => {
    // Its frame rate is read from the same FFmpeg words as the one the service hands it (frameRateOf).
    const big: MediaInfo = { ...info(59.94), video: { ...picture(59.94), width: 3840, height: 2160 } };
    const args = proxyArgs('/in.mp4', '/out.mp4', big, { logicalCores: 2, softwareVideo: false }, 59.94);
    expect(args).toContain('libx264');
    expect(interval(args)).toEqual({ most: '120', least: '60' });
  });

  it('an edited video carries it at the frame rate it is made at (its speed too); a transparent one (VP9) does not', () => {
    const plain = editPlan({
      file: '/in.mp4',
      recipe: PLAIN_VIDEO_EDIT,
      info: info(25),
      identity: 'placeholder',
    });
    expect(interval(plain.args('/out.mp4'))).toEqual({ most: '50', least: '25' });
    const fast = editPlan({
      file: '/in.mp4',
      recipe: { ...PLAIN_VIDEO_EDIT, speed: 2 },
      info: info(25),
      identity: 'placeholder',
    });
    expect(interval(fast.args('/out.mp4'))).toEqual({ most: '100', least: '50' });
    const clear = editPlan({
      file: '/in.webm',
      recipe: PLAIN_VIDEO_EDIT,
      info: info(25, 'vp9', 'yuva420p'),
      identity: 'placeholder',
    });
    expect(clear.target).toBe('webm');
    expect(interval(clear.args('/out.webm'))).toBeNull();
  });

  it('an exported clip carries it, one part or joined parts; a WebM clip does not', () => {
    const base = {
      source: '/in.mp4',
      startMs: 1000,
      endMs: 20_000,
      shape: 'source' as const,
      info: info(29.97),
    };
    expect(interval(clipExportArgs(base, '/clip.mp4'))).toEqual({ most: '60', least: '30' });
    const joined = clipExportArgs(
      {
        ...base,
        parts: [
          { startMs: 1000, endMs: 5000 },
          { startMs: 10_000, endMs: 20_000 },
        ],
      },
      '/clip.mp4',
    );
    expect(joined).toContain('libx264');
    expect(interval(joined)).toEqual({ most: '60', least: '30' });
    expect(interval(clipExportArgs({ ...base, container: 'webm' }, '/clip.webm'))).toBeNull();
  });

  it('a combined video carries it at the combined frame rate', () => {
    const input = (file: string, rate: string): CombineInput => ({
      file,
      info: info(Number(rate)),
      words: words(rate),
    });
    const made = (rate: string) =>
      combinePlan([input('/a.mp4', rate), input('/b.mp4', '25')])
        .pieces.filter((piece) => piece.kind === 'make')
        .map((piece) => interval(piece.args('/out.mp4', 'libx264', 1)));
    expect(made('25').length).toBeGreaterThan(0);
    for (const each of made('25')) expect(each).toEqual({ most: '50', least: '25' });
    for (const each of made('29.97')) expect(each).toEqual({ most: '60', least: '30' });
  });
});
