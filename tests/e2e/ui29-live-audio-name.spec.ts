import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * "Live: Audio" in the top bar names the sound (the lead's ruling of 16 Dec 2026, option 1 for top-bar-still:60): where
 * the top bar has too little room the sound's part gives way, wholly, before any tool folds, and its name stays
 * reachable, in the line's tooltip or accessible name. Here, in Pro Mode at CI's 1024 × 645 (where it gives way) and at
 * 1280 × 720 (where it has room): the sound's name is in what a screen reader reads of the live line, inside its polite
 * live region, so it is said as the sound goes live; and where its words are not drawn, pointing at the line shows it.
 * Placeholder names only.
 */

const SOUND = 'Placeholder evening bhajan';

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

for (const size of [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const)
  test(`the sound on the audio layer is named to a screen reader and on pointing at its line, at ${String(size.width)} × ${String(size.height)}`, async () => {
    test.setTimeout(90_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const status = win.getByTestId('header-states').getByTestId('live-status');
      await expect(status.getByTestId('live-text')).toHaveText('Nothing live');
      await dispatch(win, {
        type: 'playAudio',
        audio: { id: 'placeholder-a', title: SOUND, mediaId: null, volume: 1, loop: true },
      });
      await expect(status.getByTestId('live-text')).toHaveText('Live: Audio');
      // Said: the live line is a polite live region, and the sound's name is in what the accessibility tree has of it.
      await expect(status).toHaveAttribute('aria-live', 'polite');
      const read = await status.ariaSnapshot();
      expect(read, `what a screen reader has of the live line:\n${read}`).toContain(SOUND);
      // Shown: drawn in the line, or else in the line's tooltip on pointing at it.
      const drawn = await status.evaluate((el, name) => {
        for (const node of el.querySelectorAll<HTMLElement>('*')) {
          if (
            ![...node.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.includes(name))
          )
            continue;
          const box = node.getBoundingClientRect();
          const style = getComputedStyle(node);
          if (box.width > 8 && box.height > 0 && style.visibility === 'visible' && Number(style.opacity) > 0)
            return true;
        }
        return false;
      }, SOUND);
      // At 1024 the sound's part gave way (option 1), so the name is not drawn: that is the case to read.
      const givenWay = (await win.locator('[data-header-sound-hidden]').count()) > 0;
      if (size.width === 1024)
        expect({ givenWay, drawn }, 'at 1024 the sound’s part gives way').toEqual({
          givenWay: true,
          drawn: false,
        });
      if (!drawn) {
        await status.getByTestId('live-text').hover();
        await expect(win.getByRole('tooltip'), 'the line’s tooltip names the sound').toContainText(SOUND);
      }
    } finally {
      await app.close();
    }
  });
