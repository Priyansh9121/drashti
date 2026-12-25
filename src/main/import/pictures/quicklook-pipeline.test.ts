import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import type * as Converters from '../decks/deck-converters';
import type * as Bake from '../deck/keynote/bake';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { compoundFile } from '../testing/compound-file';
import { editablePicture } from '../testing/editable-pptx-fixture';
import { makeTestPptx } from '../testing/make-pptx';
import { addTestPptxShadow } from '../testing/pptx-shadow';
import { makeZip } from '../testing/zip-writer';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): on a Mac a .ppt or a
 * .key comes in as pictures by macOS's Quick Look, with PowerPoint and Keynote both installed and never opened, for its
 * movie or for its pictures. Every runner plays a Mac here: the choice is made from the platform the pipeline is given.
 */

const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
const bake = vi.hoisted(() => vi.fn<typeof Bake.bakeDeck>());
vi.mock('../decks/deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: true, powerpoint: true }),
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _p: NodeJS.Platform,
      has: Converters.Converters,
    ) => actual.convertersFor(source, 'darwin', has),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'darwin'),
    convertToPdf: convert,
  };
});
vi.mock('../deck/keynote/bake', async (original) => ({ ...(await original<typeof Bake>()), bakeDeck: bake }));

const roots: string[] = [];
afterEach(() => {
  convert.mockReset();
  bake.mockReset();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Quick Look's stand-in: two slides' pictures. */
const quickLook = vi.fn((_file: string, outDir: string): Promise<PicturesResult> => {
  mkdirSync(outDir, { recursive: true });
  const pages = [0, 1].map((index) => {
    const file = join(outDir, `slide-${String(index + 1)}.png`);
    writeFileSync(file, editablePicture());
    return { index, file, notes: '' };
  });
  return Promise.resolve({ ok: true, width: 1920, height: 1080, pages, total: 2, failed: [] });
});

async function importDeck(name: string, data: Buffer | ((file: string) => Promise<void>)) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-quicklook-import-'));
  roots.push(root);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, name);
    if (Buffer.isBuffer(data)) writeFileSync(deck, data);
    else await data(deck);
    convert.mockRejectedValue(new Error('PowerPoint or Keynote was asked to save a PDF'));
    bake.mockRejectedValue(new Error('PowerPoint or Keynote was asked to make a movie'));
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: join(root, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [deck],
      options: {},
      progressEveryMs: 0,
      converters: true,
      baker: true,
      ffmpeg: join(root, 'placeholder-ffmpeg'),
      drawPdf: () => Promise.resolve({ ok: false, message: 'Placeholder: no PDF drawn here' }),
      quickLookPictures: quickLook,
    });
    return new ImportRepo(db).report(run.id)?.items[0];
  } finally {
    db.close();
  }
}

describe('a .ppt or .key on a Mac comes in by Quick Look, with no other app opened', () => {
  it('brings a .ppt in as Quick Look’s pictures: no movie, no PDF from PowerPoint or Keynote', async () => {
    quickLook.mockClear();
    const item = await importDeck('Placeholder deck.ppt', compoundFile('PowerPoint Document'));
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(quickLook).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', format: 'pictures', counts: { slides: 2 } });
  });

  it('brings a .key in as Quick Look’s pictures: Keynote never opened', async () => {
    quickLook.mockClear();
    const item = await importDeck(
      'Placeholder Keynote.key',
      makeZip([{ name: 'Index/Document.iwa', data: Buffer.alloc(16) }]),
    );
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(quickLook).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', format: 'pictures', counts: { slides: 2 } });
  });

  // The lead (10 Dec ~21:30): what own reading cannot draw is never a reason to open an app, nor to fail the deck.
  // alpha.28 (#9): only the slide own reading cannot draw comes in as Quick Look's picture, the others as its own.
  it('brings a .pptx own reading cannot wholly draw in slide by slide, naming the slide that is a picture', async () => {
    quickLook.mockClear();
    const item = await importDeck('Placeholder shadowed deck.pptx', async (file) => {
      writeFileSync(
        file,
        makeTestPptx([
          { color: '203040', text: 'Placeholder shadowed words' },
          { color: '203040', text: 'Placeholder plain words' },
        ]),
      );
      await addTestPptxShadow(file);
    });
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(quickLook).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', format: 'pictures', counts: { slides: 2 } });
    const gap = item?.issues.find((issue) => issue.code === 'deck-own-reading-gap');
    expect(gap?.message).toBe(
      'Drashti’s own reading could not draw slide 1 of this deck, so it came in as its picture, without its animations. Check that picture looks right.',
    );
  });

  it('brings a .pptx own reading draws no slide of whole in as Quick Look’s pictures, naming the slides', async () => {
    quickLook.mockClear();
    const item = await importDeck('Placeholder shadowed deck.pptx', async (file) => {
      writeFileSync(
        file,
        makeTestPptx([
          { color: '203040', text: 'Placeholder shadowed words' },
          { color: '203040', text: 'Placeholder shadowed words too' },
        ]),
      );
      await addTestPptxShadow(file, 1);
      await addTestPptxShadow(file, 2);
    });
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(quickLook).toHaveBeenCalledTimes(1);
    expect(item).toMatchObject({ outcome: 'imported', format: 'pictures', counts: { slides: 2 } });
    const gap = item?.issues.find((issue) => issue.code === 'deck-own-reading-gap');
    expect(gap?.message).toBe(
      'Drashti’s own reading could not draw slides 1 and 2 of this deck, so it came in as its slides’ pictures, without its animations. Check its pictures look right.',
    );
  });
});
