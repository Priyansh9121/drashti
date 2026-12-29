import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { trimmedTitle, type TrimMediaKind } from '../../../shared/video-and-sound/trim';
import { safeName } from '../../links/names';
import { openedAt } from '../../media/playing/ffmpeg-input';
import { alphaTold } from '../../media/playing/ffmpeg-words';
import type { ConvertService, CopyOptions } from '../plan/convert-service';
import { keptParts, worthKeeping } from '../making/pieced-video';
import { convertArgs, hasAlpha, TARGET_EXT } from '../plan/plan';
import type { MediaInfo } from '../plan/plan';
import { readInfo } from '../plan/read-info';

export interface TrimCopyInput {
  kind?: TrimMediaKind;
  path: string;
  name: string;
  info: MediaInfo;
  /** Known transparency when a WebM's native decoder reports only the colour planes. */
  alpha?: boolean;
  startMs: number;
  endMs: number;
  progress?: (fraction: number) => void;
  waiting?: (note: string | null) => void;
}

type VideoTarget = 'mp4' | 'webm-alpha';

const seconds = (ms: number): string => (ms / 1000).toFixed(Number.isInteger(ms) ? 3 : 6);

/** 192k AAC with 50% headroom and a bounded container allowance, independent of source compression. */
export function audioTrimEstimatedBytes(lengthMs: number): number {
  return Math.ceil((lengthMs / 1000) * 24_000 * 1.5) + 1024 * 1024;
}

function trimCopyArgs(input: TrimCopyInput, target: VideoTarget, output: string, id: string): string[] {
  // Re-encode even if a whole-file conversion could copy the picture. Accurate input seeking
  // decodes from the preceding keyframe and drops frames before the requested time.
  const args = convertArgs(
    target,
    input.path,
    output,
    { ...input.info, container: null },
    { ownTimes: true },
  );
  const inputAt = args.indexOf('-i');
  const codec = input.info.video?.codec;
  const decoder = codec === 'vp8' ? 'libvpx' : codec === 'vp9' ? 'libvpx-vp9' : null;
  // VP8 and VP9's native decoders omit the separate WebM alpha plane.
  const alphaDecoder = target === 'webm-alpha' && decoder ? ['-c:V:0', decoder] : [];
  const encoding = args.slice(inputAt + 2, -1);
  if (target === 'mp4') encoding[encoding.indexOf('+faststart')] = '+faststart+use_metadata_tags';
  return [
    ...args.slice(0, inputAt),
    '-nostdin',
    ...alphaDecoder,
    // FFmpeg accepts microseconds. Round toward the frame instead of skipping it by a fraction.
    ...openedAt(seconds(Math.floor(input.startMs * 1000) / 1000)),
    '-i',
    input.path,
    '-t',
    seconds(input.endMs - input.startMs),
    ...encoding,
    // Two cuts can have identical frames but different markers or source times. Keep each as its own library file.
    '-metadata',
    `drashti_trim_id=${id}`,
    // Keep the source frame timestamps, including for variable frame rates.
    '-fps_mode:v',
    'passthrough',
    '-enc_time_base:v',
    'demux',
    '-f',
    TARGET_EXT[target],
    output,
  ];
}

/**
 * Queue a frame-exact part beside the managed original, with the same safeguards as conversion. A long part of a video
 * known to be good to copy is not encoded again but at its ends (keptParts), its pieces made in `work`.
 */
export function queueTrimCopy(
  conversions: Pick<ConvertService, 'saveCopy'>,
  input: TrimCopyInput,
  work: string,
) {
  if (input.kind === 'audio') {
    const dest = join(dirname(input.path), `${trimmedTitle(safeName(input.name, 'Audio'), 'audio')}.m4a`);
    const id = randomUUID();
    return conversions.saveCopy(input.path, dest, input.info, {
      args: (temporary) => audioTrimArgs(input, temporary, id),
      lengthMs: input.endMs - input.startMs,
      mediaKind: 'audio',
      temporaryExtension: 'm4a',
      estimatedBytes: audioTrimEstimatedBytes(input.endMs - input.startMs),
      validate: (info) => {
        if (!info.audio || info.video || !info.durationMs) throw new Error('The trimmed copy has no audio.');
      },
      waitForPlaying: true,
      strictPriority: true,
      progress: input.progress,
      waiting: input.waiting,
    });
  }
  const target = input.alpha === true || hasAlpha(input.info) ? 'webm-alpha' : 'mp4';
  // The name the row's Trim dialog says (shared/video-and-sound/trim.ts), made safe on both systems first.
  const dest = join(
    dirname(input.path),
    `${trimmedTitle(safeName(input.name, 'Video'))}.${TARGET_EXT[target]}`,
  );
  const id = randomUUID();
  const whole = (tmp: string) => trimCopyArgs(input, target, tmp, id);
  const parts = [{ startMs: input.startMs, endMs: input.endMs }];
  const kept =
    target === 'mp4' && worthKeeping(input.info, parts)
      ? keptParts(input.path, parts, join(work, id), whole, ['-metadata', `drashti_trim_id=${id}`])
      : null;
  const copy: CopyOptions = {
    args: whole,
    ...kept,
    lengthMs: input.endMs - input.startMs,
    // Only what plays, the stream or a recording holds a row's cut (alpha.22, shared/library/save-waits.ts). So it runs while the
    // show is up: at a verified lowest priority, and stopped hard the moment a video starts, as Edit Video's Save is.
    waitForPlaying: true,
    strictPriority: true,
    progress: input.progress,
    waiting: input.waiting,
  };
  return conversions.saveCopy(input.path, dest, input.info, copy);
}

/** Decode the selected audio interval; AAC/M4A is a new copy, with no video-frame approximation. */
export function audioTrimArgs(input: TrimCopyInput, output: string, id: string): string[] {
  const args = convertArgs('m4a', input.path, output, { ...input.info, video: null });
  const inputAt = args.indexOf('-i');
  const encoding = args.slice(inputAt + 2, -1);
  const faststart = encoding.indexOf('+faststart');
  if (faststart !== -1) encoding[faststart] = '+faststart+use_metadata_tags';
  else encoding.push('-movflags', '+faststart+use_metadata_tags');
  return [
    ...args.slice(0, inputAt),
    '-nostdin',
    ...openedAt(seconds(input.startMs)),
    '-i',
    input.path,
    '-t',
    seconds(input.endMs - input.startMs),
    ...encoding,
    '-metadata',
    `drashti_trim_id=${id}`,
    '-f',
    'mp4',
    output,
  ];
}

/** FFmpeg's native VP8 and VP9 decoders report alpha separately from their pixel format. */
export async function readTrimInfo(ffmpeg: string, file: string): Promise<MediaInfo> {
  let tail = '';
  const alpha = { detected: false };
  const info = await readInfo(ffmpeg, file, {
    onSpawn: (child) => {
      child.stderr?.on('data', (chunk: Buffer) => {
        if (alpha.detected) return;
        const text = tail + chunk.toString();
        alpha.detected = alphaTold(text);
        tail = text.slice(-100);
      });
    },
  });
  return alpha.detected && info.video && /^vp[89]$/u.test(info.video.codec)
    ? { ...info, video: { ...info.video, pixFmt: 'yuva420p' } }
    : info;
}
