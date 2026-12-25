import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TextElement } from '../../../src/shared/slides/model';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slideEditorWindow,
} from '../helpers/helpers';
import { inspectPdf, occurrences, type PdfRasterPage } from './pdf-export-oracle';
import { requiredAt, savePdfCopy } from './pdf-tools-fixtures';

/** Where a page has ink on its white paper. */
function ink(page: PdfRasterPage) {
  const at = { left: page.rasterWidth, top: page.rasterHeight, right: -1, bottom: -1 };
  for (let y = 0; y < page.rasterHeight; y++)
    for (let x = 0; x < page.rasterWidth; x++) {
      if ((page.pixels[(y * page.rasterWidth + x) * 4] ?? 255) > 200) continue;
      at.left = Math.min(at.left, x);
      at.top = Math.min(at.top, y);
      at.right = Math.max(at.right, x);
      at.bottom = Math.max(at.bottom, y);
    }
  return at;
}

/*
 * Save as PDF on slides of 3840 x 2160 (alpha.31): words' shadows are pictures in the PDF, and a large slide's are
 * made smaller. They must lie where the words are, as large as they are; the words stay words, once.
 */
test('a 4K slide is saved as PDF with its words’ shadow under them, and the words once', async () => {
  test.setTimeout(180_000);
  const folder = mkdtempSync(join(tmpdir(), 'drashti-pdf-shadows-'));
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(folder, 'Placeholder large.txt');
    writeFileSync(file, '[One]\nPlaceholder shade\n\n[Two]\nPlaceholder shade\n');
    const [id = ''] = await importAndGetIds(win, [file]);
    await win.evaluate(async (presentationId) => {
      const { library } = (globalThis as PageGlobals).drashti;
      const opened = await library.slidesForEdit(presentationId);
      if (!opened.ok) throw new Error(opened.message);
      const { doc, stamp } = opened;
      Object.assign(doc, { width: 3840, height: 2160 });
      // White paper. White words with a black shadow right under them, then the words in black and no shadow.
      for (const [index, slide] of doc.groups.flatMap((group) => group.slides).entries()) {
        const box = slide.elements.find((each): each is TextElement => each.kind === 'text');
        if (!box) throw new Error('The placeholder slide has no words.');
        slide.background = '#ffffff';
        box.frame = { x: 1900, y: 1100, width: 1800, height: 500 };
        box.style = {
          ...box.style,
          fontSize: 160,
          color: index ? '#000000' : '#ffffff',
          shadow: index ? false : { color: '#000000', blur: 0, x: 0, y: 24 },
        };
      }
      const saved = await library.saveSlides(presentationId, doc, stamp);
      if (!saved.ok) throw new Error(saved.message);
    }, id);
    await openLibrary(win);
    const row = win.getByTestId('presentation-list').getByTestId('presentation-row');
    await row.filter({ hasText: 'Placeholder large' }).click();
    await win.getByTestId('edit-slides').click();
    const { ed } = await slideEditorWindow(app);
    const output = join(folder, 'Placeholder large.pdf');
    await savePdfCopy(app, ed, output);
    const pages = await inspectPdf(output);
    expect(pages.map(({ width, height }) => [width, height])).toEqual([
      [3840, 2160],
      [3840, 2160],
    ]);
    for (const page of pages) expect(occurrences(page.words, 'Placeholder shade')).toBe(1);
    const shadow = ink(requiredAt(pages, 0, 'the page with the shadow'));
    const plain = ink(requiredAt(pages, 1, 'the page with black words'));
    // The black words themselves are found where they were put, so the shadow is compared with something real.
    expect(plain.left).toBeGreaterThan(1900);
    expect(plain.right - plain.left).toBeGreaterThan(900);
    for (const side of ['left', 'right'] as const)
      expect(Math.abs(shadow[side] - plain[side]), side).toBeLessThanOrEqual(6);
    expect(Math.abs(shadow.bottom - plain.bottom - 24), 'bottom').toBeLessThanOrEqual(6);
  } finally {
    await app.close();
  }
});
