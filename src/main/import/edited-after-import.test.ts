import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EditDoc, EditSlidesResult, SaveSlidesResult } from '../../shared/slide-edit';
import { slidesOf } from '../../shared/slide-edit';
import { DEFAULT_THEME } from '../../shared/themes';
import { type Db, openDatabase } from '../db/database';
import { ImportRepo } from '../db/imports';
import { PresentationRepo } from '../db/presentations';
import { SettingsRepo } from '../db/settings';
import { sourceWrite } from '../documents/source-write';
import { Revisions } from '../library/revisions';
import { registerSlidesIpc } from '../library/slides-ipc';
import { themeLook } from '../library/themes';
import type * as Converters from './deck-converters';
import { MediaStore } from './media-store';
import { runImport } from './pipeline';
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
  const run = await runImport({
    db,
    media: new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 }),
    runId: randomUUID(),
    paths,
    options: {},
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
  const ids = (new ImportRepo(db).report(run.id)?.items ?? []).flatMap(({ target }) =>
    target?.kind === 'presentation' ? [target.id] : [],
  );
  expect(ids.length, 'presentations made').toBeGreaterThan(0);
  registerSlidesIpc({
    db,
    presentations,
    revisions: new Revisions(),
    settings: new SettingsRepo(db),
    fromOperator: () => true,
    mayPrepareSource: () => true,
    sourceReader: nativeSourceReader,
    sourceWrite: sourceWrite(db),
    lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
    changed: () => undefined,
  });
  return {
    ids: [...new Set(ids)],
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
