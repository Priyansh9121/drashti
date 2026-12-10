import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { PictureSource } from '../../../shared/pictures';
import { readInfo } from '../../convert/read-info';
import {
  CONVERT_LIMITS,
  type ConvertFailed,
  type ConvertLimits,
  type ConvertOptions,
  deckOnWindows,
  exists,
  sleep,
} from '../deck-converters';
import { type PptxDeck, readPptxDeck } from '../pictures';
import {
  type CutFiles,
  cutMovie,
  type CutPlan,
  DiskFull,
  measureMotion,
  OnAir,
  onPlan,
  planCuts,
} from './cut';
import { diskFreeBytes } from '../media-store';
import {
  type Baker,
  inMovie,
  leavesOut,
  type MovieChoice,
  movieChoice,
  type MoviePlan,
  plannedLength,
  powerPointPlan,
} from './plan';
import { NO_PROGRESS_MS } from './progress';
import { standInMovie, standInSize } from './stand-in-baker';
import { standInPdf } from '../stand-in-converter';
import { writeTimedCopy } from './timed-copy';

/*
 * A deck shown as it was, made at import (Session 54, C2, from C1's trial: assister/session-54-deck-trial.md, "Way 2:
 * Baked by export"). The deck's own app makes a movie of it, which is cut into its steps:
 *
 * - PowerPoint (a Mac's by AppleScript, Windows' through its automation) is given the timed copy
 *   (./timed-copy.ts) and saves it as a movie; an old .ppt is saved as a .pptx first.
 * - Keynote (a Mac with no PowerPoint, or a Keynote file) makes its own PowerPoint copy (for the steps and the
 *   media's files), says each slide's movies' and sounds' volume and loop, has them deleted from its open copy
 *   (never saved), and makes the movie at its own fixed timing.
 * - Each app saves the deck as PDF too: the pictures, should the movie not do.
 * - The stand-in (tests) plays the plan as the timed copy would.
 *
 * Then, never while the stream is on air or recording (Session 50's rule for converting), FFmpeg finds the steps
 * in the movie and cuts them (./cut.ts). Started by Drashti, the app runs hidden and is quit afterwards; one the
 * operator had open is left as it was. Every step has a time limit, as saving a PDF has.
 */

/** What Keynote says of a slide's movie or sound (its PowerPoint copy leaves out the loop). */
export interface KeynoteMedia {
  /** The slide, from 1, hidden ones counted. */
  slide: number;
  kind: 'video' | 'audio';
  /** Where it sits, as fractions of the slide. */
  box: { x: number; y: number; w: number; h: number } | null;
  /** 0 to 1. */
  volume: number;
  loop: boolean;
}

/** A deck made into its steps. */
export interface BakedDeck {
  baker: Baker;
  /** The deck the steps were read from: the file itself, its .pptx (an old .ppt), or Keynote's own copy. */
  deckFile: string;
  deck: PptxDeck;
  plan: MoviePlan;
  cuts: CutPlan;
  /** Each shown slide's steps' files, in the plan's order. */
  files: CutFiles[][];
  /** How long the app and the cut took, in ms. */
  bakeMs: number;
  movie: { width: number; height: number; fps: number; durationMs: number };
  keynoteMedia: KeynoteMedia[];
  /**
   * Which slides went through the movie (Session 56), when not every shown slide did: the rest come in as their
   * pictures (`pdf` has every shown slide); null or left out when every one did.
   */
  choice?: MovieChoice | null;
}

/** Why a deck came in as pictures instead. */
export type BakeFailure =
  /** On air as it was about to start, or (`during`) gone on air while it was made: stopped there. */
  | { kind: 'on-air'; during?: boolean }
  /** Too little free space on the disk: `neededBytes` more than the 2 GB always kept free (C review). */
  | { kind: 'disk'; neededBytes: number }
  | { kind: 'cancelled' }
  /** `officeClosed`: macOS keeps Drashti out of PowerPoint's own folder, and no other app is tried (alpha.28). */
  | { kind: 'app'; reason: string; message: string; notAllowed?: boolean; officeClosed?: boolean }
  | { kind: 'off-plan'; cuts: CutPlan }
  /** Its movie could not be cut into its steps: why in plain words, where there are some (never a tool's own). */
  | { kind: 'cut'; detail?: string }
  | { kind: 'nothing'; detail: string };

export type BakeResult =
  | { ok: true; baked: BakedDeck; pdf: string | null }
  | {
      ok: false;
      why: BakeFailure;
      /** The pictures the app saved meanwhile, when it did. */
      pdf: string | null;
      /** The deck as it was read (an old .ppt's .pptx, Keynote's copy), when it was. */
      deck: PptxDeck | null;
      deckFile: string | null;
      baker: Baker;
    };

export interface BakeOptions extends ConvertOptions {
  /** No progress on the movie for this long, and it is given up on (tests make it short). */
  stallMs?: number;
  ffmpeg: string;
  /** The stream is on air or recording: then nothing is converted (Session 50). */
  onAir?: () => Promise<boolean>;
  /** How far it has got, in a few words. */
  progress?: (note: string) => void;
  /** The free space on the disk of a folder (tests give their own). */
  freeBytes?: (dir: string) => number;
  /** Tests only (Session 56's timing check): the stand-in's movie this many lines high (else 180). */
  standInLines?: number | null;
  /** Tests only (Session 56): the stand-in makes its movie only once this file is there (a deck seen preparing). */
  standInHold?: string | null;
  /**
   * The PDF of every shown slide is saved, before the movie is made, and the deck as read (Session 56): the slides can
   * show as their pictures while their animations are made. Once, by every app and the stand-in. On Windows (Session
   * 57) PowerPoint's movie starts only once what this returns has settled: the pictures drawn and written first.
   */
  pdfReady?: (pdf: string, deck: PptxDeck) => void | Promise<void>;
}

/**
 * The log's line on the steps found in a deck's movie: the furthest from its moment of every step, and (C10's review,
 * LOW 6) of the steps kept, those the import's notice speaks of (deck-import.ts, `deck-steps-checked`): a slide with a
 * step off its moment comes in as its picture, its steps not kept, and a movie off its plan keeps none.
 */
export function stepsCheckedLine(cuts: CutPlan): string {
  const at = (o: { slide: number; step: number; offsetMs: number }) =>
    `${String(o.offsetMs)} ms (slide ${String(o.slide + 1)}, step ${String(o.step)})`;
  const off = new Set(cuts.offSlides);
  let kept: { slide: number; step: number; offsetMs: number } | null = null;
  for (const { slide, step, offsetMs } of cuts.offsets)
    if (offsetMs !== null && !off.has(slide) && (!kept || Math.abs(offsetMs) > Math.abs(kept.offsetMs)))
      kept = { slide, step, offsetMs };
  const keptWords = !onPlan(cuts)
    ? 'none kept (off its plan)'
    : off.size === 0
      ? 'every one kept'
      : `the furthest kept ${kept ? at(kept) : 'not measured'}`;
  return `Deck: ${String(cuts.offsets.length)} steps checked, the furthest ${cuts.worst ? at(cuts.worst) : 'not measured'}, ${keptWords}; slides not found: ${cuts.lostSlides.map((i) => String(i + 1)).join(', ') || 'none'}`;
}

/** Always kept free on the disk, as converting keeps it (Session 50). */
export const KEEP_FREE_BYTES = 2 * 1024 ** 3;

/**
 * What making a deck's animations may take on the disk (C review): its timed copy and its own media taken out
 * (twice the deck), and its movie and its cut steps (about 3 MB a second of movie, the cut steps at the movie's
 * picture twice over).
 */
export function bakeBytes(deckBytes: number, plannedMs: number): number {
  return 2 * deckBytes + Math.ceil((3_000_000 * plannedMs) / 1000);
}

/** A movie the app (or the stand-in) made, and what it was made from. */
type Made =
  | {
      ok: true;
      movie: string;
      deckFile: string;
      deck: PptxDeck;
      plan: MoviePlan;
      pdf: string | null;
      keynoteMedia: KeynoteMedia[];
      /** Which slides went through the movie, when not every shown slide did (its PDF has them all). */
      choice: MovieChoice | null;
    }
  | {
      ok: false;
      failed: ConvertFailed | { kind: 'nothing'; detail: string };
      pdf: string | null;
      deck: PptxDeck | null;
      deckFile: string | null;
    };

const movieLimit = (limits: ConvertLimits, plan: MoviePlan) =>
  limits.movieMs + limits.perMovieSecondMs * Math.ceil(plannedLength(plan) / 1000);

/** A movie that has not appeared by then is never coming (C review: PowerPoint asking something nobody sees). */
export const MOVIE_APPEARS_MS = 120_000;
/** A movie that has not grown for this long, and does not read as one, has stopped being written. */
export const MOVIE_STALLS_MS = 60_000;

/**
 * Wait for PowerPoint's movie: its `save as movie` answers at once and the file grows meanwhile. It is done when
 * its size has held for 2 s and it is as long as planned, or its size has held for 10 s and it reads as a movie.
 * It is given up on when it has not appeared within 2 minutes, or has not grown for a minute without reading as
 * a movie (Session 54, C review), or at the time limit.
 */
export async function settledMovie(
  ffmpeg: string,
  path: string,
  plannedMs: number,
  options: { limitMs: number; appearMs?: number; stallMs?: number; signal?: AbortSignal },
): Promise<'done' | 'never' | 'stalled' | 'timeout' | 'stopped'> {
  const { signal } = options;
  const started = Date.now();
  const until = started + options.limitMs;
  let last = -1;
  let held = 0;
  let grew = started;
  while (Date.now() < until) {
    if (signal?.aborted) return 'stopped';
    const size = await stat(path).then(
      (s) => s.size,
      () => 0,
    );
    held = size > 0 && size === last ? held + 1 : 0;
    if (size !== last) grew = Date.now();
    last = size;
    if (size === 0 && Date.now() - started > (options.appearMs ?? MOVIE_APPEARS_MS)) return 'never';
    if (held >= 4 && held % 4 === 0) {
      const info = await readInfo(ffmpeg, path, { timeoutMs: 30_000 });
      const length = info.durationMs ?? 0;
      if (length >= plannedMs - 1500 || (held >= 20 && length > 0)) return 'done';
    }
    if (size > 0 && Date.now() - grew > (options.stallMs ?? MOVIE_STALLS_MS)) return 'stalled';
    await sleep(500, signal);
  }
  return signal?.aborted ? 'stopped' : 'timeout';
}

// ---- PowerPoint on Windows ----------------------------------------------------------------------------

async function powerPointOnWindows(
  source: PictureSource,
  input: string,
  read: PptxDeck | null,
  work: string,
  options: BakeOptions,
): Promise<Made> {
  const limits = options.limits ?? CONVERT_LIMITS;
  let deck = read;
  let deckFile = source === 'pptx' ? input : null;
  if (source === 'ppt') {
    deckFile = join(work, 'deck.pptx');
    const saved = await deckOnWindows({ input, pptx: deckFile }, work, options);
    if (!saved.ok) return { ok: false, failed: saved, pdf: null, deck: null, deckFile: null };
    deck = await readPptxDeck(deckFile);
  }
  if (!deck || !deckFile)
    return {
      ok: false,
      failed: {
        kind: 'nothing',
        detail: 'the deck could not be read: save it again in PowerPoint or Keynote and import that',
      },
      pdf: null,
      deck,
      deckFile,
    };
  // Only the slides that move go through the movie (Session 56), when any do not: the PDF is then saved from a copy
  // with every shown slide first, and the movie from one with the rest hidden.
  const choice = movieChoice(deck.slides);
  const leaving = leavesOut(choice);
  const plan = leaving
    ? powerPointPlan(deck.slides, 'powerpoint', inMovie(choice))
    : powerPointPlan(deck.slides);
  if (plan.slides.length === 0)
    return {
      ok: false,
      failed: { kind: 'nothing', detail: 'every slide is hidden' },
      pdf: null,
      deck,
      deckFile,
    };
  const timed = join(work, 'timed.pptx');
  const pdf = join(work, 'pictures.pdf');
  // Every shown slide's picture first, in a run of PowerPoint of its own (Session 56): the PDF of the timed copy of them
  // all, so that the slides show as their pictures while the movie is made, and those left out of the movie come in so.
  {
    const all = join(work, 'timed-all.pptx');
    const copyFrom = performance.now();
    await writeTimedCopy(deckFile, all, powerPointPlan(deck.slides));
    options.steps?.add('timed-copy', performance.now() - copyFrom);
    const pdfFrom = performance.now();
    const saved = await deckOnWindows({ input: all, pdf }, work, {
      ...options,
      slideCount: deck.slides.length,
    });
    options.steps?.add('app-pdf', performance.now() - pdfFrom);
    if (!saved.ok || !exists(pdf))
      return {
        ok: false,
        failed: saved.ok
          ? {
              ok: false,
              reason: 'it did not save the slides as PDF',
              message:
                'PowerPoint could not save the deck’s pictures: save the deck again in PowerPoint and import that.',
            }
          : saved,
        pdf: null,
        deck,
        deckFile,
      };
    // Let the library show the pictures before starting the Windows movie process.
    await options.pdfReady?.(pdf, deck);
    // Cancelled, or on air, while they were drawn (Session 57, the part 3 review's LOW-2): no timed copy, no movie.
    if (options.signal?.aborted)
      return {
        ok: false,
        failed: { ok: false, reason: 'cancelled', message: 'Cancelled.', cancelled: true },
        pdf,
        deck,
        deckFile,
      };
  }
  const copyFrom = performance.now();
  await writeTimedCopy(deckFile, timed, plan, leaving ? choice.pictures : []);
  options.steps?.add('timed-copy', performance.now() - copyFrom);
  const movie = join(work, 'movie.mp4');
  options.progress?.('PowerPoint is making the movie');
  // One run of PowerPoint for the movie (its start and the movie): the movie's step, as one.
  const movieFrom = performance.now();
  const made = await deckOnWindows(
    {
      input: timed,
      movie,
      movieLimitMs: movieLimit(limits, plan),
      stallMs: NO_PROGRESS_MS,
    },
    work,
    { ...options, slideCount: deck.slides.length },
  );
  options.steps?.add('movie', performance.now() - movieFrom);
  const pictures = exists(pdf) ? pdf : null;
  if (!made.ok) return { ok: false, failed: made, pdf: pictures, deck, deckFile };
  return {
    ok: true,
    movie,
    deckFile,
    deck,
    plan,
    pdf: pictures,
    keynoteMedia: [],
    choice: leaving ? choice : null,
  };
}

// ---- the stand-in (tests) -----------------------------------------------------------------------------

async function standIn(
  input: string,
  read: PptxDeck | null,
  work: string,
  options: BakeOptions,
): Promise<Made> {
  if (!read)
    return {
      ok: false,
      failed: { kind: 'nothing', detail: 'not a .pptx' },
      pdf: null,
      deck: null,
      deckFile: null,
    };
  // Only the slides that move go through the movie (Session 56), when any do not: the rest come in as their
  // pictures, saved as PDF first as PowerPoint saves them (every shown slide).
  const choice = movieChoice(read.slides);
  const leaving = leavesOut(choice);
  const plan = powerPointPlan(read.slides, 'stand-in', leaving ? inMovie(choice) : undefined);
  if (plan.slides.length === 0)
    return {
      ok: false,
      failed: { kind: 'nothing', detail: 'every slide is hidden' },
      pdf: null,
      deck: read,
      deckFile: input,
    };
  // Every shown slide's picture first, as PowerPoint saves them (Session 56).
  const pdfFrom = performance.now();
  const pdf = await standInPdf(input, read.slides, work);
  options.steps?.add('app-pdf', performance.now() - pdfFrom);
  void options.pdfReady?.(pdf, read);
  // Held by a test until it has seen the slides preparing (Session 56).
  const hold = options.standInHold;
  if (hold) while (!exists(hold) && !options.signal?.aborted) await sleep(100, options.signal);
  const movie = join(work, 'movie.mp4');
  const movieFrom = performance.now();
  await standInMovie(options.ffmpeg, plan, movie, options.signal, standInSize(options.standInLines ?? null));
  options.steps?.add('movie', performance.now() - movieFrom);
  return {
    ok: true,
    movie,
    deckFile: input,
    deck: read,
    plan,
    pdf,
    keynoteMedia: [],
    choice: leaving ? choice : null,
  };
}

// ---- the bake -----------------------------------------------------------------------------------------

/**
 * Why a deck's movie could not be cut into its steps, as its report says it (C15, DEV-2): no more than that; what was
 * thrown (FFmpeg's last line, say) goes to the log only.
 */
export function cutFailure(_error: unknown): BakeFailure {
  return { kind: 'cut' };
}

/**
 * Make a deck into its steps with `baker`: its movie, then the cut. `read` is the deck as read already (a .pptx);
 * `work` a folder of its own, where everything made is left for the import to take.
 */
export async function bakeDeck(
  baker: Baker,
  request: { source: PictureSource; input: string; read: PptxDeck | null; work: string },
  options: BakeOptions,
): Promise<BakeResult> {
  const started = Date.now();
  const { source, input, read, work } = request;
  const platform = options.platform ?? process.platform;
  // The stream going on air or recording while the app makes the movie stops it there (Session 50's rule): looked
  // at every 2 s, as the app's long steps give no turn to ask between.
  // Room on the disk first (C review): its movie and steps, besides the 2 GB always kept free; and the disk going
  // under those 2 GB while it is made stops it, as the stream going on air does.
  const free = options.freeBytes ?? diskFreeBytes;
  const deckBytes = await stat(input).then(
    (s) => s.size,
    () => 0,
  );
  const need = bakeBytes(deckBytes, read ? plannedLength(powerPointPlan(read.slides)) : 0);
  const short = KEEP_FREE_BYTES + need - free(work);
  if (short > 0)
    return {
      ok: false,
      why: { kind: 'disk', neededBytes: short },
      pdf: null,
      deck: read,
      deckFile: null,
      baker,
    };
  const airing = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, airing.signal]) : airing.signal;
  const stop = { full: false };
  const watch =
    baker !== 'stand-in'
      ? setInterval(() => {
          if (free(work) < KEEP_FREE_BYTES) {
            stop.full = true;
            airing.abort();
          }
          void options.onAir?.().then((on) => {
            if (on) airing.abort();
          });
        }, 2000)
      : null;
  const onAirNow = () => airing.signal.aborted && !stop.full;
  const disk: BakeFailure = { kind: 'disk', neededBytes: need };
  let made: Made;
  try {
    const appOptions = { ...options, signal };
    made =
      baker === 'stand-in'
        ? await standIn(input, read, work, appOptions)
        : // alpha.28 (the owner: "Never open them"): a Mac never asks PowerPoint or Keynote for a deck's movie.
          baker === 'powerpoint' && platform === 'win32'
          ? await powerPointOnWindows(source, input, read, work, appOptions)
          : await Promise.reject(new Error(`No ${baker} makes a deck’s movie on this computer.`));
  } catch (error) {
    if (stop.full) return { ok: false, why: disk, pdf: null, deck: read, deckFile: null, baker };
    if (onAirNow())
      return {
        ok: false,
        why: { kind: 'on-air', during: true },
        pdf: null,
        deck: read,
        deckFile: null,
        baker,
      };
    if (options.signal?.aborted)
      return { ok: false, why: { kind: 'cancelled' }, pdf: null, deck: read, deckFile: null, baker };
    // Its own words for the log only (C17's review, L3): the report says the app could not make the movie, and why in a
    // few words.
    const detail = error instanceof Error ? error.message : String(error);
    options.log?.(`${baker}: the deck’s movie was not made, an error stopped it: ${detail}`);
    return {
      ok: false,
      why: {
        kind: 'app',
        reason: 'an error stopped it',
        message: 'An error stopped the deck’s movie: import the deck again.',
      },
      pdf: null,
      deck: read,
      deckFile: null,
      baker,
    };
  } finally {
    if (watch) clearInterval(watch);
  }
  if (!made.ok) {
    const f = made.failed;
    const why: BakeFailure =
      'kind' in f
        ? f
        : stop.full
          ? disk
          : onAirNow()
            ? { kind: 'on-air', during: true }
            : f.cancelled
              ? { kind: 'cancelled' }
              : {
                  kind: 'app',
                  reason: f.reason,
                  message: f.message,
                  ...(f.notAllowed ? { notAllowed: true } : {}),
                  ...(f.officeClosed ? { officeClosed: true } : {}),
                };
    return { ok: false, why, pdf: made.pdf, deck: made.deck, deckFile: made.deckFile, baker };
  }
  const failed = (why: BakeFailure): BakeResult => ({
    ok: false,
    why,
    pdf: made.pdf,
    deck: made.deck,
    deckFile: made.deckFile,
    baker,
  });
  // Never while the stream is on air or recording: the cut is FFmpeg's work (Session 50).
  if (await options.onAir?.()) return failed({ kind: 'on-air' });
  try {
    options.progress?.('Finding the steps in the movie');
    const findFrom = performance.now();
    const motion = await measureMotion(options.ffmpeg, made.movie, options.signal);
    const deck = made.deck;
    const cuts = planCuts(made.plan, motion);
    options.steps?.add('find-steps', performance.now() - findFrom);
    options.log?.(stepsCheckedLine(cuts));
    if (!onPlan(cuts)) return failed({ kind: 'off-plan', cuts });
    const cutFrom = performance.now();
    // A lead-in is in the movie only for the slide after it (Session 56): never cut.
    const leadIns = new Set(
      made.plan.slides.flatMap((slide, i) => (made.choice?.leadIns.has(slide.index) ? [i] : [])),
    );
    const files = await cutMovie(options.ffmpeg, made.movie, cuts, join(work, 'steps'), {
      leadIns,
      signal: options.signal,
      progress: (done, total) => {
        options.progress?.(`Cutting step ${String(done)} of ${String(total)}`);
      },
      onAir: options.onAir,
      // Under the 2 GB always kept free, the cut stops too.
      full: () => free(work) < KEEP_FREE_BYTES,
    });
    options.steps?.add('cut', performance.now() - cutFrom);
    return {
      ok: true,
      pdf: made.pdf,
      baked: {
        baker,
        deckFile: made.deckFile,
        deck,
        plan: made.plan,
        cuts,
        files,
        bakeMs: Date.now() - started,
        movie: { width: motion.width, height: motion.height, fps: motion.fps, durationMs: motion.durationMs },
        keynoteMedia: made.keynoteMedia,
        choice: made.choice,
      },
    };
  } catch (error) {
    if (error instanceof OnAir) return failed({ kind: 'on-air', during: true });
    if (error instanceof DiskFull) return failed(disk);
    if (options.signal?.aborted) return failed({ kind: 'cancelled' });
    options.log?.(
      `${baker}: the deck’s movie could not be cut into its steps: ${error instanceof Error ? error.message : String(error)}`,
    );
    return failed(cutFailure(error));
  }
}
