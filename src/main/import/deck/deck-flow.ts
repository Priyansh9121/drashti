import { copyFile, mkdtemp } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import type { ImportIssue } from '../../../shared/import';
import type { DrawPdf, PictureSource, PicturesResult } from '../../../shared/pictures';
import type { Converter } from '../deck-converters';
import type { ParsedPresentation } from '../model';
import { keynotePagesShifted, type PptxDeck, type PptxSlide } from '../pictures';
import { type BakeOptions, bakeDeck, type BakeResult } from './bake';
import {
  addNativeDeckMedia,
  bakedPresentation,
  preparingPresentation,
  ownReadingGapIssue,
  slidesLeftOutIssue,
  stillDeckIssue,
  whyPictures,
} from './deck-import';
import { type MixedDeck, mixedPresentation, slideRoutes } from './mixed-deck';
import {
  applyNativePages,
  compactNativeAssets,
  type NativePptx,
  nativePresentation,
  prepareNativePptx,
} from './native-deck-import';
import { type Baker, movieChoice } from './plan';

/*
 * A PowerPoint or Keynote file at import (Session 54, C2): with its animations where this computer can make them,
 * else as pictures, as before. The apps that can make its movie are tried in turn (PowerPoint first for its own
 * files, then Keynote on a Mac), only while one could not at all; a movie off its plan, the stream on air or a
 * cancel stops there. Then the import (pipeline.ts) writes the deck with its steps, or its pictures: those the app
 * saved as it went, or saved as PDF as before.
 *
 * Only the slides that move go through the movie (Session 56: plan.ts `movieChoice`): the others come in as their
 * pictures, the pages of the PDF the app saved of every shown slide, drawn here; a deck where nothing moves comes in
 * as its pictures straight away, with no movie made at all.
 */

/**
 * Each shown slide's page among a PDF's drawn pages, for the slides in `need` (a saved PDF leaves hidden slides out,
 * unless it has every slide): by the deck's own index; null when a page cannot be matched or was not drawn.
 */
export function pagesOfShown(
  slides: readonly PptxSlide[],
  drawn: { total: number; pages: readonly { index: number; file: string; pageText?: string }[] },
  need: ReadonlySet<number>,
): Map<number, string> | null {
  const shown = slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  // The k-th shown slide, the deck's i-th: the PDF's k-th page, or its i-th when it has every slide.
  const byShown = drawn.total === shown.length;
  if ((!byShown && drawn.total !== slides.length) || keynotePagesShifted(slides, drawn)) return null;
  const pageOf = (k: number, i: number) => (byShown ? k : i);
  const files = new Map(drawn.pages.map((p) => [p.index, p.file]));
  const out = new Map<number, string>();
  for (const [k, i] of shown.entries()) {
    const file = files.get(pageOf(k, i));
    if (file) out.set(i, file);
    else if (need.has(i)) return null;
  }
  return out;
}

export type DeckFlow =
  | {
      kind: 'baked';
      parsed: ParsedPresentation;
      sourceIndices?: number[];
      editablePptx?: string;
      editablePptxSlideCount?: number;
    }
  | {
      kind: 'pictures';
      /** The pictures an app saved while it tried (null: save them as PDF as before). */
      pdf: string | null;
      converter: Converter | null;
      /** The deck as it was read, for its videos and sounds, and the file they are in. */
      deck: PptxDeck | null;
      deckFile: string | null;
      /** Why it came in as pictures, for the report (none when nothing here could make its movie). */
      issues: ImportIssue[];
      cancelled: boolean;
      /** The pages of `pdf`, drawn already as the movie was made (Session 56): not drawn again. */
      drawn?: PicturesResult;
    };

export interface DeckFlowRequest {
  source: Exclude<PictureSource, 'pdf'>;
  file: string;
  fileName: string;
  sourcePath: string;
  /** The received file's folder, kept separate from an immutable own copy. */
  sourceDir?: string;
  /** The .pptx as read already (null for an old .ppt or a Keynote file). */
  read: PptxDeck | null;
  /** A folder of its own. */
  work: string;
  /** What can make its movie here, in the order to try. */
  bakers: Baker[];
}

/**
 * Each app by its name. The tests' stand-in makes a deck's movie as PowerPoint does (its plan is PowerPoint's), and is
 * named as PowerPoint, as a real computer's report says (Session 55: the guides' pictures never show the tests' words).
 */
const APP: Record<Baker, string> = {
  powerpoint: 'PowerPoint',
  keynote: 'Keynote',
  'stand-in': 'PowerPoint',
};

export async function runDeck(
  request: DeckFlowRequest,
  options: BakeOptions & {
    onAir: () => Promise<boolean>;
    /** A still PowerPoint can be drawn here only when no picture converter is selected. */
    noPictureConverter?: () => Promise<boolean>;
    /** The deck came in as pictures before: if its animations cannot be made, that import is kept as it was. */
    kept?: boolean;
    /** Keynote or PowerPoint started by Drashti itself (Session 31: the leftovers record). */
    appStarted?: (pid: number, app: 'PowerPoint' | 'Keynote') => void;
    /** Draws a PDF's pages as pictures: the slides that come in as their pictures (Session 56). */
    drawPdf?: DrawPdf;
    /**
     * The slides as their pictures as soon as those are drawn (Session 56), with each one's own index in the deck: the
     * slides that move marked as preparing while their clips are made. The import writes them at once; the deck with
     * its steps (or as its pictures) then takes their place.
     */
    early?: (parsed: ParsedPresentation, indices: number[]) => Promise<void>;
    /**
     * alpha.28 (#9): the pictures of the slides in `need` (the deck's own indices, in order), drawn with no app window
     * (a Mac: Quick Look's, which draws every shown slide; Windows: PowerPoint's, of only those), for a .pptx no app
     * makes the movie of whose slides own reading cannot all draw whole: each slide then comes in by its route
     * (mixed-deck.ts), its own drawing with its motion wherever own reading can draw. A result of the shown slides (or
     * of every slide), as `pagesOfShown` matches them; pages of slides not in `need` may be left out.
     */
    slidePictures?: (need: readonly number[]) => Promise<PicturesResult>;
  },
): Promise<DeckFlow> {
  const { source, file, read, bakers } = request;
  const pictures = (
    result: Extract<BakeResult, { ok: false }> | null,
    issues: ImportIssue[],
    drawn?: PicturesResult | null,
  ): DeckFlow => ({
    kind: 'pictures',
    pdf: result?.pdf ?? null,
    ...(drawn && result?.pdf ? { drawn } : {}),
    // The tests' stand-in saves its PDF as PowerPoint does, and is named as PowerPoint (Session 56: it saves one now).
    converter: result?.pdf ? (result.baker === 'stand-in' ? 'powerpoint' : result.baker) : null,
    deck: result?.deck ?? read,
    deckFile: result?.deckFile ?? (source === 'pptx' || (source === 'key' && read) ? file : null),
    issues,
    cancelled: result?.why.kind === 'cancelled',
  });
  const input =
    source === 'pptx' && read
      ? await prepareNativePptx(read, file, request.work, options.noPictureConverter)
      : null;
  const first = bakers[0];
  const deckDir = request.sourceDir ?? dirname(file);
  const withNativeMedia = (parsed: ParsedPresentation, indices: number[]) =>
    read
      ? addNativeDeckMedia(
          parsed,
          read,
          file,
          request.sourcePath,
          join(request.work, 'native-media'),
          options.ffmpeg,
          deckDir,
          indices,
        )
      : Promise.resolve();
  const fromNative = async (): Promise<DeckFlow | null> => {
    if (!input || !read || options.signal?.aborted) return null;
    const parsed = nativePresentation(request.fileName, read, input);
    if (!parsed) return null;
    if (input.still) {
      for (const group of parsed.groups)
        for (const slide of group.slides) if (slide.deck?.deckAdvanceMs === undefined) delete slide.deck;
    } else {
      await withNativeMedia(parsed, input.indices);
    }
    compactNativeAssets(parsed);
    return { kind: 'baked', parsed, sourceIndices: input.indices };
  };
  if (input?.exact || !first) {
    const native = await fromNative();
    if (native) return native;
  }
  // alpha.28 (#9): no app makes its movie here (a Mac never opens one): slide by slide, own drawing wherever it can.
  const slidePictures = options.slidePictures;
  if (!first && read && input && slidePictures && !options.signal?.aborted) {
    const mixed = await fromMixed(request, read, input, slidePictures);
    if (mixed) {
      const { parsed, indices } = mixed;
      if (input.still) {
        for (const group of parsed.groups)
          for (const slide of group.slides) if (slide.deck?.deckAdvanceMs === undefined) delete slide.deck;
      } else {
        await withNativeMedia(parsed, indices);
      }
      compactNativeAssets(parsed);
      if (mixed.pictured.length > 0) parsed.issues.push(ownReadingGapIssue(mixed.pictured, true));
      if (mixed.left.length > 0) parsed.issues.push(slidesLeftOutIssue(mixed.left));
      return { kind: 'baked', parsed, sourceIndices: indices };
    }
  }
  // alpha.28: own reading could not draw every slide and no app makes a movie here (a Mac never opens one): the deck
  // comes in as its slides' pictures, and the report names the slides own reading could not draw.
  if (!first)
    return pictures(
      null,
      request.source === 'pptx'
        ? [
            ownReadingGapIssue(
              input
                ? input.indices.filter((i) => input.pages.get(i)?.needsStill !== false).map((i) => i + 1)
                : [],
            ),
          ]
        : [],
    );
  // Nothing on it moves (Session 56): no movie is made; it comes in as its pictures straight away.
  if (read && movieChoice(read.slides).moving.size === 0) return pictures(null, [stillDeckIssue()]);
  // Never while the stream is on air or recording (Session 50's rule for converting).
  if (await options.onAir()) return pictures(null, [whyPictures({ kind: 'on-air' }, first, options.kept)]);
  const tried: { baker: Baker; reason: string }[] = [];
  let last: Extract<BakeResult, { ok: false }> | null = null;
  let drawnLast: PicturesResult | null = null;
  for (const baker of bakers) {
    const work = await mkdtemp(join(request.work, 'bake-'));
    // Every shown slide's picture, drawn as soon as the app has saved the PDF (while the movie is made; on Windows before
    // PowerPoint starts it, Session 57); and (Session 56) the slides written as those pictures at once, the ones that
    // move marked as preparing.
    const early: { drawing: Promise<Drawn | null> | null; written: Promise<void> | null } = {
      drawing: null,
      written: null,
    };
    const result = await bakeDeck(
      baker,
      { source, input: file, read, work },
      {
        ...options,
        started: (pid) => options.appStarted?.(pid, baker === 'keynote' ? 'Keynote' : 'PowerPoint'),
        pdfReady: (pdf, deck) => {
          const draw = options.drawPdf;
          if (!draw || early.drawing) return;
          const pages = join(work, 'pages');
          const drawPages = () => draw(pdf, pages, source === 'key');
          const drawing = (options.steps?.time('pictures', drawPages) ?? drawPages()).then(
            (drawn): Drawn => ({ deck, drawn }),
            () => null,
          );
          early.drawing = drawing;
          const write = options.early;
          if (write)
            early.written = drawing
              .then(async (d) => {
                const shown = new Set(d?.deck.slides.flatMap((s, i) => (s.hidden ? [] : [i])) ?? []);
                const each = d?.drawn.ok ? pagesOfShown(d.deck.slides, d.drawn, shown) : null;
                if (!d?.drawn.ok || !each) return;
                const made = preparingPresentation(
                  request.fileName,
                  request.sourcePath,
                  d.deck,
                  each,
                  d.drawn,
                );
                await write(made.parsed, made.indices);
              })
              .catch(() => undefined);
          return early.written ?? undefined;
        },
      },
    );
    // The slides as their pictures are in before anything takes their place.
    await early.written;
    const done = early.drawing ? await early.drawing : null;
    drawnLast = done?.drawn ?? null;
    if (result.ok) {
      // The slides that come in as their pictures (Session 56): the pages of the PDF the app saved, drawn as it worked.
      const choice = result.baked.choice ?? null;
      let still: Map<number, string> | null = null;
      if (choice) {
        const drawPdf = options.drawPdf;
        const pdf = result.pdf;
        const drawPages = pdf && drawPdf ? () => drawPdf(pdf, join(work, 'pages'), source === 'key') : null;
        const drawn =
          done?.drawn ??
          (drawPages ? await (options.steps?.time('pictures', drawPages) ?? drawPages()) : null);
        drawnLast = drawn;
        still = drawn?.ok
          ? pagesOfShown(result.baked.deck.slides, drawn, new Set([...choice.pictures, ...choice.leadIns]))
          : null;
        if (!still) {
          last = {
            ok: false,
            why: {
              kind: 'cut',
              detail:
                drawn && !drawn.ok ? drawn.message : 'its PDF’s pages did not match its slides one for one',
            },
            pdf: result.pdf,
            deck: result.baked.deck,
            deckFile: result.baked.deckFile,
            baker,
          };
          break;
        }
      }
      const deckFrom = performance.now();
      const parsed = await bakedPresentation(
        request.fileName,
        request.sourcePath,
        result.baked,
        work,
        options.ffmpeg,
        request.sourceDir ?? dirname(file),
        still,
      );
      options.steps?.add('deck', performance.now() - deckFrom);
      const before = tried[0];
      if (before)
        parsed.issues.unshift({
          severity: 'warning',
          code: 'deck-other-app',
          message: `${APP[before.baker]} could not make the deck’s movie (${before.reason}), so ${APP[baker]} did: check that its slides look right.`,
          fix: null,
        });
      // Each slide's own page of the original: every shown slide's, when some were left out of the movie (Session 56).
      const sourceIndices = choice
        ? result.baked.deck.slides.flatMap((slide, index) => (slide.hidden ? [] : [index]))
        : result.baked.plan.slides.map((slide) => slide.index);
      if (input) {
        applyNativePages(parsed, input, sourceIndices);
        await withNativeMedia(parsed, sourceIndices);
        compactNativeAssets(parsed);
      }
      return {
        kind: 'baked',
        parsed,
        sourceIndices,
        ...(source === 'key'
          ? { editablePptx: result.baked.deckFile, editablePptxSlideCount: result.baked.deck.slides.length }
          : {}),
      };
    }
    last = result;
    // Only an app that could not do it at all gives way to the next; none does once macOS has kept Drashti out of
    // PowerPoint's folder (alpha.28: no other app opens).
    if (result.why.kind !== 'app') break;
    tried.push({ baker, reason: result.why.reason });
  }
  if (last?.why.kind === 'app' && !options.kept) {
    const native = await fromNative();
    if (native?.kind === 'baked') {
      native.parsed.issues.unshift(whyPictures(last.why, last.baker, false, 'editable'));
      return native;
    }
  }
  return pictures(last, last ? [whyPictures(last.why, last.baker, options.kept)] : [], drawnLast);
}

/**
 * alpha.28 (#9): the deck slide by slide (mixed-deck.ts), the slides' pictures asked for only when own reading cannot
 * draw some slide whole, and each named as its slide; null when own reading draws none of them (it then comes in as its
 * pictures, as before). Pictures that cannot be matched to the slides one for one are none: those slides are left out.
 */
async function fromMixed(
  request: DeckFlowRequest,
  read: PptxDeck,
  input: NativePptx,
  slidePictures: (need: readonly number[]) => Promise<PicturesResult>,
): Promise<MixedDeck | null> {
  const routes = slideRoutes(input);
  const need = new Set([...routes].flatMap(([index, route]) => (route === 'own' ? [] : [index])));
  if (need.size === 0 || [...routes.values()].every((route) => route === 'picture')) return null;
  const drawn = await slidePictures(input.indices.filter((index) => need.has(index))).catch(() => null);
  const each = drawn?.ok ? pagesOfShown(read.slides, drawn, need) : null;
  const pictures = new Map<number, string>();
  if (each) {
    const named = await mkdtemp(join(request.work, 'mixed-'));
    for (const [n, index] of input.indices.entries()) {
      const file = need.has(index) ? each.get(index) : undefined;
      if (!file) continue;
      // Readable names: the library shows each picture as its slide.
      const to = join(named, `Slide ${String(n + 1)}${extname(file) || '.png'}`);
      await copyFile(file, to);
      pictures.set(index, to);
    }
  }
  return mixedPresentation(request.fileName, request.sourcePath, read, input, routes, pictures);
}

/** The pages of an app's PDF as drawn, and the deck they are of. */
interface Drawn {
  deck: PptxDeck;
  drawn: PicturesResult;
}
