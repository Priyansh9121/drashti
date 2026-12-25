import { expect, test, type Locator } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';
import { inspectPdf } from './pdf-export-oracle';
import { paperPdf } from './pdf-tools-fixtures';

/*
 * A PDF as somebody meets it who has only ever printed one (alpha.31; the owner: "even a laymen should understand"):
 * the ten things a volunteer does with it, with the one row in sight and no More tools. Every press is counted.
 */
const pagesOf = (name: string, count: number) =>
  paperPdf(
    Array.from({ length: count }, (_, i) => [
      `${name} page ${String(i + 1)}`,
      'Placeholder words of this page',
      'A second line of them',
    ]),
  );
const SHOTS = process.env['A31_PDF_OUT'];

async function open(count: number) {
  const folder = mkdtempSync(join(tmpdir(), 'drashti-pdf-volunteer-'));
  const file = join(folder, 'Placeholder programme.pdf');
  const bytes = pagesOf('Programme', count);
  writeFileSync(file, bytes);
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  let presses = 0;
  /** One press of the mouse, counted. */
  const press = async (what: Locator) => {
    presses += 1;
    await what.click();
  };
  const counted = () => {
    const was = presses;
    presses = 0;
    return was;
  };
  const chooses = (path: string) =>
    app.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] });
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: chosen });
    }, path);
  await chooses(file);
  await press(win.getByTestId('library-button'));
  await press(win.getByRole('button', { name: 'Import…', exact: true }));
  await press(win.getByRole('menuitem', { name: 'Files…' }));
  const row = win.getByTestId('presentation-row').filter({ hasText: 'Placeholder programme' });
  await expect(row).toBeVisible({ timeout: 60_000 });
  await press(row);
  await press(win.getByTestId('edit-slides'));
  const { ed, editor } = await slideEditorWindow(app, { simple: true });
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  const button = (name: string | RegExp) => ed.getByRole('button', { name, exact: typeof name === 'string' });
  const shot = async (name: string) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await settled(ed);
    await ed.screenshot({ path: join(SHOTS, `${name}.png`) });
  };
  return { app, win, ed, editor, folder, file, bytes, press, counted, chooses, button, shot };
}

test('a volunteer finds, takes out, turns, cuts, marks and joins a PDF’s pages, each in a few presses', async () => {
  test.setTimeout(240_000);
  const s = await open(12);
  const { app, ed, editor, press, counted, button, shot } = s;
  const took: Record<string, number> = { 'put in and open': counted() };
  const page = editor.getByTestId('editor-slide');
  const thumbs = editor.getByTestId('editor-slide-thumb');
  const dialog = (id: string) => ed.getByTestId(id);
  const said = editor.getByTestId('editor-said');
  // In the window of the pages, not the strip behind it.
  const tile = (n: number) =>
    ed.getByRole('dialog').getByRole('button', { name: `Page ${String(n)}`, exact: true });
  /** From and to, as shares of the page. */
  const drag = async (from: [number, number], to: [number, number]) => {
    const box = await page.boundingBox();
    if (!box) throw new Error('No page');
    await ed.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
    await ed.mouse.down();
    await ed.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
    await ed.mouse.up();
  };
  const things = () => page.locator('[data-element]').count();
  await expect(page).toContainText('Programme page 1');
  await shot('01-opens');

  await test.step('page 7', async () => {
    await press(button('All pages…'));
    await expect(dialog('pdf-all')).toBeVisible();
    await shot('02-all-pages');
    await expectNoSeriousA11yIssues(ed, 'All pages');
    await press(tile(7));
    await expect(dialog('pdf-all')).toHaveCount(0);
    await expect(page).toContainText('Programme page 7');
    took['find page 7'] = counted();
  });

  await test.step('two pages out, said, and back', async () => {
    await press(button('All pages…'));
    await press(ed.getByRole('button', { name: 'Tick page 2', exact: true }));
    // One ticked: now a press on a page ticks it.
    await press(tile(3));
    await shot('03-two-ticked');
    await press(button('Delete 2 pages'));
    await expect(thumbs).toHaveCount(10);
    await expect(dialog('pdf-all').getByRole('status')).toContainText('2 pages deleted');
    await press(button('Done'));
    took['two pages out'] = counted();
    await button('Undo').click();
    await expect(thumbs).toHaveCount(12);
  });

  await test.step('one after another by the Delete key, and both back', async () => {
    await button('All pages…').click();
    const all = dialog('pdf-all');
    await tile(5).focus();
    await ed.keyboard.press('Delete');
    await expect(all.getByRole('status')).toContainText('Page 5 deleted');
    await expect(thumbs).toHaveCount(11);
    // The keyboard is on the page shown then, the one that was the sixth.
    await expect(all.getByRole('button', { name: 'Page 5, the page shown', exact: true })).toBeFocused();
    await ed.keyboard.press('Delete');
    await expect(thumbs).toHaveCount(10);
    await all.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(thumbs).toHaveCount(11);
    await button('Done').click();
    await button('Undo').click();
    await expect(thumbs).toHaveCount(12);
  });

  await test.step('turned', async () => {
    counted();
    await press(button('Turn page'));
    await expect(said).toHaveText(/^Page \d+ turned\.$/u);
    const box = await page.boundingBox();
    expect(box?.width).toBeGreaterThan(box?.height ?? 0);
    took['turn a page'] = counted();
    await button('Undo').click();
  });

  await test.step('the white edge off, and all of it back', async () => {
    counted();
    await press(button('Cut edges…'));
    await expect(dialog('pdf-crop-dialog')).toBeVisible();
    await press(button('Cut the empty edge off'));
    await shot('04-cut-edges');
    await expectNoSeriousA11yIssues(ed, 'Cut the edges');
    await press(button('Cut this page'));
    await expect(dialog('pdf-crop-dialog')).toHaveCount(0);
    await expect(editor.locator('[data-page-crop]').first()).toBeAttached();
    await expect(said).toHaveText('The edges of 1 page cut.');
    took['cut the white edge'] = counted();
  });

  await test.step('a ring round a word, another, and stop', async () => {
    counted();
    const before = await things();
    await press(button('Circle'));
    await expect(editor.getByTestId('pdf-tool-line')).toHaveText(
      'Drag across the words to put a ring round them.',
    );
    await drag([0.2, 0.2], [0.5, 0.3]);
    await expect.poll(things).toBe(before + 1);
    // It stays on for the next.
    await drag([0.2, 0.5], [0.5, 0.6]);
    await expect.poll(things).toBe(before + 2);
    await shot('05-circle');
    await press(editor.getByTestId('pdf-tool-stop'));
    await expect(editor.getByTestId('pdf-tool-line')).toHaveCount(0);
    await expect(button('Highlight')).toBeVisible();
    took['circle two words'] = counted();
    await button('Undo').click();
    await expect.poll(things).toBe(before + 1);
  });

  await test.step('words written on it, seen on the white paper', async () => {
    counted();
    await press(button('Write'));
    const box = await page.boundingBox();
    if (!box) throw new Error('No page');
    await ed.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.8);
    await ed.keyboard.type('Placeholder note');
    const note = page.locator('[data-element]').filter({ hasText: 'Placeholder note' });
    await expect(note).toHaveCount(1);
    await ed.keyboard.press('Escape');
    await expect(note.locator('span').first()).toHaveCSS('color', 'rgb(17, 17, 17)');
    await ed.keyboard.press('Escape');
    await shot('06-write');
    took['write'] = counted() + 1;
  });

  await test.step('a page of another PDF between', async () => {
    counted();
    const second = join(s.folder, 'Placeholder second.pdf');
    writeFileSync(second, pagesOf('Second', 3));
    await s.chooses(second);
    await press(button('Add pages…'));
    await shot('07-add-pages');
    await press(button('Choose a PDF file…'));
    await press(tile(2));
    await shot('08-add-pages-ticked');
    await expectNoSeriousA11yIssues(ed, 'Add pages');
    await press(button('Put 1 page in'));
    await expect(thumbs).toHaveCount(13);
    await expect(page).toContainText('Second page 2');
    await expect(said).toHaveText('1 page put in.');
    took['another PDF’s page'] = counted();
  });

  await test.step('saved as a PDF', async () => {
    const out = join(s.folder, 'Placeholder new.pdf');
    await s.chooses(out);
    await press(button('Save as PDF…'));
    await expect.poll(() => existsSync(out), { timeout: 60_000 }).toBe(true);
    await expect(editor.getByTestId('editor-note')).toContainText('Saved as “Placeholder new.pdf”');
    const pages = await inspectPdf(out);
    expect(pages).toHaveLength(13);
    expect(pages.filter((one) => one.words.includes('Second page 2'))).toHaveLength(1);
    expect(readFileSync(s.file).equals(s.bytes), 'the first PDF is as it was').toBe(true);
    took['save as PDF'] = counted();
  });

  await press(editor.getByTestId('save-slides'));
  await slideEditorClosed(app);
  console.log(`presses: ${JSON.stringify(took)}`);
  const most: Record<string, number> = {
    'put in and open': 5,
    'find page 7': 2,
    'two pages out': 5,
    'turn a page': 1,
    'cut the white edge': 3,
    'circle two words': 2,
    write: 2,
    'another PDF’s page': 4,
    'save as PDF': 1,
  };
  for (const [what, presses] of Object.entries(took))
    expect(presses, what).toBeLessThanOrEqual(most[what] ?? 0);
  await app.close();
});

test('a word circled while its page is in the hall is there once it is saved, and not before', async () => {
  test.setTimeout(150_000);
  const s = await open(5);
  const { app, win, ed, editor, button, press } = s;
  await setUpScreen(win, 'Placeholder hall', 0);
  const out = await outputPage(app);
  await outputReady(out);
  const page = editor.getByTestId('editor-slide');
  await expect(page).toContainText('Programme page 1');
  await win.evaluate(async () => {
    const { drashti } = globalThis as PageGlobals;
    const pdf = (await drashti.library.listPresentations()).find((p) => p.name === 'Placeholder programme');
    if (!pdf) throw new Error('No PDF');
    await drashti.engine.dispatch({ type: 'goLive', presentationId: pdf.id, slideIndex: 0 });
  });
  const hall = out.locator('[data-slide]').last();
  await expect(hall).toBeVisible();
  const inHall = () => hall.locator('[data-shape="path"]').count();
  const before = await inHall();
  await press(button('Circle'));
  const box = await page.boundingBox();
  if (!box) throw new Error('No page');
  await ed.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await ed.mouse.down();
  await ed.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.3, { steps: 8 });
  await ed.mouse.up();
  await expect(ed.getByTestId('editor-saved')).toHaveText('Not saved yet');
  expect(await inHall(), 'nothing goes to the hall by itself').toBe(before);
  await expect(ed.getByTestId('editor-live')).toHaveText(
    'This page is on the screens: saving changes it there.',
  );
  await press(ed.getByTestId('save-stay'));
  await expect.poll(inHall).toBe(before + 1);
  await expect(ed.getByTestId('editor-saved')).toHaveText('Saved');
  await app.close();
});

test('a PDF’s row and its windows fit from 1024 to 1920 wide, and the pages are walked and ticked by keys', async () => {
  test.setTimeout(180_000);
  const s = await open(5);
  const { app, ed, editor, button, shot } = s;
  /** What is cut off, too small to press, or makes the window scroll sideways. */
  const cut = (inside: string) =>
    ed.evaluate((selector) => {
      const part = document.querySelector(selector);
      if (!part) return ['missing'];
      const own = part.getBoundingClientRect();
      const wide = document.documentElement.scrollWidth > window.innerWidth ? ['sideways'] : [];
      return [
        ...wide,
        ...[...part.querySelectorAll('button, select, input:not([type="radio"])')]
          .filter((el) => el.getClientRects().length > 0)
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.right > own.right + 0.5 ||
              r.left < own.left - 0.5 ||
              Math.min(r.width, r.height) < 28 ||
              (el instanceof HTMLButtonElement && el.scrollWidth > el.clientWidth + 1)
            );
          })
          .map((el) => el.getAttribute('data-testid') ?? (el.textContent || el.tagName)),
      ];
    }, inside);
  for (const [width, height] of [
    [1024, 645],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ] as const) {
    await sizeSlideEditor(app, ed, { width, height });
    const what = `${String(width)} × ${String(height)}`;
    expect.soft(await cut('[data-testid="editor-quick"]'), `the row, ${what}`).toEqual([]);
    const row = await editor.getByTestId('editor-quick').boundingBox();
    expect.soft(row?.height, `one row, ${what}`).toBeLessThan(80);
    await shot(`row-${String(width)}`);
    for (const [name, id] of [
      ['All pages…', 'pdf-all'],
      ['Cut edges…', 'pdf-crop-dialog'],
      ['Add pages…', 'pdf-insert-dialog'],
      ['Make a slide…', 'make-slide'],
    ] as const) {
      await button(name).click();
      await expect(ed.getByTestId(id)).toBeVisible();
      await settled(ed);
      expect.soft(await cut(`[data-testid="${id}"]`), `${name}, ${what}`).toEqual([]);
      await shot(`${id}-${String(width)}`);
      await ed.keyboard.press('Escape');
      await expect(ed.getByTestId(id)).toHaveCount(0);
    }
  }
  await button('All pages…').click();
  const all = ed.getByTestId('pdf-all');
  const tile = (n: number) => all.getByRole('button', { name: new RegExp(`^Page ${String(n)}(,|$)`, 'u') });
  await tile(1).focus();
  await ed.keyboard.press('ArrowRight');
  await expect(tile(2)).toBeFocused();
  await ed.keyboard.press(' ');
  await ed.keyboard.press('End');
  await ed.keyboard.press('Shift+ ');
  await expect(all.getByRole('button', { name: 'Turn 4 pages', exact: true })).toBeEnabled();
  await ed.keyboard.press('Home');
  await expect(tile(1)).toBeFocused();
  await ed.keyboard.press('Escape');
  await expect(all).toHaveCount(0);
  await app.close();
});

test('the Save keys leave an open window of the pages, and what is chosen in it, alone', async () => {
  const { app, ed, press, button } = await open(3);
  await press(button('Turn page'));
  for (const [opens, window] of [
    ['Cut edges…', 'pdf-crop-dialog'],
    ['All pages…', 'pdf-all'],
  ] as const) {
    await press(button(opens));
    const shown = ed.getByTestId(window);
    await expect(shown).toBeVisible();
    await ed.keyboard.press('ControlOrMeta+s');
    await settled(ed);
    await expect(shown).toBeVisible();
    await ed.keyboard.press('Escape');
    await expect(shown).toHaveCount(0);
  }
  await expect(ed.getByTestId('editor-saved')).toHaveText('Not saved yet');
  await app.close();
});
