import { renameSync, rmSync } from 'node:fs';
import { availableParallelism, freemem, totalmem } from 'node:os';
import { join } from 'node:path';
import { throughLockLater } from '../../files/state-file';
import { SOFTWARE } from './file-encoder';
import type { Written } from './written';

/*
 * A new video made in pieces, side by side (Combine videos…, alpha.31): as many at once as this computer has room for
 * while nothing is up, one at a time while something is (a still, a slide), all of them stopped at once when a video,
 * the stream or a recording starts. A finished piece stays in the work folder, so going on after a show makes only what
 * was not finished. The video chip makes one at a time, the processor the others beside it; one the chip could not make
 * is made by the processor, and a copied stretch that did not come out whole is made anew.
 */
export interface Piece {
  /** Its file's name in the work folder. */
  name: string;
  /** Which of the job's videos it is made from. */
  from: readonly number[];
  /** How long it lasts (s), and about how long it takes to make against the others. */
  lengthS: number;
  work: number;
  /** FFmpeg has use for one thread only (sound, a copy): as many of these go side by side as the processor has threads. */
  oneThread: boolean;
  /** Larger than 4K, in what it reads or makes: over 2 GB of memory, so while there are any one encode goes at a time. */
  large?: boolean;
  args(dest: string, encoder: string, threads: number): string[];
  /** Whether what FFmpeg wrote to `file` (each packet's moment, written.ts) is all of it; `said`: what it complained of. */
  whole(written: Written, said: string, file: string): boolean;
  /** What to make in its place when it cannot be made as asked (nothing: the job fails). */
  instead(): Piece[];
}
/** How an FFmpeg command ended. */
export interface PieceEnd {
  code: number | null;
  /** What it wrote, as it listed it. */
  written: Written;
  /** It said something went wrong while it read (a damaged part it went past), or why it failed. */
  said: string;
}
/** What a job has made so far: kept while it waits for a show, so it goes on from there. */
export interface PiecesDone {
  /** Each finished piece's name, and the moments of the packets it holds (s). */
  moments: Map<string, Float64Array>;
  /** The videos FFmpeg went past a damaged part of. */
  damaged: Set<number>;
  /** What was joined did not pass its check: all of it is made anew, by the processor, with nothing copied. */
  slow: boolean;
}
export interface PieceJob {
  folder: string;
  done: PiecesDone;
  /**
   * What this computer has room for now: by which encoder, how many threads in all, how many encodes at once, and how
   * many `more` there is free memory for (left out: as many).
   */
  room(): { encoder: string; threads: number; encodes: number; more?: number };
  /** Run FFmpeg, telling how many seconds are written; `stop` ends it (it then ends with a code). */
  run(
    args: string[],
    part: string,
    lengthS: number,
    told: (seconds: number) => void,
  ): { stop(): void; ended: Promise<PieceEnd> };
  /** Given what makes the pieces look again at once: something went up (left out: they look each second). */
  look?(again: () => void): void;
  /** The job is stopping (Stop, a show starting, quitting): nothing more is begun. */
  stopping(): boolean;
  /** How much of the work is done, and how much there is: more than at first when a copied stretch is made after all. */
  progress(done: number, work: number): void;
}
export interface PiecesMade<P extends Piece> {
  /** What was made, in order (what stood in for a piece in its place); null when it could not be, or was stopped. */
  pieces: P[] | null;
  /** The piece that could not be made, and of which videos: the one FFmpeg complained of, where it said which. */
  failed: { piece: P; from: readonly number[] } | null;
}

/** How much memory one encode may need. */
const ENCODE_BYTES = 2 ** 31;
/**
 * What this computer has room for while nothing plays, is on air or records (those stop the pieces altogether): with a
 * slide or a picture up, one piece at a time on one thread, never the video chip, so a transition stays smooth; with
 * nothing up, all the processor's threads, and an encode for every three of them (at most 6, and one for each 2 GB of
 * memory, of what is free too: a Mac counts what it can give back at once as used, so there it is not asked).
 */
export function piecesRoom(
  encoder: string,
  up: boolean,
  { threads, memory, free }: { threads: number; memory: number; free?: number } = {
    ...{ threads: availableParallelism(), memory: totalmem() },
    ...(process.platform === 'darwin' ? {} : { free: freemem() }),
  },
): ReturnType<PieceJob['room']> {
  if (up) return { encoder: SOFTWARE, threads: 1, encodes: 1 };
  const encodes = Math.max(1, Math.min(6, Math.floor(threads / 3), Math.floor(memory / ENCODE_BYTES)));
  return {
    encoder,
    threads,
    encodes,
    ...(free === undefined ? {} : { more: Math.floor(free / ENCODE_BYTES) }),
  };
}
/** The most threads one encode has use for. */
const THREADS_MOST = 8;
/**
 * A save's own command, written for one thread beside a show, with all it has use for: nothing is up. Read from more
 * than one place at once (a clip of several parts), only its encode has them, so its readers do not add up.
 */
export function manyThreads(
  args: string[],
  threads = Math.min(THREADS_MOST, availableParallelism()),
): string[] {
  const from = args.indexOf('-i') === args.lastIndexOf('-i') ? 0 : args.lastIndexOf('-i');
  return args.map((arg, at) =>
    at > from && arg === '1' && /^-(?:filter_|filter_complex_)?threads(?::v)?$/u.test(args[at - 1] ?? '')
      ? String(threads)
      : arg,
  );
}

/**
 * FFmpeg's words, at its error level, for a chip that cannot read a video (-hwaccel auto): the processor reads it whole
 * then, so they are no complaint, and no line of them is kept (convert-service.ts).
 */
export const NO_CHIP =
  /Failed setup for format \S+: hwaccel initialisation returned error|Device creation failed: |Cannot load nvcu\w+\.dll|Could not dynamically load CUDA|^\s*Last message repeated/u;

/**
 * Which of a piece's videos FFmpeg complained of: it names each by its place among the files it opened ("[in#1/mov…]",
 * "[vist#1:0/h264…]"), which is their place in `from`; a piece of one video can only mean that one.
 */
function complained({ from }: Piece, said: string): readonly number[] {
  if (said === '' || from.length === 1) return said === '' ? [] : from;
  return [...said.matchAll(/\[(?:in|[av]ist)#(\d+)/gu)].flatMap(([, at]) => from[Number(at)] ?? []);
}

interface Slot<P> {
  piece: P;
  /** The video chip could not make it: the processor does. */
  software: boolean;
  going: { stop(): void; threads: number; encoder: string; spare: boolean } | null;
  done: boolean;
  share: number;
}

export async function makePieces<P extends Piece>(
  wanted: readonly P[],
  job: PieceJob,
): Promise<PiecesMade<P>> {
  const slot = (piece: P): Slot<P> => ({ piece, software: false, going: null, done: false, share: 0 });
  const now: { slots: Slot<P>[]; failed: PiecesMade<P>['failed']; wake: () => void } = {
    slots: wanted.map(slot),
    failed: null,
    wake: () => undefined,
  };
  const { moments, damaged } = job.done;
  const changed = () => new Promise<void>((resolve) => (now.wake = resolve));
  const tell = () => {
    const { slots } = now;
    job.progress(
      slots.reduce((sum, { piece, share }) => sum + piece.work * share, 0),
      slots.reduce((sum, { piece }) => sum + piece.work, 0),
    );
  };
  const make = async (one: Slot<P>, encoder: string, threads: number): Promise<void> => {
    const { piece } = one;
    const file = join(job.folder, piece.name);
    const part = `${file}.part`;
    const run = job.run(piece.args(part, encoder, threads), part, piece.lengthS, (seconds) => {
      one.share = Math.max(0, Math.min(0.99, seconds / Math.max(0.001, piece.lengthS)));
      tell();
    });
    const going = { stop: () => run.stop(), threads, encoder, spare: false };
    one.going = going;
    const end = await run.ended;
    // What goes wrong as the video chip reads may be the chip's fault, and the picture's then: the processor reads it again,
    // and only what it complains of is the file's (alpha.32: a sound video was named beside the damaged one).
    const chip = encoder !== SOFTWARE && !piece.oneThread && end.said !== '';
    const good = end.code === 0 && !going.spare && !chip && piece.whole(end.written, end.said, part);
    try {
      // Windows: something may be reading the new file for a moment (a virus scanner).
      if (good)
        await throughLockLater(() => {
          renameSync(part, file);
          return Promise.resolve();
        });
    } finally {
      one.going = null;
      one.share = 0;
    }
    if (good) {
      moments.set(
        piece.name,
        Float64Array.from(end.written.streams[0], ({ pts }) => pts),
      );
      for (const n of complained(piece, end.said)) damaged.add(n);
      return;
    }
    try {
      rmSync(part, { force: true });
    } catch {
      /* Still held (Windows): it goes with the folder. */
    }
    // Stopped, or one too many when something went up: begun again later.
    if (job.stopping() || going.spare) return;
    const others = piece.instead() as P[];
    if (others.length > 0)
      now.slots = now.slots.flatMap((other) => (other === one ? others.map(slot) : [other]));
    else if (encoder !== SOFTWARE) one.software = true;
    else {
      const blamed = complained(piece, end.said);
      now.failed ??= { piece, from: blamed.length > 0 ? blamed : piece.from };
    }
  };
  // Looked at again each second: something put up, or taken down, changes how many may go.
  const timer = setInterval(() => {
    now.wake();
  }, 1000);
  job.look?.(() => {
    now.wake();
  });
  try {
    while (now.failed === null && !job.stopping()) {
      for (const one of now.slots)
        if (!one.done && !one.going && moments.has(one.piece.name)) {
          one.done = true;
          one.share = 1;
        }
      tell();
      // The same piece twice (one file chosen as two videos) is made once: the second waits for the first.
      const names = new Set(now.slots.filter((one) => one.going).map((one) => one.piece.name));
      const waiting = now.slots.filter((one) => {
        if (one.done || one.going || names.has(one.piece.name)) return false;
        names.add(one.piece.name);
        return true;
      });
      const going = now.slots.flatMap((one) => one.going ?? []);
      if (waiting.length === 0 && going.length === 0)
        return { pieces: now.slots.map((one) => one.piece), failed: null };
      const room = job.room();
      let used = 0;
      // Something went up: what goes now is more than there is room for.
      for (const each of going) {
        used += each.threads;
        if (used <= room.threads || each.spare) continue;
        each.spare = true;
        each.stop();
      }
      const encodes = now.slots.filter(({ piece, done }) => !piece.oneThread && !done);
      const atOnce = encodes.some(({ piece }) => piece.large) ? 1 : room.encodes;
      // The last encodes share out all the threads between them.
      const most = Math.min(
        THREADS_MOST,
        Math.floor(room.threads / Math.min(atOnce, Math.max(1, encodes.length))),
      );
      let encoding = encodes.filter((one) => one.going).length;
      const may = Math.min(atOnce, Math.max(1, encoding + (room.more ?? Infinity)));
      let chipFree = room.encoder !== SOFTWARE && going.every(({ encoder }) => encoder === SOFTWARE);
      // Those that need one thread first, so none waits behind an encode that took all there was; then the large ones, so
      // the others go one at a time no longer than they must.
      const first = ({ piece }: Slot<P>) => (piece.oneThread ? 2 : Number(piece.large === true));
      for (const one of waiting.sort((a, b) => first(b) - first(a))) {
        const threads = Math.min(one.piece.oneThread ? 1 : most, room.threads - used);
        if (threads < Math.min(2, most) && !(one.piece.oneThread && threads === 1)) continue;
        if (!one.piece.oneThread && ++encoding > may) continue;
        used += threads;
        const chip = chipFree && !one.piece.oneThread && !one.software;
        if (chip) chipFree = false;
        void make(one, chip ? room.encoder : SOFTWARE, threads).then(
          () => {
            now.wake();
          },
          () => {
            // Its file could not be given its name (a disk that went away): the piece could not be made.
            now.failed ??= { piece: one.piece, from: one.piece.from };
            now.wake();
          },
        );
      }
      await changed();
    }
  } finally {
    clearInterval(timer);
  }
  // Failed or stopping: every one still going ends before the job does, so nothing writes in its folder afterwards.
  for (const one of now.slots) one.going?.stop();
  while (now.slots.some((one) => one.going)) await changed();
  return { pieces: null, failed: now.failed };
}
