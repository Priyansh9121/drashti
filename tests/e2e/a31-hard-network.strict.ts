import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { BadWifi } from './bad-wifi';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from './devices';
import { launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { addPhoneDeck } from './phone-deck';
import { setUpPlaceholderShow } from './placeholder-show';

/*
 * The mandir's Wi-Fi at its worst (alpha.31's hard tests), by hand, through the heavy lane: the real Drashti, a real
 * phone page, and between them a small proxy on this computer that loses, delays and breaks (bad-wifi.ts). After each
 * fault the phone shows what LIVE shows, no press is done twice, none undoes what the operator did meanwhile.
 * A31_SEED=<n> repeats a run's chance.
 */

const SEED = Number(process.env['A31_SEED'] ?? 31);

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** The deck's page on the screens, as the engine says (null: none). */
const slideUp = (win: Page) =>
  win.evaluate(
    async () =>
      (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slideIndex ?? null,
  );

async function phoneOverBadWifi() {
  console.log(`BAD-WIFI seed ${SEED}`);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win);
  const deck = await addPhoneDeck(win, show.playlistId);
  const { port } = await networkOn(win);
  const wifi = new BadWifi(port, SEED);
  const base = `http://127.0.0.1:${await wifi.listen()}`;
  const operatorShows = async (slideIndex: number) => {
    const done = await dispatch(win, {
      type: 'goLive',
      presentationId: deck.deckId,
      slideIndex,
      playlist: { playlistId: show.playlistId, itemId: deck.itemId },
    });
    expect(done.ok, `the operator puts page ${slideIndex + 1} up`).toBe(true);
  };
  await operatorShows(1);
  const phone = await device('chromium');
  await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
  await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
  const phoneShows = (slideIndex: number, timeout = 20_000) =>
    expect(
      phone.page.getByTestId('remote-slide').nth(slideIndex),
      `the phone shows page ${slideIndex + 1} as LIVE does`,
    ).toHaveAttribute('data-live', 'true', { timeout });
  await phoneShows(1);
  return {
    win,
    page: phone.page,
    wifi,
    operatorShows,
    phoneShows,
    close: async () => {
      await phone.close();
      await wifi.close();
      await app.close();
    },
  };
}

test('a phone’s Back, tapped page and Clear pressed while the Wi-Fi is broken never undo what the operator did meanwhile', async () => {
  test.setTimeout(180_000);
  const t = await phoneOverBadWifi();
  try {
    const presses = [
      {
        name: 'Back',
        path: '/trigger/back',
        press: () => t.page.getByTestId('remote-back').click(),
        says: false,
      },
      {
        name: 'a tapped page',
        path: '/trigger/slide',
        press: () => t.page.getByTestId('remote-slide').nth(0).click(),
        says: true,
      },
      {
        name: 'Clear slide',
        path: '/clear/slide',
        press: () => t.page.getByTestId('remote-clear-slide').click(),
        says: true,
      },
    ];
    for (const { name, path, press, says } of presses) {
      await t.operatorShows(1);
      await t.phoneShows(1);
      const sent = t.page.waitForRequest((r) => r.url().endsWith(path));
      const answered = t.page.waitForResponse((r) => r.url().endsWith(path), { timeout: 60_000 });
      t.wifi.goAway();
      await press();
      await sent;
      await t.operatorShows(2);
      // A Clear slide is still done when the page is at most 2 s behind (show-engine.ts, CLEAR_WITHIN_MS).
      await letTimePass(t.win, 2500, 'the phone’s press is late, not only a moment behind');
      t.wifi.comeBack();
      await answered;
      expect(await slideUp(t.win), `${name}, late, took back the operator’s page`).toBe(2);
      await t.phoneShows(2);
      if (says)
        await expect(t.page.getByText('The show had moved on before this came through')).toBeVisible();
      // The same press over a good Wi-Fi is done.
      await press();
      await expect.poll(() => slideUp(t.win), `${name}, pressed again`).not.toBe(2);
    }
  } finally {
    await t.close();
  }
});

test('a phone’s Clear and Back are done though a lower third, a message or black-out came between seeing and pressing', async () => {
  test.setTimeout(180_000);
  const t = await phoneOverBadWifi();
  try {
    for (const [name, id] of [
      ['Back', 'remote-back'],
      ['Clear slide', 'remote-clear-slide'],
    ] as const) {
      await t.operatorShows(1);
      await t.phoneShows(1);
      t.wifi.goAway();
      const sent = t.page.waitForRequest((r) => r.method() === 'POST');
      const answered = t.page.waitForResponse((r) => r.request().method() === 'POST', { timeout: 60_000 });
      await t.page.getByTestId(id).click();
      await sent;
      for (const other of [
        { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder words' } },
        { type: 'hideMessage', messageId: 'placeholder' },
        { type: 'setBlackout', on: true },
        { type: 'setBlackout', on: false },
      ])
        expect((await dispatch(t.win, other)).ok).toBe(true);
      t.wifi.comeBack();
      const said = await (await answered).text();
      const after = name === 'Back' ? 0 : null;
      expect(await slideUp(t.win), `the phone’s ${name} was lost, and answered ${said}`).toBe(after);
      // The next round begins once the phone has seen this one: else its next press is an old one, rightly refused.
      if (after !== null) await t.phoneShows(after);
    }
  } finally {
    await t.close();
  }
});

test('a phone says within 16 seconds that its Wi-Fi is gone, and shows LIVE within 20 seconds of its return', async () => {
  test.setTimeout(240_000);
  const t = await phoneOverBadWifi();
  try {
    for (const seconds of [1, 20, 45]) {
      await t.operatorShows(1);
      await t.phoneShows(1);
      t.wifi.goAway();
      const gone = Date.now();
      await t.operatorShows(2);
      if (seconds >= 20) {
        await expect(
          t.page.getByTestId('connection'),
          'the phone says Connected over an old page',
        ).not.toHaveText('Connected', { timeout: 16_000 });
        console.log(`BAD-WIFI ${seconds} s: said so after ${((Date.now() - gone) / 1000).toFixed(1)} s`);
      }
      await letTimePass(
        t.page,
        Math.max(0, seconds * 1000 - (Date.now() - gone)),
        `the Wi-Fi is broken ${seconds} s`,
      );
      t.wifi.comeBack();
      const back = Date.now();
      await t.phoneShows(2);
      await expect(t.page.getByTestId('connection')).toHaveText('Connected');
      console.log(`BAD-WIFI ${seconds} s: LIVE again after ${((Date.now() - back) / 1000).toFixed(1)} s`);
    }
  } finally {
    await t.close();
  }
});

test('a phone that slept shows LIVE within 10 seconds of waking', async () => {
  test.setTimeout(240_000);
  const t = await phoneOverBadWifi();
  try {
    const cdp = await t.page.context().newCDPSession(t.page);
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    // Asleep, its radio off: Drashti lets its connection go, and the phone is never told.
    t.wifi.goAway();
    await t.operatorShows(2);
    // 60 s: the network's own next try, which would tell the phone, is then 40 s away (at 51 s and 102 s).
    await letTimePass(t.win, 60_000, 'the phone sleeps past two of Drashti’s beats');
    t.wifi.comeBack();
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    const woke = Date.now();
    await t.phoneShows(2, 10_000);
    console.log(`BAD-WIFI asleep 60 s: LIVE again after ${((Date.now() - woke) / 1000).toFixed(1)} s`);
  } finally {
    await t.close();
  }
});

test('four tablets behind one router, opened in the same moment, each show the stage: no file of the page is refused', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  const first = await device('chromium', 'iPad (gen 7) landscape');
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    const base = `http://127.0.0.1:${(await networkOn(win)).port}`;
    await pairByQr(first.page, base, await pairingCode(win, 'stage', 'Placeholder tablet'), '/stage');
    await expect(first.page.getByTestId('stage-view')).toBeVisible();
    // The pairing alone goes with each: none of the files, as on a tablet that opens it for the first time.
    const paired = await first.context.storageState();
    const tablets = await Promise.all(
      Array.from({ length: 4 }, async () => {
        const context = await first.browser.newContext({ storageState: paired });
        const answers: number[] = [];
        context.on('response', (r) => answers.push(r.status()));
        return { page: await context.newPage(), answers };
      }),
    );
    await Promise.all(tablets.map(({ page }) => page.goto(`${base}/stage`)));
    await Promise.allSettled(
      tablets.map(({ page }) =>
        page.getByTestId('stage-view').waitFor({ state: 'visible', timeout: 15_000 }),
      ),
    );
    const seen = await Promise.all(
      tablets.map(async ({ page, answers }) => ({
        files: answers.length,
        refused: answers.filter((status) => status === 429).length,
        stage: await page.getByTestId('stage-view').isVisible(),
      })),
    );
    console.log(`TABLETS ${JSON.stringify(seen)}`);
    expect(seen.map(({ refused, stage }) => ({ refused, stage }))).toEqual(
      seen.map(() => ({ refused: 0, stage: true })),
    );
  } finally {
    await first.close();
    await app.close();
  }
});
