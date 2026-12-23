import { expect, test } from '@playwright/test';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from './devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { addPhoneDeck } from './phone-deck';
import { setUpPlaceholderShow } from './placeholder-show';

/*
 * A press Drashti refuses is told in words on the phone, and to press again: the show's buttons stay to the pixel as the
 * words come and go, and none is under them, upright and across, however long the words (alpha.31).
 */

const LONG =
  'આ દબાવ્યું તે પહેલાં જ શો આગળ વધી ગયો હતો, એટલે કંઈ બદલાયું નથી. હજી પણ જોઈતું હોય તો ફરીથી દબાવો, અને જરૂર પડે તો કમ્પ્યુટર પાસે બેઠેલા ભાઈને પૂછો.';
const BUTTONS = ['remote-clear-slide', 'remote-back', 'remote-next-button'];
const SIZES = [
  [390, 844],
  [360, 640],
  [844, 390],
  [740, 360],
  [820, 1180],
  [1180, 820],
] as const;

test('a refused press moves none of the phone’s show buttons, and its words lie over none', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    const deck = await addPhoneDeck(win, show.playlistId);
    const up = await win.evaluate(
      ({ deck, playlistId }) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId: deck.deckId,
          slideIndex: 1,
          playlist: { playlistId, itemId: deck.itemId },
        }),
      { deck, playlistId: show.playlistId },
    );
    expect(up.ok).toBe(true);
    const phone = await device('chromium');
    try {
      const { page } = phone;
      await pairByQr(
        page,
        `http://127.0.0.1:${(await networkOn(win)).port}`,
        await pairingCode(win, 'remote', 'Placeholder phone'),
        '/remote',
      );
      await page.route('**/api/v1/clear/slide', (route) =>
        route.fulfill({ status: 409, json: { ok: false, message: LONG } }),
      );
      const said = page.getByRole('alert').filter({ hasText: LONG });
      /** Each button's place, and whether a finger on its middle would press it. */
      const places = () =>
        page.evaluate(
          (ids) =>
            ids.map((id) => {
              const button = document.querySelector(`[data-testid="${id}"]`);
              if (!button) return `${id}: not there`;
              const r = button.getBoundingClientRect();
              const under = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              return `${id}: ${[r.x, r.y, r.width, r.height].join(' ')}${button.contains(under) ? '' : ', covered'}`;
            }),
          BUTTONS,
        );
      for (const [width, height] of SIZES) {
        const at = `${String(width)} x ${String(height)}`;
        await page.setViewportSize({ width, height });
        const clear = page.getByTestId('remote-clear-slide');
        // The page is laid out anew for each size: its places are taken once they stand still.
        let before: string[] = [];
        await expect(async () => {
          await clear.scrollIntoViewIfNeeded({ timeout: 2000 });
          const was = before;
          before = await places();
          expect(before).toEqual(was);
        }).toPass({ timeout: 20_000 });
        expect(before.join('\n'), at).not.toMatch(/covered|not there/u);
        await clear.click();
        await expect(said, at).toBeVisible();
        expect.soft(await places(), `${at}, with the words up`).toEqual(before);
        if (process.env['A31_OUT'])
          await page.screenshot({ path: `${process.env['A31_OUT']}/notice-${at}.png` });
        await said.getByRole('button').click();
        await expect(said, at).toBeHidden();
        expect.soft(await places(), `${at}, the words gone again`).toEqual(before);
      }
    } finally {
      await phone.close();
    }
  } finally {
    await app.close();
  }
});
