import type { MediaDetailsResult, PictureTrack } from '../../../../shared/video-and-sound/media-details';
import { setSlowVideoTeller, type SlowVideo } from '../../render/video/slow-video';
import { useNotice } from '../actions';

/*
 * One plain notice when a 4K background loses frames on this computer because it is decoded in software (s60-video4k3,
 * alpha.27). The judge is render/video/slow-video.ts; this window says it only when Chromium says this computer has no
 * hardware decoder for that kind of video at that size: MediaCapabilities' powerEfficient (Chromium asks its GPU video
 * decoders for the codec, profile and size: media_capabilities.cc, kMediaCapabilitiesQueryGpuFactories, on by default).
 * A video decoded by the graphics chip that still loses frames is not this notice's, nor one whose kind is not known.
 * Once a video: never again for it while the window is open. Nothing is converted; the owner chooses what to do.
 */

/** Hex digits of the H.264 profile Chromium's codec string names (avc1.PPCCLL), by FFmpeg's profile name. */
const H264_PROFILES: Readonly<Record<string, string>> = {
  'Constrained Baseline': '42',
  Baseline: '42',
  Main: '4d',
  High: '64',
  'High 10': '6e',
  'High 4:2:2': '7a',
  'High 4:4:4 Predictive': 'f4',
};

/** Its level as FFmpeg reads it ("5.1"), or the one a 4K picture needs at the least: 5.1. */
function levelOf(track: PictureTrack): number {
  const level = Number.parseFloat(track.level ?? '');
  return Number.isFinite(level) && level > 0 ? level : 5.1;
}

const two = (n: number) => String(n).padStart(2, '0');

/**
 * The MIME type a picture track is asked about in MediaCapabilities (its codec, profile, level and bit depth, as
 * Chromium's codec strings put them); null for a kind Chromium does not decode in hardware or that is not known.
 */
export function contentTypeFor(track: PictureTrack): string | null {
  const depth = track.bitDepth ?? 8;
  switch (track.codec) {
    case 'h264': {
      const profile = H264_PROFILES[track.profile ?? 'High'] ?? '64';
      const level = Math.round(levelOf(track) * 10)
        .toString(16)
        .padStart(2, '0');
      return `video/mp4; codecs="avc1.${profile}00${level}"`;
    }
    case 'hevc': {
      const main10 = depth > 8 || track.profile === 'Main 10';
      return `video/mp4; codecs="hvc1.${main10 ? '2.4' : '1.6'}.L${String(Math.round(levelOf(track) * 30))}.B0"`;
    }
    case 'vp9': {
      const profile = Number.parseInt((track.profile ?? '').replace(/\D/gu, ''), 10);
      const vp9Profile = Number.isFinite(profile) ? profile : depth > 8 ? 2 : 0;
      const big = Math.max(track.width, track.height) > 4096;
      const level = big ? 61 : (track.fps ?? 30) > 30 ? 52 : 51;
      return `video/webm; codecs="vp09.${two(vp9Profile)}.${String(level)}.${two(depth)}"`;
    }
    case 'av1': {
      const profile = track.profile === 'High' ? 1 : track.profile === 'Professional' ? 2 : 0;
      const big = Math.max(track.width, track.height) > 4096;
      const level = big ? 16 : (track.fps ?? 30) > 30 ? 13 : 12;
      return `video/mp4; codecs="av01.${String(profile)}.${two(level)}M.${two(depth)}"`;
    }
    case 'vp8':
      return 'video/webm; codecs="vp8"';
    default:
      return null;
  }
}

/** The notice's words: the file, how few of its frames are shown, and what to do. */
export function slowVideoWords(name: string | null, shown: number): string {
  const percent = Math.max(1, Math.min(99, Math.round(shown * 100)));
  const which = name ? `“${name}”` : 'This background';
  return `${which} is a 4K video this computer plays without help from its graphics chip, so only about ${String(percent)}% of its frames are shown. For a smooth picture, use a 1080p copy of it in its place.`;
}

/** What the notice asks of the window: the file's details, Chromium's answer for a kind of video, and the notice. */
export interface SlowVideoNoticeDeps {
  details(mediaId: string): Promise<MediaDetailsResult>;
  decodingInfo(config: MediaDecodingConfiguration): Promise<{ powerEfficient: boolean }>;
  notice(text: string): void;
}

const windowDeps = (): SlowVideoNoticeDeps => ({
  details: (mediaId) => window.drashti.media.details(mediaId),
  decodingInfo: (config) => navigator.mediaCapabilities.decodingInfo(config),
  notice: (text) => {
    useNotice.setState({ text, media: null });
  },
});

/**
 * Whether this computer decodes a slow video's kind in software (true), in hardware (false), or cannot be asked (null:
 * its details unread, a kind not known, Chromium not answering).
 */
export async function decodedInSoftware(
  slow: SlowVideo,
  deps: SlowVideoNoticeDeps,
): Promise<{
  software: boolean | null;
  name: string | null;
}> {
  const result = await deps.details(slow.mediaId).catch(() => null);
  const details = result?.ok ? result.details : null;
  const name = details?.name ?? null;
  const track = details?.read?.pictures[0];
  const contentType = track ? contentTypeFor(track) : null;
  if (!track || !contentType) return { software: null, name };
  try {
    const info = await deps.decodingInfo({
      type: 'file',
      video: {
        contentType,
        width: slow.width,
        height: slow.height,
        bitrate: track.bitRateKbps !== null && track.bitRateKbps > 0 ? track.bitRateKbps * 1000 : 20_000_000,
        framerate: track.fps ?? slow.fps,
      },
    });
    return { software: !info.powerEfficient, name };
  } catch {
    return { software: null, name };
  }
}

/**
 * The operator window, as it opens (operator/main.tsx): told of each large background losing frames here, it says so
 * once a video when that video is decoded in software. Returns its stop.
 */
export function connectSlowVideoNotice(deps: SlowVideoNoticeDeps = windowDeps()): () => void {
  const asked = new Set<string>();
  setSlowVideoTeller((slow) => {
    if (asked.has(slow.mediaId)) return;
    asked.add(slow.mediaId);
    void decodedInSoftware(slow, deps).then(({ software, name }) => {
      if (software === true) deps.notice(slowVideoWords(name, slow.shown));
    });
  });
  return () => {
    setSlowVideoTeller(null);
  };
}
