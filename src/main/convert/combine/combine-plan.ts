import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { ClipPart } from '../../../shared/playlists/clip-parts';
import {
  COMBINE_MOST,
  COMBINE_TRANSITION_MS,
  type CombineTransition,
} from '../../../shared/video-and-sound/video-copies';
import { libraryInput, openedAt, ownPieces } from '../../media/playing/ffmpeg-input';
import { pictureLine, turnOf } from '../../media/playing/ffmpeg-words';
import { fileVideoArgs } from '../making/file-encoder';
import { shownMirrored } from '../making/mp4-mirror';
import type { Piece, PiecesDone } from '../making/pieces';
import { hasAlpha, PLAYER, type MediaInfo } from '../plan/plan';
import { HEARD_HZ, samePicture, sameSound, SEEN_SIDE } from '../making/same-as-source';
import { LISTED, LISTED_ENCODES, type Listed, type Packet, type Written } from '../making/written';

/*
 * Combine videos… (alpha.22; the owner, 24 Nov 2026: "new feature, combine 2 videos", "Yes, one after other"): the
 * chosen videos joined end to end into ONE new MP4 (H.264 and AAC, the format Drashti plays everywhere). Each is shown
 * at the first one's picture size (letterboxed, never stretched), its sound at 48 kHz stereo; one with no sound gets
 * silence for its length, so the new video always has picture and sound throughout.
 *
 * alpha.31 (the owner, 24 Dec 2026: "combine video is also very slow"): made in pieces, not in one long encode.
 * - A video KNOWN to be what the new one will be already (every fact equal and every keyframe a fresh start: `fits`,
 *   `copied`) is COPIED, bit for bit; only what a transition covers is made again, from the last keyframe before it to
 *   the first one after it. With plain cuts nothing of it is made again. Any other is made anew, as in alpha.30.
 * - What must be made (another size, codec, rate or colour) is made in pieces of PIECE_S, side by side.
 * - The sound is made in pieces of two minutes beside them, on the same clock as the pictures.
 * - Then the pieces are joined, copied, into the new file.
 * - All of it is proved before it is called ready (combineProof): the joined file has every picture and sound its pieces
 *   have, each at its moment; the seconds round every seam are decoded; and each video's sound at its start, middle and
 *   end, and a picture of each copied stretch, are its file's own at that moment (same-as-source.ts). What does not pass
 *   is made again, those videos not copied, or nothing at all: only the wait is longer then.
 * Every video starts on a whole frame of the new video, and its sound on that very moment, so nothing drifts however
 * many are joined. Pieces are named by what they are made of, so none is ever made twice.
 */

/** A chosen video as the idle worker read it: its file, what FFmpeg found, and FFmpeg's own words about it. */
export interface CombineInput {
  file: string;
  /** Its name in Media, for what the operator is told. */
  name?: string;
  info: MediaInfo;
  /** What `ffmpeg -i` said reading it: its frame rate, its pixels' shape and a phone's turn are read from it. */
  words: string;
  /** Its first and last packets, as combineReadArgs lists them (written.ts); left out: it is never copied. */
  packets?: Listed;
  /** What names its pieces (its bytes' sha256), so another file of the same path never takes them. */
  sha256?: string;
  /** Only this part of it (pieced-video.ts); left out: all of it. */
  part?: ClipPart;
}
/** One file of the new video, made by one FFmpeg command: a copied stretch, a made one, or some of the sound. */
export interface CombinePiece extends Piece {
  kind: 'copy' | 'make' | 'sound';
  /** When it starts in the new video (s). */
  startS: number;
  instead(): CombinePiece[];
}
export interface CombinePlan {
  /** The new video's picture: the first one's (upright, square pixels), no larger than Drashti draws everywhere. */
  width: number;
  height: number;
  /** How far a player turns it (`keptTurn`): 0, or as each of a phone's videos already says. */
  turn: number;
  /** Its frames per second where pictures are made, as FFmpeg's fps filter takes it ("25", "30000/1001"). */
  rate: string;
  /** How long the new video is: the lengths added up, less each transition's overlap, in whole frames. */
  lengthMs: number;
  /** Each join, in order: the transition chosen, or a plain cut (Cut, or a video too short for it). */
  joins: ('transition' | 'cut')[];
  /** The videos (by their place in the order) too short for the transition: joined with a cut. */
  short: number[];
  /** What is made, in the new video's order: the sound first, then the pictures. */
  pieces: CombinePiece[];
  /** What the joined video is compared with (combineProof): moments of each one's sound, and one of each copied picture. */
  heard: Moment[];
  seen: Moment[];
  /** The videos (by their place in the order) whose picture stops long before their file ends. */
  stops: number[];
}
/** The same moment of a video (by its place in the order) in its own file and in the new video (s). */
interface Moment {
  n: number;
  file: string;
  ownS: number;
  startS: number;
  lengthS: number;
}
/** The fastest frame rate a combined video keeps. */
const RATE_MOST = 60;
/** The rates players write rounded, kept exactly. */
const NTSC: Record<string, string> = {
  '23.98': '24000/1001',
  '23.976': '24000/1001',
  '29.97': '30000/1001',
  '59.94': '60000/1001',
};

/** The first picture's frame rate, its pixels' shape (1: square) and whether a phone held it turned on its side. */
export function frameFacts(words: string): {
  rate: string | null;
  sar: number;
  turn: number;
  turned: boolean;
} {
  const line = pictureLine(words);
  /** A number the line gives, when it is one a video can have. */
  const within = (value: number, least: number, most: number) => value >= least && value <= most;
  const fps = (/, (\d+(?:\.\d+)?) fps/u.exec(line) ?? /, (\d+(?:\.\d+)?) tbr/u.exec(line))?.[1];
  const rate = fps !== undefined && within(Number(fps), 1, 1000) ? (NTSC[fps] ?? String(Number(fps))) : null;
  const ratio = /\[SAR (\d+):(\d+) /u.exec(line);
  const shape = ratio ? Number(ratio[1]) / Number(ratio[2]) : 1;
  const sar = within(shape, 1 / 20, 20) ? shape : 1;
  const turn = turnOf(words);
  return { rate, sar, turn, turned: turn % 180 === 90 };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The first one's picture, upright (or `turn`ed as it is) with square pixels, made no larger than the H.264 Drashti draws everywhere. */
function pictureOf(input: CombineInput, turn: number): { width: number; height: number; rate: string } {
  const video = input.info.video;
  if (!video) throw new Error('The first video has no picture.');
  const facts = frameFacts(input.words);
  let width = video.width * facts.sar;
  let height = video.height;
  if (facts.turned && turn === 0) [width, height] = [height, width];
  const { pixels, side } = PLAYER.h264Largest;
  const shrink = Math.min(1, side / width, side / height, Math.sqrt(pixels / (width * height)));
  let rate = facts.rate ?? '30';
  const [top = 0, bottom = 1] = rate.split('/').map(Number);
  if (top / bottom > RATE_MOST) rate = String(RATE_MOST);
  return { width: even(width * shrink), height: even(height * shrink), rate };
}

/**
 * How far a player turns the new video: 0 (its pictures are upright), unless every video is one phone's H.264, held the
 * same way and as large. Then the new one says the same turn as they do, and they can be copied as they are.
 */
function keptTurn(inputs: readonly CombineInput[]): number {
  const [first] = inputs;
  const { turn } = frameFacts(first?.words ?? '');
  const same = ({ file, info: { video }, words }: CombineInput) => {
    const facts = frameFacts(words);
    return (
      video?.codec === 'h264' &&
      video.width === first?.info.video?.width &&
      video.height === first.info.video.height &&
      facts.sar === 1 &&
      facts.turn === turn &&
      !shownMirrored(file)
    );
  };
  return [90, 180, 270].includes(turn) && inputs.every(same) ? turn : 0;
}

/** What goes between them, and for how long. */
export interface CombineChoice {
  transition: CombineTransition;
  transitionMs: number;
}
const CUT: CombineChoice = { transition: 'cut', transitionMs: COMBINE_TRANSITION_MS.usual };

/**
 * Each join's transition or cut, from the videos' lengths in order: a join gets the transition only when the video
 * before it has the transition's length left after its own start's transition, and the one after has it too; else a
 * plain cut, the too-short video named. The new length: the sum, less each transition's overlap.
 */
export function combineJoins(
  lengthsMs: readonly number[],
  choice: CombineChoice,
): { joins: ('transition' | 'cut')[]; lengthMs: number; short: number[] } {
  const t = choice.transitionMs;
  const joins: ('transition' | 'cut')[] = [];
  const short = new Set<number>();
  let used = 0;
  for (let k = 1; k < lengthsMs.length; k++) {
    const before = (lengthsMs[k - 1] ?? 0) - used;
    const after = lengthsMs[k] ?? 0;
    if (choice.transition !== 'cut' && before >= t && after >= t) {
      joins.push('transition');
      used = t;
      continue;
    }
    if (choice.transition !== 'cut') {
      if (before < t) short.add(k - 1);
      if (after < t) short.add(k);
    }
    joins.push('cut');
    used = 0;
  }
  const sum = lengthsMs.reduce((all, ms) => all + ms, 0);
  return {
    joins,
    lengthMs: sum - t * joins.filter((j) => j === 'transition').length,
    short: [...short].sort((a, b) => a - b),
  };
}

/** xfade's and acrossfade's own words for each transition: a dissolve crosses over; through black, the sound dips. */
const LOOKS: Record<Exclude<CombineTransition, 'cut'>, { picture: string; sound: string }> = {
  dissolve: { picture: 'fade', sound: 'c1=tri:c2=tri' },
  'fade-black': { picture: 'fadeblack', sound: 'c1=exp:c2=exp' },
};

/** A rate as FFmpeg's fps filter takes it ("25", "30000/1001") in frames a second. */
function rateNumber(rate: string): number {
  const [top = Number.NaN, bottom = 1] = rate.split('/').map(Number);
  const fps = top / bottom;
  return Number.isFinite(fps) && fps > 0 ? fps : 30;
}

/** The clock pieces are written on: every usual rate's frame is a whole number of its ticks (59.94's: 2002). */
const TICKS = 120_000;
/** The sound's rate. */
const HZ = 48_000;
/** How far a video's pictures may go past the length its file gives (ms): its last one, and a length rounded down. */
const LENGTH_SLACK_MS = 500;
/** The longest video made of others, as Export clip's own limit (ms). */
const LONGEST_MS = 86_400_000;
/** How long before the new video's end its last picture may begin, past a frame (s): a phone's sound runs on a little. */
const ENDS_WITHIN_S = 0.1;
/** The longest stretch one piece makes (s): short enough to share out, and to lose little when a show stops it. */
export const PIECE_S = 20;
/** How much of a video's start and end is listed to find its keyframes (s): past any usual gap between two. */
const LISTED_S = 12;
/** The pixels of a 4K picture (millions): what is larger is made one piece at a time. */
const MP_4K = (3840 * 2160) / 1e6;
/** A copied stretch shorter than this (s) is not worth its own piece. */
const COPY_LEAST_S = 1;
/** A video whose last keyframe is this far from its end (s) is made in one go. */
const KEYS_FAR_S = 60;
/** How far the times of a film cut elsewhere may lie from those FFmpeg finds its keyframes by (s). */
const LATER_S = 0.2;
/** Read this much before a stretch (s), so the picture showing as it starts is there however far apart they are. */
const LEAD_S = 1;

/**
 * H.264's own fresh start (an IDR picture): nothing after it needs what came before. A keyframe's flag does not say so: a
 * camera's open GOP flags one whose next pictures lean on the ones before it (x5: 8 s of garbage after a dissolve).
 */
const FRESH = 'filter_units=pass_types=5';
/**
 * FFmpeg's arguments to read a chosen video: what it holds, its first and last packets (of the part of it that is
 * wanted; `endMs` Infinity: to its end), and of those the fresh starts (nothing is decoded). Of another codec than H.264 only what it holds is told:
 * it is never copied.
 */
export function combineReadArgs(file: string, part?: ClipPart): string[] {
  const read = ['-threads', '1', ...libraryInput('video')];
  const listed = String(LISTED_S);
  const start = [...(part ? ['-ss', (part.startMs / 1000).toFixed(6)] : []), '-t', listed];
  const end =
    part && part.endMs < Infinity
      ? // A little past its end too: up to the file's own, when it ends there.
        ['-ss', Math.max(0, part.endMs / 1000 - LISTED_S).toFixed(6), '-t', String(LISTED_S + 1)]
      : ['-sseof', `-${listed}`];
  return [
    '-hide_banner',
    '-nostdin',
    '-copyts',
    '-start_at_zero',
    ...[...read, ...start, '-i', file],
    ...[...read, ...end, '-i', file],
    ...['-map', '0:V:0', '-map', '1:V:0', '-map', '0:V:0', '-map', '1:V:0', '-c', 'copy'],
    ...['-bsf:v:2', FRESH, '-bsf:v:3', FRESH, ...LISTED],
  ];
}

/** When the last of these is shown (-Infinity for none): never spread into arguments, an hour of video has 200,000. */
const lastShown = (packets: readonly Packet[]): number =>
  packets.reduce((last, { pts }) => Math.max(last, pts), Number.NEGATIVE_INFINITY);

/**
 * The colours FFmpeg's scale and setparams both know by one name. What a file says goes into a filter only when it is
 * one of these, never as it stands: a file's own words could hold anything (x5, 24 Dec 2026).
 */
const COLOURS = {
  matrix: ['bt709', 'fcc', 'bt470bg', 'smpte170m', 'smpte240m', 'bt2020nc'],
  primaries: [
    'bt709',
    'bt470m',
    'bt470bg',
    'smpte170m',
    'smpte240m',
    'film',
    'bt2020',
    'smpte431',
    'smpte432',
  ],
  transfer: [
    'bt709',
    'smpte170m',
    'smpte240m',
    'iec61966-2-1',
    'bt2020-10',
    'bt2020-12',
    'smpte2084',
    'arib-std-b67',
  ],
} as const;
/** The picture's colours, from FFmpeg's line about it: "tv, bt709" (what it leaves out, or Drashti does not know: HD's). */
function coloursOf(words: string): {
  range: 'pc' | 'tv';
  matrix: string;
  primaries: string;
  transfer: string;
} {
  const line = pictureLine(words);
  const parts = (/, yuvj?4\w+\(([^)]*)\)/u.exec(line)?.[1] ?? '').split(',').map((part) => part.trim());
  const range = parts.includes('pc') || line.includes(', yuvj') ? 'pc' : 'tv';
  // One name for all three, or "matrix/primaries/transfer".
  const named = parts.find((part) => part.includes('/') || COLOURS.matrix.some((name) => name === part));
  const [matrix, primaries = matrix, transfer = primaries] = named?.split('/') ?? [];
  const known = (names: readonly string[], said: string | undefined) =>
    names.find((name) => name === said) ?? 'bt709';
  return {
    range,
    matrix: known(COLOURS.matrix, matrix),
    primaries: known(COLOURS.primaries, primaries),
    transfer: known(COLOURS.transfer, transfer),
  };
}
type Colours = ReturnType<typeof coloursOf>;
const sameColours = (a: Colours, b: Colours) =>
  a.range === b.range && a.matrix === b.matrix && a.primaries === b.primaries && a.transfer === b.transfer;

/** Everything the pieces of one combine share. */
interface Frame {
  inputs: readonly CombineInput[];
  width: number;
  height: number;
  turn: number;
  rate: string;
  fps: number;
  colours: Colours;
  /** Each video's first frame in the new video, how many frames it lasts, and when in its own file it begins (s). */
  at: number[];
  long: number[];
  own: number[];
  /** Whether a transition leads into each video, and how many frames it covers. */
  into: boolean[];
  overlap: number;
  look: (typeof LOOKS)[keyof typeof LOOKS] | null;
  /** The slow way, as before alpha.31: nothing copied, and each video's sound read from its file's start. */
  slow: boolean;
}

/** How far two videos' frame rates may be apart and count as the same: a phone's 30 a second is 29.97 to 30.02. */
const SAME_RATE = 0.02;
/** Whether a video already is what the new one will be, in every fact FFmpeg gives of it: only then is it copied. */
function fits(
  input: CombineInput,
  frame: Pick<Frame, 'width' | 'height' | 'turn' | 'fps' | 'colours'>,
): boolean {
  const { info, words } = input;
  const video = info.video;
  const facts = frameFacts(words);
  return (
    // Its times and keyframes are the picture's own in an MP4 or MOV.
    info.container === 'mov,mp4,m4a,3gp,3g2,mj2' &&
    video?.codec === 'h264' &&
    /: Video: h264 \((?:Constrained Baseline|Main|High)\)/u.test(pictureLine(words)) &&
    PLAYER.h264PixelFormats.has(video.pixFmt) &&
    video.interlaced !== true &&
    video.width === frame.width &&
    video.height === frame.height &&
    facts.sar === 1 &&
    facts.turn === frame.turn &&
    Math.abs(rateNumber(facts.rate ?? '0') / frame.fps - 1) < SAME_RATE &&
    sameColours(coloursOf(words), frame.colours) &&
    // A matrix that is no turn, or one that mirrors too: the words give its angle only.
    !(/^ {6}display ?matrix: /imu.test(words) && shownMirrored(input.file))
  );
}

/** A stretch of a video copied, in seconds of its own file: up to the keyframe `to`, or (null) to its end. */
interface Stretch {
  from: number;
  /** How long after `from` it is opened, and moved back: a film cut elsewhere, opened right at it, is one keyframe early. */
  later: number;
  to: Packet | null;
  /** When the last picture copied is shown, from the stretch's start. */
  shown: number;
}
/** The stretch of video `n` that is copied, or none. */
function copied(frame: Frame, n: number): Stretch | null {
  const input = frame.inputs[n];
  if (!input?.packets || frame.slow || !fits(input, frame)) return null;
  const [start, end, starts, ends] = input.packets;
  const one = 1 / frame.fps;
  const begins = frame.own[n] ?? 0;
  const stops = begins + (frame.long[n] ?? 0) / frame.fps;
  const [first] = starts;
  const keys = (packets: readonly Packet[]) => packets.filter(({ key }) => key).length;
  // Every keyframe a fresh start, and the first of a whole video its file's first picture (never a phone's trimmed
  // video, whose first pictures are hidden).
  if (keys(start) !== starts.length || keys(end) !== ends.length) return null;
  if (!input.part && (!first || first.pts !== start[0]?.pts || first.pts < 0 || first.pts > one)) return null;
  const covered = frame.overlap / frame.fps;
  const opens = begins + (frame.into[n] ? covered : 0);
  const from = input.part || frame.into[n] ? starts.find((k) => k.pts >= opens - one / 4) : first;
  const cut = frame.into[n + 1] === true ? stops - covered : stops;
  // Up to its file's own end when it ends there; else up to the last keyframe before. (One cut without encoding may
  // have a picture past the end its file says: a download, a cutting tool.)
  const all = frame.into[n + 1] !== true && lastShown(end) < stops - one / 2;
  const to = all ? null : ends.findLast((k) => k.pts <= cut + one / 4);
  if (!from || to === undefined) return null;
  if ((to?.pts ?? stops) - from.pts < COPY_LEAST_S) return null;
  const last = lastShown(end.filter((p) => to === null || p.pts < to.pts));
  // At the new video's own end its last picture is shown up to it: one whose sound runs on much longer is made anew.
  if (n === frame.inputs.length - 1 && to === null && last < stops - ENDS_WITHIN_S - one) return null;
  const next = starts.find((k) => k.pts > from.pts)?.pts ?? Infinity;
  const later = Math.min(LATER_S, (next - from.pts) / 2);
  return { from: from.pts, later, to, shown: last - from.pts };
}

/** FFmpeg's filters that make one video's frames [a, b) what the new video's are, counted from 0. */
function shown(frame: Frame, n: number, a: number, b: number): string {
  const { width, height, rate, fps, colours } = frame;
  const input = frame.inputs[n];
  const video = input?.info.video;
  const own = coloursOf(input?.words ?? '');
  const size = `${String(width)}:${String(height)}`;
  const convert = sameColours(own, colours)
    ? ''
    : `:in_range=${own.range}:out_range=${colours.range}:in_color_matrix=${own.matrix}:out_color_matrix=${colours.matrix}` +
      `:in_primaries=${own.primaries}:out_primaries=${colours.primaries}:in_transfer=${own.transfer}:out_transfer=${colours.transfer}`;
  // Its own clock, an eighth of a frame on: a picture exactly between two frames (60 a second made 25) then falls the
  // same way in every piece, so no picture is shown twice or left out where two pieces meet.
  const shift = Math.round((frame.own[n] ?? 0) * TICKS + (a * TICKS) / fps - TICKS / fps / 8);
  return [
    `settb=1/${String(TICKS)},setpts=PTS-${String(shift)}`.replace('--', '+'),
    ...(video?.interlaced ? ['bwdif=mode=send_frame:deint=interlaced'] : []),
    `fps=fps=${rate}:start_time=0`,
    // Square pixels first (as Export does), then fitted inside the first one's picture and centred on black: picture by
    // picture, as one can change its size half way (a recorder that was turned).
    "scale=w='trunc(iw*if(gt(sar,0),sar,1)/2)*2':h=trunc(ih/2)*2:eval=frame,setsar=1",
    `scale=${size}:force_original_aspect_ratio=decrease:force_divisible_by=2:eval=frame${convert}`,
    `pad=${size}:(ow-iw)/2:(oh-ih)/2:black:eval=frame`,
    'setsar=1,format=yuv420p',
    `setparams=range=${colours.range}:color_primaries=${colours.primaries}:color_trc=${colours.transfer}:colorspace=${colours.matrix}`,
    // Its last picture kept when its picture ends early, to exactly these frames.
    `tpad=stop_mode=clone:stop=${String(b - a)},trim=end_frame=${String(b - a)}`,
  ].join(',');
}

/**
 * A file opened at `seconds`, from its start without a seek: one to 0 goes past the frame an AAC sound begins with, and
 * its first 21 ms were then silent (each video's, after each join).
 */
const opened = (seconds: number, file: string): string[] => [
  ...(seconds > 0 ? openedAt(seconds.toFixed(6)) : []),
  ...['-i', file],
];

const hashed = (parts: unknown, ext: string) =>
  `${createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32)}.${ext}`;
const quiet = ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-nostats', '-progress', 'pipe:2'];
/** What a piece's name says of a video: its bytes, or its path where they are not known. */
const nameOf = (input: CombineInput | undefined) => input?.sha256 ?? input?.file ?? '';
const megapixels = (video: { width: number; height: number } | null | undefined) =>
  ((video?.width ?? 0) * (video?.height ?? 0)) / 1e6;

/** The pictures of frames [from, to) of the new video, made: one or more videos, crossing over at the transitions. */
function made(frame: Frame, from: number, to: number, startS: number, endS: number): CombinePiece {
  const { inputs, at, long, own, overlap, fps, look, width, height, turn } = frame;
  const parts = inputs.flatMap((input, n) => {
    const a = Math.max(0, from - (at[n] ?? 0));
    const b = Math.min(long[n] ?? 0, to - (at[n] ?? 0));
    return b > a ? [{ input, n, a, b }] : [];
  });
  const graph = parts.map(({ n, a, b }, k) => `[${String(k)}:V:0]${shown(frame, n, a, b)}[v${String(k)}]`);
  let picture = 'v0';
  let soFar = (parts[0]?.b ?? 0) - (parts[0]?.a ?? 0);
  for (const [k, part] of parts.entries()) {
    if (k === 0) continue;
    graph.push(
      `[${picture}][v${String(k)}]xfade=transition=${look?.picture ?? 'fade'}:duration=${(overlap / fps).toFixed(6)}:offset=${((soFar - overlap) / fps).toFixed(6)}[x${String(k)}]`,
    );
    picture = `x${String(k)}`;
    soFar += part.b - part.a - overlap;
  }
  // A piece that starts between two frames of the new video (the video before was copied at another rate) has each
  // picture at its own moment all the same, counted from where the piece starts.
  const off = Math.round((from / fps - startS) * TICKS);
  if (off !== 0) {
    graph.push(
      `[${picture}]settb=1/${String(TICKS)},setpts='max(0,round(N*${String(TICKS / fps)})+${String(off)})'[t]`,
    );
    picture = 't';
  }
  const filter = graph.join(';');
  const picked = { width, height, fps };
  return {
    kind: 'make',
    name: hashed([parts.map((p) => nameOf(p.input)), filter], 'mp4'),
    from: parts.map((part) => part.n),
    startS,
    lengthS: endS - startS,
    whole: ({ streams: [pictures] }) => pictures.length === to - from,
    oneThread: false,
    large: [picked, ...parts.map(({ input }) => input.info.video)].some((one) => megapixels(one) > MP_4K),
    work: parts.reduce(
      (sum, { input, a, b }) =>
        sum + (b - a) * (0.5 * megapixels(input.info.video) + megapixels({ width, height })),
      0,
    ),
    args: (dest, encoder, threads) => [
      ...quiet,
      '-copyts',
      '-start_at_zero',
      '-filter_complex_threads',
      String(Math.min(2, threads)),
      // An input's options cover only the -i after them, so every video opens with files only (MUST-1).
      ...parts.flatMap(({ input, n, a }) => [
        ...(encoder === 'libx264' ? [] : ['-hwaccel', 'auto']),
        '-threads',
        String(Math.min(2, threads)),
        ...libraryInput('video'),
        // One graph from start to end, whatever changes in the video: set up anew, it would count its frames anew.
        ...['-reinit_filter', '0'],
        ...(turn === 0 ? [] : ['-noautorotate']),
        ...opened((own[n] ?? 0) + a / fps - LEAD_S, input.file),
      ]),
      '-filter_complex',
      filter,
      ...['-map', `[${picture}]`, '-fps_mode', 'passthrough'],
      ...(off === 0 ? [] : ['-enc_time_base', `1:${String(TICKS)}`]),
      ...fileVideoArgs(encoder, picked, { crf: 18, threads }),
      ...LISTED_ENCODES,
      ...['-map_metadata', '-1', '-video_track_timescale', String(TICKS), '-f', 'mp4', dest],
    ],
    instead: () => [],
  };
}

/** Whether a video's last keyframe is far from its end: each piece of it would be read from there, over and over. */
const keysFar = (end: readonly Packet[] = []): boolean =>
  lastShown(end) - (end.findLast(({ key }) => key)?.pts ?? 0) > KEYS_FAR_S;
/** Frames [from, to) made in pieces of PIECE_S (`keysFar`: a video in one go), none of them ending inside a transition. */
function makeAll(frame: Frame, from: number, to: number, startS: number, endS: number): CombinePiece[] {
  const { inputs, fps, at, into, overlap } = frame;
  const pieces: CombinePiece[] = [];
  const each = Math.round(PIECE_S * fps);
  let a = from;
  while (a < to) {
    // A plain cut always ends a piece; so does the length, unless what is left is short.
    const cut = at.find((start, n) => start > a && start < to && into[n] !== true) ?? to;
    const n = at.findLastIndex((start) => start <= a);
    const wanted = keysFar(inputs[n]?.packets?.[1]) ? (at[n + 1] ?? to) + overlap : a + each;
    let b = cut - a <= each * 1.5 ? cut : Math.min(cut, wanted);
    const within = at.find((start, n) => into[n] === true && b > start && b < start + overlap);
    if (within !== undefined) b = Math.min(cut, within + overlap);
    pieces.push(made(frame, a, b, a === from ? startS : a / fps, b === to ? endS : b / fps));
    a = b;
  }
  return pieces;
}

/** A stretch of video `n` copied as it is, from one keyframe to another (or to its end). */
function copy(frame: Frame, n: number, stretch: Stretch, startS: number, endS: number): CombinePiece {
  const { inputs, at, fps } = frame;
  const input = inputs[n];
  // FFmpeg's -t counts a copied packet by when it is decoded: up to half a frame before the next keyframe is.
  const until = stretch.to === null ? null : stretch.to.dts - stretch.from - 0.5 / fps;
  const what = ['-map', '0:V:0', '-c', 'copy', ...(until === null ? [] : ['-t', until.toFixed(6)])];
  return {
    kind: 'copy',
    name: hashed([nameOf(input), stretch.from, until], 'mp4'),
    from: [n],
    startS,
    lengthS: endS - startS,
    // One FFmpeg complains of (its packets do not hold together: damaged), or that changes its H.264 header half way
    // (another size) is made anew instead.
    whole: ({ streams: [pictures], headers }, said) =>
      said === '' &&
      headers.size === 1 &&
      pictures[0]?.key === true &&
      Math.abs(pictures[0].pts) < 0.5 / fps &&
      Math.abs(lastShown(pictures) - stretch.shown) < 0.5 / fps,
    work: endS - startS,
    oneThread: true,
    args: (dest) => [
      ...quiet,
      ...libraryInput('video'),
      ...['-itsoffset', stretch.later.toFixed(6), '-ss', (stretch.from + stretch.later).toFixed(6)],
      ...['-i', input?.file ?? ''],
      ...[...what, '-map_metadata', '-1', '-video_track_timescale', String(TICKS), '-f', 'mp4', dest],
      ...[...what, '-bsf:v', 'h264_mp4toannexb,extract_extradata', ...LISTED],
    ],
    instead: () => {
      const local = (seconds: number) => (at[n] ?? 0) + Math.round((seconds - (at[n] ?? 0) / fps) * fps);
      return makeAll(frame, local(startS), local(endS), startS, endS);
    },
  };
}

/** An AAC frame (samples). */
const AAC = 1024;
/** How long one piece of the sound is (AAC frames: two minutes). */
const SOUND_FRAMES = 5625;
/** How many frames more are encoded before and after it, and left out: the encoder has then settled where two meet. */
const SETTLE = { before: 16, after: 4 };

/**
 * A file's sound from its moment `since` (samples at HZ) on, at HZ, with silence wherever the file has none: never more
 * than 40 ms from the times its file gives (nearer than that, many a recorder's own times waver).
 */
const soundFrom = (since: number) =>
  `aresample=${String(HZ)},aresample=async=1:min_hard_comp=0.04:first_pts=${String(since)}`;

/**
 * All the sound, in pieces of about two minutes made side by side: each video's for exactly as long as its picture,
 * crossing over where the picture does. Each piece holds the very AAC frames one long encode would have at its place,
 * so end to end they are that one sound; a piece never begins or ends inside a transition.
 */
function sounds(frame: Frame, total: number, most: number): CombinePiece[] {
  const { inputs, at, long, own, into, overlap, look, fps, slow } = frame;
  const sample = (frames: number) => Math.round((frames / fps) * HZ);
  const end = sample(total);
  const spans = inputs.map((input, n) => {
    const start = sample(at[n] ?? 0);
    return {
      input,
      n,
      start,
      stop: sample((at[n] ?? 0) + (long[n] ?? 0)),
      met: sample((at[n] ?? 0) + overlap),
    };
  });
  const pieces: CombinePiece[] = [];
  for (let from = 0; from * AAC < end;) {
    let to = from + most;
    for (const { n, start, met } of spans)
      if (into[n] && (to + SETTLE.after) * AAC > start && (to - SETTLE.before) * AAC < met)
        to = Math.ceil(met / AAC) + SETTLE.before;
    // What little would be left goes with this one.
    const last = (to + most / 4) * AAC >= end;
    const a = Math.max(0, from - SETTLE.before);
    const b = last ? end : (to + SETTLE.after) * AAC;
    const heard = spans.filter(({ start, stop }) => stop > a * AAC && start < b);
    const files = heard.filter(({ input }) => input.info.audio);
    const graph = heard.map(({ input, n, start, stop }) => {
      const first = Math.max(0, a * AAC - start);
      const samples = Math.min(stop, b) - start - first;
      const since = first + Math.round((own[n] ?? 0) * HZ);
      // Its sound from its file's start (silence until it begins, and wherever it has gaps), then silence to the length.
      // first_pts counts in the rate of the sound it is given: that is made HZ before it.
      return input.info.audio
        ? `[${String(files.findIndex((one) => one.n === n))}:a:0]${soundFrom(slow ? 0 : since)},aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=${slow ? `start_sample=${String(since)}:end_sample=${String(since + samples)}` : `end_sample=${String(samples)}`},asetpts=N/SR/TB[a${String(n)}]`
        : `anullsrc=r=${String(HZ)}:cl=stereo,aformat=sample_fmts=fltp,atrim=end_sample=${String(samples)}[a${String(n)}]`;
    });
    let so = `a${String(heard[0]?.n ?? 0)}`;
    for (const { n, start, met } of heard.slice(1)) {
      graph.push(
        into[n]
          ? `[${so}][a${String(n)}]acrossfade=ns=${String(met - start)}:${look?.sound ?? ''}[y${String(n)}]`
          : `[${so}][a${String(n)}]concat=n=2:v=0:a=1[y${String(n)}]`,
      );
      so = `y${String(n)}`;
    }
    const filter = graph.join(';');
    const kept = `lt(n,${String(from - a)})${last ? '' : `+gte(n,${String(to - a)})`}`;
    const lengthS = (Math.min(end, to * AAC) - from * AAC) / HZ;
    const least = (last ? Math.ceil(end / AAC) : to) - from;
    pieces.push({
      kind: 'sound',
      name: hashed([files.map(({ input }) => nameOf(input)), filter, kept], 'aac'),
      from: files.map(({ n }) => n),
      startS: (from * AAC) / HZ,
      lengthS,
      // As many frames as its length has; the last piece also has what the encoder still held.
      whole: ({ streams: [frames] }) => (last ? frames.length >= least : frames.length === least),
      work: lengthS * 2,
      oneThread: true,
      args: (dest) => [
        ...quiet,
        ...['-copyts', '-start_at_zero'],
        ...files.flatMap(({ input, n, start }) => [
          ...['-vn', '-threads', '1', ...libraryInput('video')],
          ...opened(slow ? 0 : (own[n] ?? 0) + (a * AAC - start) / HZ - LEAD_S, input.file),
        ]),
        ...['-filter_complex', filter, '-map', `[${so}]`],
        ...['-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '192k', '-bsf:a', `noise=drop='${kept}'`],
        ...LISTED_ENCODES,
        ...['-map_metadata', '-1', '-f', 'adts', dest],
      ],
      instead: () => [],
    });
    if (last) break;
    from = to;
  }
  return pieces;
}

/** How much of a video's sound is compared with its source at one place (s), and the least worth it. */
const HEARD_S = { most: 2, least: 0.5 };
/** Where each video's sound is compared: as it starts, half way and just before it ends, never inside a transition. */
function heardAt({ inputs, at, long, own, into, overlap, fps }: Frame): Moment[] {
  return inputs.flatMap(({ file, info }, n) => {
    const begins = (at[n] ?? 0) / fps;
    const from = begins + (into[n] ? overlap / fps : 0);
    const to = begins + ((long[n] ?? 0) - (into[n + 1] ? overlap : 0)) / fps;
    const lengthS = Math.min(HEARD_S.most, to - from);
    if (!info.audio || lengthS < HEARD_S.least) return [];
    return [...new Set([from, (from + to - lengthS) / 2, to - lengthS])].map((startS) => ({
      ...{ n, file, startS, lengthS },
      ownS: (own[n] ?? 0) + startS - begins,
    }));
  });
}

/**
 * Refuse what cannot be joined, in the operator's words; else the pieces that make it, to be joined by combineJoin.
 * (`soundFrames`: tests ask of short videos what pieces of sound of two minutes do.)
 */
export function combinePlan(
  inputs: readonly CombineInput[],
  choice: CombineChoice = CUT,
  slow = false,
  soundFrames = SOUND_FRAMES,
): CombinePlan {
  if (
    choice.transition !== 'cut' &&
    (!Number.isInteger(choice.transitionMs) ||
      choice.transitionMs < COMBINE_TRANSITION_MS.least ||
      choice.transitionMs > COMBINE_TRANSITION_MS.most)
  )
    throw new Error('Choose a transition of 0.5 to 3 seconds, then Combine again.');
  if (inputs.length > COMBINE_MOST)
    throw new Error(`Combine takes at most ${String(COMBINE_MOST)} videos at once. Choose fewer.`);
  for (const [at, input] of inputs.entries()) {
    const which = input.name === undefined ? `Video ${String(at + 1)}` : `“${input.name}”`;
    if (!input.info.video || input.info.video.still)
      throw new Error(`${which} is not a video Drashti can combine. Choose videos only.`);
    if (hasAlpha(input.info))
      throw new Error(
        `${which} has transparency, which a combined video cannot keep. Choose videos without it.`,
      );
    if (!input.info.durationMs || input.info.durationMs <= 0)
      throw new Error(`${which}’s length could not be read. Check that it plays, then combine again.`);
    // Its file says it is shorter than its pictures are: joined by that length, the rest would be left out unsaid.
    const shownTo = lastShown(input.packets?.flat() ?? []);
    if (shownTo * 1000 > input.info.durationMs + LENGTH_SLACK_MS)
      throw new Error(
        `${which} is longer than its file says, so part of it would be lost. Import it again or leave it out, then combine again.`,
      );
  }
  const [first] = inputs;
  if (!first || (inputs.length < 2 && !first.part)) throw new Error('Choose two or more videos to combine.');
  const turn = slow ? 0 : keptTurn(inputs);
  const { width, height, rate } = pictureOf(first, turn);
  const fps = rateNumber(rate);
  const lengths = inputs.map(({ info, part }) => (part ? part.endMs - part.startMs : (info.durationMs ?? 0)));
  // A spoiled file may say any length: planned by it, Main would stand still.
  if (lengths.reduce((sum, ms) => sum + ms, 0) > LONGEST_MS)
    throw new Error(
      `The chosen videos say they are longer than ${String(LONGEST_MS / 3_600_000)} hours together. Check each one’s length in Media, then combine fewer.`,
    );
  const { joins, short } = combineJoins(lengths, choice);
  // Never rounded up: two of them always fit in a video twice their length.
  const overlap = choice.transition === 'cut' ? 0 : Math.floor((choice.transitionMs / 1000) * fps + 1e-6);
  const long = lengths.map((ms) => Math.max(1, Math.round((ms / 1000) * fps)));
  const into = [false, ...joins.map((join) => join === 'transition')];
  const at: number[] = [];
  let total = 0;
  for (const [n, frames] of long.entries()) {
    at.push(total - (into[n] ? overlap : 0));
    total = (at[n] ?? 0) + frames;
  }
  const frame: Frame = {
    ...{ inputs, width, height, turn, rate, fps, at, long, into, overlap, slow },
    own: inputs.map(({ part }) => (part?.startMs ?? 0) / 1000),
    colours: coloursOf(first.words),
    look: choice.transition === 'cut' ? null : LOOKS[choice.transition],
  };
  // The copied stretches, and between them what is made: [from, to) in the new video's frames and seconds.
  const pictures: CombinePiece[] = [];
  const seen: Moment[] = [];
  let doneFrame = 0;
  let doneS = 0;
  for (const n of inputs.keys()) {
    const stretch = copied(frame, n);
    if (!stretch) continue;
    // When its own file's beginning would be, in the new video.
    const start = (at[n] ?? 0) / fps - (frame.own[n] ?? 0);
    const startS = start + stretch.from;
    const startFrame = Math.round(startS * fps);
    if (startFrame > doneFrame) pictures.push(...makeAll(frame, doneFrame, startFrame, doneS, startS));
    const before = pictures.at(-1);
    // Two copied one after the other: the first shows until the second begins (its first picture may be a moment in).
    if (before) before.lengthS = startS - before.startS;
    const end = (at[n] ?? 0) + (long[n] ?? 0);
    doneS = stretch.to === null ? end / fps : start + stretch.to.pts;
    doneFrame = stretch.to === null ? end : Math.round(doneS * fps);
    pictures.push(copy(frame, n, stretch, pictures.length === 0 ? 0 : startS, doneS));
    const middle = (startS + Math.min(doneS, startS + stretch.shown)) / 2;
    seen.push({ n, file: inputs[n]?.file ?? '', startS: middle, ownS: middle - start, lengthS: 4 / fps });
  }
  if (doneFrame < total) pictures.push(...makeAll(frame, doneFrame, total, doneS, total / fps));
  return {
    ...{ joins, short, width, height, turn, rate },
    lengthMs: Math.round((total / fps) * 1000),
    pieces: [...sounds(frame, total, soundFrames), ...pictures],
    // The slow way reads as whatever it would be compared with does.
    ...{ heard: slow ? [] : heardAt(frame), seen },
    stops: inputs.flatMap(({ packets }, n) => (packets?.[0].length && !packets[1].length ? [n] : [])),
  };
}

/**
 * The list the join reads: Drashti's own pieces in `folder`, each by its whole address (a bare name is looked for beside
 * the list only where no "#" or "?" stands in the folder's path) with how long it lasts, so the next one starts at its
 * very moment.
 */
export function combineList(pieces: readonly CombinePiece[], folder: string): string {
  const micro = (seconds: number) => Math.round(seconds * 1e6);
  return [
    'ffconcat version 1.0',
    ...pieces
      .filter((piece) => piece.kind !== 'sound')
      .map(
        ({ name, startS, lengthS }) =>
          `file '${`file:${join(folder, name)}`.replaceAll("'", "'\\''")}'\nduration ${String(micro(startS + lengthS) - micro(startS))}us`,
      ),
    '',
  ].join('\n');
}

/**
 * The pieces joined into the new video, copied: nothing is made again. Pieces made by different encoders (or copied from
 * different ones) each carry their own H.264 header: extract_extradata has the MP4 name each one, which QuickTime needs,
 * and each keyframe repeats its own, which Chromium's decoders read. The sound begins one AAC frame early, the frame an
 * encoder always puts first, so it is heard at its very moment. Parts of one video (`of`) keep what that file says of
 * itself (its title, its date), and are given `tags`. It is `turn`ed as its pieces are (keptTurn).
 */
export function combineJoin(
  folder: string,
  dest: string,
  { turn = 0, of, tags = [] }: { turn?: number; of?: string; tags?: readonly string[] } = {},
): string[] {
  const what = ['-map', '0:v:0', '-map', '1:a:0', '-c', 'copy'];
  return [
    ...quiet,
    ...(turn === 0 ? [] : ['-display_rotation:v:0', String(turn)]),
    ...ownPieces(join(folder, COMBINE_LIST)),
    ...['-itsoffset', (-AAC / HZ).toFixed(6)],
    ...['-protocol_whitelist', 'file', '-format_whitelist', 'aac', '-i', join(folder, COMBINE_SOUND)],
    ...(of === undefined ? [] : [...libraryInput('video'), '-i', of]),
    ...[...what, '-bsf:v', 'extract_extradata', '-video_track_timescale', String(TICKS)],
    ...['-map_metadata', of === undefined ? '-1' : '2', '-map_chapters', '-1', ...tags],
    ...['-movflags', `+faststart${tags.length > 0 ? '+use_metadata_tags' : ''}`, '-f', 'mp4', dest],
    ...[...what, ...LISTED],
  ];
}
/** How much is decoded before and after each seam (s). */
const PROVED_S = 2;
/**
 * What proves the joined video at `file` before it is called ready. By what was written into it (`written`: combineJoin's
 * list) it has exactly the pictures and the sound its pieces have (`moments`), each at its own moment, and the last
 * within a frame of its end; else `off`: the videos it goes wrong at. Then `seams`: the two seconds before and after each
 * seam decoded, picture and sound, with every picture there, at its moment, and not one complaint; and each video's own
 * sound (`heard`) and a picture of each still copied (`seen`) beside what its file has at that moment.
 */
export function combineProof(
  { lengthMs, rate, heard: sounds, seen }: Pick<CombinePlan, 'lengthMs' | 'rate' | 'heard' | 'seen'>,
  pieces: readonly CombinePiece[],
  { moments, damaged }: Pick<PiecesDone, 'moments' | 'damaged'>,
  { streams: [pictures, frames] }: Written,
  file: string,
): { off: readonly number[] } | { seams: Piece[] } {
  const near = 0.001;
  const fps = rateNumber(rate);
  const at = Float64Array.from(pictures, ({ pts }) => pts).sort();
  /** Each picture piece's first picture in the joined video, and the last one's end. */
  const seams = [0];
  const shows = pieces.filter(({ kind }) => kind !== 'sound');
  for (const { name, startS, from } of shows) {
    const own = moments.get(name)?.slice().sort() ?? new Float64Array();
    const first = seams.at(-1) ?? 0;
    const off =
      own.length === 0 ||
      own.some((moment, n) => {
        const there = at[first + n] ?? Number.NaN;
        return !(Math.abs(there - startS - moment + (own[0] ?? 0)) < near);
      });
    if (off) return { off: from };
    seams.push(first + own.length);
  }
  const heard = pieces.reduce(
    (sum, { kind, name }) => sum + (kind === 'sound' ? (moments.get(name)?.length ?? 0) : 0),
    0,
  );
  const last = at.at(-1) ?? -1;
  if (at.length !== seams.at(-1) || frames.length !== heard) return { off: [] };
  if (last >= lengthMs / 1000 || last < lengthMs / 1000 - ENDS_WITHIN_S - 1 / fps) return { off: [] };
  const names = pieces.map(({ name }) => name);
  const decoded = seams.map((seam): Piece => {
    const from = Math.max(0, seam - Math.ceil(PROVED_S * fps));
    const shown = at.slice(from, seam + Math.ceil(PROVED_S * fps));
    const start = from === 0 ? 0 : (shown[0] ?? 0) - 0.25 / fps;
    const end = (shown.at(-1) ?? 0) + 0.25 / fps;
    const lengthS = end - start;
    return {
      name: hashed([names, from, lengthS], 'txt'),
      from: shows.flatMap((piece) =>
        piece.startS < end && piece.startS + piece.lengthS > start ? piece.from : [],
      ),
      ...{ lengthS, work: lengthS, oneThread: true },
      whole: ({ streams: [drawn] }, said) =>
        said === '' &&
        drawn.length === shown.length &&
        drawn.every(({ pts }, n) => Math.abs(pts + start - (shown[n] ?? 0)) < 0.25 / fps),
      // How long is said of each output: said of the file, FFmpeg counts it anew at each new H.264 header.
      args: (dest) => [
        ...[...quiet, '-threads', '1', ...libraryInput('video')],
        ...opened(start, file),
        ...['-map', '0:V:0', '-t', lengthS.toFixed(6), '-c', 'wrapped_avframe', '-fps_mode', 'passthrough'],
        ...['-enc_time_base', `1:${String(TICKS)}`, ...LISTED],
        ...['-map', '0:a:0', '-t', lengthS.toFixed(6), '-f', 'framecrc', dest],
      ],
      instead: () => [],
    };
  });
  return {
    seams: [
      ...decoded,
      // Of a damaged one two readings differ: there is nothing to compare it with.
      ...sounds.flatMap((moment) => (damaged.has(moment.n) ? [] : [beside(names, file, moment, HEARD)])),
      ...seen.flatMap((moment) =>
        pieces.some(({ kind, from }) => kind === 'copy' && from.includes(moment.n))
          ? [beside(names, file, { ...moment, ownS: moment.ownS - 1.5 / fps }, SEEN)]
          : [],
      ),
    ],
  };
}

/** How a moment of the new video ([0]) and of its source ([1]) become one small file, and whether they are the same. */
interface Beside {
  /** How long before it each is opened (s): a sound's decoder has settled by then. */
  lead: number;
  /** `leads`: how much before the moment each begins. */
  graph: (lengthS: number, leads: readonly number[]) => string;
  as: string[];
  same: (file: Buffer) => boolean;
}
const HEARD: Beside = {
  lead: 0.5,
  graph: (lengthS, leads) => {
    const samples = (seconds: number) => String(Math.round(seconds * HEARD_HZ));
    const each = leads.map(
      (lead, n) =>
        // Its sides not alike in it, so that two against each other do not end as silence.
        `[${String(n)}:a:0]${soundFrom(0)},aformat=channel_layouts=stereo,pan=mono|c0=c0+0.5*c1,aresample=${String(HEARD_HZ)},apad,atrim=start_sample=${samples(lead)}:end_sample=${samples(lead + lengthS)},asetpts=N/SR/TB[s${String(n)}]`,
    );
    return `${each.join(';')};[s0][s1]join=inputs=2:channel_layout=stereo`;
  },
  as: ['-c:a', 'pcm_s16le', '-f', 's16le'],
  same: sameSound,
};
const SEEN: Beside = {
  lead: 0,
  // Each turned (and mirrored) as its file says. The new one's first picture, and the source's about that moment. Where
  // a copy says nothing of its colours, a decoder keeps what the piece before it said: compared as if both said the same.
  graph: () => {
    const as = `setparams=range=tv:colorspace=bt709,scale=${String(SEEN_SIDE)}:${String(SEEN_SIDE)}:flags=area,setsar=1,format=gray`;
    return `[0:V:0]trim=end_frame=1,${as}[a];[1:V:0]${as}[b];[a][b]concat=n=2:v=1`;
  },
  as: ['-fps_mode', 'passthrough', '-f', 'rawvideo'],
  same: samePicture,
};
/** One of those to be made and looked at: wrong of no one video, so that all is made the slow way. */
function beside(
  names: readonly string[],
  file: string,
  { file: source, startS, ownS, lengthS }: Moment,
  { lead, graph, as, same }: Beside,
): Piece {
  const from = [Math.max(0, startS), Math.max(0, ownS)];
  const leads = from.map((at) => Math.min(at, lead));
  return {
    name: hashed([names, source, startS, as], 'raw'),
    from: [],
    ...{ lengthS, work: lengthS, oneThread: true },
    whole: (_written, _said, made) => same(readFileSync(made)),
    args: (dest) => [
      ...quiet,
      ...[file, source].flatMap((of, n) => {
        const before = leads[n] ?? 0;
        const at = (from[n] ?? 0) - before;
        return [
          ...['-threads', '1', ...libraryInput('video')],
          ...['-t', (before + lengthS).toFixed(6), ...opened(at, of)],
        ];
      }),
      ...['-filter_complex', graph(lengthS, leads), ...as, dest],
    ],
    instead: () => [],
  };
}
/** The list's name in the work folder, and the sound's: its pieces end to end. */
export const COMBINE_LIST = 'pieces.txt';
export const COMBINE_SOUND = 'sound.aac';

/** The new video's name: the ones it joins, in order ("Opening + Talk.mp4"), or the first and how many more. */
export function combinedName(names: readonly string[]): string {
  const titles = names.map((name) => basename(name, extname(name)).trim() || 'Video');
  const all = titles.join(' + ');
  return `${all.length <= 80 ? all : `${titles[0] ?? 'Video'} + ${String(titles.length - 1)} more`}.mp4`;
}
