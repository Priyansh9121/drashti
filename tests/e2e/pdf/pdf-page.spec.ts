import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  sizeSlideEditor,
  slideEditorWindow,
} from '../helpers/helpers';
import { inspectPdf } from './pdf-export-oracle';
import { decodePng, type Decoded } from '../helpers/seeing/png-decode';
import { IPC } from '../../../src/shared/bridge/ipc';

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

/**
 * A PDF that carries its own letters, Gujarati among them, as a printing program makes it. Its first line is ended by
 * hand, on a round letter: dark to its edge in the letters of every computer, as the thin arm of an F is not.
 */
const ownLetters = (app: ElectronApplication) =>
  app.evaluate(async ({ BrowserWindow }) => {
    const page = new BrowserWindow({ show: false });
    const html = `<body style="margin:60px;font-family:Didot,Georgia,serif;font-size:30px"><h1>Placeholder programme, page one</h1><p>A line of placeholder words, cut in two<br>by hand, that the PDF carries with its own letters, long enough to break twice.</p><p style="font-family:'Gujarati MT','Gujarati Sangam MN','Nirmala UI'">નમૂના શબ્દો આ પાના પર છે, અને તે બીજી લીટી સુધી જાય છે, જેથી લીટી ક્યાં તૂટે છે તે દેખાય.</p><p style="font-family:'Snell Roundhand','Apple Chancery',cursive">A line in a hand's letters</p><div style="break-before:page"><h1>Placeholder second page</h1></div></body>`;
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
/**
 * A picture with the ring alone: of what is red now and was not before, the largest piece that hangs together. Letters
 * have thin red edges of their own on Windows (its smoothing), a little elsewhere at each look at the editor; counted as
 * the ring they put its sides up to 190 points off.
 */
function ringAlone(picture: Decoded, before: Decoded): Decoded {
  const { width, height } = picture;
  expect([width, height], 'the page before the ring is as large').toEqual([before.width, before.height]);
  const left = new Set<number>();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (red(at(picture, x, y)) && !red(at(before, x, y))) left.add(y * width + x);
  let ring: number[] = [];
  for (const first of left) {
    left.delete(first);
    const piece = [first];
    for (const point of piece)
      for (const beside of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1])
        if (left.delete(point + beside)) piece.push(point + beside);
    if (piece.length > ring.length) ring = piece;
  }
  const rgba = new Uint8Array(width * height * 4);
  for (const point of ring) rgba.set([...RED, 255], point * 4);
  return { width, height, rgba };
}
/** The ring on its page, as shares of the page, in a picture; the same picture before the ring tells what is the ring. */
function ringOn(picture: Decoded, before: Decoded, page: Box) {
  const ring = where(ringAlone(picture, before), red, page);
  return {
    left: (ring.x - page.x) / page.width,
    top: (ring.y - page.y) / page.height,
    right: (ring.x + ring.width - page.x) / page.width,
    bottom: (ring.y + ring.height - page.y) / page.height,
  };
}
/** Two rings sit alike on their pages: each side within two points of the page's picture, counted along that side. */
function sitsAlike(ring: ReturnType<typeof ringOn>, as: typeof ring, page: Box, name = '') {
  const both = `${JSON.stringify(ring)} for ${JSON.stringify(as)}, on ${String(page.width)} × ${String(page.height)}`;
  for (const side of ['left', 'top', 'right', 'bottom'] as const) {
    const along = side === 'left' || side === 'right' ? page.width : page.height;
    expect(Math.abs(ring[side] - as[side]) * along, `${name}${side}: ${both}`).toBeLessThanOrEqual(2);
  }
}
/**
 * In how many points of this part two pictures are not the same, and by how much at most (of 255); null for the same. 1
 * of 255, which nobody can see, in at most one point of 10,000, is let pass, and nothing more.
 */
function apart(a: Decoded, b: Decoded, part: Box): string | null {
  if (a.width !== b.width || a.height !== b.height) return 'another size';
  let [points, most] = [0, 0];
  for (let y = part.y; y < part.y + part.height; y++)
    for (let x = part.x; x < part.x + part.width; x++) {
      const [p, q] = [at(a, x, y), at(b, x, y)];
      const by = Math.max(...p.map((c, i) => Math.abs(c - (q[i] ?? 0))));
      if (by > 0) points += 1;
      most = Math.max(most, by);
    }
  const all = part.width * part.height;
  if (most <= 1 && points * 10_000 <= all) return null;
  return `${String(points)} of ${String(all)} points, by ${String(most)} at most`;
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

/**
 * The hall drawn as its whole canvas, a point to each of the canvas's own, whatever this computer's display is: two of
 * its pictures are compared as finely everywhere, and a page's picture is not made smaller for it: now and then that
 * comes out softer the next time it is drawn (13781 points, by 57 at most, seen in a hall of 960 x 508).
 */
async function wholeCanvas(out: Page): Promise<void> {
  const dots = await out.evaluate(() => devicePixelRatio);
  const camera = await out.context().newCDPSession(out);
  const [width, height] = [1920 / dots, 1080 / dots];
  await camera.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: dots,
    mobile: false,
  });
}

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
    // Its page has as many points as the hall's, on a small display and with its edges cut too: a place is read as finely.
    await sizeSlideEditor(app, opened.ed, { width: 2560, height: 1600 });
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
      await letTimePass(out, 150, 'between two looks at the hall');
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
  // Nothing is chosen after it: Escape would be the way out of the editor here.
  await ed.getByTestId('pdf-tool-stop').click();
}
/** A Save is done at once, and answered only when let go: “Saved” waits for the test. */
async function holdSaved(app: ElectronApplication): Promise<() => Promise<void>> {
  const held = await app.evaluateHandle(({ ipcMain }, channel) => {
    type Handler = (...args: unknown[]) => unknown;
    const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, Handler> })._invokeHandlers;
    const save = handlers?.get(channel);
    if (!handlers || !save) throw new Error(`Nothing answers ${channel}`);
    let go!: () => void;
    const told = new Promise<void>((resolve) => {
      go = resolve;
    });
    handlers.set(channel, async (...args: unknown[]) => {
      const answer = await save(...args);
      await told;
      return answer;
    });
    return { go };
  }, IPC.library.saveSlides);
  return () =>
    held.evaluate(({ go }) => {
      go();
    });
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
  await wholeCanvas(out);
  const before = await hall('page-1-before');
  const paper = where(before, light);
  const { ed, editor } = await edit();
  const bare = await editorPage(ed);
  // A ring goes round what it is drawn over: wide of it on every side, and here still on the page.
  await ring(ed, [0.25, 0.3], [0.65, 0.36]);
  await expect(editor.getByTestId('editor-note')).toHaveCount(0);
  keep('page-2-editor', await ed.screenshot());
  const drawn = ringOn(await editorPage(ed), bare, whole(bare));

  // While it is saved the hall's page is looked at again and again: it never goes, and never is another one. The whole
  // hall each time, and its words read in the picture: for a picture of a part the page is scaled a moment, and a few of
  // its points then come out a shade apart with nothing changed.
  const words = { x: paper.x, y: paper.y, width: paper.width, height: Math.floor(paper.height * 0.27) };
  const steady = await out.screenshot();
  const others: Buffer[] = [];
  /** When each look that has ended began. */
  const looks: number[] = [];
  const look = async () => {
    const begun = Date.now();
    const now = await out.screenshot();
    if (!now.equals(steady)) others.push(now);
    looks.push(begun);
  };
  await look();
  const answerSave = await holdSaved(app);
  const saving = { on: true };
  const watch = (async () => {
    while (saving.on || looks.length < 6) await look();
  })();
  await editor.getByTestId('save-stay').click();
  const pressed = Date.now();
  // One whole look at least between the press and “Saved”, however quick the save and slow the look.
  await expect.poll(() => looks.some((begun) => begun >= pressed), { timeout: 60_000 }).toBe(true);
  await expect(editor.getByTestId('editor-saved')).not.toHaveText('Saved');
  await answerSave();
  await expect(editor.getByTestId('editor-saved')).toHaveText('Saved');
  await expect(out.locator('[data-slide]').last().locator('[data-shape="path"]')).toHaveCount(1);
  await letTimePass(out, 700, 'the hall draws nothing more after the save');
  saving.on = false;
  await watch;
  others.forEach((look, n) => {
    keep(`page-3-other-${String(n + 1)}`, look);
  });
  expect(
    others.flatMap((look) => apart(decodePng(steady), decodePng(look), words) ?? []),
    `the hall showed something else while it was saved, in ${String(looks.length)} looks`,
  ).toEqual([]);

  const after = await hall('page-3-after');
  expect(where(after, light), 'the page stands where it stood').toEqual(paper);
  const ringed = where(ringAlone(after, before), red, paper);
  expect(differ(before, after, round(ringed, 3)), 'points of the page that changed beside the ring').toBe(0);
  sitsAlike(ringOn(after, before, paper), drawn, paper);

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
    const place = where(ringAlone(marked, plain), red);
    expect(differ(plain, marked, round(place, 3)), 'points of the saved page that changed').toBe(0);
    sitsAlike(ringOn(marked, plain, whole(marked)), drawn, whole(marked));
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
  /** The page as the editor and the hall show it now, saved. */
  const looks = async (name: string) => {
    const inEditor = await editorPage(ed);
    keep(`${name}-editor`, await ed.screenshot());
    return { inEditor, inHall: await hall(`${name}-hall`) };
  };
  type Looks = Awaited<ReturnType<typeof looks>>;
  const same = (name: string, ringed: Looks, bare: Looks) => {
    // What is cut off is darker there: the page is what is light.
    const left = where(ringed.inEditor, light);
    const drawn = ringOn(ringed.inEditor, bare.inEditor, left);
    const paper = where(ringed.inHall, light);
    sitsAlike(ringOn(ringed.inHall, bare.inHall, paper), drawn, paper, `${name}, `);
    // Its own words too: the first dark line of the page stands at the same height.
    const dark = (rgb: readonly [number, number, number]) => rgb.every((c) => c < 90);
    const [mine, theirs] = [
      where(ringed.inEditor, dark, round(left, -4)),
      where(ringed.inHall, dark, round(paper, -4)),
    ];
    expect(
      Math.abs((mine.y - left.y) / left.height - (theirs.y - paper.y) / paper.height) * paper.height,
      `${name}, its words`,
    ).toBeLessThanOrEqual(6);
  };
  await press('Turn page');
  await saved();
  const turned = await looks('turned-bare');
  await ring(ed, [0.2, 0.2], [0.6, 0.5]);
  await saved();
  same('turned', await looks('turned'), turned);

  await press('Cut edges…');
  await press('Cut the empty edge off');
  await press('Cut this page');
  await expect(ed.getByTestId('pdf-crop-dialog')).toHaveCount(0);
  await expect(editor.getByTestId('page-cut')).toHaveCount(1);
  await saved();
  const cut = await looks('cut');
  // The same page once the ring is off it again: chosen on its own line, at its left end, and deleted.
  const page = await ed.getByTestId('editor-slide').boundingBox();
  if (!page) throw new Error('no page');
  await ed.mouse.click(page.x + page.width * (0.4 - 0.2 * Math.SQRT2), page.y + page.height * 0.35);
  await ed.keyboard.press('Delete');
  await expect(editor.locator('[data-shape="path"]')).toHaveCount(0);
  await saved();
  same('cut', cut, await looks('cut-bare'));
  await app.close();
});

test('one changed line is written in its place, in English and in Gujarati; every other point of the page is the PDF’s', async () => {
  test.setTimeout(240_000);
  const { app, out, folder, edit, hall, keep } = await open();
  await wholeCanvas(out);
  const before = await hall('line-1-before');
  const paper = where(before, light);
  const { ed, editor } = await edit();
  const page = editor.getByTestId('editor-slide');
  const dark = (rgb: readonly [number, number, number]) => rgb.every((c) => c < 110);
  /** Retypes a line, saves it, and gives where it was and is in the hall. */
  const change = async (having: string, to: (words: string) => string, name: string): Promise<Box> => {
    const line = page.locator('[data-page-words] [data-element]').filter({ hasText: having }).first();
    const words = (await line.textContent()) ?? '';
    const id = await line.getAttribute('data-element');
    const [box, sheet] = [await line.boundingBox(), await page.boundingBox()];
    if (!box || !sheet || !id) throw new Error('no line');
    const end = paper.x + ((box.x + box.width - sheet.x) * paper.width) / sheet.width;
    await ed.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('[data-editing]')).toHaveCount(1);
    keep(`${name}-typing`, await ed.screenshot());
    await ed.keyboard.press('ControlOrMeta+a');
    await ed.keyboard.insertText(to(words));
    await ed.keyboard.press('Escape');
    await ed.keyboard.press('Escape');
    await expect(page.locator(`[data-page-words] [data-element="${id}"]`)).toHaveCount(0);
    await expect(editor.getByTestId('editor-said')).toHaveText(
      'This line is now in Drashti’s own letters. Undo brings back the PDF’s.',
    );
    keep(`${name}-editor`, await ed.screenshot());
    await editor.getByTestId('save-stay').click();
    await expect(editor.getByTestId('editor-saved')).toHaveText('Saved');
    // The hall has no words of this page but the ones that were changed.
    const shown = out
      .locator('[data-slide] [data-element]')
      .filter({ hasText: to(words) })
      .last();
    await expect(shown).toHaveText(to(words));
    const css = await shown.boundingBox();
    if (!css) throw new Error('not in the hall');
    // In the points of the hall's pictures: two to a CSS pixel on some displays.
    const dots = await out.evaluate(() => devicePixelRatio);
    const [x, y, height] = [css.x * dots, css.y * dots, css.height * dots];
    const place = { x, y, width: Math.max(css.width * dots, end - x), height };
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
  // A line as wide as the print has it is not said to run past its box.
  await expect(editor.getByTestId('thumb-overset')).toHaveCount(0);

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
    // The title breaks into two lines on its page.
    expect(next.words.replaceAll('\n', ' ')).toContain('second page');
  });
  await app.close();
});
