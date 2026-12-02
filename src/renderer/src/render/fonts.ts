import { fontChoice, LOWER_THIRD_FONTS } from '../../../shared/lower-third-fonts';
import type { Lang } from '../../../shared/model';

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
const SAMPLES: Record<(typeof BUNDLED_FAMILIES)[number], string> = {
  'Noto Sans': 'Aa āīūṣṇḍṁṭṅ',
  'Noto Sans Gujarati': 'ક્ષ સ્વ',
  'Noto Sans Devanagari': 'क्ष स्व',
};

let loading: Promise<void> | null = null;

/**
 * Load every bundled font before anything is shown, so an output never
 * flashes a fallback font when the first slide goes live. Drashti's own Noto
 * fonts only: the Lower Thirds studio's are asked for by each page once it has
 * drawn (render/studio-fonts.ts), never with its start (Session 55, PERF-1).
 */
export function preloadFonts(): Promise<void> {
  loading ??= Promise.all(
    BUNDLED_FAMILIES.flatMap((family) =>
      BUNDLED_WEIGHTS.map((weight) => document.fonts.load(`${weight} 48px "${family}"`, SAMPLES[family])),
    ),
  ).then(() => undefined);
  return loading;
}

/** A family as a font-family list names it and as a loaded face (FontFace.family) does: unquoted, in lower case. */
function familyKey(name: string): string {
  return name
    .trim()
    .replace(/^["']|["']$/gu, '')
    .trim()
    .toLowerCase();
}

/** The families named in CSS font-family lists (fontFamilyFor's), each as familyKey gives it. */
export function familiesIn(lists: readonly string[]): ReadonlySet<string> {
  const families = new Set<string>();
  for (const list of lists)
    for (const name of list.split(',')) {
      const key = familyKey(name);
      if (key !== '') families.add(key);
    }
  return families;
}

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
