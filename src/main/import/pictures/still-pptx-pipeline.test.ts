import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { PicturesResult } from '../../../shared/slides/pictures';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import type * as Converters from '../decks/deck-converters';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { editablePicture } from '../testing/editable-pptx-fixture';
import { makeTestPdf } from '../testing/make-pdf';
import { makeTestPptx } from '../testing/make-pptx';

const convert = vi.hoisted(() => vi.fn<typeof Converters.convertToPdf>());
vi.mock('../decks/deck-converters', async (original) => {
  const actual = await original<typeof Converters>();
  return {
    ...actual,
    findConverters: () => Promise.resolve({ keynote: false, powerpoint: true }),
    // Every runner plays Windows, with PowerPoint there (alpha.28: it is asked only for the slides Drashti's own reading
    // cannot draw, with no window; deck/powerpoint/windows-stills.test.ts). On a Mac see pptx-own-reading-pipeline.test.ts.
    convertersFor: (
      source: Parameters<typeof Converters.convertersFor>[0],
      _platform: NodeJS.Platform,
      has: Converters.Converters,
    ) => actual.convertersFor(source, 'win32', has),
    ownReadingOnly: (source: Parameters<typeof Converters.ownReadingOnly>[0]) =>
      actual.ownReadingOnly(source, 'win32'),
    convertToPdf: convert,
  };
});

it('draws a still deck itself on Windows too, PowerPoint there but never asked (alpha.28)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-still-converter-'));
  const db = openDatabase(join(root, 'drashti.sqlite'));
  try {
    const deck = join(root, 'Placeholder still deck.pptx');
    writeFileSync(deck, makeTestPptx([{ color: '204060', text: 'Placeholder words' }]));
    convert.mockImplementation((_app, _deck, work) => {
      const pdf = join(work, 'Placeholder conversion.pdf');
      writeFileSync(pdf, makeTestPdf([{ width: 960, height: 540, color: [0, 0, 0] }]));
      return Promise.resolve({ ok: true, pdf, slides: null, shownOnly: false });
    });
    const draw = vi.fn((_pdf: string, outDir: string): Promise<PicturesResult> => {
      mkdirSync(outDir, { recursive: true });
      const file = join(outDir, 'placeholder-page.png');
      writeFileSync(file, editablePicture());
      return Promise.resolve({
        ok: true,
        width: 960,
        height: 540,
        pages: [{ index: 0, file, notes: '' }],
        total: 1,
        failed: [],
      });
    });
    const run = await runImport({
      db,
      media: new MediaStore(db, { dir: join(root, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId: randomUUID(),
      paths: [deck],
      options: {},
      progressEveryMs: 0,
      converters: true,
      baker: false,
      drawPdf: draw,
    });
    // The owner (10 Dec 2026): "any time ppt or pdf opens, no other apps should open". Every slide drawn by Drashti.
    expect(convert).not.toHaveBeenCalled();
    expect(draw).not.toHaveBeenCalled();
    expect(new ImportRepo(db).report(run.id)?.items[0]).toMatchObject({ outcome: 'imported' });
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
