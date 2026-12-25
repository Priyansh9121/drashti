import { askAgainForFonts } from '../letters/font-again';

/*
 * The font of an animated timer's numbers (alpha.31). A show keeps pictures of its digits by the name of their font, so
 * it is never given a name whose digits are not here: it would keep another font's for good. It is given what is here of
 * the look's list of families: all of it, or, where the first ones have not come or this computer has none of them, the
 * list from the first one on that draws digits. One that failed is asked for again (font-again.ts), and the show changes
 * to it when it is here.
 */

/** What a time is written with, and how heavy. */
const DIGITS = '0123456789';
const WRITTEN = `${DIGITS}:-`;
const WEIGHTS = ['500', '800'] as const;
/** A font that has not come by then is not waited for: a time that stands still is the worst a timer can do. */
const LATE_MS = 300;

interface Own {
  /** Since when it is waited for, by the page's own clock. */
  readonly asked: number;
  /** What of it is here; null: not known yet. */
  here: string | null;
}
/** Each list asked for on this page. */
const fonts = new Map<string, Own>();

// eslint-disable-next-line no-restricted-properties -- how long a font has been waited for: a length of time, not the time
const pageNow = (): number => performance.now();

/** What is here of a look's font, to be drawn with; null while that is not known. */
export const fontHere = (font: string): string | null => fonts.get(font)?.here ?? null;
/** Whether it has been waited for long enough. */
export const fontLate = (font: string): boolean =>
  pageNow() - (fonts.get(font)?.asked ?? Infinity) >= LATE_MS;

let measures: CanvasRenderingContext2D | null = null;
/**
 * Whether a family draws digits here: they are then as wide whatever stands after it in the list. Measured, for no
 * browser says it: once a face has failed, Chromium goes on saying so when another has come in its place, and Safari's
 * engine says it is there while it is not.
 */
function draws(family: string): boolean {
  measures ??= document.createElement('canvas').getContext('2d');
  const on = measures;
  if (!on) return true;
  return WEIGHTS.every((weight) => {
    const [one, other] = ['monospace', 'serif'].map((next) => {
      on.font = `${weight} 40px ${family}, ${next}`;
      return on.measureText(DIGITS).width;
    });
    return one === other;
  });
}

/** The digits of a look's font, here to be drawn with (fontHere), or the next ones' of its list where they do not come. */
export async function showFont(font: string): Promise<void> {
  const own: Own = fonts.get(font) ?? { asked: pageNow(), here: null };
  fonts.set(font, own);
  const families = font.split(', ');
  for (const [i, family] of families.entries()) {
    // All of it is here: for long, or since this began, asked for by another.
    if (own.here === font) return;
    const files = await Promise.allSettled(
      WEIGHTS.map((weight) => document.fonts.load(`${weight} 40px ${family}`, WRITTEN)),
    );
    if (draws(family)) {
      if (own.here !== font) own.here = i === 0 ? font : families.slice(i).join(', ');
      return;
    }
    if (files.some((file) => file.status === 'rejected')) askAgainForFonts();
  }
  // Of no family it can be told (a list of none).
  own.here ??= font;
}

/** A look's font is wanted on a screen: `come` whenever more of it is here, until what comes back is called. */
export function holdFont(font: string, come: () => void): () => void {
  let wanted = true;
  let had = fontHere(font);
  const ask = () => {
    void showFont(font).then(() => {
      const here = fontHere(font);
      if (!wanted || here === had) return;
      had = here;
      come();
    });
  };
  if (had !== font) ask();
  document.fonts.addEventListener('loadingdone', ask);
  return () => {
    wanted = false;
    document.fonts.removeEventListener('loadingdone', ask);
  };
}
