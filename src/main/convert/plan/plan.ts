import { type LibraryKind, libraryInput } from '../../media/playing/ffmpeg-input';
import { fileTimes, streamLines } from '../../media/playing/ffmpeg-words';
import type { HevcKinds } from './plays-hevc';

/*
 * What a file Drashti cannot play becomes, and how FFmpeg makes it:
 *
 * - a video: H.264 in MP4 (with AAC sound), which every computer plays;
 * - a video with transparency (ProRes 4444, Animation, PNG frames): VP9 in
 *   WebM with its alpha kept, so a lower third stays see-through;
 * - a picture (HEIC, TIFF): JPEG, or PNG when it has transparency;
 * - a sound Chromium cannot play (AIFF, ADPCM WAV, WMA): AAC in M4A.
 *
 * What the file holds comes from FFmpeg reading it (`ffmpeg -i`), not from
 * its name.
 *
 * Session 50: every video and sound is read so at import, and what Drashti's
 * player cannot play (its container, its picture or its sound: PLAYER says
 * what it plays) is converted by itself. A picture that plays (H.264) is
 * copied as it is, so an MKV whose sound is AC-3 only has its sound made again.
 */

export type ConvertTarget = 'mp4' | 'webm-alpha' | 'jpeg' | 'png' | 'm4a';

export const TARGET_EXT: Record<ConvertTarget, string> = {
  mp4: 'mp4',
  'webm-alpha': 'webm',
  jpeg: 'jpg',
  png: 'png',
  m4a: 'm4a',
};

/**
 * What a conversion's source may be read as, by what it makes (chooseTarget): a picture from a picture, a video
 * from a video, a sound from a sound or from a "video" that is only sound (a WMA, say). The lead's X04.
 */
const TARGET_READS: Record<ConvertTarget, [LibraryKind, ...LibraryKind[]]> = {
  mp4: ['video'],
  'webm-alpha': ['video'],
  jpeg: ['image'],
  png: ['image'],
  m4a: ['video', 'audio'],
};

/** What the converted file is, for people. */
export const TARGET_FORMAT: Record<ConvertTarget, string> = {
  mp4: 'H.264 video (MP4), converted by Drashti',
  'webm-alpha': 'VP9 video with transparency (WebM), converted by Drashti',
  jpeg: 'JPEG picture, converted by Drashti',
  png: 'PNG picture, converted by Drashti',
  m4a: 'AAC sound file (M4A), converted by Drashti',
};

export interface MediaInfo {
  /**
   * The container, by FFmpeg's name for it ("matroska,webm", "mov,mp4,m4a,3gp,3g2,mj2", "avi"; Session 50);
   * null when FFmpeg could not open the file, and left out where it was not read.
   */
  container?: string | null;
  durationMs: number | null;
  /**
   * Its first picture. `interlaced` (alpha.20, x47): FFmpeg says its fields come one after the other ("top first",
   * "bottom first"); left out for a progressive picture, or one FFmpeg says nothing of.
   */
  video: {
    codec: string;
    pixFmt: string;
    width: number;
    height: number;
    still: boolean;
    interlaced?: true;
    /** The file leaves its colours out, or all but the first of the three: what they are taken to be (alpha.31). */
    coloursTaken?: 'bt709' | 'smpte170m';
    /**
     * Frames a second, as FFmpeg says ("29.97 fps"; a28-seek): what Drashti's own x264 encodes time their keyframes
     * by (keyframeGapArgs). Left out for a still, or where FFmpeg gives none.
     */
    fps?: number;
  } | null;
  audio: { codec: string } | null;
}

/** Pixel formats that carry transparency. */
const ALPHA = /^(yuva|rgba|bgra|argb|abgr|gbrap|ya8|ya16|rgb32|bgr32)/u;

export const hasAlpha = (info: MediaInfo): boolean => (info.video ? ALPHA.test(info.video.pixFmt) : false);

/** What `ffmpeg -i <file>` says about it (its message on stderr). */
export function parseFfmpegInfo(text: string): MediaInfo {
  // "Input #0, matroska,webm, from '/path/clip.mkv':" (the first ", from '" ends the name; the path may hold one).
  const container = /^Input #\d+, (.+?), from '/mu.exec(text)?.[1] ?? null;
  const durationMs = fileTimes(text).lengthMs;
  let video: MediaInfo['video'] = null;
  let audio: MediaInfo['audio'] = null;
  /** What `video` holds is a cover picture: the moving picture after it takes its place. */
  let cover = false;
  for (const line of streamLines(text)) {
    // A HEIC's tiles come as a stream group: it is one picture, the size of the grid.
    const group = /Stream group #\S+ Tile Grid: (\w+)\b[^,]*, (\w+)\b(?:\([^)]*\))?, (\d+)x(\d+)/u.exec(line);
    if (group && !video) {
      video = {
        codec: group[1] ?? '',
        pixFmt: group[2] ?? '',
        width: Number(group[3]),
        height: Number(group[4]),
        still: true,
      };
      continue;
    }
    // Whole words only (\b): a hostile file's long ones were tried cut in every place, for as long as it liked.
    // Its pixels' brackets may hold one more pair: "yuv420p(tv, top coded first (swapped))".
    const v = /Stream #\S+: Video: (\w+)\b[^,]*, (\w+)\b(?:\(((?:[^()]|\([^()]*\))*)\))?, (\d+)x(\d+)/u.exec(
      line,
    );
    const attached = line.includes('attached pic');
    if (v && (!video || (cover && !attached))) {
      cover = attached;
      // A picture is one frame: no frame rate, or a cover picture ("attached pic").
      const still = attached || !/fps|tbr/u.test(line) || line.includes('Main Still Picture');
      // Interlaced (alpha.20): its fields in turn, the top's or the bottom's first.
      const interlaced = /(^|, )(top|bottom)\b/u.test(v[3] ?? '');
      // Its colours: one name for all three ("bt709"), or "matrix/primaries/transfer", "unknown" for one left out.
      // With none said a player takes HD's from 720 lines on, and SD's below; of a VP9 or AV1 HD's at every height. One
      // named alone counts, but not of a VP8 or AV1 (each measured in Electron 44, 26 Dec 2026).
      const colours = /(?:^|, )((?:bt|fcc|smpte)[^,]*|[^,]*\/[^,]*)/u.exec(v[3] ?? '')?.[1];
      const codec = v[1] ?? '';
      const named = /^(bt709|bt470bg|smpte170m)\/unknown\/unknown$/u.exec(colours ?? '')?.[1];
      const counts = named !== undefined && codec !== 'vp8' && codec !== 'av1';
      const hd = counts ? named === 'bt709' : codec === 'vp9' || codec === 'av1' || Number(v[5]) >= 720;
      const taken = (v[2] ?? '').startsWith('yuv') && (named ?? !colours);
      // Its frame rate (a28-seek): "25 fps", "29.97 fps", "1k fps".
      const rate = /, (\d+(?:\.\d+)?)(k?) fps\b/u.exec(line);
      const fps = rate ? Number(rate[1]) * (rate[2] ? 1000 : 1) : NaN;
      video = {
        codec,
        pixFmt: v[2] ?? '',
        width: Number(v[4]),
        height: Number(v[5]),
        still,
        ...(interlaced ? { interlaced: true as const } : {}),
        ...(taken ? { coloursTaken: hd ? ('bt709' as const) : ('smpte170m' as const) } : {}),
        ...(!still && Number.isFinite(fps) && fps > 0 ? { fps } : {}),
      };
      continue;
    }
    const a = /Stream #\S+: Audio: (\w+)/u.exec(line);
    if (a && !audio) audio = { codec: a[1] ?? '' };
  }
  return { container, durationMs, video, audio };
}

/**
 * What Drashti's player plays (Session 50): Chromium's own media in Electron 44, by FFmpeg's names, as data.
 * A file plays when its container is one of these, and its picture and its sound (the first of each) too.
 * Anything else is converted by itself at import (atImport).
 */
export const PLAYER = {
  /** MP4, MOV, M4A, 3GP and F4V; MKV and WebM; Ogg; MP3; WAV; FLAC; AAC (ADTS). */
  containers: new Set(['mov,mp4,m4a,3gp,3g2,mj2', 'matroska,webm', 'ogg', 'mp3', 'wav', 'flac', 'aac']),
  /** Pictures: H.264 (8-bit 4:2:0 only, as h264PixelFormats says), VP8, VP9 and AV1. */
  video: new Set(['h264', 'vp8', 'vp9', 'av1']),
  /** The H.264 Chromium decodes: 8-bit 4:2:0 (10-bit or 4:2:2 H.264 plays black). */
  h264PixelFormats: new Set(['yuv420p', 'yuvj420p']),
  /**
   * The largest H.264 picture it draws everywhere (alpha.20, x47; x46's probe x46-1120-112649-63694: an 8K one went up
   * and was never drawn on Windows): 4096 × 2304's pixels (level 5.2's largest), and no side over 4096. A larger one is
   * converted by itself to a copy no taller than `fitHeight` (the lead's call: 2160p).
   */
  h264Largest: { pixels: 4096 * 2304, side: 4096 },
  fitHeight: 2160,
  /**
   * HEVC plays where the computer decodes it: Chromium says (convert/plan/plays-hevc.ts, asked in a page of its own), and
   * since Session 51 the import is told, which converts it by itself where it cannot.
   */
  hevc: 'hevc',
  /** Sounds: AAC, MP3, Opus, Vorbis, FLAC and uncompressed (PCM) sound. AC-3, E-AC-3 and DTS play silent. */
  audio: new Set([
    'aac',
    'mp3',
    'opus',
    'vorbis',
    'flac',
    'pcm_u8',
    'pcm_s16le',
    'pcm_s24le',
    'pcm_s32le',
    'pcm_f32le',
    'pcm_s16be',
    'pcm_s24be',
    'pcm_alaw',
    'pcm_mulaw',
  ]),
};

/** What an import does with a video or sound file, from what FFmpeg read in it (Session 50). */
export type AtImport =
  /** It plays as it is: never converted. */
  | 'plays'
  /** Drashti's player cannot play it (its container, its picture or its sound): converted by itself. */
  | 'convert'
  /**
   * HEVC where this computer plays it, or before that is known: it plays as it is, and the window offers Convert
   * where it cannot. Where it is known not to play (Session 51), HEVC is 'convert'.
   */
  | 'hevc'
  /** FFmpeg found no picture or sound in it to play: its own header decides, as before (import/media/probe.ts). */
  | 'unread';

/** A video file's moving picture: not a sound file's, nor one frame (an MP3's cover). */
const pictureOf = (kind: 'video' | 'audio', info: MediaInfo): MediaInfo['video'] =>
  kind === 'video' && info.video && !info.video.still ? info.video : null;

/**
 * An H.264 picture larger than Drashti's player draws everywhere (alpha.20, x47): more pixels than 4096 × 2304, or a
 * side over 4096 (an 8K video). A 4K one, a phone's upright 4K one and DCI 4K play as they are.
 */
export function tooLarge(video: { codec: string; width: number; height: number }): boolean {
  return (
    video.codec === 'h264' &&
    (video.width * video.height > PLAYER.h264Largest.pixels ||
      Math.max(video.width, video.height) > PLAYER.h264Largest.side)
  );
}

/**
 * Whether the player shows this picture: yes, no, or only where the computer decodes HEVC. An interlaced picture
 * (alpha.20, the owner's "Yes, all A", P6 (b)) is made into a smooth progressive copy by itself, whatever its codec.
 */
function pictureVerdict(video: NonNullable<MediaInfo['video']>): 'plays' | 'no' | 'hevc' {
  if (video.interlaced) return 'no';
  if (video.codec === PLAYER.hevc) return 'hevc';
  if (!PLAYER.video.has(video.codec)) return 'no';
  if (video.codec !== 'h264') return 'plays';
  return PLAYER.h264PixelFormats.has(video.pixFmt) && !tooLarge(video) ? 'plays' : 'no';
}

/**
 * HEVC's kind, by its picture's pixel format (what a decoder needs; Session 60, x36): Main is 8-bit 4:2:0 (an
 * iPhone's HEVC with alpha too: its picture is Main, its alpha a layer beside it), Main 10 is 10-bit 4:2:0 (HDR too),
 * and anything else (4:2:2, 4:4:4, 12-bit, monochrome: a camera's or an editor's) is the Range Extensions.
 */
export function hevcKindOf(pixFmt: string): 'main' | 'main10' | 'rext' {
  if (pixFmt === 'yuv420p' || pixFmt === 'yuvj420p' || pixFmt === 'yuva420p') return 'main';
  if (pixFmt === 'yuv420p10le' || pixFmt === 'yuv420p10be') return 'main10';
  return 'rext';
}

/**
 * Whether this computer plays an HEVC picture (Session 51; its kind since Session 60, x36): no where it plays no
 * HEVC; where it plays HEVC, its kind as Chromium said (Main always; Main 10 and the Range Extensions as asked, a
 * computer that plays HEVC's Main playing one of these as sound only where it cannot); null while not known.
 */
function hevcPlays(
  video: NonNullable<MediaInfo['video']>,
  playsHevc: boolean | null,
  kinds: HevcKinds | null,
): boolean | null {
  if (playsHevc !== true || kinds === null) return playsHevc;
  const hevcKind = hevcKindOf(video.pixFmt);
  return hevcKind === 'main' || (hevcKind === 'main10' ? kinds.main10 : kinds.rext);
}

/**
 * What an import does with a video or sound file Drashti took, from what FFmpeg read in it (Session 50), and
 * whether this computer plays HEVC (Session 51: Chromium's answer; null while it is not known) and HEVC's other kinds
 * (Session 60, x36: Main 10 and the Range Extensions, as Chromium said with that answer; null while not known, every
 * kind then as the answer says).
 */
export function atImport(
  kind: 'video' | 'audio',
  info: MediaInfo,
  playsHevc: boolean | null = null,
  hevcKinds: HevcKinds | null = null,
): AtImport {
  const picture = pictureOf(kind, info);
  if ((!picture && !info.audio) || chooseTarget(kind, info) === null) return 'unread';
  const shown = picture ? pictureVerdict(picture) : 'plays';
  const opens = PLAYER.containers.has(info.container ?? '');
  const heard = info.audio === null || PLAYER.audio.has(info.audio.codec);
  const hevcCannot =
    shown === 'hevc' && picture !== null && hevcPlays(picture, playsHevc, hevcKinds) === false;
  // No length (a recording cut off, or a browser's): the player cannot jump in it, send it round or say when it ends.
  const endless = picture !== null && info.durationMs === null;
  if (!opens || shown === 'no' || !heard || hevcCannot || endless) return 'convert';
  return shown === 'hevc' ? 'hevc' : 'plays';
}

/** Containers for people, and the codecs that are their own (named once: "AC-3 sound file"). */
export const CONTAINERS: Record<string, { name: string; own?: readonly string[] }> = {
  'matroska,webm': { name: 'Matroska' },
  'mov,mp4,m4a,3gp,3g2,mj2': { name: 'MP4' },
  avi: { name: 'AVI' },
  asf: {
    name: 'Windows Media',
    own: ['wmv1', 'wmv2', 'wmv3', 'vc1', 'wmav1', 'wmav2', 'wmapro', 'wmalossless', 'wmavoice'],
  },
  flv: { name: 'Flash video', own: ['flv1'] },
  mpegts: { name: 'MPEG transport stream' },
  mpeg: { name: 'DVD-style MPEG' },
  mxf: { name: 'MXF' },
  dv: { name: 'DV', own: ['dvvideo'] },
  ogg: { name: 'Ogg' },
  aiff: { name: 'AIFF' },
  au: { name: 'AU' },
  caf: { name: 'CAF' },
  wav: { name: 'WAV' },
  w64: { name: 'Wave64' },
  flac: { name: 'FLAC', own: ['flac'] },
  mp3: { name: 'MPEG audio', own: ['mp1', 'mp2', 'mp3'] },
  aac: { name: 'ADTS', own: ['aac'] },
  ac3: { name: 'AC-3', own: ['ac3'] },
  eac3: { name: 'E-AC-3', own: ['eac3'] },
  dts: { name: 'DTS', own: ['dts'] },
  wv: { name: 'WavPack', own: ['wavpack'] },
  ape: { name: 'Monkey’s Audio', own: ['ape'] },
  amr: { name: 'AMR', own: ['amr_nb', 'amr_wb'] },
  tta: { name: 'TTA', own: ['tta'] },
  rm: { name: 'RealMedia', own: ['rv10', 'rv20', 'rv30', 'rv40', 'cook', 'sipr', 'ra_144', 'ra_288'] },
};

/** The ISO and Matroska families by the file's own extension: a .mov is QuickTime, a .webm WebM. */
export const BY_EXTENSION: Record<string, string> = {
  mov: 'QuickTime',
  qt: 'QuickTime',
  m4a: 'M4A',
  m4b: 'M4A',
  m4r: 'M4A',
  '3gp': '3GP',
  '3g2': '3GP',
  f4v: 'F4V',
  webm: 'WebM',
  weba: 'WebM',
};

export const PICTURE_NAMES: Record<string, string> = {
  h264: 'H.264',
  hevc: 'HEVC (H.265)',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
  mpeg4: 'MPEG-4 Part 2',
  msmpeg4v1: 'MPEG-4 Part 2 (Microsoft)',
  msmpeg4v2: 'MPEG-4 Part 2 (Microsoft)',
  msmpeg4v3: 'MPEG-4 Part 2 (Microsoft)',
  h263: 'H.263',
  mpeg1video: 'MPEG-1',
  mpeg2video: 'MPEG-2',
  theora: 'Theora',
  prores: 'ProRes',
  dnxhd: 'DNxHD',
  mjpeg: 'Motion JPEG',
  wmv1: 'Windows Media',
  wmv2: 'Windows Media',
  wmv3: 'Windows Media',
  vc1: 'VC-1',
  flv1: 'Flash (Sorenson Spark)',
  dvvideo: 'DV',
  cinepak: 'Cinepak',
  rv10: 'RealVideo',
  rv20: 'RealVideo',
  rv30: 'RealVideo',
  rv40: 'RealVideo',
  png: 'PNG frames',
  qtrle: 'Animation (RLE)',
  hap: 'HAP',
  cfhd: 'CineForm',
  rawvideo: 'uncompressed',
  v210: 'uncompressed',
  svq1: 'Sorenson Video',
  svq3: 'Sorenson Video 3',
};

export const SOUND_NAMES: Record<string, string> = {
  aac: 'AAC',
  mp3: 'MP3',
  mp2: 'MP2',
  mp1: 'MP1',
  opus: 'Opus',
  vorbis: 'Vorbis',
  flac: 'FLAC',
  ac3: 'AC-3',
  eac3: 'E-AC-3',
  dts: 'DTS',
  truehd: 'TrueHD',
  mlp: 'MLP',
  alac: 'Apple Lossless',
  wmav1: 'Windows Media Audio',
  wmav2: 'Windows Media Audio',
  wmapro: 'Windows Media Audio Pro',
  wmalossless: 'Windows Media Audio Lossless',
  wmavoice: 'Windows Media Voice',
  amr_nb: 'AMR',
  amr_wb: 'AMR wideband',
  ape: 'Monkey’s Audio',
  wavpack: 'WavPack',
  tta: 'TTA',
  cook: 'RealAudio',
  sipr: 'RealAudio',
  ra_144: 'RealAudio',
  ra_288: 'RealAudio',
  speex: 'Speex',
  gsm: 'GSM',
};

const soundName = (codec: string): string =>
  SOUND_NAMES[codec] ??
  (codec.startsWith('pcm_') ? 'uncompressed' : codec.startsWith('adpcm_') ? 'ADPCM' : codec);

/** Pictures by FFmpeg's names for them (Session 55, Part 5). */
const PICTURE_FORMATS: Record<string, string> = {
  hevc: 'HEIC photo',
  av1: 'AVIF picture',
  tiff: 'TIFF picture',
  targa: 'Targa picture',
  psd: 'Photoshop picture (PSD)',
  jpeg2000: 'JPEG 2000 picture',
  mjpeg: 'JPEG picture',
  png: 'PNG picture',
  apng: 'PNG picture',
  gif: 'GIF picture',
  bmp: 'BMP picture',
  webp: 'WebP picture',
};

/** What a picture is, for people (Session 55, Part 5), from what FFmpeg read: "Targa picture". */
export function describePicture(info: MediaInfo): string {
  const codec = info.video?.codec ?? '';
  return PICTURE_FORMATS[codec] ?? (codec ? `${codec} picture` : 'picture');
}

/**
 * What a video or sound file is, for people (Session 50: the import report and the media list), from what
 * FFmpeg read: "H.264 video with AC-3 sound (Matroska)", "Windows Media Audio sound file", "AIFF sound file".
 * HEVC is named so (shared/video-and-sound/convert.ts's isHevc reads it).
 */
export function describeMedia(kind: 'video' | 'audio', info: MediaInfo, ext: string): string {
  const family = info.container ? CONTAINERS[info.container] : undefined;
  const own = (codec: string) => family?.own?.includes(codec) ?? false;
  const where = BY_EXTENSION[ext.toLowerCase()] ?? family?.name ?? info.container ?? 'unknown';
  const picture = pictureOf(kind, info);
  const sound = info.audio;
  if (picture) {
    const named = PICTURE_NAMES[picture.codec] ?? picture.codec;
    // What makes it one Drashti converts (alpha.20: its size, and interlacing): "H.264 (7680 × 4320) video".
    const why = [
      ...(picture.codec === 'h264' && !PLAYER.h264PixelFormats.has(picture.pixFmt) ? [picture.pixFmt] : []),
      ...(tooLarge(picture) ? [`${String(picture.width)} × ${String(picture.height)}`] : []),
      ...(picture.interlaced ? ['interlaced'] : []),
    ];
    const shown = why.length > 0 ? `${named} (${why.join(', ')})` : named;
    const heard = sound ? ` with ${soundName(sound.codec)} sound` : '';
    return own(picture.codec) ? `${shown} video${heard}` : `${shown} video${heard} (${where})`;
  }
  if (!sound) return `${where} file`;
  // Uncompressed sound is known by its container: "AIFF sound file".
  if (sound.codec.startsWith('pcm_')) return `${where} sound file`;
  return own(sound.codec)
    ? `${soundName(sound.codec)} sound file`
    : `${soundName(sound.codec)} sound file (${where})`;
}

/**
 * Containers whose timing a copied picture keeps exactly (Session 50): an AVI's or an ASF's often has no
 * presentation times, so its picture is made again.
 */
const COPIES_FROM = new Set(['matroska,webm', 'mov,mp4,m4a,3gp,3g2,mj2', 'mpegts', 'flv', 'mpeg']);

/** A picture Drashti's player shows as it is (H.264, 8-bit 4:2:0), in a container it can be copied from. */
export const keepsPicture = (info: MediaInfo): boolean =>
  info.video !== null &&
  !info.video.still &&
  pictureVerdict(info.video) === 'plays' &&
  info.video.codec === 'h264' &&
  COPIES_FROM.has(info.container ?? '');

/** What a file of this kind becomes; null when FFmpeg found nothing in it to convert. */
export function chooseTarget(kind: 'image' | 'video' | 'audio', info: MediaInfo): ConvertTarget | null {
  if (kind === 'image') return info.video ? (hasAlpha(info) ? 'png' : 'jpeg') : null;
  if (kind === 'audio') return info.audio ? 'm4a' : null;
  // A "video" that is really only sound (a WMA, say) becomes a sound file.
  if (!info.video || info.video.still) return info.audio ? 'm4a' : null;
  return hasAlpha(info) ? 'webm-alpha' : 'mp4';
}

/** The longest gap between keyframes Drashti's own x264 encodes ask for (s; a28-seek, alpha.28 item 18). */
export const KEYFRAME_GAP_S = 2;

/**
 * A keyframe at least every KEYFRAME_GAP_S in a video Drashti encodes with x264 (a28-seek, alpha.28 item 18), at
 * `fps` frames a second (30 when not known): -g twice the frame rate, and -keyint_min the frame rate (x264 takes at
 * most half -g, plus one). x264's own default was a keyframe every 250 frames, 10 s at 25 fps, and a jump (Back or
 * Forward 15 s, a marker, the time bar) decodes every frame from the keyframe before where it lands: on a slower
 * computer's decoder about 6 ms each, so Drashti's own copies stood still the longest after a jump. Scene cuts are
 * left on: x264 still puts a keyframe where the picture changes, no nearer than a second after the last.
 */
export function keyframeGapArgs(fps: number | null | undefined): string[] {
  const rate = typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? Math.min(fps, 240) : 30;
  return [
    '-g',
    String(Math.max(2, Math.round(rate * KEYFRAME_GAP_S))),
    '-keyint_min',
    String(Math.max(1, Math.round(rate))),
  ];
}

/** Every command is written for one thread; what has the computer to itself gets more (making/pieces.ts manyThreads). */
const ONE_THREAD = ['-threads', '1'] as const;

/**
 * FFmpeg's arguments to make `output` from `input` (progress on stderr). `maxHeight` (Session 25b): a
 * video taller than that is made that tall, keeping its shape (a downloaded 2160p video becomes 1080p). `ownTimes`: the
 * caller keeps each picture's own moment (Trim).
 */
export function convertArgs(
  target: ConvertTarget,
  input: string,
  output: string,
  info: MediaInfo,
  options: { maxHeight?: number; ownTimes?: true } = {},
): string[] {
  // Only files may be opened (Session 31, MED-6), and only by the readers of what it is (X04): a file naming another
  // place (a playlist, concat:, a network address) or a list of other files is never followed.
  const head = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostats',
    '-progress',
    'pipe:2',
    '-y',
    ...ONE_THREAD,
    '-filter_threads',
    '1',
    ...libraryInput(...TARGET_READS[target]),
    '-i',
    input,
  ];
  // A picture larger than the player draws (alpha.20) is made no taller than 2160, whoever asked for the copy.
  const fit = options.maxHeight ?? (info.video && tooLarge(info.video) ? PLAYER.fitHeight : undefined);
  const even =
    fit === undefined ? 'scale=trunc(iw/2)*2:trunc(ih/2)*2' : `scale=-2:'trunc(min(ih,${String(fit)})/2)*2'`;
  // An interlaced picture (alpha.20, P6 (b)) is made progressive first: each frame from its two fields, at its own
  // frame rate (bwdif, FFmpeg's own).
  const smooth = info.video?.interlaced ? 'bwdif=mode=send_frame:deint=interlaced,' : '';
  // A recorder's file that says no frame rate (a browser's, a phone's: alpha.33): FFmpeg would take its clock's, 1000 a
  // second, and make each picture 40 times over: hours of work, and a copy no computer plays smoothly.
  const most = !options.ownTimes && !((info.video?.fps ?? Infinity) <= 240) ? ['-fpsmax', '60'] : [];
  switch (target) {
    case 'mp4':
      // A picture that plays is copied as it is (Session 50): only the container or the sound was wrong.
      if (options.maxHeight === undefined && keepsPicture(info))
        return [
          ...head,
          '-map',
          '0:V:0',
          ...(info.audio ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '192k'] : []),
          '-c:v',
          'copy',
          '-movflags',
          '+faststart',
          ...ONE_THREAD,
          output,
        ];
      return [
        ...head,
        '-map',
        '0:V:0',
        ...(info.audio ? ['-map', '0:a:0'] : []),
        '-vf',
        `${smooth}${even},format=yuv420p`,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        // A keyframe at least every 2 s (a28-seek), at its frame rate as FFmpeg read it.
        ...keyframeGapArgs(info.video?.fps),
        ...most,
        ...(info.audio ? ['-c:a', 'aac', '-b:a', '192k'] : []),
        '-movflags',
        '+faststart',
        ...ONE_THREAD,
        output,
      ];
    case 'webm-alpha':
      return [
        ...head,
        '-map',
        '0:V:0',
        ...(info.audio ? ['-map', '0:a:0'] : []),
        '-vf',
        `${smooth}${even},format=yuva420p`,
        '-c:v',
        'libvpx-vp9',
        '-pix_fmt',
        'yuva420p',
        '-crf',
        '30',
        '-b:v',
        '0',
        '-row-mt',
        '1',
        '-deadline',
        'good',
        '-cpu-used',
        '4',
        '-auto-alt-ref',
        '0',
        ...most,
        ...(info.audio ? ['-c:a', 'libopus', '-b:a', '160k'] : []),
        ...ONE_THREAD,
        output,
      ];
    case 'jpeg':
      return [...head, '-frames:v', '1', '-q:v', '2', ...ONE_THREAD, output];
    case 'png':
      return [...head, '-frames:v', '1', ...ONE_THREAD, output];
    case 'm4a':
      return [...head, '-vn', '-map', '0:a:0', '-c:a', 'aac', '-b:a', '192k', ...ONE_THREAD, output];
  }
}
