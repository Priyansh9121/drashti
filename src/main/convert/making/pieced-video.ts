import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ClipPart } from '../../../shared/playlists/clip-parts';
import { streamLines } from '../../media/playing/ffmpeg-words';
import {
  COMBINE_LIST,
  COMBINE_SOUND,
  type CombineChoice,
  type CombineInput,
  combineJoin,
  combineList,
  type CombinePiece,
  type CombinePlan,
  combinePlan,
  combineProof,
  combineReadArgs,
  frameFacts,
  PIECE_S,
} from '../combine/combine-plan';
import type { CopyOptions, ReadWords } from '../plan/convert-service';
import type { PiecesDone } from './pieces';
import type { MediaInfo } from '../plan/plan';
import { type Packet, Written } from './written';

/** The folder in Media's own where new videos are made (combine-service.ts empties it at each start). */
export const PIECES_FOLDER = 'video-combine-work';

/** A new video made in pieces (combine-plan.ts): its plan, what is made of it so far, and how it is joined and proved. */
export class PiecedVideo {
  /** Null: not planned (yet). */
  plan: CombinePlan | null = null;
  readonly done: PiecesDone = { moments: new Map(), damaged: new Set(), slow: false };
  private inputs: readonly CombineInput[] = [];
  private pieces: readonly CombinePiece[] = [];
  private written = new Written();
  /** The videos that are not copied, though they looked as if they could be: they did not pass (combineProof). */
  private readonly anew = new Set<number>();
  constructor(
    private readonly folder: string,
    private readonly choice?: CombineChoice,
  ) {}

  /** Plan it of these videos, as the idle worker read them; throws, in the operator's words, what cannot be joined. */
  of(inputs: readonly CombineInput[]): CombinePlan {
    this.inputs = inputs;
    return (this.plan = combinePlan(
      inputs.map(({ packets, ...input }, at) =>
        this.anew.has(at) || !packets ? input : { ...input, packets },
      ),
      this.choice,
      this.done.slow,
    ));
  }
  readonly list = (): readonly CombinePiece[] => this.plan?.pieces ?? [];
  /** Its pieces are made: the sound's end to end, and the list of the picture's, for the join. */
  readonly made = async (pieces: readonly CombinePiece[]): Promise<void> => {
    const sound = join(this.folder, COMBINE_SOUND);
    await writeFile(sound, '');
    for (const { kind, name } of pieces)
      if (kind === 'sound') await appendFile(sound, await readFile(join(this.folder, name)));
    await writeFile(join(this.folder, COMBINE_LIST), combineList(pieces, this.folder));
    this.pieces = pieces;
  };
  /** FFmpeg's arguments to join them; it lists what it writes (stdout). */
  join(dest: string, more?: { of: string; tags: readonly string[] }): string[] {
    this.written = new Written();
    return combineJoin(this.folder, dest, { turn: this.plan?.turn, ...more });
  }
  readonly stdout = (chunk: Buffer): void => {
    this.written.push(chunk);
  };
  readonly proof = (file: string): ReturnType<typeof combineProof> =>
    this.plan ? combineProof(this.plan, this.pieces, this.done, this.written, file) : { off: [] };
  /** The copied ones where it went wrong are made anew; were none copied there, all of it, the slow way. */
  readonly again = (off: readonly number[]): boolean => {
    const wrong = this.pieces.flatMap(({ kind, from }) =>
      kind === 'copy' ? from.filter((at) => off.includes(at)) : [],
    );
    if (wrong.length === 0) {
      if (this.done.slow) return false;
      this.done.slow = true;
      this.done.moments.clear();
    }
    for (const at of wrong) this.anew.add(at);
    this.of(this.inputs);
    return true;
  };
}

/**
 * How far apart its pictures may be, in frames, to be a steady video's, and how far their rate here may be from the
 * whole file's: some phones let a frame go in the dark, and at that lower rate a part's made ends would lose pictures.
 */
const STEADY = { least: 0.5, most: 1.5, rate: 0.005 };
const steady = (packets: readonly Packet[], fps: number): boolean => {
  // Past the last one's decoding time a picture may be missing: it comes after where the list stops.
  const upTo = packets.at(-1)?.dts ?? 0;
  const at = Float64Array.from(packets.flatMap(({ pts }) => (pts <= upTo ? [pts] : []))).sort();
  const lasts = (at.at(-1) ?? 0) - (at[0] ?? 0);
  if (Math.abs(((at.length - 1) / lasts / fps || 1) - 1) > STEADY.rate) return false;
  return at.every((moment, n) => {
    const frames = (moment - (at[n - 1] ?? moment - 1 / fps)) * fps;
    return frames > STEADY.least && frames < STEADY.most;
  });
};

/** Whether one of these is long enough to be worth it: a short one is encoded as quickly. */
const longEnough = (parts: readonly ClipPart[], endsMs = Infinity): boolean =>
  parts.some(({ startMs, endMs }) => Math.min(endMs, endsMs) - startMs > PIECE_S * 1000);
/**
 * One part or more of ONE video as a video of its own (Trim's cut, Export clip, an edit of its start and end alone;
 * `endMs` Infinity: to its end), when all of it is known to be good to copy: a steady H.264 picture in an MP4, with
 * stereo sound and no chapters. Then only the moments from each part's start to the next fresh start, and from the last
 * one before its end, are encoded; the rest is copied, bit for bit. Everything else, and whatever does not come out
 * whole or does not pass its proof, is made whole by `whole`, FFmpeg's one command for it, as before; and short parts
 * (null) are not even read for it.
 */
export function keptParts(
  file: string,
  parts: readonly ClipPart[],
  folder: string,
  whole: (dest: string) => string[],
  tags: readonly string[] = [],
):
  | (Pick<CopyOptions, 'args' | 'stdout' | 'pieces' | 'readArgs' | 'alsoRead'> & {
      inspect(info: MediaInfo, words: ReadWords): void;
    })
  | null {
  if (!longEnough(parts)) return null;
  const video = new PiecedVideo(folder);
  const instead = () => {
    video.plan = null;
  };
  return {
    inspect: (info, { words, packets, more: others }) => {
      video.plan = null;
      if (!worthKeeping(info, parts)) return;
      const facts = frameFacts(words);
      const [top = 0, bottom = 1] = (facts.rate ?? '0').split('/').map(Number);
      const sound = streamLines(words).find((line) => line.includes(': Audio: '));
      if (!sound?.includes(' Hz, stereo,') || /^ {2}Chapters:/mu.test(words)) return;
      const inputs = [{ info, words, packets }, ...others].map((read, at) => ({
        ...{ ...read, file },
        part: {
          startMs: parts[at]?.startMs ?? 0,
          endMs: Math.min(parts[at]?.endMs ?? 0, info.durationMs ?? 0),
        },
      }));
      if (
        !inputs.every(({ packets: [start, end] }) => steady(start, top / bottom) && steady(end, top / bottom))
      )
        return;
      try {
        const plan = video.of(inputs);
        const copies = plan.pieces.filter(({ kind }) => kind === 'copy');
        if (new Set(copies.flatMap(({ from }) => from)).size < parts.length) instead();
      } catch {
        instead();
      }
    },
    alsoRead: parts.slice(1).map(() => file),
    readArgs: (_file, at) => combineReadArgs(file, parts[at]),
    args: (dest) => (video.plan ? video.join(dest, { of: file, tags }) : whole(dest)),
    stdout: video.stdout,
    pieces: {
      ...{ folder, done: video.done, made: video.made, proof: video.proof },
      // A stretch that cannot be copied after all: made whole as well.
      list: () => video.list().map((piece) => ({ ...piece, instead: () => [] })),
      again: () => {
        instead();
        return true;
      },
      failed: () => {
        instead();
        return null;
      },
    },
  };
}
/** Whether parts of this video are worth reading for keptParts. */
export const worthKeeping = (info: MediaInfo, parts: readonly ClipPart[]): boolean =>
  info.container === 'mov,mp4,m4a,3gp,3g2,mj2' &&
  info.video?.codec === 'h264' &&
  info.audio !== null &&
  longEnough(parts, info.durationMs ?? 0);
