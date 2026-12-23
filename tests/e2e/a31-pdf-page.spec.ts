import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  slideEditorWindow,
} from './helpers';
import { inspectPdf } from './pdf-export-oracle';
import { decodePng, type Decoded } from './png-decode';

/*
 * A page of a PDF is its own picture, on every screen and in a saved PDF, whatever is put on it (alpha.31). Up to
 * alpha.30 one drawn line, once saved, wrote the whole page anew in Drashti's own letters: lines ended elsewhere, single
 * letters fell a line down, and Gujarati lines lay over each other in the hall.
 */
const SHOTS = process.env['A31_PDF_OUT'];
const RED = [198, 48, 48] as const;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A PDF that carries its own letters, Gujarati among them, as a printing program makes it. */
const ownLetters = (app: ElectronApplication) =>
  app.evaluate(async ({ BrowserWindow }) => {
    const page = new BrowserWindow({ show: false });
    const html = `<body style="margin:60px;font-family:Didot,Georgia,serif;font-size:30px"><h1>Placeholder programme, page one</h1><p>A line of placeholder words that the PDF carries with its own letters, long enough to break once or twice across the page.</p><p style="font-family:'Gujarati MT','Gujarati Sangam MN','Nirmala UI'">નમૂના શબ્દો આ પાના પર છે, અને તે બીજી લીટી સુધી જાય છે, જેથી લીટી ક્યાં તૂટે છે તે દેખાય.</p><p style="font-family:'Snell Roundhand','Apple Chancery',cursive">A line in a hand's letters</p><div style="break-before:page"><h1>Placeholder second page</h1></div></body>`;
    await page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pdf = await page.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
    page.destroy();
    return pdf.toString('base64');
  });

const at = (picture: Decoded, x: number, y: number) => {
  const from = (y * picture.width + x) * 4;
  return [picture.rgba[from] ?? 0, picture.rgba[from + 1] ?? 0, picture.rgba[from + 2] ?? 0] as const;
};
/** Where what is drawn like this stands in a picture, or a part of it. */
function where(picture: Decoded, like: (rgb: readonly [number, number, number]) => boolean, part?: Box): Box {
  const own = part ?? { x: 0, y: 0, width: picture.width, height: picture.height };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = Math.ceil(own.y); y < own.y + own.height; y++)
    for (let x = Math.ceil(own.x); x < own.x + own.width; x++)
      if (like(at(picture, x, y))) {
        [left, top] = [Math.min(left, x), Math.min(top, y)];
        [right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)];
      }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
const red = (rgb: readonly [number, number, number]) => RED.every((c, i) => Math.abs(c - (rgb[i] ?? 0)) < 40);
const light = (rgb: readonly [number, number, number]) => rgb.every((c) => c > 200);
/** The ring on its page, as shares of the page, in a picture. */
function ringOn(picture: Decoded, page: Box) {
  const ring = where(picture, red, page);
  return {
    left: (ring.x - page.x) / page.width,
    top: (ring.y - page.y) / page.height,
    right: (ring.x + ring.width - page.x) / page.width,
    bottom: (ring.y + ring.height - page.y) / page.height,
  };
}
/** How many points differ between two pictures, outside a place. */
function differ(a: Decoded, b: Decoded, but: Box): number {
  expect([b.width, b.height]).toEqual([a.width, a.height]);
  let count = 0;
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      if (x >= but.x && x < but.x + but.width && y >= but.y && y < but.y + but.height) continue;
      const [p, q] = [at(a, x, y), at(b, x, y)];
      if (p.some((c, i) => Math.abs(c - (q[i] ?? 0)) > 12)) count += 1;
    }
  return count;
}
const round = (box: Box, by: number): Box => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

async function open() {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_CONVERTER: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const folder = mkdtempSync(join(tmpdir(), 'drashti-pdf-page-'));
  const file = join(folder, 'Placeholder page.pdf');
  writeFileSync(file, Buffer.from(await ownLetters(app), 'base64'));
  const [id] = await importAndGetIds(win, [file]);
  if (!id) throw new Error('not imported');
  await setUpScreen(win, 'Placeholder hall', 0);
  const out = await outputPage(app);
  await outputReady(out);
  await win.evaluate(
    (presentationId) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goLive', presentationId, slideIndex: 0 }),
    id,
  );
  await expect(out.locator('[data-slide]').last()).toBeVisible();
  const edit = async () => {
    await openLibrary(win);
    await win.getByTestId('presentation-row').filter({ hasText: 'Placeholder page' }).click();
    await win.getByTestId('edit-slides').click();
    const opened = await slideEditorWindow(app, { simple: true });
    await expect(opened.editor.locator('[data-page-words]')).toContainText('Placeholder');
    return opened;
  };
  const keep = (name: string, png: Buffer) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, `${name}.png`), png);
  };
  /** The hall's picture once it stands still. */
  const hall = async (name: string) => {
    let last = await out.screenshot();
    for (let n = 0; n < 40; n++) {
      await out.waitForTimeout(150);
      const next = await out.screenshot();
      if (next.equals(last)) break;
      last = next;
    }
    keep(name, last);
    return decodePng(last);
  };
  return { app, win, out, folder, file, edit, hall, keep };
}
/** A ring round the words from here to there, in shares of the page. */
async function ring(ed: Page, from: [number, number], to: [number, number]) {
  await ed.getByRole('button', { name: 'Circle', exact: true }).click();
  const page = await ed.getByTestId('editor-slide').boundingBox();
  if (!page) throw new Error('no page');
  await ed.mouse.move(page.x + page.width * from[0], page.y + page.height * from[1]);
  await ed.mouse.down();
  await ed.mouse.move(page.x + page.width * to[0], page.y + page.height * to[1], { steps: 8 });
  await ed.mouse.up();
  await ed.getByTestId('pdf-tool-stop').click();
  await ed.keyboard.press('Escape');
}
/** The editor's page alone, with nothing chosen on it. */
async function editorPage(ed: Page) {
  const page = ed.getByTestId('editor-slide');
  await page.scrollIntoViewIfNeeded();
  return decodePng(await page.screenshot());
}
const whole = (picture: Decoded): Box => ({ x: 0, y: 0, width: picture.width, height: picture.height });

test('a page of a PDF stays its own picture in the hall and in a saved PDF, with a ring round its words where it was drawn', async () => {
  test.setTimeout(240_000);
  const { app, out, folder, file, edit, hall, keep } = await open();
  const before = await hall('page-1-before');
  const paper = where(before, light);
  const { ed, editor } = await edit();
  await ring(ed, [0.1, 0.3], [0.7, 0.36]);
  await expect(editor.getByTestId('editor-note')).toHaveCount(0);
  keep('page-2-editor', await ed.screenshot());
  const drawn = ringOn(...both(await editorPage(ed)));
  function both(picture: Decoded): [Decoded, Box] {
    return [picture, whole(picture)];
  }

  // While it is saved the hall's page is looked at again and again: it never goes, and never is another one.
  const words = { x: paper.x, y: paper.y, width: paper.width, height: Math.floor(paper.height * 0.27) };
  const steady = await out.screenshot({ clip: words });
  let looks = 0;
  let other = 0;
  const saving = { on: true };
  const watch = (async () => {
    while (saving.on) {
      if (!(await out.screenshot({ clip: words })).equals(steady)) other += 1;
      looks += 1;
    }
  })();
  await editor.getByTestId('save-stay').click();
  await expect(editor.getByTestId('editor-saved')).toHaveText('Saved');
  await expect(out.locator('[data-slide]').last().locator('[data-shape="path"]')).toHaveCount(1);
  await out.waitForTimeout(700);
  saving.on = false;
  await watch;
  expect(looks, 'looked while it was saved').toBeGreaterThan(5);
  expect(other, 'the hall showed something else while it was saved').toBe(0);

  const after = await hall('page-3-after');
  expect(where(after, light), 'the page stands where it stood').toEqual(paper);
  const ringed = where(after, red, paper);
  expect(differ(before, after, round(ringed, 3)), 'points of the page that changed beside the ring').toBe(0);
  const shown = ringOn(after, paper);
  // Two points of the hall's picture at most.
  for (const side of ['left', 'top', 'right', 'bottom'] as const)
    expect(Math.abs(shown[side] - drawn[side]) * paper.width, side).toBeLessThanOrEqual(2);

  await test.step('saved as a PDF, it is the page of the PDF with the ring on it', async () => {
    const copy = join(folder, 'Placeholder copy.pdf');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
    }, copy);
    const was = readFileSync(file);
    await ed.getByRole('button', { name: 'Save as PDF…', exact: true }).click();
    await expect.poll(() => existsSync(copy), { timeout: 60_000 }).toBe(true);
    await expect(editor.getByTestId('editor-note')).toContainText('Saved as “Placeholder copy.pdf”');
    const [[first, second], [own, ownSecond]] = [await inspectPdf(copy), await inspectPdf(file)];
    if (!first || !second || !own || !ownSecond) throw new Error('no pages');
    keep('page-4-pdf', Buffer.from(first.png));
    expect(first.words).toBe(own.words);
    expect(second.words).toBe(ownSecond.words);
    const picture = (one: typeof first): Decoded => ({
      width: one.rasterWidth,
      height: one.rasterHeight,
      rgba: new Uint8Array(one.pixels),
    });
    const [marked, plain] = [picture(first), picture(own)];
    const place = where(marked, red);
    expect(differ(plain, marked, round(place, 3)), 'points of the saved page that changed').toBe(0);
    const printed = ringOn(marked, whole(marked));
    for (const side of ['left', 'top', 'right', 'bottom'] as const)
      expect(Math.abs(printed[side] - drawn[side]) * marked.width, side).toBeLessThanOrEqual(2);
    expect(readFileSync(file).equals(was)).toBe(true);
  });
  await app.close();
});

test('a ring sits where it was drawn on a turned page and on one with its edges cut', async () => {
  test.setTimeout(240_000);
  const { app, edit, hall, keep } = await open();
  const { ed, editor } = await edit();
  const press = (name: string) => ed.getByRole('button', { name, exact: true }).click();
  const saved = async () => {
    await editor.getByTestId('save-stay').click();
    await expect(editor.getByTestId('editor-saved')).toHaveText('Saved');
    await expect(editor.locator('[data-page-words]')).toContainText('Placeholder');
  };
  const same = async (name: string) => {
    const shownInEditor = await editorPage(ed);
    keep(`${name}-editor`, await ed.screenshot());
    const drawn = ringOn(shownInEditor, whole(shownInEditor));
    const picture = await hall(`${name}-hall`);
    const paper = where(picture, light);
    const shown = ringOn(picture, paper);
    for (const side of ['left', 'top', 'right', 'bottom'] as const)
      expect(Math.abs(shown[side] - drawn[side]) * paper.width, `${name}, ${side}`).toBeLessThanOrEqual(2);
    // Its own words too: the first dark line of the page stands at the same height.
    const dark = (rgb: readonly [number, number, number]) => rgb.every((c) => c < 90);
    const [mine, theirs] = [where(shownInEditor, dark), where(picture, dark, round(paper, -4))];
    expect(
      Math.abs(mine.y / shownInEditor.height - (theirs.y - paper.y) / paper.height) * paper.height,
      `${name}, its words`,
    ).toBeLessThanOrEqual(6);
  };
  await press('Turn page');
  await ring(ed, [0.2, 0.2], [0.6, 0.5]);
  await saved();
  await same('turned');

  await press('Cut edges…');
  await press('Cut the empty edge off');
  await press('Cut this page');
  await expect(ed.getByTestId('pdf-crop-dialog')).toHaveCount(0);
  await saved();
  await same('cut');
  await app.close();
});

test('one changed line is written in its place, in English and in Gujarati; every other point of the page is the PDF’s', async () => {
  test.setTimeout(240_000);
  const { app, out, folder, edit, hall, keep } = await open();
  const before = await hall('line-1-before');
  const paper = where(before, light);
  const { ed, editor } = await edit();
  const page = editor.getByTestId('editor-slide');
  const dark = (rgb: readonly [number, number, number]) => rgb.every((c) => c < 110);
  /** Retypes a line, saves it, and gives where it is in the hall. */
  const change = async (having: string, to: (words: string) => string, name: string): Promise<Box> => {
    const line = page.locator('[data-page-words] [data-element]').filter({ hasText: having }).first();
    const words = (await line.textContent()) ?? '';
    const id = await line.getAttribute('data-element');
    const box = await line.boundingBox();
    if (!box || !id) throw new Error('no line');
    await ed.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('[data-editing]')).toHaveCount(1);
    keep(`${name}-typing`, await ed.screenshot());
    await ed.keyboard.press('ControlOrMeta+a');
    await ed.keyboard.insertText(to(words));
    await ed.keyboard.press('Escape');
    await ed.keyboard.press('Escape');
    await expect(page.locator(`[data-page-words] [data-element="${id}"]`)).toHaveCount(0);
    keep(`${name}-editor`, await ed.screenshot());
    await editor.getByTestId('save-stay').click();
    await expect(editor.getByTestId('editor-saved')).toHaveText('Saved');
    const shown = out.locator(`[data-slide] [data-element="${id}"]`).last();
    await expect(shown).toHaveText(to(words));
    const place = await shown.boundingBox();
    if (!place) throw new Error('not in the hall');
    // Its letters may stand out of its line by a little over a third of their size, as the lines round it do not.
    return round(place, place.height * 0.32);
  };

  // The same letters in another order: the line is as wide as it was.
  const english = await change(
    'placeholder words',
    (words) => words.replace('placeholder words', 'placeholder sword'),
    'line-2-english',
  );
  const first = await hall('line-3-english-hall');
  expect(where(first, light)).toEqual(paper);
  expect(differ(before, first, english), 'points changed beside the English line').toBe(0);
  const [was, now] = [where(before, dark, english), where(first, dark, english)];
  expect(Math.abs(was.x - now.x), 'its start').toBeLessThanOrEqual(2);
  expect(Math.abs(was.x + was.width - now.x - now.width), 'its end').toBeLessThanOrEqual(2);
  expect(Math.abs(was.y + was.height - now.y - now.height), 'its foot').toBeLessThanOrEqual(3);

  const gujarati = await change('શબ્દો', (words) => words.replace('નમૂના', 'નવા'), 'line-4-gujarati');
  const second = await hall('line-5-gujarati-hall');
  expect(differ(first, second, gujarati), 'points changed beside the Gujarati line').toBe(0);
  const ink = where(second, dark, gujarati);
  expect(ink.height, 'one line high').toBeLessThan(gujarati.height);
  await expect(editor.getByTestId('editor-said')).not.toContainText('own letters');

  await test.step('in a saved PDF the page looks the same, and the old words are not to be found', async () => {
    const copy = join(folder, 'Placeholder changed.pdf');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
    }, copy);
    await ed.getByRole('button', { name: 'Save as PDF…', exact: true }).click();
    await expect.poll(() => existsSync(copy), { timeout: 60_000 }).toBe(true);
    await expect(editor.getByTestId('editor-note')).toContainText('Saved as “Placeholder changed.pdf”');
    const [saved, next] = await inspectPdf(copy);
    if (!saved || !next) throw new Error('no pages');
    keep('line-6-pdf', Buffer.from(saved.png));
    expect(saved.words).toContain('sword');
    expect(saved.words).not.toContain('નમૂના');
    expect(next.words).toContain('second page');
  });
  await app.close();
});
