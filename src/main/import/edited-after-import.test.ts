import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ImportOptions } from '../../shared/import';
import { nfc } from '../../shared/nfc';
import type { EditDoc, EditSlidesResult, SaveSlidesResult } from '../../shared/slide-edit';
import { slidesOf } from '../../shared/slide-edit';
import { DEFAULT_THEME } from '../../shared/themes';
import { type Db, openDatabase } from '../db/database';
import { ImportRepo } from '../db/imports';
import { PresentationRepo } from '../db/presentations';
import { SettingsRepo } from '../db/settings';
import { sourceWrite } from '../documents/source-write';
import { registerKirtansIpc } from '../library/kirtans-ipc';
import { Revisions } from '../library/revisions';
import { registerSlidesIpc } from '../library/slides-ipc';
import { themeLook } from '../library/themes';
import { registerWordsIpc } from '../library/words-ipc';
import type * as Converters from './deck-converters';
import { MediaStore } from './media-store';
import type { ParsedPresentation } from './model';
import { runImport, toNewPresentation } from './pipeline';
import { editablePicture, editablePptxFixture, slideXml, wordsShape } from './testing/editable-pptx-fixture';
import { makeTestDocx } from './testing/make-docx';
import { makeTestPptx } from './testing/make-pptx';
import { nativeSourceReader } from './testing/native-source-reader';

/*
 * Whatever an import takes in, Edit slides can save (alpha.31): one word changed must not end in "something in them is
 * not valid" with an evening's other changes stuck in the window beside it. Large, but none of it unheard of: a talk
 * in one paragraph, a section named by a whole line, a slide of 200 shapes, a long table, an ornament of many curves.
 */

const dbs: Db[] = [];
const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
    handlers.set(channel, fn);
  },
}));
// A .pptx is read by Drashti itself, as on a Mac, whatever computer the test runs on.
vi.mock('./deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: false, powerpoint: false }),
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _platform: NodeJS.Platform,
      has: Converters.Converters,
    ) => actual.convertersFor(source, 'darwin', has),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'darwin'),
  };
});
beforeEach(() => {
  handlers.clear();
});

const dir = mkdtempSync(join(tmpdir(), 'drashti-edited-'));
afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
});
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const many = (n: number, one: (i: number) => string) => Array.from({ length: n }, (_, i) => one(i)).join('');
const words = (text: string) => `<a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>${text}</a:t></a:r></a:p>`;
const at = (x: number, y: number, w: number, h: number) =>
  `<a:xfrm><a:off x="${String(x)}" y="${String(y)}"/><a:ext cx="${String(w)}" cy="${String(h)}"/></a:xfrm>`;
const FILL = '<a:solidFill><a:srgbClr val="AA8844"/></a:solidFill>';
const shape = (i: number, geometry: string, place: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${String(i + 10)}" name="Placeholder shape ${String(i)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${place}${geometry}${FILL}</p:spPr></p:sp>`;
const RECTANGLE = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
const ornament = (curves: number) =>
  `<a:custGeom><a:avLst/><a:pathLst><a:path w="1000" h="1000"><a:moveTo><a:pt x="1000" y="500"/></a:moveTo>${many(
    curves,
    (i) => {
      const [a, r] = [((i + 1) / curves) * 2 * Math.PI, i % 2 ? 500 : 350];
      const point = `<a:pt x="${String(Math.round(500 + r * Math.cos(a)))}" y="${String(Math.round(500 + r * Math.sin(a)))}"/>`;
      return `<a:cubicBezTo>${point.repeat(3)}</a:cubicBezTo>`;
    },
  )}<a:close/></a:path></a:pathLst></a:custGeom>`;
const table = (rows: number, columns: number) =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="900" name="Placeholder table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="${String(columns * 900_000)}" cy="${String(rows * 100_000)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>${'<a:gridCol w="900000"/>'.repeat(columns)}</a:tblGrid>${many(
    rows,
    (r) =>
      `<a:tr h="100000">${many(columns, (c) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${words(`${String(r)}.${String(c)}`)}</a:txBody><a:tcPr>${FILL}</a:tcPr></a:tc>`)}</a:tr>`,
  )}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
const deck = (more: string) =>
  editablePptxFixture({ slides: [slideXml(more + wordsShape(words('Placeholder title')))] });
const LONG = 'Placeholder words of a talk. ';

/** Brings a file in twice, from two folders (the second time its name gets a number); Edit slides over the library. */
async function broughtIn(name: string, bytes: string | Buffer) {
  const root = mkdtempSync(join(dir, 'w-'));
  const [mediaDir, stick, second] = ['Media', 'stick', 'second'].map((each) => join(root, each)) as [
    string,
    string,
    string,
  ];
  for (const folder of [mediaDir, stick, second]) mkdirSync(folder);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  dbs.push(db);
  const presentations = new PresentationRepo(db);
  // Brought in twice, from two folders: the second time its name gets a number.
  const paths = [stick, second].map((folder, i) => {
    const path = join(folder, name);
    writeFileSync(path, i === 0 || typeof bytes !== 'string' ? bytes : `${bytes}\n\nPlaceholder more\n`);
    return path;
  });
  const bring = async (these: string[], options: ImportOptions = {}) => {
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: these,
      options,
      progressEveryMs: 0,
      converters: true,
      ffmpeg: join(root, 'placeholder-ffmpeg'),
      drawPdf: () => Promise.resolve({ ok: false, message: 'Nothing is drawn here.' }),
      // A table or drawing Drashti does not draw itself comes in as its slide's picture.
      quickLookPictures: (_file, outDir) => {
        mkdirSync(outDir, { recursive: true });
        const file = join(outDir, '1.png');
        writeFileSync(file, editablePicture());
        const pages = [{ index: 0, file, notes: '' }];
        return Promise.resolve({ ok: true, width: 1920, height: 1080, pages, total: 1, failed: [] });
      },
    });
    return new ImportRepo(db).report(run.id)?.items ?? [];
  };
  const items = await bring(paths);
  const ids = items.flatMap(({ target }) => (target?.kind === 'presentation' ? [target.id] : []));
  expect(ids.length, 'presentations made').toBeGreaterThan(0);
  const deps: Parameters<typeof registerWordsIpc>[0] = {
    db,
    presentations,
    revisions: new Revisions(),
    fromOperator: () => true,
    lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
    changed: () => undefined,
    styleNew: () => undefined,
  };
  const settings = new SettingsRepo(db);
  registerWordsIpc(deps);
  registerKirtansIpc({ ...deps, settings, mediaExists: () => true });
  registerSlidesIpc({
    ...deps,
    settings,
    mayPrepareSource: () => true,
    sourceReader: nativeSourceReader,
    sourceWrite: sourceWrite(db),
  });
  return {
    ids: [...new Set(ids)],
    presentations,
    /** The first file brought in once more. */
    again: (options?: ImportOptions) => bring(paths.slice(0, 1), options),
    said: items.flatMap(({ issues }) => issues.map(({ message }) => message)),
    /** Each slide's words as the hall shows them (one that cannot be read back shows nothing). */
    shown: (id: string) =>
      (presentations.get(id)?.groups ?? []).flatMap(({ slides }) =>
        slides.map(({ slide }) =>
          slide.elements.flatMap((e) => (e.kind === 'text' ? [e.text] : [])).join('\n'),
        ),
      ),
    open: async (id: string) => {
      const opened = (await handlers.get('library:slides-for-edit')?.({}, id)) as EditSlidesResult;
      if (!opened.ok) throw new Error(opened.message);
      return opened;
    },
    save: async (id: string, doc: EditDoc, stamp: string) =>
      (await handlers.get('library:save-slides')?.({}, id, doc, stamp)) as SaveSlidesResult,
  };
}

it.each<[string, string, string | Buffer]>([
  ['a song', 'song.txt', '[Verse]\nPlaceholder line\n'],
  ['a file name of 240 letters', `${'Placeholder '.repeat(20)}.txt`, '[Verse]\nPlaceholder line\n'],
  ['a section named by a whole line', 'song.txt', `[${'Placeholder '.repeat(22)}]\nPlaceholder line\n`],
  ['600 sections', 'song.txt', many(600, (i) => `[Part ${String(i)}]\nPlaceholder ${String(i)}\n\n`)],
  // Its words are cut to 20,000 as they come in, and the report says so.
  ['a talk of 25,000 letters in one paragraph', 'talk.txt', LONG.repeat(900)],
  ['a talk of 12,000 letters with a line in Gujarati', 'talk.txt', `${LONG.repeat(420)}\nનમૂનાની લીટી\n`],
  ['a talk of 25,000 letters in Word', 'talk.docx', makeTestDocx([LONG.repeat(900)])],
  ['a talk of 3,000 short lines in Word', 'talk.docx', makeTestDocx(LONG.repeat(3000).split('. '))],
  [
    'a slide with 25,000 letters of speaker notes',
    'talk.pptx',
    makeTestPptx([{ color: '203040', text: 'Placeholder words', notes: LONG.repeat(900) }]),
  ],
  [
    'a slide of 200 shapes',
    'deck.pptx',
    deck(
      many(200, (i) => shape(i, RECTANGLE, at((i % 20) * 500_000, Math.floor(i / 20) * 500_000, 9000, 9000))),
    ),
  ],
  [
    'a slide of 499 shapes',
    'deck.pptx',
    deck(
      many(499, (i) => shape(i, RECTANGLE, at((i % 25) * 400_000, Math.floor(i / 25) * 300_000, 9000, 9000))),
    ),
  ],
  ['a table of 60 rows', 'deck.pptx', deck(table(60, 4))],
  ['a table of 60 rows and 8 columns', 'deck.pptx', deck(table(60, 8))],
  ['an ornament of 300 curves', 'deck.pptx', deck(shape(1, ornament(300), at(0, 0, 3_000_000, 3_000_000)))],
  [
    'an ornament of 5,000 curves',
    'deck.pptx',
    deck(shape(1, ornament(5000), at(0, 0, 3_000_000, 3_000_000))),
  ],
])('%s, one word changed in Edit slides: it is saved', async (_what, name, bytes) => {
  const edit = await broughtIn(name, bytes);
  for (const id of edit.ids) {
    const { doc, stamp } = await edit.open(id);
    const box = slidesOf(doc)[0]?.elements.findLast((element) => element.kind === 'text');
    if (box?.kind !== 'text') throw new Error('Its first slide has no words.');
    Object.assign(box, { text: box.text.replace('laceholder', 'lacehalder'), runs: undefined });
    expect(await edit.save(id, doc, stamp)).toMatchObject({ ok: true });
  }
});

it('a presentation of more than 2,000 slides is refused with what to do', async () => {
  const edit = await broughtIn('song.txt', '[Verse]\nPlaceholder line\n');
  const [id = ''] = edit.ids;
  const { doc, stamp } = await edit.open(id);
  const [slide] = slidesOf(doc);
  if (!slide) throw new Error('It has no slide.');
  doc.groups[0]?.slides.push(...Array.from({ length: 2000 }, () => ({ ...slide, id: randomUUID() })));
  expect(await edit.save(id, doc, stamp)).toMatchObject({
    ok: false,
    message: expect.stringMatching(/Undo.*at most 2,000 slides/u) as string,
  });
});

/*
 * Nothing said in a long talk is lost, whichever way it comes in. Its letters are counted as they are kept (NFC): ड़, ढ़
 * and ज़, written as one letter each in most Hindi files, are kept as two.
 */
const NUKTA: Record<string, string> = { ज: '\u095b', ड: '\u095c', ढ: '\u095d' };
const HINDI =
  'आज सुबह बाज़ार में बड़ी भीड़ थी। लोग सड़क के किनारे खड़े होकर चाय पी रहे थे, और एक लड़का अपनी किताब पढ़ रहा था। '.replace(
    /([जडढ])\u093c/gu,
    (_, letter: string) => NUKTA[letter] ?? '',
  );
const GUJARATI =
  'આજે સવારે બજારમાં ઘણી ભીડ હતી. લોકો રસ્તાની બાજુમાં ઊભા રહીને ચા પીતા હતા, અને એક છોકરો શ્રમથી પોતાની ચોપડી વાંચતો હતો. ';
const said = (text: string) => nfc(text).replace(/\s+/gu, '');
const talk = (one: string, letters: number) => one.repeat(Math.ceil(letters / one.length));

it.each<[string, string, string]>([
  ['Hindi', HINDI, HINDI],
  ['Gujarati', GUJARATI, GUJARATI],
  // Under 20,000 letters in the file, over it as they are kept.
  ['Hindi, just too long as it is kept', talk(HINDI, 19_800), HINDI],
  ['English, no space in it', 'x'.repeat(45_000), 'x'],
])('a long talk in %s: every word of it is on the slides', async (_what, one, sentence) => {
  const text = one.length > 1000 ? one : talk(one, 45_000);
  for (const [name, bytes] of [
    ['talk.txt', text],
    ['talk.docx', makeTestDocx([text])],
    // One paragraph after another, no empty line between them.
    ['lines.txt', text.replaceAll(sentence, `${sentence.trim()}\n`)],
  ] as const) {
    const made = await broughtIn(name, bytes);
    const slides = made.shown(made.ids[0] ?? '');
    expect(slides.map((words) => words.length > 0 && words.length <= 20_000)).not.toContain(false);
    expect(said(slides.join('')), name).toBe(said(text));
    expect(made.said.join('\n'), name).toMatch(/^Slide 1 has more words than one slide can hold/mu);
    expect(made.said.join('\n'), name).not.toContain('could not be read');
    // Pasted, the same.
    const paste = handlers.get('library:new-from-words')?.({}, 'Placeholder talk', bytes) as { id: string };
    if (typeof bytes === 'string') expect(said(made.shown(paste.id).join(''))).toBe(said(text));
  }
});

it('a text box too long in another program’s file is cut at a whole letter, its slide named', () => {
  const words = (text: string, runs?: { text: string }[]) => ({
    id: 'a',
    kind: 'text' as const,
    frame: { x: 0, y: 0, width: 100, height: 100 },
    lang: null,
    style: themeLook({ ...DEFAULT_THEME }, 1920, 1080).style,
    text,
    ...(runs ? { runs } : {}),
  });
  const slide = (element: ReturnType<typeof words>) => ({
    ...{ label: '', notes: '', background: null, enabled: true, cues: [] },
    elements: [element],
  });
  const long = talk(HINDI, 19_800);
  const lines = Array.from({ length: 2500 }, (_, i) => ({
    text: i % 2 ? 'एक\n' : 'one\n',
    bold: i % 2 === 0,
  }));
  const parsed: ParsedPresentation = {
    ...{ name: 'Placeholder', ref: null, width: 1920, height: 1080, notes: '', media: [], issues: [] },
    ...{ arrangements: [], selectedArrangement: null },
    groups: [
      { name: '', color: null, slides: [slide(words('one')), slide(words(long, [{ text: long }]))] },
      {
        name: '',
        color: null,
        slides: [
          slide(words(lines.map(({ text }) => text).join(''), lines)),
          slide({ ...words('gone'), frame: { x: Number.NaN, y: 0, width: 1, height: 1 } }),
        ],
      },
    ],
  };
  const { input, issues } = toNewPresentation(
    parsed,
    'library',
    { kind: 'pp6', path: null, ref: null, importedAt: null },
    '',
  );
  const [first, second, third, fourth] = input.groups.flatMap(({ slides }) =>
    slides.map((s) => s.elements[0]),
  );
  expect(first).toMatchObject({ text: 'one' });
  expect(second?.kind === 'text' && nfc(long).startsWith(second.text) && second.text.length).toBeGreaterThan(
    19_900,
  );
  expect(second?.kind === 'text' && second.runs?.map(({ text }) => text).join('')).toBe(
    second?.kind === 'text' && second.text,
  );
  expect(third?.kind === 'text' && third.runs).toHaveLength(2000);
  expect(fourth).toBeUndefined();
  expect(issues.map(({ message }) => message)).toEqual([
    expect.stringMatching(/^Slides 2 and 3 have more words than one slide can hold.*left out/u),
    expect.stringMatching(/^Slide 4 has something Drashti could not read/u),
  ]);
});

it('words too many for their slide are not saved, wherever they are typed: the slide is named, and nothing changes', async () => {
  const made = await broughtIn('song.txt', `[Verse]\nનમૂનાની લીટી\n\n${talk(GUJARATI, 14_000)}\n`);
  const [id = ''] = made.ids;
  const before = made.shown(id);
  const refusal = { ok: false, message: expect.stringMatching(/^Slide 2 .*20,000 letters/u) as string };
  // Edit words.
  const words = `[Verse]\nનમૂનાની લીટી\n\n${talk(HINDI, 25_000)}\n`;
  expect(await handlers.get('library:save-words')?.({}, id, words)).toMatchObject(refusal);
  // Edit slides: as typed it is under the limit, as it is kept over it.
  const { doc, stamp } = await made.open(id);
  const box = slidesOf(doc)[1]?.elements[0];
  Object.assign(box ?? {}, { text: talk(HINDI, 19_800), runs: undefined });
  expect(await made.save(id, doc, stamp)).toMatchObject(refusal);
  // A kirtan's transliteration, made of all its lines.
  const KIRTAN = { category: null, kavi: null, raag: null, occasions: [], audioMediaId: null };
  expect(handlers.get('kirtans:set-details')?.({}, id, KIRTAN)).toMatchObject({ ok: true });
  expect(handlers.get('kirtans:make-transliteration')?.({}, id, 'plain', 'ask')).toMatchObject(refusal);
  expect(made.shown(id)).toEqual(before);
});

it('words for more than 2,000 slides are refused, pasted or edited, and nothing is lost', async () => {
  const verses = (n: number) => many(n, (i) => `Placeholder ${String(i)}\n\n`);
  const made = await broughtIn('song.txt', verses(2000));
  const [id = ''] = made.ids;
  const before = made.shown(id);
  expect(before).toHaveLength(2000);
  const all = () => made.presentations.list().length;
  const there = all();
  const refusal = (sentence: RegExp) => ({ ok: false, message: expect.stringMatching(sentence) as string });
  expect(handlers.get('library:new-from-words')?.({}, 'Placeholder', verses(2500))).toMatchObject(
    refusal(/make 2,500 slides, 500 more than .*nothing was saved.*two presentations/u),
  );
  expect(handlers.get('library:save-words')?.({}, id, `Placeholder new\n\n${verses(2000)}`)).toMatchObject(
    refusal(/make 2,001 slides, 1 more than/u),
  );
  expect(made.shown(id)).toEqual(before);
  expect(all()).toBe(there);
});

it('a long talk that came in without all its words before gets them when it is imported again', async () => {
  const text = talk(HINDI, 45_000);
  const made = await broughtIn('talk.txt', text);
  const [id = ''] = made.ids;
  // As alpha.30 took it in: one slide, its words cut, or none to be read.
  const rows = made.presentations.content(id);
  if (!rows) throw new Error('It is not in the library.');
  made.presentations.setContent({ ...rows, slides: rows.slides.slice(0, 1), elements: [] });
  expect(made.shown(id)).toEqual(['']);
  // By hand, never by a followed folder: that one would replace it, with what was changed in it since.
  expect(await made.again({ onConflict: 'replace', automatic: true })).toMatchObject([
    { outcome: 'skipped' },
  ]);
  expect(made.shown(id)).toEqual(['']);
  const [item] = await made.again();
  expect(item).toMatchObject({ outcome: 'kept-both' });
  expect(said(made.shown(item?.target?.kind === 'presentation' ? item.target.id : '').join(''))).toBe(
    said(text),
  );
  // It has them now: brought in once more, it is unchanged.
  expect(await made.again()).toMatchObject([{ outcome: 'skipped' }]);
});
