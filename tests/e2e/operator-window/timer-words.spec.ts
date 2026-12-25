import { expect, test } from '@playwright/test';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
} from '../../../src/shared/messages-and-timers/timer-look';
import {
  device,
  type Engine,
  NETWORK_ENV,
  networkOn,
  pairByQr,
  pairingCode,
  TABLET,
} from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals, setUpScreen } from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * The words of a timer on a stage tablet whose Wi-Fi is slow (alpha.31): in one of the studio's fonts, whose files the
 * tablet has not yet, they stood unseen for up to three seconds. They are there at once, in Drashti's own font, and
 * change when theirs has come. A31_ENGINE=<engine> takes a tablet's own. Placeholder words only.
 */

const ENGINE = (process.env['A31_ENGINE'] ?? 'chromium') as Engine;

// A picture of a page waits until its fonts are here: these are of one whose fonts are on their way.
test.beforeAll(() => {
  process.env['PW_TEST_SCREENSHOT_NO_FONTS_READY'] = '1';
});
test.afterAll(() => {
  delete process.env['PW_TEST_SCREENSHOT_NO_FONTS_READY'];
});

test('A timer in a studio font has its words on a tablet before the font has come there, and then in that font', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  const tablet = await device(ENGINE, TABLET);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const { base } = await networkOn(win);
    /** The timer up in this look, on the stage screens too. */
    const up = (look: Partial<AudienceTimerLook>) =>
      win.evaluate(
        async (look) => {
          const { engine, timers } = (globalThis as PageGlobals).drashti;
          const made = await timers.create({
            name: 'Placeholder timer',
            kind: 'countdown',
            durationMs: 600_000,
            targetTime: null,
            allowsOverrun: false,
            look,
          });
          if (!made.ok) throw new Error(made.message);
          for (const type of ['startTimer', 'showAudienceTimer'] as const)
            await engine.dispatch({ type, timerId: made.id });
        },
        { ...DEFAULT_TIMER_LOOK, stage: true, label: 'Placeholder begins in', ...look },
      );
    let come: () => void = () => undefined;
    let asked = 0;
    let coming = Promise.resolve();
    await tablet.page.route(/(?:mukta|oswald)[^/]*\.woff2?$/u, async (route) => {
      asked++;
      await coming;
      await route.continue();
    });
    const label = tablet.page.getByTestId('audience-timer-label');
    const family = () => label.evaluate((e) => getComputedStyle(e).fontFamily);
    for (const [digits, font] of [
      ['letters', 'Mukta'],
      ['sand', 'Oswald'],
    ] as const) {
      asked = 0;
      coming = new Promise((done) => (come = done));
      await up({ digits, font });
      if (digits === 'letters')
        await pairByQr(tablet.page, base, await pairingCode(win, 'stage', 'Placeholder tablet'), '/stage');
      await expect(label).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => asked, 'its font is asked for, and on its way').toBeGreaterThan(0);
      // Faded in, and well before a browser gives a font up by itself.
      await expect
        .poll(() =>
          label.evaluate((e) => {
            let there = 1;
            for (let at: Element | null = e; at; at = at.parentElement)
              there *= Number(getComputedStyle(at).opacity);
            return there;
          }),
        )
        .toBe(1);
      const words = decodePng(await label.screenshot());
      let light = 0;
      for (let i = 0; i < words.rgba.length; i += 4) if ((words.rgba[i] ?? 0) > 150) light++;
      expect(light / (words.rgba.length / 4), `${digits}: the words are seen`).toBeGreaterThan(0.02);
      expect(await family()).not.toContain(font);
      await tablet.page.screenshot({ path: test.info().outputPath(`${digits}-before.png`) });
      come();
      await expect.poll(family).toContain(font);
      await tablet.page.screenshot({ path: test.info().outputPath(`${digits}-with-its-font.png`) });
      expect(
        await tablet.page.evaluate(
          (font) =>
            Array.from(document.fonts).some(
              (f) => f.family.replace(/"/gu, '') === font && f.status === 'loaded',
            ),
          font,
        ),
      ).toBe(true);
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'hideAudienceTimer' }),
      );
      await expect(label).toHaveCount(0);
    }
  } finally {
    await tablet.close();
    await app.close();
  }
});
