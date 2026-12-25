import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { thickenedWordsPdf } from '../../../src/main/documents/testing/pdf-native-effects';
import { makeTestPdf } from '../../../src/main/import/testing/make-pdf';
import { DRAFT_WARNING, openEditor, openSource, sourceWord } from '../decks/deck-edit-fixtures';
import { editorGroup, importAndGetIds, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import {
  openGeneratedPdf,
  paperPdf,
  PDF_LABELS,
  PDF_PAGES,
  savePdfCopy,
  usePdfTools,
} from '../pdf/pdf-tools-fixtures';
import { shot, takesPictures } from '../helpers/shows/pictures';

/*
 * The guides' pictures of an imported PDF or PowerPoint in the slide editor (alpha.31): until then no test made them,
 * so they stayed as alpha.15 looked. Placeholder pages only. Taken on request, with screenshots.spec.ts's; the
 * switches are in pictures.ts.
 */

takesPictures();

/** Three pages with words to read, the middle one upright. */
const pages = () =>
  makeTestPdf([
    { width: 960, height: 540, color: [30, 58, 138], text: 'Placeholder page one' },
    { width: 540, height: 720, color: [127, 29, 29], text: 'Placeholder page two' },
    { width: 960, height: 540, color: [20, 83, 45], text: 'Placeholder page three' },
  ]);

test('an imported PDF in the slide editor: its words, its copy, marks, another PDF’s pages and pages of two sizes', async () => {
  test.setTimeout(150_000);
  const s = await openGeneratedPdf(PDF_PAGES, pages);
  try {
    const slide = s.editor.getByTestId('editor-slide');
    const throughPage = async (points: [number, number][]) => {
      const box = await slide.boundingBox();
      if (!box) throw new Error('The PDF page is not on the canvas.');
      for (const [i, [x, y]] of points.entries()) {
        await s.ed.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 8 });
        if (i === 0) await s.ed.mouse.down();
      }
      await s.ed.mouse.up();
    };

    await editorGroup(s.ed, 'Words');
    await sourceWord(s.editor, 'Placeholder page one').click();
    await expect(s.editor.getByTestId('inspector-text')).toBeVisible();
    await shot(s.ed, 'pdf-edit-source');
    await s.ed.keyboard.press('Escape');

    await usePdfTools(s.ed);
    await savePdfCopy(s.app, s.ed, join(s.folder, 'Placeholder separate copy.pdf'));
    await expect(s.editor.getByTestId('editor-note')).toContainText(
      'Saved as “Placeholder separate copy.pdf”',
    );
    await shot(s.ed, 'pdf-save-copy');

    // Another PDF of the library, offered for its pages.
    const other = join(s.folder, 'Placeholder second PDF.pdf');
    writeFileSync(
      other,
      makeTestPdf([
        { width: 960, height: 540, color: [88, 28, 135], text: 'Placeholder added page' },
        { width: 960, height: 540, color: [15, 118, 110], text: 'Placeholder added page two' },
      ]),
    );
    await importAndGetIds(s.win, [other]);
    await s.ed.getByRole('button', { name: PDF_LABELS.insertPages, exact: true }).click();
    const insert = s.ed.getByTestId('pdf-insert-dialog');
    await insert.getByTestId('pdf-insert-source').filter({ hasText: 'Placeholder second PDF' }).click();
    await insert.getByRole('button', { name: 'Tick all 2', exact: true }).click();
    await shot(s.ed, 'pdf-insert');
    await insert.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(insert).toHaveCount(0);

    await s.ed.getByRole('button', { name: PDF_LABELS.highlight, exact: true }).click();
    await throughPage([
      [0.04, 0.43],
      [0.48, 0.53],
    ]);
    await s.ed.getByRole('button', { name: PDF_LABELS.draw, exact: true }).click();
    await throughPage([
      [0.1, 0.66],
      [0.3, 0.8],
      [0.6, 0.64],
    ]);
    await shot(s.ed, 'pdf-marks-pages');

    // One master for pages of two sizes, the upright page chosen.
    await editorGroup(s.ed, 'Design');
    await s.editor.getByTestId('design-master').click();
    await expect(s.editor.getByTestId('editor-master-banner')).toBeVisible();
    await editorGroup(s.ed, 'Insert');
    await s.editor.getByTestId('add-shape').click();
    await s.ed.getByRole('menuitem', { name: 'Arrow', exact: true }).click();
    // In a corner, clear of each page's own words.
    await s.editor.getByTestId('field-x').fill('24');
    await s.editor.getByTestId('field-y').fill('24');
    await s.editor.getByTestId('field-y').press('Enter');
    await s.editor.getByTestId('master-done').click();
    await editorGroup(s.ed, 'Design');
    await s.editor.getByTestId('editor-slide-thumb').nth(1).click();
    await expect(slide).toContainText('Placeholder page two');
    await shot(s.ed, 'pdf-mixed-paper');
  } finally {
    await s.app.close();
  }
});

test('an older import: its saved picture matched to a page of a PDF reading copy', async () => {
  test.setTimeout(120_000);
  const s = await openGeneratedPdf(PDF_PAGES, pages);
  await s.app.close();
  // This test's own library, its app stopped, made as an import from before alpha.15 (as pdf-legacy-link.spec.ts does).
  const db = new Database(join(s.userData, 'drashti.sqlite'));
  try {
    db.prepare(
      'UPDATE slides SET document_page = NULL WHERE group_id IN (SELECT id FROM slide_groups WHERE presentation_id = ?)',
    ).run(s.id);
    db.prepare(
      'UPDATE presentations SET source_path = ?, source_hash = NULL, content_rev = content_rev + 1 WHERE id = ?',
    ).run(join(s.folder, 'Placeholder older deck.key'), s.id);
  } finally {
    db.close();
  }
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' }, s.userData);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { ed, editor } = await openEditor(app, win, 'Placeholder PDF tools');
    const copy = join(s.folder, 'Placeholder reading copy.pdf');
    writeFileSync(copy, pages());
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] });
    }, copy);
    await editor.getByRole('button', { name: 'About this file', exact: true }).click();
    await editor.getByRole('button', { name: 'Link the page it came from…', exact: true }).click();
    const linking = ed.getByRole('dialog', { name: 'Link a PDF reading copy', exact: true });
    await linking.getByRole('button', { name: 'Choose a PDF reading copy…', exact: true }).click();
    await linking.getByRole('radio', { name: 'Page 1', exact: true }).check();
    await shot(ed, 'pdf-legacy-link');
  } finally {
    await app.close();
  }
});

test('an animated slide asks before it is made editable', async () => {
  const s = await openSource(true);
  try {
    await s.editor.getByTestId('editor-slide-thumb').nth(1).click();
    await sourceWord(s.editor, 'Placeholder cobalt original').dblclick();
    await expect(s.ed.getByRole('dialog', { name: DRAFT_WARNING.title })).toBeVisible();
    await shot(s.ed, 'pdf-animated-approval');
  } finally {
    await s.app.close();
  }
});

/** A printed programme, as somebody might send one: `count` pages of words. */
const programme = (count: number) =>
  paperPdf(
    Array.from({ length: count }, (_, i) => [
      i === 0 ? 'Placeholder programme' : `Placeholder page ${String(i + 1)}`,
      '5:30 pm   Placeholder welcome',
      '6:00 pm   Placeholder gathering',
      '7:15 pm   Placeholder dinner',
      'Everybody is welcome.',
    ]),
    [560, 340],
  );

test('a PDF’s printed words changed where they stand, and its pages ticked in All pages (alpha.31)', async () => {
  test.setTimeout(120_000);
  const s = await openGeneratedPdf([], () => programme(6));
  try {
    const line = (words: string) =>
      s.editor.getByTestId('editor-slide').locator('[data-element]').filter({ hasText: words });
    await line('Placeholder gathering').dblclick();
    const typing = s.editor.getByTestId('text-editing');
    await expect(typing).toBeFocused();
    await typing.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await s.ed.keyboard.insertText('6:15 pm   સભા (Sabha)');
    await typing.press('Escape');
    // Nothing chosen: the new words whole, with no handles over them.
    await s.ed.keyboard.press('Escape');
    await expect(s.editor.getByTestId('editor-said')).toContainText('in Drashti’s own letters');
    await shot(s.ed, 'pdf-line-changed');

    await usePdfTools(s.ed);
    await s.ed.getByRole('button', { name: 'All pages…', exact: true }).click();
    const all = s.ed.getByTestId('pdf-all');
    await all.getByRole('button', { name: 'Tick page 2', exact: true }).click();
    // One ticked: now a press on a page ticks it.
    await all.getByRole('button', { name: 'Page 3', exact: true }).click();
    await expect(all.getByRole('button', { name: 'Delete 2 pages', exact: true })).toBeVisible();
    await shot(s.ed, 'pdf-all-pages');
  } finally {
    await s.app.close();
  }
});

test('a PDF’s words that can only be written anew (alpha.31)', async () => {
  // Its one thickened word, with ordinary lines round it.
  const lines =
    '0 0 0 RG BT /F1 16 Tf 20 128 Td (Placeholder programme) Tj 0 -72 Td (5:30 pm) Tj 0 -24 Td (Main hall) Tj ET 1 0 0';
  const s = await openGeneratedPdf([], () => thickenedWordsPdf(lines));
  try {
    const page = await s.editor.getByTestId('editor-slide').boundingBox();
    if (!page) throw new Error('The PDF page is not on the canvas.');
    // The page's one printed line: 20 to 85 of 240 across, 48 to 63 of 160 down (pdf-words.spec.ts).
    await s.ed.mouse.click(page.x + (page.width * 52) / 240, page.y + (page.height * 55) / 160);
    await expect(s.editor.getByTestId('write-anew')).toBeVisible();
    await shot(s.ed, 'pdf-write-anew');
  } finally {
    await s.app.close();
  }
});
