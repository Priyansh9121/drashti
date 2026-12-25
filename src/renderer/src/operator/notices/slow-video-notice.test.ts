import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaDetailsResult, PictureTrack } from '../../../../shared/video-and-sound/media-details';
import type { SlowVideo } from '../../render/video/slow-video';
import type * as NoticeModule from './slow-video-notice';
import type * as RenderModule from '../../render/video/slow-video';

/*
 * s60-video4k3: the operator's one notice for a 4K background losing frames because this computer decodes it in
 * software. Chromium's answers are stood in for by numbers and booleans; no file is read.
 */

type Module = typeof NoticeModule;
type Render = typeof RenderModule;
let notice: Module;
let render: Render;

beforeEach(async () => {
  vi.resetModules();
  // The operator actions load with the bridge window and no document (as actions-import.test.ts).
  vi.stubGlobal('window', { drashti: { engine: { dispatch: vi.fn() } } });
  vi.stubGlobal('document', undefined);
  notice = await import('./slow-video-notice');
  render = await import('../../render/video/slow-video');
});
afterEach(() => {
  render.setSlowVideoTeller(null);
  vi.unstubAllGlobals();
});

const track = (over: Partial<PictureTrack>): PictureTrack => ({
  codec: 'vp9',
  codecName: 'VP9',
  profile: 'Profile 0',
  level: null,
  pixFmt: 'yuv420p',
  bitDepth: 8,
  chroma: '4:2:0',
  hdr: null,
  alpha: false,
  width: 3840,
  height: 2160,
  sar: null,
  dar: null,
  fps: 30,
  scan: 'progressive',
  bitRateKbps: 20_000,
  language: null,
  title: null,
  ...over,
});

describe('the kind of video asked about', () => {
  it('is the codec string the CI probe asked with, for each kind it played', () => {
    expect(notice.contentTypeFor(track({ codec: 'h264', profile: 'High', level: '5.1' }))).toBe(
      'video/mp4; codecs="avc1.640033"',
    );
    expect(notice.contentTypeFor(track({ codec: 'h264', profile: 'High', level: '4' }))).toBe(
      'video/mp4; codecs="avc1.640028"',
    );
    expect(notice.contentTypeFor(track({ codec: 'vp9' }))).toBe('video/webm; codecs="vp09.00.51.08"');
    expect(notice.contentTypeFor(track({ codec: 'vp9', fps: 60 }))).toBe(
      'video/webm; codecs="vp09.00.52.08"',
    );
    expect(notice.contentTypeFor(track({ codec: 'av1', profile: 'Main' }))).toBe(
      'video/mp4; codecs="av01.0.12M.08"',
    );
    expect(notice.contentTypeFor(track({ codec: 'hevc', profile: 'Main', level: '5.1' }))).toBe(
      'video/mp4; codecs="hvc1.1.6.L153.B0"',
    );
  });
  it('names the profile and bit depth a hardware decoder is chosen by', () => {
    expect(notice.contentTypeFor(track({ codec: 'h264', profile: 'Main', level: null }))).toBe(
      'video/mp4; codecs="avc1.4d0033"',
    );
    expect(
      notice.contentTypeFor(track({ codec: 'hevc', profile: 'Main 10', bitDepth: 10, level: '5.1' })),
    ).toBe('video/mp4; codecs="hvc1.2.4.L153.B0"');
    expect(notice.contentTypeFor(track({ codec: 'vp9', profile: 'Profile 2', bitDepth: 10 }))).toBe(
      'video/webm; codecs="vp09.02.51.10"',
    );
    expect(notice.contentTypeFor(track({ codec: 'av1', profile: 'Main', bitDepth: 10, fps: 60 }))).toBe(
      'video/mp4; codecs="av01.0.13M.10"',
    );
    expect(notice.contentTypeFor(track({ codec: 'av1', width: 7680, height: 4320 }))).toBe(
      'video/mp4; codecs="av01.0.16M.08"',
    );
    expect(notice.contentTypeFor(track({ codec: 'vp8' }))).toBe('video/webm; codecs="vp8"');
  });
  it('is none for a kind Chromium has no hardware decoder for here, or does not play', () => {
    expect(notice.contentTypeFor(track({ codec: 'prores' }))).toBe(null);
    expect(notice.contentTypeFor(track({ codec: 'mpeg2video' }))).toBe(null);
  });
});

describe('the notice’s words', () => {
  it('name the file, the share of its frames shown, and what to do', () => {
    expect(notice.slowVideoWords('Mandir aarti 4K', 0.676)).toBe(
      '“Mandir aarti 4K” is a 4K video this computer plays without help from its graphics chip, so only about 68% of its frames are shown. For a smooth picture, use a 1080p copy of it in its place.',
    );
    expect(notice.slowVideoWords(null, 0.502)).toMatch(
      /^This background is a 4K video .* about 50% of its frames/u,
    );
  });
  it('never say 0% or 100%', () => {
    expect(notice.slowVideoWords('a', 0.001)).toContain('about 1%');
    expect(notice.slowVideoWords('a', 0.999)).toContain('about 99%');
  });
});

const SLOW: SlowVideo = { mediaId: 'media-1', width: 3840, height: 2160, fps: 59.7, shown: 0.597 };

const found = (picture: PictureTrack | null, name = 'Sabha opening 4K'): MediaDetailsResult => ({
  ok: true,
  details: {
    mediaId: 'media-1',
    name,
    kind: 'video',
    bytes: 1,
    libraryDurationMs: 60_000,
    importedAt: null,
    importedFrom: null,
    inDrashti: { state: 'plays' },
    read: picture
      ? {
          container: 'WebM',
          durationMs: 60_000,
          bitRateKbps: 20_000,
          title: null,
          pictures: [picture],
          sounds: [],
          captions: [],
          cover: null,
          chapters: 0,
        }
      : null,
    problem: picture ? null : 'not read',
  },
});

/** A window's answers stood in for: its details, Chromium's power-efficient answer, and the notices it said. */
function deps(o: { details?: MediaDetailsResult | Error; powerEfficient?: boolean | Error }) {
  const said: string[] = [];
  const asked: MediaDecodingConfiguration[] = [];
  return {
    said,
    asked,
    deps: {
      details: vi.fn((): Promise<MediaDetailsResult> => {
        const d = o.details ?? found(track({ codec: 'vp9', fps: 60 }));
        return d instanceof Error ? Promise.reject(d) : Promise.resolve(d);
      }),
      decodingInfo: vi.fn((config: MediaDecodingConfiguration) => {
        asked.push(config);
        const p = o.powerEfficient ?? false;
        return p instanceof Error ? Promise.reject(p) : Promise.resolve({ powerEfficient: p });
      }),
      notice: (text: string) => {
        said.push(text);
      },
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the operator window told of a large background losing frames', () => {
  it('says it once when this computer decodes that kind in software, asking Chromium about its own kind and size', async () => {
    const d = deps({ powerEfficient: false });
    notice.connectSlowVideoNotice(d.deps);
    render.slowVideoTeller()?.(SLOW);
    await settle();
    expect(d.said).toEqual([notice.slowVideoWords('Sabha opening 4K', 0.597)]);
    expect(d.asked).toEqual([
      {
        type: 'file',
        video: {
          contentType: 'video/webm; codecs="vp09.00.52.08"',
          width: 3840,
          height: 2160,
          bitrate: 20_000_000,
          framerate: 60,
        },
      },
    ]);
    // The same video again (another copy, or later): nothing more, nothing asked.
    render.slowVideoTeller()?.(SLOW);
    await settle();
    expect(d.said).toHaveLength(1);
    expect(d.deps.details).toHaveBeenCalledTimes(1);
    // Another video is its own.
    render.slowVideoTeller()?.({ ...SLOW, mediaId: 'media-2' });
    await settle();
    expect(d.said).toHaveLength(2);
  });
  it('says nothing when the graphics chip decodes it (power efficient)', async () => {
    const d = deps({ powerEfficient: true });
    notice.connectSlowVideoNotice(d.deps);
    render.slowVideoTeller()?.(SLOW);
    await settle();
    expect(d.said).toEqual([]);
  });
  it('says nothing when it cannot tell: details unread or refused, a kind not known, Chromium not answering', async () => {
    for (const o of [
      { details: new Error('no bridge') },
      { details: { ok: false as const, message: 'Only the operator window can read a file’s information.' } },
      { details: found(null) },
      { details: found(track({ codec: 'prores' })) },
      { powerEfficient: new Error('not supported') },
    ]) {
      const d = deps(o);
      notice.connectSlowVideoNotice(d.deps);
      render.slowVideoTeller()?.(SLOW);
      await settle();
      expect(d.said, JSON.stringify(o)).toEqual([]);
    }
    const unknown = deps({ details: found(track({ codec: 'prores' })) });
    notice.connectSlowVideoNotice(unknown.deps);
    render.slowVideoTeller()?.(SLOW);
    await settle();
    expect(unknown.asked, 'nothing asked of a kind not known').toEqual([]);
  });
  it('falls back to the measured frame rate and a 20 Mb/s guess when the file says neither', async () => {
    const d = deps({ details: found(track({ codec: 'av1', fps: null, bitRateKbps: null })) });
    notice.connectSlowVideoNotice(d.deps);
    render.slowVideoTeller()?.(SLOW);
    await settle();
    expect(d.asked[0]?.video).toMatchObject({ framerate: 59.7, bitrate: 20_000_000 });
  });
  it('stops listening when stopped', () => {
    const stop = notice.connectSlowVideoNotice(deps({}).deps);
    expect(render.slowVideoTeller()).not.toBe(null);
    stop();
    expect(render.slowVideoTeller()).toBe(null);
  });
});
