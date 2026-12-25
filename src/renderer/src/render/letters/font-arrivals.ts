import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TextElement } from '../../../../shared/slides/model';
import { facesChange, familiesIn, studioOnly, textFontLists } from './fonts';

/*
 * R03 (alpha.27): which fonts' arrivals a drawing measures or fits its words again at. Each of Drashti's own windows
 * loads the Lower Thirds studio's 50 faces one at a time once it has drawn (render/letters/studio-fonts.ts): an output and the
 * stream's page while their show is on a screen. Words measured where they are drawn are measured again when a face
 * they can be drawn in arrives, not at every one of those.
 */

/** The faces a `loadingdone` names (FontFaceSetLoadEvent.fontfaces), or none: a plain Event, as a test sends. */
export type ArrivedFaces = readonly { readonly family: string }[] | undefined;

/** Whether faces that have just arrived can change a drawing's words. One that names no face could be any: it can. */
export type ArrivalFilter = (faces: ArrivedFaces) => boolean;

/**
 * For words drawn only in Drashti's own fonts (the bundled Noto, the window's own `--font-sans`): every arrival but the
 * studio's faces alone. Any other face still counts, so a font such words turn out to be drawn in costs a measuring,
 * never cut words.
 */
export const exceptStudioFaces: ArrivalFilter = (faces) => !studioOnly(faces);

/**
 * For words drawn in Drashti's own fonts and in these text boxes' own fonts (a stage layout's box showing a slide's
 * words: StageText draws each in its own font, which may be one of the studio's): every arrival but the studio's faces
 * alone, unless one of those faces is of a font the boxes are drawn in.
 */
export function withTextBoxes(elements: readonly TextElement[]): ArrivalFilter {
  const families = familiesIn(elements.flatMap(textFontLists));
  return (faces) => !studioOnly(faces) || facesChange(families, faces);
}

const boxes = new WeakMap<TextElement, ArrivalFilter>();

/**
 * For a text box's words (fitted, measured where they are drawn, a deck's moved to its first line): a face of a family
 * in one of its font lists (fonts.ts textFontLists), the same for each of its hooks while the element is the same.
 */
export function boxArrivals(el: TextElement): ArrivalFilter {
  let takes = boxes.get(el);
  if (!takes) {
    const families = familiesIn(textFontLists(el));
    takes = (faces) => facesChange(families, faces);
    boxes.set(el, takes);
  }
  return takes;
}

interface Hearers {
  readonly all: Set<(faces: ArrivedFaces) => void>;
  readonly tell: (e: Event) => void;
}
/**
 * The drawings that hear of a page's fonts. The browser has one listener for all of them: it looks through its whole
 * list for each that comes or goes, and a long playlist has a text or more for each of its slides (alpha.31).
 */
const hearers = new WeakMap<EventTarget, Hearers>();

function hearersOf(fonts: EventTarget): Hearers {
  const known = hearers.get(fonts);
  if (known) return known;
  const all: Hearers['all'] = new Set();
  const tell = (e: Event) => {
    const faces = (e as Partial<FontFaceSetLoadEvent>).fontfaces;
    // As with a listener each: one that comes meanwhile waits for the next arrival, one that goes hears no more, and
    // one that fails keeps it from none of the others.
    for (const one of [...all])
      if (all.has(one))
        try {
          one(faces);
        } catch (error) {
          reportError(error);
        }
  };
  const made = { all, tell };
  hearers.set(fonts, made);
  return made;
}

/** `fn` at each arrival `changes` takes, on this page's fonts (or `fonts`: a test's); returns its remover. */
export function onFontArrival(
  changes: ArrivalFilter,
  fn: () => void,
  fonts: EventTarget = document.fonts,
): () => void {
  const { all, tell } = hearersOf(fonts);
  const heard = (faces: ArrivedFaces) => {
    if (changes(faces)) fn();
  };
  if (all.size === 0) fonts.addEventListener('loadingdone', tell);
  all.add(heard);
  return () => {
    if (all.delete(heard) && all.size === 0) fonts.removeEventListener('loadingdone', tell);
  };
}

/**
 * A count of the arrivals `changes` takes while `on`, for a drawing that measures its words again at each. One listener
 * while on; the filter it asks is swapped in the commit (a layout effect), so an arrival just after a change of filter
 * (a stage layout's box from one slide to the next) is judged by the new one. A swap in the passive effects left a task
 * in which the old filter judged, and a studio face of the new slide's font landing there went unheard (review3 S1).
 */
export function useFontArrivals(changes: ArrivalFilter, on = true): number {
  const [count, setCount] = useState(0);
  const judge = useRef(changes);
  useLayoutEffect(() => {
    judge.current = changes;
  }, [changes]);
  useEffect(() => {
    if (!on) return undefined;
    return onFontArrival(
      (faces) => judge.current(faces),
      () => {
        setCount((n) => n + 1);
      },
    );
  }, [on]);
  return count;
}
