import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FontHeights } from '../../../shared/first-line';
import { LOWER_THIRD_FONT_CHOICES } from '../../../shared/lower-third-fonts';
import type { Lang, TextElement, TextRun } from '../../../shared/model';
import { boxArrivals, exceptStudioFaces, onFontArrival, withTextBoxes } from './font-arrivals';
import { deckWordsShift } from './first-line-shift';
import {
  BUNDLED_FAMILIES,
  BUNDLED_WEIGHTS,
  familiesIn,
  fontFamilyFor,
  LANG_FONT_STACK,
  studioOnly,
  textFontLists,
} from './fonts';

/*
 * R03 (alpha.27): each of Drashti's own windows loads the Lower Thirds studio's 50 faces one at a time once it has
 * drawn (studio-fonts.ts). A deck box worked its words' move out again (and drew again) at every one of them, and the
 * stage's, the captions' and the status bar's fitted words measured again at every one, though none is drawn in them.
 */

const face = (family: string) => ({ family });
const STUDIO = LOWER_THIRD_FONT_CHOICES.filter((choice) => choice.bundled === 'studio');
/** Every face studio-fonts.ts asks for (each family of each studio font, at each of its weights), as the browser names it. */
const STUDIO_FACES = STUDIO.flatMap((choice) =>
  choice.families.flatMap((family) => choice.weights.map(() => face(family))),
);
const HEIGHTS: FontHeights = { ascent: 0.9, descent: 0.2 };
const SIZE = (40 * 4) / 3;

/** A deck's own box (an imported shape, its runs with their paragraphs), one run a line. */
function deck(runs: Partial<TextRun>[], fontFamily: string | null = 'Arial', lang: Lang = 'en'): TextElement {
  const all: TextRun[] = runs.map((run, i) => ({
    text: i < runs.length - 1 ? `Placeholder line ${String(i + 1)}\n` : `Placeholder line ${String(i + 1)}`,
    size: SIZE,
    paragraph: { align: 'left' },
    ...run,
  }));
  return {
    id: 'placeholder-deck-box',
    kind: 'text',
    frame: { x: 0, y: 0, width: 800, height: 300 },
    text: all.map((run) => run.text).join(''),
    lang,
    runs: all,
    sourceShapeId: '7',
    style: {
      fontFamily,
      fontSize: SIZE,
      fontWeight: 400,
      color: '#ffffff',
      align: 'left',
      verticalAlign: 'top',
      lineHeight: 1.2,
      shadow: false,
    },
  } as TextElement;
}

/** The font lists deckWordsShift measures for a box (its first and last lines' first words'), as it asks for them. */
function measuredLists(el: TextElement): string[] {
  const asked: string[] = [];
  const shift = deckWordsShift(el, (family) => {
    asked.push(family);
    return HEIGHTS;
  });
  expect(shift, 'a deck box whose move is worked out').toBeDefined();
  return asked;
}

const studioChoice = STUDIO[0];
const DECKS: [string, TextElement][] = [
  ['in a font of its own, in English', deck([{}, {}])],
  ['in the bundled fonts, in Gujarati and Hindi', deck([{ lang: 'gu' }, { lang: 'hi' }], null, 'gu')],
  [
    'its lines each in a font of their own',
    deck([
      { font: 'Placeholder First Font' },
      { font: 'Placeholder Middle Font' },
      { font: 'Placeholder Last Font', lang: 'hi' },
    ]),
  ],
  ['a run in a font with substitutes', deck([{ font: 'Calibri' }, {}], 'Times New Roman')],
  ['in one of the studio’s fonts', deck([{ lang: 'gu' }, {}], studioChoice?.name ?? null)],
  [
    'its bullets in a font of their own, its last paragraph empty',
    deck([
      {
        font: 'Placeholder Before Font',
        paragraph: { align: 'left', bullet: '•', bulletFont: 'Placeholder Bullet Font' },
      },
      { text: '' },
    ]),
  ],
];

describe('a deck box’s words are moved again only when a font they are drawn in arrives (U4)', () => {
  it.each(DECKS)('every font its move is measured in is one it takes: %s', (_, el) => {
    const takes = boxArrivals(el);
    const measured = familiesIn(measuredLists(el));
    expect(measured.size).toBeGreaterThan(0);
    for (const family of measured) expect(takes([face(family)]), family).toBe(true);
  });

  it.each(DECKS)('never a studio face it is not drawn in: %s', (_, el) => {
    const takes = boxArrivals(el);
    const own = familiesIn(textFontLists(el));
    const others = STUDIO_FACES.filter((f) => !own.has(f.family.toLowerCase()));
    expect(others.length).toBeGreaterThan(0);
    for (const f of others) expect(takes([f]), f.family).toBe(false);
    // All of them in one arrival, as one event may name several.
    expect(takes(others)).toBe(false);
  });

  it('a box in one of the studio’s fonts takes that font’s faces', () => {
    expect(studioChoice).toBeDefined();
    if (!studioChoice) return;
    const takes = boxArrivals(deck([{}, {}], studioChoice.name));
    for (const family of studioChoice.families) expect(takes([face(family)]), family).toBe(true);
  });

  it.each(DECKS)('an arrival that names no face could be any: it takes it: %s', (_, el) => {
    expect(boxArrivals(el)(undefined)).toBe(true);
    expect(boxArrivals(el)([])).toBe(true);
  });

  it('heard on the page’s fonts: only the arrivals it takes, until it is removed', () => {
    const fonts = new EventTarget();
    const el = deck([{ font: 'Placeholder First Font' }, {}]);
    let heard = 0;
    const remove = onFontArrival(boxArrivals(el), () => (heard += 1), fonts);
    const arrive = (faces?: { family: string }[]) =>
      fonts.dispatchEvent(
        faces ? Object.assign(new Event('loadingdone'), { fontfaces: faces }) : new Event('loadingdone'),
      );
    for (const f of STUDIO_FACES) arrive([f]);
    expect(heard).toBe(0);
    arrive([face('Placeholder First Font')]);
    expect(heard).toBe(1);
    arrive([face('Noto Sans Devanagari')]);
    expect(heard).toBe(2);
    arrive();
    expect(heard).toBe(3);
    remove();
    arrive([face('Placeholder First Font')]);
    expect(heard).toBe(3);
  });
});

describe('the studio’s faces alone (U1)', () => {
  it('each face studio-fonts.ts asks for is one, alone or with others of them', () => {
    expect(STUDIO_FACES.length).toBeGreaterThan(0);
    for (const f of STUDIO_FACES) expect(studioOnly([f]), f.family).toBe(true);
    expect(studioOnly(STUDIO_FACES)).toBe(true);
  });

  it('named as a font-family list or the browser may name it: quoted, in another case', () => {
    const family = STUDIO_FACES[0]?.family ?? '';
    expect(studioOnly([face(`"${family}"`)])).toBe(true);
    expect(studioOnly([face(`'${family.toUpperCase()}'`)])).toBe(true);
    expect(exceptStudioFaces([face(family)])).toBe(false);
  });
});

describe('never ignored: anything but the studio’s faces alone (U2)', () => {
  it('each bundled Noto family, at each weight', () => {
    for (const family of BUNDLED_FAMILIES)
      for (const weight of BUNDLED_WEIGHTS) {
        expect(studioOnly([face(family)]), `${family} ${String(weight)}`).toBe(false);
        expect(exceptStudioFaces([face(family)]), family).toBe(true);
      }
  });

  it('a studio face that arrived with a Noto one, a face of any other family, or none named', () => {
    const studio = STUDIO_FACES[0] ?? face('');
    expect(studioOnly([studio, face('Noto Sans Gujarati')])).toBe(false);
    expect(studioOnly([face('Placeholder Unknown Face')])).toBe(false);
    expect(studioOnly([])).toBe(false);
    expect(studioOnly(undefined)).toBe(false);
    expect(exceptStudioFaces(undefined)).toBe(true);
    expect(exceptStudioFaces([])).toBe(true);
  });
});

/** The operator window's own words' font list (styles/app.css --font-sans), as the page's CSS gives it. */
function windowFont(): string {
  const css = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8');
  const list = /--font-sans:\s*([^;]+);/u.exec(css)?.[1];
  expect(list, '--font-sans in styles/app.css').toBeDefined();
  return list ?? '';
}

describe('words drawn only in Drashti’s own fonts are in none of the studio’s (U3)', () => {
  const LANGS = Object.keys(LANG_FONT_STACK) as (keyof typeof LANG_FONT_STACK)[];
  // AudienceBox's and a layout's words (fontFamilyFor(null, null)), the captions' (fontFamilyFor(null, language)), a
  // layout's language lines (LANG_FONT_STACK), a stage message's, and the status bar's (the window's --font-sans).
  const LISTS: [string, string][] = [
    ...LANGS.map((lang): [string, string] => [`LANG_FONT_STACK.${lang}`, LANG_FONT_STACK[lang]]),
    ...LANGS.filter((lang) => lang !== 'default').map((lang): [string, string] => [
      `fontFamilyFor(null, ${lang})`,
      fontFamilyFor(null, lang as Exclude<typeof lang, 'default'>),
    ]),
    ['fontFamilyFor(null, null)', fontFamilyFor(null, null)],
    ['--font-sans', windowFont()],
  ];

  it.each(LISTS)('%s: each of its families is still heard', (_, list) => {
    const families = familiesIn([list]);
    // Each begins with or holds the bundled Noto (translit's has the Latin one alone).
    expect(families.has('noto sans'), list).toBe(true);
    for (const family of families) {
      expect(studioOnly([face(family)]), family).toBe(false);
      expect(exceptStudioFaces([face(family)]), family).toBe(true);
    }
  });

  it('heard on the page’s fonts: every arrival but the studio’s faces alone, until it is removed', () => {
    const fonts = new EventTarget();
    let heard = 0;
    const remove = onFontArrival(exceptStudioFaces, () => (heard += 1), fonts);
    const arrive = (faces?: { family: string }[]) =>
      fonts.dispatchEvent(
        faces ? Object.assign(new Event('loadingdone'), { fontfaces: faces }) : new Event('loadingdone'),
      );
    for (const f of STUDIO_FACES) arrive([f]);
    arrive(STUDIO_FACES);
    expect(heard).toBe(0);
    arrive([face('Noto Sans Gujarati')]);
    arrive([face('Placeholder Unknown Face')]);
    arrive([STUDIO_FACES[0] ?? face(''), face('Noto Sans')]);
    arrive([]);
    arrive();
    expect(heard).toBe(5);
    remove();
    arrive([face('Noto Sans')]);
    expect(heard).toBe(5);
  });
});

describe('a stage layout’s box showing a slide’s words: their own fonts too (U3)', () => {
  it('the studio’s faces of a font the slide’s words are in, and none other of the studio’s', () => {
    expect(studioChoice).toBeDefined();
    if (!studioChoice) return;
    const takes = withTextBoxes([deck([{}, {}], studioChoice.name)]);
    for (const family of studioChoice.families) expect(takes([face(family)]), family).toBe(true);
    const others = STUDIO_FACES.filter((f) => !studioChoice.families.includes(f.family));
    expect(others.length).toBeGreaterThan(0);
    for (const f of others) expect(takes([f]), f.family).toBe(false);
  });

  it('with no slide shown, as words in Drashti’s own fonts: every arrival but the studio’s faces alone', () => {
    const takes = withTextBoxes([]);
    for (const f of STUDIO_FACES) expect(takes([f]), f.family).toBe(false);
    expect(takes([face('Noto Sans')])).toBe(true);
    expect(takes([face('Placeholder Unknown Face')])).toBe(true);
    expect(takes(undefined)).toBe(true);
    expect(takes([])).toBe(true);
  });
});
