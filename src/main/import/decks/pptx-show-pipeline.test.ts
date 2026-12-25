import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { PresentationRepo } from '../../db/library/presentations';
import type * as Converters from './deck-converters';
import type * as DeckFlowModule from '../deck/deck-flow';
import type * as NativeDeckModule from '../deck/powerpoint/native-deck-import';
import type { ParsedSlide } from '../work/model';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { editablePicture } from '../testing/editable-pptx-fixture';
import { makeTestPdf } from '../testing/make-pdf';
import { makeTestPptx, type TestPptxShow } from '../testing/make-pptx';

/*
 * A PowerPoint deck's slide show as it was set up (alpha.27, the owner's "loop continuously until Esc"): imported, a
 * deck set to Loop continuously comes in looping, and a deck that uses its slides' timings ("Using timings, if
 * present", PowerPoint's default when the file says nothing) comes in with each slide's own "after N s" as its Moves
 * on by itself; a deck set not to use timings, or one with none, waits for Next. Each of the three ways a deck is
 * written: drawn by Drashti itself (no movie); as its pictures, from PowerPoint's PDF (the converter stood in for; since
 * alpha.28 only a deck Drashti's own reading cannot draw at all goes so, stood in for too); and as its movie (the deck's
 * flow stood in for, giving the slides a movie gives, each with the deck's own "after N s", and the movie's line about
 * them).
 */

/** PowerPoint as the picture converter, stood in for (as ./still-pptx-pipeline.test.ts does); asked only by 'pictures'. */
const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
vi.mock('./deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: false, powerpoint: true }),
    // Every runner plays Windows, where PowerPoint (with no window) saves the pictures of a deck Drashti's own reading
    // cannot draw; on a Mac Quick Look does (alpha.28).
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _platform: NodeJS.Platform,
      has: Converters.Converters,
    ) => actual.convertersFor(source, 'win32', has),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'win32'),
    convertToPdf: convert,
  };
});

/** The deck's flow stood in for by the movie's rows; left null, the real one. */
const deckFlow = vi.hoisted(() => ({ fake: null as null | typeof DeckFlowModule.runDeck }));
vi.mock('../deck/deck-flow', async (importOriginal) => {
  const real = await importOriginal<typeof DeckFlowModule>();
  return {
    ...real,
    runDeck: (...args: Parameters<typeof real.runDeck>) => (deckFlow.fake ?? real.runDeck)(...args),
  };
});

/** Drashti's own reading of the deck; set, none at all (alpha.28: such a deck alone goes to PowerPoint whole). */
const ownReading = vi.hoisted(() => ({ none: false }));
vi.mock('../deck/powerpoint/native-deck-import', async (importOriginal) => {
  const real = await importOriginal<typeof NativeDeckModule>();
  return {
    ...real,
    prepareNativePptx: (...args: Parameters<typeof real.prepareNativePptx>) =>
      ownReading.none ? Promise.resolve(null) : real.prepareNativePptx(...args),
  };
});

afterEach(() => {
  deckFlow.fake = null;
  ownReading.none = false;
  convert.mockReset();
});

/** The line a movie's deck gives its slides' own timings (deck-import.ts), which the show's own line replaces. */
const MOVIE_LINE =
  '3 slides moved on by themselves after some seconds in the deck: in Drashti each waits for Next (a Repeat Slides playlist moves on by itself).';

/** Its three slides as its movie gives them: each a movie's slide with the deck's own "after N s" when it has one. */
function movieSlides(advanceMs: number | undefined): ParsedSlide[] {
  return [0, 1, 2].map(() => ({
    label: '',
    notes: '',
    background: null,
    enabled: true,
    elements: [],
    cues: [],
    deck: { steps: [], media: [], ...(advanceMs === undefined ? {} : { deckAdvanceMs: advanceMs }) },
  }));
}

/** Its three pictures, from the PDF PowerPoint saved (stood in for), drawn by the stub. */
function asPictures() {
  convert.mockImplementation((_app, _deck, work) => {
    const pdf = join(work, 'Placeholder conversion.pdf');
    writeFileSync(pdf, makeTestPdf([0, 1, 2].map(() => ({ width: 960, height: 540, color: [0, 0, 0] }))));
    return Promise.resolve({ ok: true, pdf, slides: null, shownOnly: false });
  });
  return (_pdf: string, outDir: string): Promise<PicturesResult> => {
    mkdirSync(outDir, { recursive: true });
    const pages = [0, 1, 2].map((index) => {
      const file = join(outDir, `placeholder-page-${index}.png`);
      writeFileSync(file, editablePicture());
      return { index, file, notes: '' };
    });
    return Promise.resolve({ ok: true, width: 960, height: 540, pages, total: 3, failed: [] });
  };
}

async function imported(
  show: TestPptxShow | undefined,
  advanceMs: number | undefined,
  way: 'drawn' | 'pictures' | 'movie' | 'shown' = 'drawn',
) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-pptx-show-'));
  const mediaDir = join(root, 'Media');
  mkdirSync(mediaDir);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, 'Placeholder lobby deck.pptx');
    const slide = (text: string, color: string) => ({
      text,
      color,
      ...(advanceMs === undefined ? {} : { advanceMs }),
    });
    writeFileSync(
      deck,
      makeTestPptx(
        [
          slide('Placeholder one', '1E3A8A'),
          slide('Placeholder two', '7F1D1D'),
          slide('Placeholder three', '14532D'),
        ],
        '16:9',
        show,
      ),
    );
    const movie = vi.fn<typeof DeckFlowModule.runDeck>(() =>
      Promise.resolve({
        kind: 'baked',
        parsed: {
          name: 'Placeholder lobby deck',
          ref: null,
          width: 1920,
          height: 1080,
          notes: '',
          groups: [{ name: 'Slides', color: null, slides: movieSlides(advanceMs) }],
          arrangements: [],
          selectedArrangement: null,
          media: [],
          issues:
            advanceMs === undefined
              ? []
              : [{ severity: 'info', code: 'deck-advance', message: MOVIE_LINE, fix: null }],
        },
        sourceIndices: [0, 1, 2],
      }),
    );
    // Its slides shown at once as their pictures while its movie is made (Session 56), then the movie cancelled with no
    // PDF saved and nothing here to make its pictures: the pictures shown at once are what stays.
    const shown = vi.fn<typeof DeckFlowModule.runDeck>(async (_request, options) => {
      await options.early?.(
        {
          name: 'Placeholder lobby deck',
          ref: null,
          width: 1920,
          height: 1080,
          notes: '',
          groups: [
            { name: 'Slides', color: null, slides: movieSlides(undefined).map(({ deck: _, ...s }) => s) },
          ],
          arrangements: [],
          selectedArrangement: null,
          media: [],
          issues: [],
        },
        [0, 1, 2],
      );
      return {
        kind: 'pictures',
        pdf: null,
        converter: null,
        deck: null,
        deckFile: null,
        issues: [],
        cancelled: true,
      };
    });
    if (way === 'pictures') ownReading.none = true;
    if (way === 'movie') deckFlow.fake = movie;
    if (way === 'shown') deckFlow.fake = shown;
    const written: string[] = [];
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [deck],
      options: {},
      converters: way === 'pictures',
      baker: false,
      tempDir: root,
      onWrote: ({ presentationId }) => written.push(presentationId),
      drawPdf:
        way === 'pictures'
          ? asPictures()
          : () =>
              Promise.reject(new Error('A deck drawn by Drashti or its movie is never drawn from a PDF.')),
    });
    expect(convert, 'PowerPoint saved its pictures').toHaveBeenCalledTimes(way === 'pictures' ? 1 : 0);
    expect(movie, 'its movie was made').toHaveBeenCalledTimes(way === 'movie' ? 1 : 0);
    expect(shown, 'its slides were shown at once').toHaveBeenCalledTimes(way === 'shown' ? 1 : 0);
    const item = new ImportRepo(db).report(run.id)?.items[0];
    const doc = new PresentationRepo(db).get(written.at(-1) ?? '');
    return {
      outcome: item?.outcome,
      loop: doc?.loop,
      times: doc?.groups.flatMap((g) => g.slides).map((s) => s.autoAdvanceMs ?? null),
      said: (code: string) => item?.issues.filter((i) => i.code === code).map((i) => i.message) ?? [],
    };
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

describe('a PowerPoint deck’s slide show as it was set up, drawn by Drashti itself (alpha.27 loop)', () => {
  it('set to loop continuously, comes in looping, and says so', async () => {
    const got = await imported({ loop: true }, undefined);
    expect(got.outcome).toBe('imported');
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-loop')).toEqual([
      'The deck loops continuously: after its last slide, the first comes again (the editor’s Loop back to the first slide).',
    ]);
  });

  it('using timings (useTimings left out, PowerPoint’s default), keeps each slide’s own time, and says so', async () => {
    const got = await imported({ loop: true }, 5000);
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([5000, 5000, 5000]);
    expect(got.said('deck-advance')).toEqual([
      '3 slides move on by themselves after some seconds, as in the deck (each slide’s Moves on by itself, in the editor).',
    ]);
  });

  it('with no show part at all, uses its timings too, and does not loop', async () => {
    const got = await imported(undefined, 4000);
    expect(got.loop).toBe(false);
    expect(got.times).toEqual([4000, 4000, 4000]);
    expect(got.said('deck-loop')).toEqual([]);
  });

  it('set not to use timings, waits for Next on every slide, and says so', async () => {
    const got = await imported({ loop: true, useTimings: false }, 5000);
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-advance')).toEqual([
      '3 slides moved on by themselves after some seconds in the deck: in Drashti each waits for Next (a Repeat Slides playlist moves on by itself).',
    ]);
  });

  it('with neither a loop nor timings, comes in as before', async () => {
    const got = await imported({}, undefined);
    expect(got.loop).toBe(false);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-loop')).toEqual([]);
    expect(got.said('deck-advance')).toEqual([]);
  });
});

const LOOP_LINE =
  'The deck loops continuously: after its last slide, the first comes again (the editor’s Loop back to the first slide).';
const TIMINGS_LINE =
  '3 slides move on by themselves after some seconds, as in the deck (each slide’s Moves on by itself, in the editor).';

describe('a PowerPoint deck’s slide show as it was set up, come in as its pictures from PowerPoint’s PDF', () => {
  it('set to loop and using timings, comes in looping with each slide’s own time, and says so', async () => {
    const got = await imported({ loop: true }, 5000, 'pictures');
    expect(got.outcome).toBe('imported');
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([5000, 5000, 5000]);
    expect(got.said('deck-loop')).toEqual([LOOP_LINE]);
    expect(got.said('deck-advance')).toEqual([TIMINGS_LINE]);
  });

  it('set not to use timings, waits for Next on every slide, and says so', async () => {
    const got = await imported({ useTimings: false }, 5000, 'pictures');
    expect(got.outcome).toBe('imported');
    expect(got.loop).toBe(false);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-loop')).toEqual([]);
    expect(got.said('deck-advance')).toEqual([MOVIE_LINE]);
  });
});

describe('a PowerPoint deck’s slide show as it was set up, come in as its movie', () => {
  it('set to loop and using timings, comes in looping with each slide’s own time, said once in place of the movie’s line', async () => {
    const got = await imported({ loop: true }, 5000, 'movie');
    expect(got.outcome).toBe('imported');
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([5000, 5000, 5000]);
    expect(got.said('deck-loop')).toEqual([LOOP_LINE]);
    expect(got.said('deck-advance')).toEqual([TIMINGS_LINE]);
  });

  it('set not to use timings, waits for Next on every slide, its movie’s line said once', async () => {
    const got = await imported({ loop: true, useTimings: false }, 5000, 'movie');
    expect(got.outcome).toBe('imported');
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-advance')).toEqual([MOVIE_LINE]);
  });

  it('with neither a loop nor timings, comes in as before', async () => {
    const got = await imported({}, undefined, 'movie');
    expect(got.outcome).toBe('imported');
    expect(got.loop).toBe(false);
    expect(got.times).toEqual([null, null, null]);
    expect(got.said('deck-loop')).toEqual([]);
    expect(got.said('deck-advance')).toEqual([]);
  });
});

describe('a PowerPoint deck’s slide show as it was set up, its slides shown at once as their pictures', () => {
  it('set to loop and using timings, what stays when its movie is cancelled loops with each slide’s own time', async () => {
    const got = await imported({ loop: true }, 5000, 'shown');
    expect(got.loop).toBe(true);
    expect(got.times).toEqual([5000, 5000, 5000]);
  });
});
