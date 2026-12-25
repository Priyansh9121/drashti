import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import type * as Converters from './deck-converters';
import type * as Bake from '../deck/keynote/bake';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { makeTestPptx, type TestPptxSlide } from '../testing/make-pptx';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): on a Mac a .pptx comes
 * in by Drashti's own reading, with PowerPoint and Keynote both installed and never opened, for its animations or
 * for its pictures. Every runner plays a Mac here: the choice is made from the platform the pipeline is given.
 */

const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
const bake = vi.hoisted(() => vi.fn<typeof Bake.bakeDeck>());
vi.mock('./deck-converters', async (original) => {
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

const noDrawing = vi.fn((): Promise<PicturesResult> =>
  Promise.resolve({ ok: false, message: 'Placeholder: nothing drawn here' }),
);

async function importDeck(slides: TestPptxSlide[]) {
  const root = mkdtempSync(join(tmpdir(), 'drashti-own-reading-'));
  roots.push(root);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, 'Placeholder deck.pptx');
    writeFileSync(deck, makeTestPptx(slides));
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
      drawPdf: noDrawing,
    });
    return new ImportRepo(db).report(run.id)?.items[0];
  } finally {
    db.close();
  }
}

describe('a .pptx on a Mac comes in by Drashti’s own reading, with no other app opened', () => {
  it('plays a deck whose motion it only approximates itself: no movie, no PDF', async () => {
    const item = await importDeck([
      { color: '203040', text: 'Placeholder word-by-word words', animated: true, wordByWord: true },
      { color: '402030', text: 'Placeholder still words' },
    ]);
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(item).toMatchObject({ outcome: 'imported' });
  });

  it('draws a still deck itself: no PDF from PowerPoint or Keynote', async () => {
    const item = await importDeck([
      { color: '203040', text: 'Placeholder first words' },
      { color: '402030', text: 'Placeholder second words' },
    ]);
    expect(bake).not.toHaveBeenCalled();
    expect(convert).not.toHaveBeenCalled();
    expect(item).toMatchObject({ outcome: 'imported' });
  });
});
