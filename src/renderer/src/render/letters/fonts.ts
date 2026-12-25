import { familiesIn, familyKey, STUDIO_FAMILIES } from '../../../../shared/words/font-families';
import { fontChoice, LOWER_THIRD_FONTS } from '../../../../shared/lower-thirds/templates/lower-third-fonts';
import type { Lang, TextElement } from '../../../../shared/slides/model';
import { askAgainForFonts, askAgainOnFailure, wait } from './font-again';

export const BUNDLED_FAMILIES = ['Noto Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari'] as const;
export const BUNDLED_WEIGHTS = [400, 500, 700] as const;

const LATIN = "'Noto Sans'";
const GUJARATI = "'Noto Sans Gujarati'";
const DEVANAGARI = "'Noto Sans Devanagari'";

/**
 * Font stacks per language: the bundled Noto font first, then the others as fallbacks. Every stack has both
 * Indian scripts (Sessions 31–36, I18N-7), after Latin so Latin letters are drawn as before: a Hindi word in
 * a Gujarati line is drawn by Noto Sans Devanagari, and a Gujarati one in a Hindi line by Noto Sans Gujarati.
 */
export const LANG_FONT_STACK: Record<Lang | 'default', string> = {
  en: `${LATIN}, ${GUJARATI}, ${DEVANAGARI}, sans-serif`,
  translit: `${LATIN}, sans-serif`,
  gu: `${GUJARATI}, ${LATIN}, ${DEVANAGARI}, sans-serif`,
  hi: `${DEVANAGARI}, ${LATIN}, ${GUJARATI}, sans-serif`,
  sa: `${DEVANAGARI}, ${LATIN}, ${GUJARATI}, sans-serif`,
  'sa-gu': `${GUJARATI}, ${LATIN}, ${DEVANAGARI}, sans-serif`,
  default: `${LATIN}, ${GUJARATI}, ${DEVANAGARI}, sans-serif`,
};

/** The CSS lang attribute for a language track. */
export const HTML_LANG: Record<Lang, string> = {
  en: 'en',
  gu: 'gu',
  hi: 'hi',
  translit: 'gu-Latn',
  sa: 'sa',
  'sa-gu': 'sa-Gujr',
};

const SUBSTITUTES: Record<string, readonly string[]> = {
  aptos: ['Calibri', 'Carlito', 'Arial'],
  arial: ['Liberation Sans', 'Helvetica', 'Arial Nova'],
  'arial narrow': ['Liberation Sans Narrow', 'Helvetica Neue'],
  calibri: ['Carlito', 'Aptos', 'Arial'],
  cambria: ['Caladea', 'Georgia', 'Times New Roman'],
  'courier new': ['Liberation Mono', 'Courier', 'Consolas', 'Menlo'],
  helvetica: ['Arial', 'Liberation Sans'],
  'times new roman': ['Liberation Serif', 'Times', 'Georgia'],
  'trebuchet ms': ['Verdana', 'Arial'],
  verdana: ['Tahoma', 'Arial'],
};

export function fontSubstitutes(family: string): readonly string[] {
  return Object.hasOwn(SUBSTITUTES, family.toLowerCase()) ? (SUBSTITUTES[family.toLowerCase()] ?? []) : [];
}

/** CSS font-family for a text element: its own font (if any) backed by the bundled stack. */
export function fontFamilyFor(family: string | null, lang: Lang | null): string {
  const stack = LANG_FONT_STACK[lang ?? 'default'];
  if (!family) return stack;
  // One of the Lower Thirds studio's fonts (Session 55, Part 16): its fonts for each script, first.
  if ((LOWER_THIRD_FONTS as readonly string[]).includes(family))
    return `${fontChoice(family)
      .families.map((f) => `"${f}"`)
      .join(', ')}, ${stack}`;
  const quoted = /^["'].*["']$/.test(family) ? family : `"${family.replace(/"/g, '')}"`;
  const substitutes = fontSubstitutes(family).map((name) => '"' + name + '"');
  return [quoted, ...substitutes, stack].join(', ');
}

/** Samples that pull in every unicode-range subset we render (Latin with diacritics, Gujarati, Devanagari). */
export const SAMPLES: Record<(typeof BUNDLED_FAMILIES)[number], string> = {
  'Noto Sans': 'Aa āīūṣṇḍṁṭṅ',
  'Noto Sans Gujarati': 'ક્ષ સ્વ',
  'Noto Sans Devanagari': 'क्ष स्व',
};

let loading: Promise<void> | null = null;

/**
 * Load every bundled font before anything is shown, so an output never
 * flashes a fallback font when the first slide goes live. Drashti's own Noto
 * fonts only: the Lower Thirds studio's are asked for by each page once it has
 * drawn (render/letters/studio-fonts.ts), never with its start (Session 55, PERF-1).
 * One that does not come (a tablet's Wi-Fi gone for a moment, a file another
 * program holds) keeps nothing back (alpha.31): its words are drawn in the next
 * font of their list until it does (font-again.ts). A stage tablet said
 * "Connecting to Drashti…" for good, connected.
 */
export function preloadFonts(): Promise<void> {
  loading ??= askUntilThere();
  return loading;
}

const askForAll = () =>
  Promise.allSettled(
    BUNDLED_FAMILIES.flatMap((family) =>
      BUNDLED_WEIGHTS.map((weight) => document.fonts.load(`${weight} 48px "${family}"`, SAMPLES[family])),
    ),
  );

/** No page waits longer than this many seconds for a request that neither came nor failed. */
const LONGEST_S = 10;

/**
 * Asked again each second until all have come or failed: once a font's first file has failed, Safari's engine asks for
 * the second only when the font is asked for again, by words drawn in it or by this, and says nothing meanwhile. A
 * face that is still coming is not asked for twice.
 */
async function askUntilThere(): Promise<void> {
  const all = askForAll().then((fonts) => {
    if (fonts.some((font) => font.status === 'rejected')) askAgainForFonts();
    askAgainOnFailure();
    return true;
  });
  for (let s = 0; s < LONGEST_S; s++) {
    if (await Promise.race([all, wait(1000).then(() => false)])) return;
    void askForAll();
  }
}

/**
 * Drashti's own fonts whole: the letters of theirs no word has asked for too (Greek, Cyrillic, Vietnamese). For a window
 * full of words, before other faces come to it (alpha.31, the owner's older Intel Mac). While a font in an element's
 * list has a file not loaded, Chromium lays that element out again at every face that comes, whichever it is: each of
 * the studio's faces had the operator window lay out all it draws. Together, so they cost it that once.
 */
export async function preloadWholeFonts(): Promise<void> {
  await preloadFonts();
  const own = new Set(BUNDLED_FAMILIES.map(familyKey));
  await Promise.all(
    [...document.fonts]
      .filter((face) => face.status === 'unloaded' && own.has(familyKey(face.family)))
      .map((face) => face.load()),
  );
}

/**
 * The families named in CSS font-family lists (fontFamilyFor's) and the Lower Thirds studio's own, each as familyKey
 * gives it: in shared/words/font-families.ts, with no DOM, so the Node side reads a list as this does (r03-refits N2).
 */
export { familiesIn, STUDIO_FAMILIES };

/**
 * Whether faces that have just loaded (a `loadingdone` event's) can change words drawn in these families: only a face
 * of one of them can, as the browser draws an element's words in the faces of its own font-family list and in no
 * other web font. An event that names none (a plain Event, as a test sends) could be any: it changes them.
 */
export function facesChange(
  families: ReadonlySet<string>,
  faces: readonly { readonly family: string }[] | undefined,
): boolean {
  return (
    faces === undefined || faces.length === 0 || faces.some((face) => families.has(familyKey(face.family)))
  );
}

/**
 * Every CSS font-family list a text box's words can be drawn in (fontFamilyFor's, as textBoxStyle, runStyle and a
 * bullet's marker give them): its own font's, each run's and each bullet's. A language only orders the bundled fonts
 * each list ends in (or leaves some out), so each is taken with no language's, which has them all.
 */
export function textFontLists(el: TextElement): string[] {
  const named = new Set<string | null>([el.style.fontFamily]);
  for (const run of el.runs ?? []) {
    named.add(run.font ?? el.style.fontFamily);
    if (run.paragraph?.bulletFont !== undefined) named.add(run.paragraph.bulletFont);
  }
  return [...named].map((family) => fontFamilyFor(family, null));
}

/**
 * Whether faces that have just loaded are the studio's alone. Words drawn only in Drashti's own fonts (the bundled
 * Noto, the window's own) cannot change at those. An arrival that names no face (a plain Event, as a test sends)
 * could be any, so it is not; nor is one that names any other face.
 */
export function studioOnly(faces: readonly { readonly family: string }[] | undefined): boolean {
  return (
    faces !== undefined &&
    faces.length > 0 &&
    faces.every((face) => STUDIO_FAMILIES.has(familyKey(face.family)))
  );
}
