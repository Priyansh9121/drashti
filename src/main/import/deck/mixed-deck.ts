import type { ParsedPresentation } from '../model';
import type { PptxDeck } from '../pictures';
import type { NativePptx } from './native-deck-import';

/*
 * alpha.28 (#9, the owner: "Must be exact" and "Never open them"): a .pptx no app makes the movie of comes in slide by
 * slide, never wholly as pictures for one slide own reading cannot draw.
 */

/** How a shown slide comes in when no app makes its movie. */
export type SlideRoute =
  /** Drashti's own drawing, with its motion. */
  | 'own'
  /** Own drawing with its motion; the pictures own reading could not copy are cut from the slide's picture. */
  | 'own-with-picture'
  /** The slide's picture, still. */
  | 'picture';

/** Each shown slide's route, by the deck's own index. */
export function slideRoutes(_input: NativePptx): Map<number, SlideRoute> {
  return new Map();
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

/** The deck with each slide by its route; `pictures` are the slides' pictures, by the deck's own index. */
export function mixedPresentation(
  _fileName: string,
  _sourcePath: string,
  _source: PptxDeck,
  _input: NativePptx,
  _routes: ReadonlyMap<number, SlideRoute>,
  _pictures: ReadonlyMap<number, string>,
): MixedDeck | null {
  return null;
}
