import { type DecodeAnswer, type DecodeProfile, decodeProfileOf } from './decode-hardware';
import { convertArgs, hasAlpha, type MediaInfo, streamLines } from './plan';
export interface ProxyComputer {
  logicalCores: number;
  softwareVideo: boolean;
  /**
   * N34 (alpha.27): which codec profiles Chromium decodes in hardware here this run (decode-hardware.ts); null or left
   * out while that is not known, when today's rule alone holds.
   */
  decodes?: DecodeAnswer | null;
}
export interface ProxyPlan {
  width: number;
  height: number;
  target: 'mp4' | 'webm-alpha';
}

/** Today's rule: the whole computer is slow (Chromium draws or decodes video in software, or two cores or fewer). */
export const slowComputer = (computer: ProxyComputer): boolean =>
  computer.softwareVideo || (computer.logicalCores > 0 && computer.logicalCores <= 2);

/** A moving picture beyond the 1080p bound, landscape or portrait: what a lighter copy is made of. */
export function oversized(info: MediaInfo): boolean {
  const video = info.video;
  if (!video || video.still || video.width < 2 || video.height < 2) return false;
  return Math.max(video.width, video.height) > 1920 || Math.min(video.width, video.height) > 1080;
}

/**
 * N34's facts about a video (alpha.27, the lead's option 2): taller than 1440p (its shorter side, either way up) and
 * over 30 frames a second, by the codec profile Chromium is asked about (decode-hardware.ts); one taller than 2160p by
 * that profile's 4320p60 answer (the lead's ruling on review3/video4k's N1, S33). Null when it is not all of these, or
 * its profile is not one asked about: then the gate adds nothing.
 */
export function codecGate(info: MediaInfo, fps: number | null): DecodeProfile | null {
  const video = info.video;
  if (!video || video.still || Math.min(video.width, video.height) <= 1440) return null;
  if (fps === null || !(fps > 30)) return null;
  return decodeProfileOf(video.codec, video.pixFmt, Math.min(video.width, video.height) > 2160);
}

/** N34's gate: Chromium said this run that the video's profile is NOT power-efficient here. */
export const codecWants = (gate: DecodeProfile | null | undefined, computer: ProxyComputer): boolean =>
  !!gate && computer.decodes?.[gate] === false;

/** Whether N34's gate can add a case this run: Chromium said some profile is not power-efficient here. */
export const codecGateOn = (computer: ProxyComputer): boolean =>
  !!computer.decodes && Object.values(computer.decodes).includes(false);

/**
 * The frame rate FFmpeg gives the first video stream in its words about a file ("…, 59.94 fps, …"); null where it gives
 * none (a picture, or only a tbr).
 */
export function frameRateOf(words: string): number | null {
  for (const line of streamLines(words)) {
    if (!/Stream #\S+: Video: /u.test(line)) continue;
    const rate = /, (\d+(?:\.\d+)?)(k?) fps\b/u.exec(line);
    const fps = rate ? Number(rate[1]) * (rate[2] ? 1000 : 1) : NaN;
    return Number.isFinite(fps) && fps > 0 ? fps : null;
  }
  return null;
}

/**
 * This computer as the automatic copies judge it (video-copies-ipc.ts): Chromium's feature status, its logical cores,
 * and (N34) the codec answer, taken only where Chromium says how it decodes video (`video_decode`). A test's status
 * (DRASHTI_TEST_GPU_COMPOSITING) says only how it draws: today's rule alone, as video4k-playback.spec.ts needs.
 */
export function judgeComputer(
  status: unknown,
  logicalCores: number,
  decodes: DecodeAnswer | null,
): ProxyComputer {
  const said = typeof status === 'object' && status !== null ? (status as Record<string, unknown>) : null;
  const softwareVideo = ['gpu_compositing', 'video_decode'].some((key) => {
    const value = said?.[key];
    return typeof value === 'string' && value.includes('software');
  });
  return {
    logicalCores,
    softwareVideo,
    decodes: typeof said?.['video_decode'] === 'string' ? decodes : null,
  };
}

/**
 * Automatic only above a 1080p landscape/portrait bound, and only when this computer is known slow, or (N34, alpha.27)
 * when it decodes this video's codec in software: taller than 1440p, over 30 `fps`, and Chromium said its profile is
 * NOT power-efficient here.
 */
export function proxyPlan(
  info: MediaInfo,
  computer: ProxyComputer,
  fps: number | null = null,
): ProxyPlan | null {
  const video = info.video;
  if (!video || !oversized(info)) return null;
  if (!slowComputer(computer) && !codecWants(codecGate(info, fps), computer)) return null;
  const landscape = video.width >= video.height;
  const scale = Math.min(
    1,
    (landscape ? 1920 : 1080) / video.width,
    (landscape ? 1080 : 1920) / video.height,
  );
  return {
    width: Math.max(2, Math.floor((video.width * scale) / 2) * 2),
    height: Math.max(2, Math.floor((video.height * scale) / 2) * 2),
    target: hasAlpha(info) ? 'webm-alpha' : 'mp4',
  };
}

export function proxyArgs(
  source: string,
  dest: string,
  info: MediaInfo,
  computer: ProxyComputer,
  fps: number | null = null,
): string[] {
  const plan = proxyPlan(info, computer, fps);
  if (!plan) throw new Error('This video does not need a smaller playing copy.');
  const args = convertArgs(plan.target, source, dest, { ...info, container: null });
  const input = args.indexOf('-i');
  const decoder =
    plan.target === 'webm-alpha' && info.video?.codec === 'vp9'
      ? ['-c:V:0', 'libvpx-vp9']
      : plan.target === 'webm-alpha' && info.video?.codec === 'vp8'
        ? ['-c:V:0', 'libvpx']
        : [];
  args.splice(input, 0, '-nostdin', '-threads', '1', '-filter_threads', '1', ...decoder);
  args[args.indexOf('0:v:0')] = '0:V:0';
  const filter = args.indexOf('-vf') + 1;
  const normalize = "scale=w='trunc(iw*if(gt(sar,0),sar,1)/2)*2':h=trunc(ih/2)*2,setsar=1";
  const bound =
    "scale=w='if(gte(iw,ih),min(iw,1920),min(iw,1080))':h='if(gte(iw,ih),min(ih,1080),min(ih,1920))':force_original_aspect_ratio=decrease:force_divisible_by=2";
  args[filter] =
    `${info.video?.interlaced ? 'bwdif=mode=send_frame:deint=interlaced,' : ''}${normalize},${bound},format=${plan.target === 'webm-alpha' ? 'yuva420p' : 'yuv420p'}`;
  args.splice(
    args.length - 1,
    0,
    '-threads',
    '1',
    '-metadata:s:v:0',
    'rotate=0',
    '-f',
    plan.target === 'webm-alpha' ? 'webm' : 'mp4',
  );
  return args;
}
