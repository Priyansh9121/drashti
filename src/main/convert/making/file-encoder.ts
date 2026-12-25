import { encoderCandidates } from '../../stream/worker/encoders';
import { keyframeGapArgs } from '../plan/plan';

/*
 * How a file of Drashti's own gets its H.264 (alpha.31; the owner, 24 Dec 2026: "combine video is also very slow,
 * basically all other windows should be fast and efficient as well"): the computer's own video chip where it has one
 * that works (the stream's list, best first: VideoToolbox on a Mac; NVENC, Quick Sync or AMF on Windows), x264 on the
 * processor otherwise. Nothing new is downloaded: the bundled FFmpeg has them all. Which one works is found once a
 * run, at the first save that needs it, by a second of a test picture with these very arguments; and a piece the chip
 * then cannot make is made by x264 (pieces.ts), so a chip that gives up never costs the operator the save.
 */

/** FFmpeg's name for x264, the processor's own encoder, which every computer has. */
export const SOFTWARE = 'libx264';

export interface FilePicture {
  width: number;
  height: number;
  /** Frames a second (null: not known, 30). */
  fps: number | null | undefined;
}

/**
 * The bits a second a chip is given (it has no x264-like "this good" that every make understands): 0.2 bits for each
 * pixel at 30 frames a second, which at 1080p is 12 Mb/s, above what x264's -crf 18 comes to; at more frames, the
 * square root more, as frames closer in time differ less.
 */
export function chipKbps({ width, height, fps }: FilePicture): number {
  const rate = typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? Math.min(fps, 60) : 30;
  return Math.max(2000, Math.round((width * height * 30 * 0.2 * Math.sqrt(rate / 30)) / 1000));
}

/** Each chip's own options: quality before speed, High profile, never the low-delay settings a stream needs. */
const OWN: Record<string, readonly string[]> = {
  h264_videotoolbox: ['-profile:v', 'high'],
  h264_nvenc: ['-preset', 'p4', '-rc', 'vbr', '-profile:v', 'high'],
  h264_qsv: ['-preset', 'veryfast', '-profile:v', 'high'],
  h264_amf: ['-rc', 'vbr_peak', '-quality', 'balanced', '-profile:v', 'high'],
};

/** FFmpeg's arguments for the picture of a file Drashti makes: by `encoder`, a keyframe at least every 2 s. */
export function fileVideoArgs(
  encoder: string,
  picture: FilePicture,
  { crf, threads }: { crf: number; threads: number },
): string[] {
  const own = OWN[encoder];
  const kbps = chipKbps(picture);
  return [
    '-c:v',
    encoder,
    ...(own
      ? [
          ...own,
          '-b:v',
          `${String(kbps)}k`,
          '-maxrate',
          `${String(kbps * 2)}k`,
          '-bufsize',
          `${String(kbps * 2)}k`,
        ]
      : ['-preset', 'veryfast', '-crf', String(crf), '-threads', String(threads)]),
    ...keyframeGapArgs(picture.fps),
    '-pix_fmt',
    encoder === 'h264_qsv' ? 'nv12' : 'yuv420p',
  ];
}

const TRIED = { width: 1920, height: 1080, fps: 30 } as const;
const found = new Map<string, string>();

/**
 * The encoder this computer's saves use: the first that makes a second of a test picture. `runs` runs FFmpeg with these
 * arguments and says whether it did (null: it was stopped, so nothing is learnt). Asked once a run for each FFmpeg.
 */
export async function fileEncoder(
  ffmpeg: string,
  runs: (args: string[]) => Promise<boolean | null>,
  platform: NodeJS.Platform = process.platform,
): Promise<string> {
  const known = found.get(ffmpeg);
  if (known !== undefined) return known;
  for (const { name, hardware } of encoderCandidates(platform)) {
    const works =
      !hardware ||
      (await runs([
        ...['-hide_banner', '-nostdin', '-loglevel', 'error', '-f', 'lavfi'],
        ...[
          '-i',
          `testsrc2=size=${String(TRIED.width)}x${String(TRIED.height)}:rate=${String(TRIED.fps)}:duration=1`,
        ],
        ...fileVideoArgs(name, TRIED, { crf: 18, threads: 1 }),
        ...['-f', 'null', '-'],
      ]));
    if (works === null) return SOFTWARE;
    if (!works) continue;
    found.set(ffmpeg, name);
    return name;
  }
  return SOFTWARE;
}
