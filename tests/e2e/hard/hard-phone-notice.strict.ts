import { expect, test } from '@playwright/test';
import { device, type Engine, NETWORK_ENV, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { addPhoneDeck } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * A press Drashti refuses is told in words on the phone, and to press again: the show's buttons stay to the pixel as the
 * words come and go, and none is under them, upright and across, however long the words (alpha.31).
 * A31_OUT=<folder> keeps a picture of each.
 */

const LONG =
  'આ દબાવ્યું તે પહેલાં જ શો આગળ વધી ગયો હતો, એટલે કંઈ બદલાયું નથી. હજી પણ જોઈતું હોય તો ફરીથી દબાવો, અને જરૂર પડે તો કમ્પ્યુટર પાસે બેઠેલા ભાઈને પૂછો.';
const SIZES = [
  [390, 844],
  [360, 640],
  [844, 390],
  [740, 360],
  [820, 1180],
  [1180, 820],
] as const;

/** A phone with a deck live, whose Clear slide and Next Drashti refuses in LONG. */
async function refusedPhone(engine: Engine) {
  const { app } = await launchApp(NETWORK_ENV);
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
  const phone = await device(engine);
  const { page } = phone;
  // Before any page: the first time Playwright's iPhone grows, a page there keeps its old height for every tap.
  await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] });
  await pairByQr(
    page,
    `http://127.0.0.1:${(await networkOn(win)).port}`,
    await pairingCode(win, 'remote', 'Placeholder phone'),
    '/remote',
  );
  for (const press of ['clear/slide', 'trigger/next'])
    await page.route(`**/api/v1/${press}`, (route) =>
      route.fulfill({ status: 409, json: { ok: false, message: LONG } }),
    );
  /** Each button's place, and whether a finger on its middle would press it. */
  const places = (buttons: string[]) =>
    page.evaluate(
      (ids) =>
        ids.map((id) => {
          const button = document.querySelector(`[data-testid="${id}"]`);
          if (!button) return `${id}: not there`;
          const r = button.getBoundingClientRect();
          const under = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          const what =
            under?.outerHTML.slice(0, 80) ??
            `nothing, the window ${String(innerWidth)} x ${String(innerHeight)}`;
          return `${id}: ${[r.x, r.y, r.width, r.height].join(' ')}${button.contains(under) ? '' : `, covered by ${what}`}`;
        }),
      buttons,
    );
  return {
    win,
    page,
    places,
    said: page.getByRole('alert').filter({ hasText: LONG }),
    picture: async (name: string) => {
      const out = process.env['A31_OUT'];
      if (out) await page.screenshot({ path: `${out}/notice-${engine}-${name}.png` });
    },
    close: async () => {
      await phone.close();
      await app.close();
    },
  };
}

for (const engine of ['chromium', 'webkit'] as const)
  test(`a refused press moves none of the phone’s show buttons, and its words lie over none (${engine})`, async () => {
    test.setTimeout(180_000);
    const { page, places, said, picture, close } = await refusedPhone(engine);
    try {
      const buttons = ['remote-clear-slide', 'remote-back', 'remote-next-button'];
      for (const [width, height] of SIZES) {
        const at = `${String(width)} x ${String(height)}`;
        await page.setViewportSize({ width, height });
        const clear = page.getByTestId('remote-clear-slide');
        // The page is laid out anew for each size: its places are taken once they stand still.
        let before: string[] = [];
        await expect(async () => {
          await clear.scrollIntoViewIfNeeded({ timeout: 2000 });
          const was = before;
          before = await places(buttons);
          expect(before).toEqual(was);
        }).toPass({ timeout: 20_000 });
        expect(before.join('\n'), at).not.toMatch(/covered|not there/u);
        await clear.click();
        await expect(said, at).toBeVisible();
        expect.soft(await places(buttons), `${at}, with the words up`).toEqual(before);
        await picture(at);
        await said.getByRole('button').click();
        await expect(said, at).toBeHidden();
        expect.soft(await places(buttons), `${at}, the words gone again`).toEqual(before);
      }
    } finally {
      await close();
    }
  });

test('the words begin below a phone’s notch, and lie over a chat message come in the same moment: both can be closed', async () => {
  test.setTimeout(180_000);
  // Only Chrome's engine can be told an iPhone's insets (phone-notch.spec.ts).
  const { win, page, places, said, picture, close } = await refusedPhone('chromium');
  try {
    const cdp = await page.context().newCDPSession(page);
    for (const { size, insets } of [
      { size: { width: 844, height: 390 }, insets: { top: 0, right: 47, bottom: 21, left: 47 } },
      { size: { width: 390, height: 844 }, insets: { top: 47, right: 0, bottom: 34, left: 0 } },
    ]) {
      const at = `${String(size.width)} x ${String(size.height)} with a notch`;
      await page.setViewportSize(size);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await page.getByTestId('remote-next-button').click();
      await expect(said, at).toBeVisible();
      const box = await said.boundingBox();
      await picture(at);
      expect.soft(box?.y, `${at}: the words’ top`).toBeGreaterThanOrEqual(insets.top);
      expect.soft(box?.x, `${at}: the words’ left`).toBeGreaterThanOrEqual(insets.left);
      await said.getByRole('button').click();
      await expect(said, at).toBeHidden();
    }
    // Off the Show tab a chat message has a banner over the same header.
    await page.getByTestId('remote-tab-playlist').click();
    const buttons = ['remote-back', 'remote-next-button'];
    const before = await places(buttons);
    expect(
      (await win.evaluate(() => (globalThis as PageGlobals).drashti.chat.send('Placeholder message'))).ok,
    ).toBe(true);
    const banner = page.getByTestId('chat-banner');
    await expect(banner).toBeVisible();
    await page.getByTestId('remote-next-button').click();
    await expect(said).toBeVisible();
    await picture('with a chat message');
    expect.soft(await places(buttons), 'with both up').toEqual(before);
    // The words are on top, so theirs is the button a finger reaches; under them the message's own.
    await said.getByRole('button').click();
    await expect(said).toBeHidden();
    await expect(banner, 'the chat message, there once the words are closed').toBeVisible();
    await page.getByTestId('chat-banner-close').click();
    await expect(banner).toBeHidden();
    expect.soft(await places(buttons), 'both closed').toEqual(before);
  } finally {
    await close();
  }
});
