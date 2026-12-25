import { expect, type Page, type Route, test } from '@playwright/test';
import {
  device,
  type Engine,
  NETWORK_ENV,
  networkOn,
  pairByQr,
  pairingCode,
  TABLET,
} from '../../helpers/shows/devices';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  type PageGlobals,
  setUpScreen,
} from '../../helpers/helpers';
import { streamPage } from '../../helpers/shows/stream-helpers';

/*
 * A page of the show that lost a font as it opened (alpha.31, found by the longest sabha: tests/soak/long-evening.ts):
 * it shows the show all the same, and has the font by itself soon after. A stage tablet that lost both files of one
 * font stood at "Connecting to Drashti…" for good, though Drashti counted it as connected.
 */

const FONT = /gujarati-gujarati-500[^/]*\.woff2?$/u;

/** Refuses the font's two files as the page opens, and the first time each is asked for again. */
function refusing(page: Page) {
  const asked: string[] = [];
  let from = 0;
  const refuse = (route: Route) => {
    from ||= Date.now();
    const refused = asked.length < 3;
    const file = route.request().url().split('.').at(-1) ?? '';
    asked.push(`${file} ${refused ? 'refused' : 'sent'} at ${((Date.now() - from) / 1000).toFixed(1)} s`);
    return refused ? route.abort('connectionreset') : route.continue();
  };
  return { asked, on: () => page.route(FONT, refuse) };
}

/** How many faces of the font are there to draw Gujarati with: its own letters (U+A80), not the symbols’ (U+1FA80). */
const there = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      Array.from(document.fonts).filter(
        (f) =>
          /gujarati/iu.test(f.family) &&
          f.weight === '500' &&
          f.status === 'loaded' &&
          /U\+0?A80/iu.test(f.unicodeRange),
      ).length,
  );

/** Every face of that font, and how it stands. */
const faces = (page: Page): Promise<string> =>
  page.evaluate(() =>
    Array.from(document.fonts)
      .filter((f) => /gujarati/iu.test(f.family) && f.weight === '500')
      .map((f) => `${f.family} ${f.unicodeRange.slice(0, 12)} ${f.status}`)
      .join(' | '),
  );

for (const engine of ['chromium', 'webkit'] satisfies Engine[])
  test(`a stage tablet that lost a font on the way shows the stage all the same, and has the font soon (${engine})`, async () => {
    test.setTimeout(120_000);
    const { app } = await launchApp(NETWORK_ENV);
    const tablet = await device(engine, TABLET);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await setUpScreen(win);
      const { base } = await networkOn(win);
      let requests = 0;
      tablet.page.on('request', () => requests++);
      const lost = refusing(tablet.page);
      await lost.on();
      await pairByQr(tablet.page, base, await pairingCode(win, 'stage', 'Placeholder tablet'), '/stage');
      await expect(tablet.page.getByTestId('stage-display')).toHaveAttribute('data-connection', 'online');
      await expect.poll(() => lost.asked.length, 'the font’s two files, refused').toBeGreaterThanOrEqual(2);
      await expect(tablet.page.getByTestId('stage-view')).toBeVisible({ timeout: 10_000 });
      console.log(`x3 font: a tablet asks for ${String(requests)} files and answers as it opens (${engine})`);
      await expect.poll(() => there(tablet.page), { timeout: 30_000 }).toBeGreaterThan(0);
      expect(lost.asked.length, 'one request at a time, none after it came').toBe(4);
    } finally {
      await tablet.close();
      await app.close();
    }
  });

test('the hall’s page and the stream’s page that lost a font show the show all the same, and have the font soon', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(true));
    for (const [name, root, page] of [
      ['hall', 'output-root', await outputPage(app)],
      ['stream', 'program-root', await streamPage(app)],
    ] as const) {
      const drawn = expect(page.getByTestId(root), `the ${name}'s page draws the show`);
      await drawn.toHaveAttribute('data-fonts', 'ready', { timeout: 40_000 });
      const lost = refusing(page);
      await lost.on();
      await page.reload();
      await expect.poll(() => lost.asked.length, `${name}: both files, refused`).toBeGreaterThanOrEqual(2);
      await drawn.toHaveAttribute('data-fonts', 'ready', { timeout: 40_000 });
      await expect.poll(() => there(page), { timeout: 30_000, message: name }).toBeGreaterThan(0);
      console.log(`x3 font: the ${name}'s page: ${lost.asked.join(', ')}; ${await faces(page)}`);
      expect(lost.asked.length, name).toBe(4);
    }
  } finally {
    await app.close();
  }
});
