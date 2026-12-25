import { expect, test, type ElectronApplication, type Locator } from '@playwright/test';
import { join } from 'node:path';
import { NETWORK_ENV, networkOn } from '../helpers/shows/devices';
import { type Place31, settled31, sheet31, slowFilm31 } from '../transitions/film';
import { closeLibrary, letTimePass, openLibrary, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The notices' stack, the light round a search box and round a screen's card, and the QR card that leans, frame by frame,
 * to judge by eye (it judges nothing; tests/e2e/top-bar-and-tools/stack.spec.ts does).
 *   A31_COLOUR=s76   A31_OUT=<a folder for the sheets>   A31_FILM=stack,search,screen,qr   those alone
 */
const colour = process.env['A31_COLOUR'] ?? 's76';
const out = process.env['A31_OUT'] ?? join('test-results', 'a31-stack-film');
const only = process.env['A31_FILM']?.split(',');
const wanted = (name: string) => !only || only.includes(name);
const file = (name: string) => ({ out, name: `${colour}-${name}` });

async function about(part: Locator, room: number, over = room): Promise<Place31> {
  const box = await part.boundingBox();
  if (!box) throw new Error('nothing there to film');
  const x = Math.max(0, box.x - room);
  const y = Math.max(0, box.y - over);
  return { x, y, width: box.x + box.width + room - x, height: box.y + box.height + room - y };
}
const tell = (app: ElectronApplication, count: number, text: string | null) =>
  app.evaluate(
    ({ BrowserWindow }, { count, text }) => {
      const refused = Array.from({ length: count }, (_, i) => ({
        name: `Placeholder file ${String(i + 1)}.odt`,
        reason: 'Drashti doesn’t read .odt files.',
      }));
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.webContents.getURL().includes('index.html')) continue;
        if (count > 0) w.webContents.send('library:automatic-import-notice', { refused });
        if (text !== null) w.webContents.send('app:notice', { text });
      }
    },
    { count, text },
  );

test('films of the stack, the lights and the QR card', async () => {
  test.setTimeout(400_000);
  const { app, win } = await launchMotionApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_AUTO_SCREENS: 'pretend',
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_DISPLAY_CHANGES: '1',
    DRASHTI_TEST_DISPLAY_SERIALS: 'PJ-A,PJ-B',
    ...NETWORK_ENV,
  });
  const whole = async (name: string) =>
    sheet31(win, file(name), [{ words: name, bytes: (await win.screenshot()).toString('base64') }]);
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), colour);
    await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
    await letTimePass(win, 1500, 'what came before is at rest');
    await settled31(win);

    if (wanted('stack')) {
      const stack = win.locator('[data-stack31]');
      await win.mouse.move(10, 400);
      await tell(app, 3, null);
      await expect(stack).toHaveCount(1);
      await letTimePass(win, 700, 'what came before is at rest');
      const place = await about(win.getByTestId('notice-area'), 8, 150);
      await slowFilm31(win, file('1-newer-comes'), place, [0, 40, 90, 150, 220, 420], async () => {
        await tell(app, 0, 'Placeholder news of the window');
        await expect(win.getByTestId('operator-notice')).toBeVisible();
      });
      await whole('1-stack-whole-window');
      const front = await about(win.locator("[data-stand31='front']"), 0);
      await slowFilm31(win, file('2-stack-opens'), place, [60, 135, 170, 210, 270, 420], () =>
        win.mouse.move(front.x + front.width / 2, front.y + front.height / 2, { steps: 3 }),
      );
      await slowFilm31(win, file('3-stack-folds'), place, [200, 250, 280, 310, 350, 500], () =>
        win.mouse.move(10, 400),
      );
    }
    if (wanted('search')) {
      await openLibrary(win);
      await letTimePass(win, 700, 'what came before is at rest');
      const search = win.getByTestId('library-search');
      await search.evaluate((box) => (box as HTMLElement).blur());
      await slowFilm31(
        win,
        file('4-search-light'),
        await about(search, 18),
        [30, 120, 230, 340, 450, 560, 680, 760, 900],
        () => search.click(),
      );
      await closeLibrary(win);
    }
    if (wanted('screen')) {
      await win.getByRole('button', { name: 'Screens', exact: true }).click();
      const card = win.getByTestId('screens-card-projector');
      await expect(card).toBeVisible();
      await letTimePass(win, 900, 'what came before is at rest');
      await slowFilm31(
        win,
        file('5-screen-comes-on'),
        await about(card, 24),
        [40, 200, 400, 600, 800, 950, 1100, 1300],
        async () => {
          await app.evaluate(() => {
            (globalThis as { drashtiTestDisplays?: (n: number) => void }).drashtiTestDisplays?.(1);
          });
          await expect(win.locator("[data-answer-layer31='edge-light']")).toHaveCount(1);
        },
        // The first picture of the panel takes the longest: slower, so that the light's whole way is seen.
        24,
      );
      await win.keyboard.press('Escape');
    }
    if (wanted('qr')) {
      await win.getByTestId('open-network').click();
      await networkOn(win);
      await win.getByTestId('pair-name').fill('Placeholder phone');
      await win.getByTestId('pair-remote').click();
      const card = win.getByTestId('pairing-offer').locator('[data-tilt-code31]');
      await card.scrollIntoViewIfNeeded();
      await letTimePass(win, 1500, 'what came before is at rest');
      const box = await about(card, 0);
      const place = await about(card, 24);
      const shots: { words: string; bytes: string }[] = [];
      for (const [words, x, y] of [
        ['flat', -60, -40],
        ['top left', 8, 8],
        ['bottom left', 8, box.height - 8],
        ['top right', box.width - 8, 8],
        ['bottom right', box.width - 8, box.height - 8],
        ['left again', -60, -40],
      ] as const) {
        await win.mouse.move(box.x + x, box.y + y, { steps: 4 });
        await letTimePass(win, 500, 'what came before is at rest');
        shots.push({
          words,
          bytes: (await win.screenshot({ clip: place, scale: 'device' })).toString('base64'),
        });
      }
      await sheet31(win, file('6-qr-leans'), shots);
    }
  } finally {
    await app.close();
  }
});
