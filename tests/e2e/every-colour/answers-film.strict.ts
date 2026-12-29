import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  openLibrary,
  openSection,
  type PageGlobals,
} from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { openMore } from '../helpers/menu-more';

/*
 * alpha.31's small answers (src/renderer/src/motion/answers/answers.ts), frame by frame, to judge by eye (it judges nothing):
 * every movement a press starts is held as it is made, then set to each moment in turn.
 *   A31_COLOUR=s58   A31_OUT=<a folder for the sheets>   A31_FILM=menu,notice   those alone
 */
const colour = process.env['A31_COLOUR'] ?? 's58';
const out = process.env['A31_OUT'] ?? join('test-results', 'a31-answers-film');
const only = process.env['A31_FILM']?.split(',');
const wanted = (name: string) => !only || only.includes(name);

interface Film {
  held: Animation[];
  hold: boolean;
}
type FilmGlobals = typeof globalThis & { film31?: Film };

interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function watchPresses(page: Page): Promise<void> {
  await page.evaluate(() => {
    const film: Film = { held: [], hold: false };
    (globalThis as FilmGlobals).film31 = film;
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
    Element.prototype.animate = function (this: Element, frames, options) {
      const animation = own.call(this, frames, options);
      if (film.hold) {
        animation.pause();
        film.held.push(animation);
      }
      return animation;
    };
  });
}

/** The press, held at once; then one picture of a place at each moment, side by side on one sheet. */
async function shoot(
  page: Page,
  name: string,
  place: Place | (() => Promise<Place>),
  moments: readonly number[],
  press: () => Promise<void>,
  ready: () => Promise<void>,
): Promise<void> {
  await page.evaluate(() => {
    const film = (globalThis as FilmGlobals).film31;
    if (film) Object.assign(film, { held: [], hold: true });
  });
  await press();
  await ready();
  const clip = typeof place === 'function' ? await place() : place;
  const shots: string[] = [];
  for (const at of moments) {
    await page.evaluate((t) => {
      for (const animation of [
        ...((globalThis as FilmGlobals).film31?.held ?? []),
        ...document.getAnimations().filter((a) => a instanceof CSSAnimation),
      ]) {
        if (animation.playState === 'idle') continue;
        animation.pause();
        animation.currentTime = t;
      }
    }, at);
    shots.push((await page.screenshot({ clip, scale: 'device' })).toString('base64'));
  }
  await page.evaluate(() => {
    const film = (globalThis as FilmGlobals).film31;
    if (!film) return;
    film.hold = false;
    for (const animation of film.held) if (animation.playState !== 'idle') animation.play();
    for (const animation of document.getAnimations())
      if (
        animation.playState === 'paused' &&
        !(animation.effect as KeyframeEffect | null)?.target?.closest('[data-touch-layer]')
      )
        animation.play();
  });
  const sheet = await page.evaluate(
    async ({ shots, labels }) => {
      const pictures = await Promise.all(
        shots.map(async (shot) =>
          createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))])),
        ),
      );
      const [first] = pictures;
      if (!first) return '';
      // Small parts are shown larger.
      const zoom = first.height < 260 ? 2 : 1;
      const wide = first.width * zoom;
      const high = first.height * zoom;
      const across = wide > 1000 ? 2 : 3;
      const gap = 16;
      const top = 34;
      const canvas = new OffscreenCanvas(
        across * (wide + gap) + gap,
        Math.ceil(pictures.length / across) * (high + top + gap) + gap,
      );
      const pen = canvas.getContext('2d');
      if (!pen) return '';
      pen.fillStyle = '#3b3b40';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.font = '24px sans-serif';
      pictures.forEach((picture, i) => {
        const x = gap + (i % across) * (wide + gap);
        const y = gap + Math.floor(i / across) * (high + top + gap);
        pen.fillStyle = '#ffffff';
        pen.fillText(labels[i] ?? '', x, y + 24);
        pen.drawImage(picture, x, y + top, wide, high);
      });
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    },
    { shots, labels: moments.map((at) => `${String(at)} ms`) },
  );
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${name}.png`), Buffer.from(sheet, 'base64'));
}

/** A place on the page with some room about it. */
async function about(part: Locator, room = 24, more: { right?: number; bottom?: number } = {}) {
  const box = await part.boundingBox();
  if (!box) throw new Error('nothing there to film');
  const x = Math.max(0, box.x - room);
  const y = Math.max(0, box.y - room);
  return {
    x,
    y,
    width: box.width + box.x - x + room + (more.right ?? 0),
    height: box.height + box.y - y + room + (more.bottom ?? 0),
  };
}
const settled = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState === 'running')
            .length,
      ),
    )
    .toBe(0);
const notice = (app: ElectronApplication, text: string) =>
  app.evaluate(({ BrowserWindow }, said) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html')) w.webContents.send('app:notice', { text: said });
  }, text);

test('films of the small answers', async () => {
  test.setTimeout(400_000);
  const { app, win } = await launchMotionApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_SEED_PLACEHOLDERS: '',
  });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), colour);
    await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      for (const name of ['Placeholder aarti', 'Placeholder dhun', 'Placeholder kirtan'])
        await d.library.newFromWords(name, 'Placeholder words one\n\nPlaceholder words two');
    });
    await watchPresses(win);

    const sheet = await openLibrary(win);
    await settled(win);
    if (wanted('menu')) {
      const importer = sheet.getByRole('button', { name: 'Import…', exact: true });
      const menu = win.getByRole('menu', { name: 'Import', exact: true });
      const place = { ...(await about(importer, 60)), width: 420, height: 380 };
      const moments = [12, 36, 70, 110, 160, 230];
      await shoot(
        win,
        '16-menu-open',
        place,
        moments,
        () => importer.click(),
        () => expect(menu).toBeVisible(),
      );
      await settled(win);
      await win.mouse.move(700, 700);
      await shoot(
        win,
        '16-menu-close',
        place,
        [0, 25, 50, 75, 100, 130],
        () => win.mouse.click(700, 760),
        () => expect(menu).toHaveCount(0),
      );
      await settled(win);
      const row = win.getByTestId('presentation-row').first();
      const box = await row.boundingBox();
      if (!box) throw new Error('no row');
      const at = { x: box.x + 90, y: box.y + 12 };
      await shoot(
        win,
        '16-menu-from-the-pointer',
        { x: Math.max(0, at.x - 60), y: Math.max(0, at.y - 60), width: 420, height: 560 },
        moments,
        () => win.mouse.click(at.x, at.y, { button: 'right' }),
        () => expect(win.getByRole('menu')).toBeVisible(),
      );
      await settled(win);
      await win.keyboard.press('Escape');
    }
    if (wanted('clear')) {
      const search = win.getByTestId('library-search');
      await search.click();
      await search.fill('Placeholder kirtan');
      await letItDraw(win);
      await shoot(
        win,
        '11-input-clear',
        await about(search, 14),
        [0, 50, 100, 150, 200, 260],
        () => pressItsCross(win, search),
        () => expect(search).toHaveValue(''),
      );
    }
    if (wanted('shake')) {
      await sheet.getByRole('button', { name: 'New…' }).click();
      const editor = win.getByTestId('words-editor');
      await expect(editor).toBeVisible();
      await settled(win);
      const save = editor.locator('button[data-variant="primary"]').last();
      await shoot(
        win,
        '10-refused',
        await about(editor, 20),
        [0, 55, 120, 185, 250, 320],
        () => save.click(),
        () => expect(editor.locator('[aria-invalid="true"], [role="alert"]').first()).toBeVisible(),
      );
      await settled(win);
      await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    }
    await settled(win);
    await closeLibrary(win);

    if (wanted('words')) {
      const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-answers-'));
      const file = await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), {
        seconds: 3,
        hue: 200,
        tone: 440,
      });
      await importAndGetIds(win, [file]);
      await app.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler('media:copy-details');
        ipcMain.handle('media:copy-details', () => true);
      });
      const library = await openLibrary(win);
      await library.getByRole('tab', { name: 'Media', exact: true }).click();
      await win.getByTestId('media-row').first().click({ button: 'right' });
      await openMore(win);
      await win.getByRole('menuitem', { name: 'Media information…' }).click();
      const info = win.getByTestId('media-info');
      const copy = info.getByRole('button', { name: 'Copy', exact: true });
      await expect(copy).toBeEnabled();
      await settled(win);
      await shoot(
        win,
        '03-07-words-and-tick',
        await about(copy, 20, { right: 10 }),
        [0, 40, 80, 120, 180, 260],
        () => copy.click(),
        () => expect(info.getByRole('button', { name: 'Copied', exact: true })).toBeVisible(),
      );
      await settled(win);
      await win.keyboard.press('Escape');
      await closeLibrary(win);
    }

    if (wanted('notice')) {
      // The last thing pressed was a key, and nothing moves for one: a hand on the mouse again.
      await win.mouse.move(700, 400);
      const card = win.getByTestId('operator-notice');
      const area = async () => about(card, 24);
      await shoot(
        win,
        '17-notice-open',
        area,
        [0, 50, 100, 160, 220, 300],
        () => notice(app, 'Saved the picture as “Placeholder.png”.'),
        () => expect(card).toBeVisible(),
      );
      await settled(win);
      const place = await about(card, 24);
      await shoot(
        win,
        '17-notice-close',
        place,
        [0, 35, 70, 100, 135, 170],
        () => card.getByRole('button', { name: 'Dismiss' }).click(),
        () => expect(card).toHaveCount(0),
      );
      await settled(win);
    }

    if (wanted('working')) {
      await app.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler('ready:check');
        ipcMain.handle('ready:check', () => new Promise(() => undefined));
      });
      await win.mouse.move(700, 420);
      await chooseMenuItem(app, 'tools-ready');
      const ready = win.getByRole('dialog', { name: 'Ready?' });
      await expect(ready).toBeVisible();
      await expect(ready.locator('[data-work-light]').first()).toBeVisible();
      await settled(win);
      await shoot(
        win,
        '14-working-words',
        await about(ready.locator('[data-working]').first(), 30),
        [200, 420, 560, 700, 860, 1100],
        () => Promise.resolve(),
        () => Promise.resolve(),
      );
      await win.keyboard.press('Escape');
      await settled(win);
    }

    if (wanted('icon')) {
      expect(
        await win.evaluate(() =>
          (globalThis as PageGlobals).drashti.messages.create({
            name: 'Placeholder message',
            template: 'Placeholder words',
            fields: {},
          }),
        ),
      ).toMatchObject({ ok: true });
      await openSection(win, 'messages');
      const pin = win.getByTestId('message-row').first().getByTestId('message-pin');
      await settled(win);
      const was = await pin.getAttribute('aria-label');
      await shoot(
        win,
        '06-icon-swap',
        await about(pin, 14),
        [0, 30, 60, 90, 130, 180],
        () => pin.click(),
        () => expect(pin).not.toHaveAttribute('aria-label', was ?? ''),
      );
      await settled(win);
    }

    if (wanted('ticks')) {
      const moments = [0, 50, 100, 150, 200, 270];
      await win.getByRole('button', { name: 'Screens', exact: true }).click();
      const some = win.getByTestId('languages-some').first();
      if ((await some.count()) > 0) {
        await some.scrollIntoViewIfNeeded();
        await settled(win);
        await shoot(
          win,
          '20-radio',
          await about(win.getByTestId('languages-all').first(), 20, { right: 420 }),
          moments,
          () => some.click(),
          () => ticked(some, true),
        );
        await settled(win);
        const row = win.getByTestId('language-row').first();
        const box = win
          .getByRole('checkbox', { name: await row.getByRole('checkbox').evaluate(nameOf) })
          .first();
        // Unticked it goes down to the others that are not shown: filmed where it goes.
        const around = async () => about(box, 14, { right: 150 });
        await shoot(
          win,
          '20-untick',
          around,
          moments,
          () => box.click(),
          () => ticked(box, false),
        );
        await settled(win);
        await shoot(
          win,
          '20-tick',
          around,
          moments,
          () => box.click(),
          () => ticked(box, true),
        );
      }
    }
  } finally {
    await app.close();
  }
});
const nameOf = (box: Element) => (box as HTMLInputElement).labels?.[0]?.textContent.trim() ?? '';
const ticked = (box: Locator, on: boolean) => expect(box).toBeChecked({ checked: on });
/** The ✕ the browser draws at the end of a search box. */
async function pressItsCross(page: Page, search: Locator): Promise<void> {
  const box = await search.boundingBox();
  const inside = await search.evaluate((node) => parseFloat(getComputedStyle(node).paddingRight));
  if (box) await page.mouse.click(box.x + box.width - inside - 6, box.y + box.height / 2);
}
const letItDraw = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
