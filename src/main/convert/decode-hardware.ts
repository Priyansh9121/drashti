/*
 * Which codecs this computer decodes in hardware (N34, alpha.27; the lead's option 2). Chromium says so per codec
 * profile and size as `powerEfficient` (MediaCapabilities.decodingInfo), from the GPU process's own list of decoders,
 * the one that picks a hardware decoder for playback: on CI's machines it matched the decoder Chromium then used
 * (n-video4k.md). Only a page can ask. The HEVC question's own hidden page asks it once a run (hevc-page.ts), after the
 * HEVC questions and never holding them, by executeJavaScript of one fixed piece of code whose media types are this
 * allow-listed set: nothing of a file's (its metadata, its path) is ever put into it. No IPC channel, no preload.
 * Not told (the page failed, said something else, or took longer than DECODE_HARDWARE_MS): not known, and the
 * automatic copies keep today's rule (proxy-plan.ts).
 */

/** The codec profiles asked about, by FFmpeg's codec name and bit depth. */
export const DECODE_PROFILE_NAMES = [
  'h264-8',
  'hevc-8',
  'hevc-10',
  'vp9-8',
  'vp9-10',
  'av1-8',
  'av1-10',
] as const;
export type DecodeProfile = (typeof DECODE_PROFILE_NAMES)[number];

/** Each profile's media type, at the level a 2160p60 video needs: the allow-listed set the question asks. */
export const DECODE_PROFILES: Readonly<Record<DecodeProfile, string>> = {
  'h264-8': 'video/mp4; codecs="avc1.640034"',
  'hevc-8': 'video/mp4; codecs="hvc1.1.6.L156.B0"',
  'hevc-10': 'video/mp4; codecs="hvc1.2.4.L156.B0"',
  'vp9-8': 'video/mp4; codecs="vp09.00.52.08"',
  'vp9-10': 'video/mp4; codecs="vp09.02.52.10"',
  'av1-8': 'video/mp4; codecs="av01.0.13M.08"',
  'av1-10': 'video/mp4; codecs="av01.0.13M.10"',
};

/** What Chromium said of each profile this run: power-efficient (in hardware) or not; one it could not say is left out. */
export type DecodeAnswer = Readonly<Partial<Record<DecodeProfile, boolean>>>;

/**
 * The question, exactly as the page runs it: one decodingInfo for each media type above, in that order, at 3840 × 2160
 * and 60 fps; each answer true or false, or null where Chromium could not say. Written out whole, never built
 * (decode-hardware.test.ts pins it).
 */
export const DECODE_HARDWARE_SCRIPT = `Promise.all(['video/mp4; codecs="avc1.640034"', 'video/mp4; codecs="hvc1.1.6.L156.B0"', 'video/mp4; codecs="hvc1.2.4.L156.B0"', 'video/mp4; codecs="vp09.00.52.08"', 'video/mp4; codecs="vp09.02.52.10"', 'video/mp4; codecs="av01.0.13M.08"', 'video/mp4; codecs="av01.0.13M.10"'].map((contentType) => navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType, width: 3840, height: 2160, bitrate: 20000000, framerate: 60 } }).then((said) => (typeof said.powerEfficient === 'boolean' ? said.powerEfficient : null), () => null)))`;

/** The longest the page waits for Chromium's answer before it is not known (as HEVC's other kinds, HEVC_KINDS_MS). */
export const DECODE_HARDWARE_MS = 10_000;

/** Ask a page (`run` runs a script in it) which profiles it decodes in hardware: null when it cannot be told. */
export async function askDecodeHardware(
  run: (script: string) => Promise<unknown>,
  ms: number = DECODE_HARDWARE_MS,
): Promise<DecodeAnswer | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
      }, ms);
    });
    const said = await Promise.race([run(DECODE_HARDWARE_SCRIPT), late]);
    if (!Array.isArray(said) || said.length !== DECODE_PROFILE_NAMES.length) return null;
    const answer: Partial<Record<DecodeProfile, boolean>> = {};
    for (const [index, name] of DECODE_PROFILE_NAMES.entries()) {
      const one: unknown = said[index];
      if (typeof one === 'boolean') answer[name] = one;
      else if (one !== null) return null;
    }
    return answer;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** This run's answer: null until a page has told it, then the first answer for the rest of the run. */
export class DecodeHardware {
  private said: DecodeAnswer | null = null;
  get now(): DecodeAnswer | null {
    return this.said;
  }
  tell(answer: DecodeAnswer | null): void {
    if (answer === null || this.said !== null) return;
    this.said = Object.freeze({ ...answer });
  }
}

/** The answer the automatic copies read (video-copies-ipc.ts), as the HEVC page told it (hevc-page.ts). */
export const decodeHardware = new DecodeHardware();

/**
 * The run's answer as one line of the log (hevc-page.ts): what each profile decodes in here, as Chromium said, for
 * Diagnostics and for CI's check of it against the operator page's own answers.
 */
export function decodeHardwareLine(answer: DecodeAnswer | null): string {
  if (answer === null)
    return 'Which video codecs this computer decodes in hardware could not be told: lighter copies keep the whole-computer rule';
  const said = DECODE_PROFILE_NAMES.map((name) => {
    const efficient = answer[name];
    return `${name} ${efficient === undefined ? 'not said' : efficient ? 'hardware' : 'software'}`;
  });
  return `Video codecs this computer decodes at 2160p60, as Chromium said (power-efficient = hardware): ${said.join(', ')}`;
}

const EIGHT_BIT = new Set(['yuv420p', 'yuvj420p', 'nv12']);
const TEN_BIT = new Set(['yuv420p10le', 'yuv420p10be', 'p010le']);

/**
 * The profile a video's picture is asked by (its codec and bit depth, as FFmpeg names them), or null for one not asked
 * about: 4:2:2, 4:4:4, 12-bit, a picture with transparency (Chromium decodes VP9's in software, whatever it says of
 * VP9), or another codec. Only looked up in the set above: never put into the question.
 */
export function decodeProfileOf(codec: string, pixFmt: string): DecodeProfile | null {
  const depth = EIGHT_BIT.has(pixFmt) ? '8' : TEN_BIT.has(pixFmt) ? '10' : null;
  if (depth === null) return null;
  return DECODE_PROFILE_NAMES.find((name) => name === `${codec}-${depth}`) ?? null;
}
