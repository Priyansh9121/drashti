import type { Page } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { expect, test } from '@playwright/test';
import { CHAT_API } from '../../../src/shared/phones/chat';
import {
  apiCall,
  device,
  type Engine,
  NETWORK_ENV,
  networkOn,
  pairByQr,
  pairingCode,
  pairToken,
} from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { addPhoneDeck, putUpFromComputer } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * The phone remote's second look pass (alpha.27, the owner's "please fix all UI issues", ui-phones12): what phone-fit's
 * sweep (nothing cut, over another, or too small) cannot see. A PDF up from the computer; Safari's engine and Chrome's.
 * - A PowerPoint's or a PDF's page tiles read "1 ·": their pages have no label, their group no name.
 * - The phone's one clear read "Slide", alone with no row of clears around it to say what it does.
 * - The Chat tab's unread count stood at the tab's own corner, 20-40 px off its icon (on a tablet's side tab, far
 *   from its word). Someone else's message, not read yet.
 * - In the Playlist, a PowerPoint's row and its page's row had their LIVE 4 px apart.
 * - A phone held sideways had its three tabs two by two, Chat alone under Show.
 */

test.use({ actionTimeout: 20_000 });

const box = (p: Page, selector: string) =>
  p.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
  }, selector);

for (const engine of ['webkit', 'chromium'] as const satisfies readonly Engine[])
  test(`the phone remote’s look (${engine === 'webkit' ? 'Safari’s' : 'Chrome’s'} engine): a PDF’s page tiles numbered alone, Clear slide in words, the unread count at the Chat icon or word, LIVE lined up in the Playlist, a sideways phone’s tabs in one row`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp(NETWORK_ENV);
    const phone = await device(engine);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const show = await setUpPlaceholderShow(win);
      const deck = await addPhoneDeck(win, show.playlistId);
      await putUpFromComputer(win, show.playlistId, deck.itemId);
      const { port, base } = await networkOn(win);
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

      // In the chat with a name of its own; then, back on Show, someone else's message, not read yet: the Chat tab's
      // count at its icon's top right corner.
      await p.getByTestId('remote-tab-chat').click();
      await p.getByTestId('chat-name').fill('Placeholder phone');
      await p.getByTestId('chat-name-save').click();
      await expect(p.getByTestId('chat-text-box')).toBeVisible();
      await p.getByTestId('remote-tab-show').click();
      const chatter = await pairToken(win, port, 'remote', 'Placeholder chat script');
      expect(
        (
          await apiCall(port, CHAT_API.name, {
            method: 'POST',
            token: chatter,
            body: { name: 'Placeholder' },
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await apiCall(port, CHAT_API.send, {
            method: 'POST',
            token: chatter,
            body: { text: 'Placeholder message' },
          })
        ).status,
      ).toBe(200);
      const unread = p.getByTestId('remote-tab-chat').getByTestId('chat-unread');
      await expect(unread).toHaveText(/^1/u);
      // Measure the resting badge after its approved finite arrival, without finishing or cancelling it.
      await settled(p);
      const icon = await box(p, '[data-testid="remote-tab-chat"] svg');
      const count = await box(p, '[data-testid="remote-tab-chat"] [data-testid="chat-unread"]');
      if (!icon || !count) throw new Error('No Chat icon or count');
      const iconMiddle = (icon.left + icon.right) / 2;
      expect(count.left, 'the count starts right of the icon’s middle').toBeGreaterThanOrEqual(
        iconMiddle - 0.5,
      );
      expect(count.left, 'the count starts at the icon, not off it').toBeLessThanOrEqual(icon.right + 0.5);
      expect(count.top, 'the count at the icon’s top').toBeLessThanOrEqual(icon.top + 0.5);

      // The Playlist: the PowerPoint's row and its live page's row have their LIVE at one place.
      await p.getByTestId('remote-tab-playlist').click();
      await p.getByTestId('remote-playlist').selectOption(show.playlistId);
      const liveRight = (testId: string) =>
        p.evaluate((id) => {
          const badge = document.querySelector(`[data-testid="${id}"][data-live="true"]`)?.lastElementChild;
          return badge?.textContent.includes('Live') ? badge.getBoundingClientRect().right : null;
        }, testId);
      await expect.poll(() => liveRight('remote-item')).not.toBeNull();
      await expect.poll(() => liveRight('remote-row')).not.toBeNull();
      const group = await liveRight('remote-item');
      const page = await liveRight('remote-row');
      expect(
        Math.abs((group ?? 0) - (page ?? 0)),
        'LIVE on the PowerPoint’s row and on its page’s',
      ).toBeLessThanOrEqual(0.5);
      await p.getByTestId('remote-tab-show').click();

      // Held sideways: its three tabs in one row at its side.
      await p.setViewportSize({ width: 844, height: 390 });
      await expect(p.getByTestId('remote')).toHaveAttribute('data-layout', 'sideways');
      const tops = await p
        .locator('[data-testid^="remote-tab-"]')
        .evaluateAll((tabs) => tabs.map((t) => Math.round(t.getBoundingClientRect().top)));
      expect(tops).toHaveLength(3);
      expect(new Set(tops).size, `the tabs' tops: ${tops.join(', ')}`).toBe(1);

      // A tablet upright: the count after the side tab's word, on its line.
      await p.setViewportSize({ width: 768, height: 1024 });
      await expect(p.getByTestId('remote')).toHaveAttribute('data-layout', 'wide');
      const side = await p.getByTestId('remote-side-chat').evaluate((tab) => {
        const word = [...tab.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
        const count = tab.querySelector('[data-testid="chat-unread"]')?.getBoundingClientRect();
        if (!word || !count) return null;
        const range = document.createRange();
        range.selectNodeContents(word);
        const w = range.getBoundingClientRect();
        return {
          gap: count.left - w.right,
          off: (count.top + count.bottom) / 2 - (w.top + w.bottom) / 2,
        };
      });
      expect(side, 'the side tab’s word and count').not.toBeNull();
      expect(side?.gap ?? -1, 'the count just after the word').toBeGreaterThanOrEqual(0);
      expect(side?.gap ?? 99, 'the count just after the word').toBeLessThanOrEqual(12);
      expect(Math.abs(side?.off ?? 99), 'the count on the word’s line').toBeLessThanOrEqual(2);
    } finally {
      await phone.close();
      await app.close();
    }
  });
