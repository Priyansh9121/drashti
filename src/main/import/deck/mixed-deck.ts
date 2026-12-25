import { basename } from 'node:path';
import type { SlideElement } from '../../../shared/slides/model';
import { tidyNotes } from '../../../shared/slides/pictures';
import { nameFromFile } from '../formats/text';
import { mediaRef, type ParsedPresentation, type ParsedSlide } from '../work/model';
import type { PptxDeck } from '../pictures/pictures';
import {
  approximation,
  editableMediaIndex,
  type NativePptx,
  nativeSlide,
} from './powerpoint/native-deck-import';

/*
 * alpha.28 (#9, the owner: "Must be exact" and "Never open them"): a .pptx no app makes the movie of comes in slide by
 * slide, never wholly as pictures for one slide own reading cannot draw. Each slide own reading draws whole is its own
 * drawing with its motion. A slide whose only gap is pictures own reading could not copy (each a region of the slide,
 * editable-pptx.ts `fallbackPicture`) keeps its own drawing and motion, those pictures cut from the slide's picture (as
 * `applyNativePages` cuts them from a baked still). Only a slide own reading has no page for, or a still deck's slide it
 * draws only nearly, comes in as its picture. The pictures are drawn with no app opened: on a Mac by Quick Look.
 */

/** How a shown slide comes in when no app makes its movie. */
export type SlideRoute =
  /** Drashti's own drawing, with its motion. */
  | 'own'
  /** Own drawing with its motion; the pictures own reading could not copy are cut from the slide's picture. */
  | 'own-with-picture'
  /** The slide's picture, still. */
  | 'picture';

type NativePage = NonNullable<ReturnType<NativePptx['pages']['get']>>;

/** The pictures and videos on a page that own reading could not copy. */
function lostMedia(page: NativePage, input: NativePptx): SlideElement[] {
  return page.editable.elements.filter(
    (el) =>
      (el.kind === 'image' || el.kind === 'video') && !input.editable.media[editableMediaIndex(el.mediaId)],
  );
}

/** Each shown slide's route, by the deck's own index. */
export function slideRoutes(input: NativePptx): Map<number, SlideRoute> {
  const routes = new Map<number, SlideRoute>();
  for (const index of input.indices) {
    const page = input.pages.get(index);
    if (!page) {
      routes.set(index, 'picture');
      continue;
    }
    if (!page.needsStill) {
      routes.set(index, 'own');
      continue;
    }
    // A still deck's page needs its picture for what own reading draws only nearly: nothing on it moves, so its picture
    // loses nothing. A lost video, or a picture with no region of the slide, has nothing to be cut from.
    const lost = lostMedia(page, input);
    routes.set(
      index,
      !input.still && lost.length > 0 && lost.every((el) => el.kind === 'image' && el.crop)
        ? 'own-with-picture'
        : 'picture',
    );
  }
  return routes;
}

export interface MixedDeck {
  parsed: ParsedPresentation;
  /** The deck's own index of each slide that came in, in order. */
  indices: number[];
  /** The slides that came in as their pictures, numbered as in the deck (from 1). */
  pictured: number[];
  /** The slides left out, with no picture to stand in, numbered as in the deck (from 1). */
  left: number[];
}

/**
 * The deck with each slide by its route; `pictures` are the slides' pictures, by the deck's own index. A slide that
 * needs its picture and has none is left out; null when no slide comes in.
 */
export function mixedPresentation(
  fileName: string,
  sourcePath: string,
  source: PptxDeck,
  input: NativePptx,
  routes: ReadonlyMap<number, SlideRoute>,
  pictures: ReadonlyMap<number, string>,
): MixedDeck | null {
  const parsed: ParsedPresentation = {
    name: nameFromFile(basename(fileName)),
    ref: null,
    width: input.editable.width,
    height: input.editable.height,
    notes: '',
    groups: [],
    arrangements: [],
    selectedArrangement: null,
    media: [],
    issues: [],
  };
  const references = new Map<number, string>();
  const slides: ParsedSlide[] = [];
  const mixed: MixedDeck = { parsed, indices: [], pictured: [], left: [] };
  for (const index of input.indices) {
    const route = routes.get(index) ?? 'picture';
    const page = input.pages.get(index);
    const file = route === 'own' ? undefined : pictures.get(index);
    if (route !== 'own' && !file) {
      mixed.left.push(index + 1);
      continue;
    }
    let picture: string | undefined;
    if (file) {
      picture = mediaRef(parsed.media.length);
      parsed.media.push({
        originalPath: file,
        kind: 'image',
        sourcePath: `${sourcePath}#slide=${String(index + 1)}&picture`,
      });
    }
    const notes = tidyNotes(source.slides[index]?.notes ?? '');
    if (route === 'picture' || !page) {
      if (!picture) continue;
      slides.push({
        label: '',
        notes,
        background: null,
        enabled: true,
        cues: [],
        elements: [
          {
            id: 'picture',
            kind: 'image',
            frame: { x: 0, y: 0, width: parsed.width, height: parsed.height },
            mediaId: picture,
            fit: 'fit',
          },
        ],
      });
      mixed.pictured.push(index + 1);
    } else {
      if (page.deck.motion?.approximate) parsed.issues.push(approximation(slides.length));
      slides.push({
        label: '',
        notes,
        enabled: true,
        cues: [],
        ...nativeSlide(parsed, page, input, references, picture),
      });
    }
    mixed.indices.push(index);
  }
  if (slides.length === 0) return null;
  parsed.groups.push({ name: '', color: null, slides });
  return mixed;
}
