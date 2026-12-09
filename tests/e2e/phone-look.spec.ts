import { expect, test } from '@playwright/test';
import { device, type Engine, NETWORK_ENV, networkOn, pairByQr, pairingCode } from './devices';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { addPhoneDeck, putUpFromComputer } from './phone-deck';
import { setUpPlaceholderShow } from './placeholder-show';

/*
 * The phone remote's second look pass (alpha.27, the owner's "please fix all UI issues", ui-phones12): what phone-fit's
 * sweep (nothing cut, over another, or too small) cannot see. A PDF up from the computer; Safari's engine and Chrome's.
 * - A PowerPoint's or a PDF's page tiles read "1 ·": their pages have no label, their group no name.
 * - The phone's one clear read "Slide", alone with no row of clears around it to say what it does.
 */

test.use({ actionTimeout: 20_000 });

for (const engine of ['webkit', 'chromium'] as const satisfies readonly Engine[])
  test(`the phone remote’s look (${engine === 'webkit' ? 'Safari’s' : 'Chrome’s'} engine): a PDF’s page tiles numbered alone, Clear slide in words`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp(NETWORK_ENV);
    const phone = await device(engine);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const show = await setUpPlaceholderShow(win);
      const deck = await addPhoneDeck(win, show.playlistId);
      await putUpFromComputer(win, show.playlistId, deck.itemId);
      const { base } = await networkOn(win);
      const p = phone.page;
      await p.setViewportSize({ width: 390, height: 844 });
      await pairByQr(p, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      await expect(p.getByTestId('remote-next-button')).toBeVisible();

      // The PDF's page tiles: its number alone (an imported PDF's pages have no label, its group no name).
      await expect(p.getByTestId('remote-slide')).toHaveCount(deck.pages);
      const captions = await p
        .getByTestId('remote-slide')
        .evaluateAll((tiles) => tiles.map((t) => t.lastElementChild?.children[1]?.textContent.trim() ?? ''));
      expect(captions).toEqual(Array.from({ length: deck.pages }, (_, i) => String(i + 1)));
      // The phone's one clear, in words.
      await expect(p.getByTestId('remote-clear-slide')).toHaveText('Clear slide');
    } finally {
      await phone.close();
      await app.close();
    }
  });
