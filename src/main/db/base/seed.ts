import { BUILTIN_THEMES } from '../../../shared/slides/builtin-themes';
import { GROUP_COLOURS } from '../../../shared/slides/group-colors';
import type { KirtanLang, Lang, TextElement, TextStyle } from '../../../shared/slides/model';
import type { Switches } from '../../app/switches';
import type { Db } from './database';
import { PlaylistRepo } from '../playlists/playlists';
import { PresentationRepo } from '../library/presentations';
import { ThemeRepo } from '../library/themes';

/*
 * What a new library starts with: the example sabha templates and the built-in themes. Drashti's two
 * placeholder presentations are for the tests only since Session 50 (seedOptions): a new library starts
 * without them. All text here was written for Drashti's tests; it is not kirtan or scripture text.
 */

/** Set at a library's first start: the placeholders were added then (an ISO time), or not ('none'). */
export const SEED_KEY = 'seed.placeholder-presentations';
/**
 * Set at a library's first start on Session 50's Drashti or later: the placeholders an earlier Drashti added
 * were looked at then, and each left as Drashti made it removed (library/placeholders.ts). Once per library.
 */
export const PLACEHOLDERS_CHECKED_KEY = 'seed.placeholders-removed';
export const TEST_PRESENTATION_NAME = 'Language test slides';
export const KIRTAN_PRESENTATION_NAME = 'Sample kirtan (placeholder)';
/** Where each placeholder came from, as kept with it (its source: kind 'drashti', this ref). */
export const TEST_PRESENTATION_REF = 'seed:language-test';
export const KIRTAN_PRESENTATION_REF = 'seed:sample-kirtan';

/** One line in each language: the text the rendering tests look for. */
export const TEST_LINES: Record<KirtanLang, string> = {
  en: 'Welcome to the test slide',
  gu: 'પરીક્ષણ સ્લાઇડમાં આપનું સ્વાગત છે',
  hi: 'परीक्षण स्लाइड में आपका स्वागत है',
  translit: 'Parīkṣaṇ slāiḍmāṁ āpnuṁ svāgat che',
};

const style = (overrides: Partial<TextStyle> = {}): TextStyle => ({
  fontFamily: null,
  fontSize: 80,
  fontWeight: 500,
  color: '#ffffff',
  align: 'center',
  verticalAlign: 'middle',
  lineHeight: 1.25,
  shadow: true,
  ...overrides,
});

function line(
  id: string,
  text: string,
  lang: Lang,
  y: number,
  overrides: Partial<TextStyle> = {},
): TextElement {
  return {
    id,
    kind: 'text',
    frame: { x: 100, y, width: 1720, height: 180 },
    text,
    lang,
    style: style(overrides),
  };
}

/**
 * One text box with a styled run per language (the mix PLAN.md 4.3
 * describes): a large Gujarati line, the same in Hindi, a smaller italic
 * transliteration line and the meaning in English. These are the kirtan's
 * four tracks; each screen shows the ones it is set to.
 */
function kirtanBox(lines: Record<KirtanLang, string>): TextElement {
  const runs = [
    { text: `${lines.gu}\n`, lang: 'gu' as const, size: 92, weight: 600 },
    { text: `${lines.hi}\n`, lang: 'hi' as const, size: 80, weight: 600 },
    { text: `${lines.translit}\n`, lang: 'translit' as const, size: 60, weight: 400, italic: true },
    { text: lines.en, lang: 'en' as const, size: 52, weight: 400, color: '#e5e7eb' },
  ];
  return {
    id: 'lines',
    kind: 'text',
    frame: { x: 100, y: 240, width: 1720, height: 600 },
    text: runs.map((r) => r.text).join(''),
    lang: 'gu',
    style: style({ fontSize: 92 }),
    runs,
  };
}

const KIRTAN_LINES: { group: string; lines: Record<KirtanLang, string> }[] = [
  {
    group: 'Verse 1',
    lines: {
      en: 'Placeholder verse, first line',
      gu: 'નમૂનાની પહેલી પંક્તિ',
      hi: 'नमूने की पहली पंक्ति',
      translit: 'Namūnānī pahelī paṅkti',
    },
  },
  {
    group: 'Chorus',
    lines: { en: 'Placeholder chorus', gu: 'નમૂનાની ટેક', hi: 'नमूने की टेक', translit: 'Namūnānī ṭek' },
  },
  {
    group: 'Verse 2',
    lines: {
      en: 'Placeholder verse, second line',
      gu: 'નમૂનાની બીજી પંક્તિ',
      hi: 'नमूने की दूसरी पंक्ति',
      translit: 'Namūnānī bījī paṅkti',
    },
  },
];

/** What a library is given as it opens. */
export interface SeedOptions {
  /** Drashti's two placeholder presentations (Session 50: for the tests, never an operator's new library). */
  placeholders: boolean;
  /**
   * With them, the Language test slides too, unless false: the guides' pictures have the sample kirtan alone (Session
   * 55, Part 1 took the test slide out of Drashti; screenshots.spec.ts).
   */
  testSlides?: boolean;
}

/**
 * What this start asks for (Session 50): the placeholder presentations only under
 * DRASHTI_TEST_SEED_PLACEHOLDERS=1, which a packaged Drashti ignores (the end-to-end tests set it). Never for a
 * self-test: the watchdog's brings slides of its own to an empty library, and takes them away after.
 */
export function seedOptions(sw: Switches): SeedOptions {
  const placeholders = sw('DRASHTI_TEST_SEED_PLACEHOLDERS') === '1';
  // The guides' pictures: the sample kirtan without the Language test slides (DRASHTI_TEST_NO_TEST_SLIDES, Session 55).
  return sw('DRASHTI_TEST_NO_TEST_SLIDES') === '1' ? { placeholders, testSlides: false } : { placeholders };
}

/** What seedLibrary added, for the log. */
export interface Seeded {
  placeholders: boolean;
  templates: boolean;
  themes: boolean;
}

/**
 * Seed a library as it opens: the example sabha templates and the built-in themes once per library, and the
 * placeholder presentations only when asked (Session 50). Whether a library has them is decided at its first
 * start: one that started without them never gains them later, so a test's restart keeps what it began with.
 */
export function seedLibrary(db: Db, options: SeedOptions): Seeded {
  const placeholders = options.placeholders
    ? seedPlaceholders(db, options.testSlides !== false)
    : startWithoutPlaceholders(db);
  return { placeholders, templates: seedTemplates(db), themes: seedBuiltinThemes(db) };
}

/** A library's first start without the placeholder presentations, kept: a later start never adds them. */
function startWithoutPlaceholders(db: Db): false {
  db.prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)').run(SEED_KEY, 'none');
  return false;
}

/**
 * Add the two placeholder presentations once per database (the sample kirtan alone without `testSlides`). Returns
 * false when they were added before (even if the operator has since deleted them), or the library started without
 * them.
 */
export function seedPlaceholders(db: Db, testSlides = true): boolean {
  const done = db.prepare('SELECT 1 FROM app_meta WHERE key = ?').get(SEED_KEY);
  if (done) return false;
  const repo = new PresentationRepo(db);
  db.transaction(() => {
    const libraryId = repo.ensureLibrary('Default');
    if (testSlides)
      repo.insert({
        libraryId,
        name: TEST_PRESENTATION_NAME,
        groups: [
          {
            name: 'Languages',
            color: '#f5a524',
            slides: [
              {
                label: 'All four languages',
                background: '#101828',
                elements: [
                  line('en', TEST_LINES.en, 'en', 150),
                  line('gu', TEST_LINES.gu, 'gu', 360),
                  line('hi', TEST_LINES.hi, 'hi', 570),
                  line('translit', TEST_LINES.translit, 'translit', 780, { fontSize: 68, fontWeight: 400 }),
                ],
              },
              {
                label: 'Gujarati and English',
                background: '#0b3d2e',
                elements: [
                  line('gu', 'બીજી પરીક્ષણ સ્લાઇડ', 'gu', 300, { fontSize: 96 }),
                  line('en', 'Second test slide', 'en', 560),
                ],
              },
              {
                label: 'English only',
                background: '#3b0d2e',
                elements: [line('en', 'Third test slide', 'en', 450, { fontSize: 110, fontWeight: 700 })],
              },
            ],
          },
        ],
        source: { kind: 'drashti', path: null, ref: TEST_PRESENTATION_REF, importedAt: null },
      });
    repo.insert({
      libraryId,
      name: KIRTAN_PRESENTATION_NAME,
      groups: KIRTAN_LINES.map((k) => ({
        name: k.group,
        color: k.group === 'Chorus' ? GROUP_COLOURS.gold : GROUP_COLOURS.blue,
        slides: [{ background: '#000000', elements: [kirtanBox(k.lines)] }],
      })),
      kirtan: { category: 'Kirtan', kavi: 'Placeholder Kavi', raag: 'Placeholder Raag' },
      source: { kind: 'drashti', path: null, ref: KIRTAN_PRESENTATION_REF, importedAt: null },
    });
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(SEED_KEY, new Date().toISOString());
  })();
  return true;
}

export const BUILTIN_THEMES_KEY = 'seed.builtin-themes';

/**
 * Add Drashti's ten built-in themes once per library (Session 26, shared/slides/builtin-themes.ts), after
 * Drashti default and the library's own themes, each marked with its key. Returns false when they were
 * added before: one deleted since stays deleted.
 */
export function seedBuiltinThemes(db: Db): boolean {
  const done = db.prepare('SELECT 1 FROM app_meta WHERE key = ?').get(BUILTIN_THEMES_KEY);
  if (done) return false;
  const themes = new ThemeRepo(db);
  db.transaction(() => {
    // Drashti default stays the first in the list.
    themes.defaultId();
    for (const { key, fields } of BUILTIN_THEMES) themes.create(fields, { kind: 'drashti', path: null }, key);
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(
      BUILTIN_THEMES_KEY,
      new Date().toISOString(),
    );
  })();
  return true;
}

export const TEMPLATES_KEY = 'seed.example-templates';

type TemplateStep = { header: string } | { slot: string; category: string | null };

/**
 * Starting points for the mandir's own running orders (PLAN.md 3), named
 * as examples: the real orders come from the operators at the mandir setup.
 * Headers and slots only, since no presentation is the mandir's yet.
 */
export const EXAMPLE_TEMPLATES: { name: string; steps: TemplateStep[] }[] = [
  {
    name: 'Example: Ravi Sabha',
    steps: [
      { header: 'Opening' },
      { slot: 'Dhun', category: 'Dhun' },
      { slot: 'Prarthana', category: 'Prarthana' },
      { header: 'Kirtans' },
      { slot: 'Kirtan', category: 'Kirtan' },
      { slot: 'Kirtan', category: 'Kirtan' },
      { slot: 'Kirtan', category: 'Kirtan' },
      { header: 'Pravachan' },
      { slot: 'Pravachan title', category: null },
      { header: 'Announcements' },
      { slot: 'Announcements', category: null },
      { header: 'Arti' },
      { slot: 'Arti', category: 'Arti' },
      { slot: 'Closing', category: null },
    ],
  },
  {
    name: 'Example: Bal/Kishore Sabha',
    steps: [
      { header: 'Opening' },
      { slot: 'Dhun', category: 'Dhun' },
      { slot: 'Prarthana', category: 'Prarthana' },
      { header: 'Kirtans' },
      { slot: 'Bal sabha kirtan', category: 'Bal sabha' },
      { slot: 'Kishore sabha kirtan', category: 'Kishore sabha' },
      { header: 'Activity' },
      { slot: 'Story or quiz title', category: null },
      { header: 'Arti' },
      { slot: 'Arti', category: 'Arti' },
    ],
  },
];

/** Add the example templates once per library. Returns false when they were added before (even if since deleted). */
export function seedTemplates(db: Db): boolean {
  if (db.prepare('SELECT 1 FROM app_meta WHERE key = ?').get(TEMPLATES_KEY)) return false;
  const repo = new PlaylistRepo(db);
  db.transaction(() => {
    for (const t of EXAMPLE_TEMPLATES) {
      const id = repo.create(t.name, null, false, true);
      if (!id) continue;
      for (const step of t.steps)
        if ('header' in step) repo.addItems(id, null, [{ kind: 'header', label: step.header }]);
        else repo.addSlot(id, null, step.slot, step.category);
    }
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(
      TEMPLATES_KEY,
      new Date().toISOString(),
    );
  })();
  return true;
}
