import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../shared/pictures';
import { openDatabase } from '../db/database';
import { ImportRepo } from '../db/imports';
import type * as Converters from './deck-converters';
import type * as Bake from './deck/bake';
import { MediaStore } from './media-store';
import { runImport } from './pipeline';
import { makeTestPptx, type TestPptxSlide } from './testing/make-pptx';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): once macOS has kept
 * Drashti out of PowerPoint's folder, Keynote is not tried next, for the deck's movie or for its pictures. A deck
 * Drashti reads itself is still drawn and played by its own reading; one it cannot read (a .ppt, until alpha.28's Quick
 * Look piece) is not imported, with the plain line. The deck here is a .pptx with Drashti's own-reading-only rule off,
 * standing in for any deck PowerPoint is asked for on a Mac.
 */

const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
const bake = vi.hoisted(() => vi.fn<typeof Bake.bakeDeck>());
vi.mock('./deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: true, powerpoint: true }),
    // The apps a Mac asked before alpha.28 (PowerPoint for its own files, then Keynote), for that route's code still in
    // the tree: a Mac no longer asks either (mac-never-opens-apps.test.ts).
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _p: NodeJS.Platform,
      has: Converters.Converters,
    ) =>
      source === 'pdf'
        ? []
        : [
            ...(source !== 'key' && has.powerpoint ? (['powerpoint'] as const) : []),
            ...(has.keynote ? (['keynote'] as const) : []),
          ],
    ownReadingOnly: () => false,
    convertToPdf: convert,
  };
});
vi.mock('./deck/bake', async (original) => ({ ...(await original<typeof Bake>()), bakeDeck: bake }));

const roots: string[] = [];
afterEach(() => {
  convert.mockReset();
  bake.mockReset();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const noDrawing = vi.fn((): Promise<PicturesResult> =>
  Promise.resolve({ ok: false, message: 'Placeholder: nothing drawn here' }),
);

async function importDeck(slides: TestPptxSlide[]) {
  const { OFFICE_CLOSED_MESSAGE } = await vi.importActual<typeof Converters>('./deck-converters');
  const root = mkdtempSync(join(tmpdir(), 'drashti-office-closed-'));
  roots.push(root);
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, 'Placeholder deck.pptx');
    writeFileSync(deck, makeTestPptx(slides));
    convert.mockImplementation((app) =>
      app === 'powerpoint'
        ? Promise.resolve({
            ok: false,
            reason: 'macOS keeps Drashti out of its folder',
            message: OFFICE_CLOSED_MESSAGE,
            officeClosed: true,
          })
        : Promise.reject(new Error('Keynote was asked to save a PDF')),
    );
    bake.mockImplementation((baker) =>
      baker === 'powerpoint'
        ? Promise.resolve({
            ok: false,
            why: {
              kind: 'app',
              reason: 'macOS keeps Drashti out of its folder',
              message: OFFICE_CLOSED_MESSAGE,
              officeClosed: true,
            },
            pdf: null,
            deck: null,
            deckFile: null,
            baker,
          })
        : Promise.reject(new Error('Keynote was asked to make a movie')),
    );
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
    return { item: new ImportRepo(db).report(run.id)?.items[0], message: OFFICE_CLOSED_MESSAGE };
  } finally {
    db.close();
  }
}

describe('after macOS keeps Drashti out of PowerPoint’s folder, Keynote is not tried', () => {
  // Built word by word, so its movie is asked for (an effect Drashti plays exactly itself needs none).
  it('for the movie of a deck that moves: Drashti’s own reading plays it, with the plain line', async () => {
    const { item } = await importDeck([
      { color: '203040', text: 'Placeholder moving words', animated: true, wordByWord: true },
      { color: '402030', text: 'Placeholder still words' },
    ]);
    expect(bake.mock.calls.map(([baker]) => baker)).toEqual(['powerpoint']);
    expect(convert.mock.calls.map(([app]) => app)).not.toContain('keynote');
    expect(item).toMatchObject({ outcome: 'imported' });
    // The deck came in all the same: the report says why in the reason's few words.
    expect(JSON.stringify(item)).toContain(
      'PowerPoint could not make the deck’s movie (macOS keeps Drashti out of its folder)',
    );
  });

  it('for the pictures of a deck PowerPoint is asked for: not imported, with the plain line', async () => {
    const { item, message } = await importDeck([
      { color: '203040', text: 'Placeholder first words' },
      { color: '402030', text: 'Placeholder second words' },
    ]);
    expect(convert.mock.calls.map(([app]) => app)).toEqual(['powerpoint']);
    expect(bake.mock.calls.map(([baker]) => baker)).not.toContain('keynote');
    expect(JSON.stringify(item)).toContain(message.slice(0, 60));
  });
});
