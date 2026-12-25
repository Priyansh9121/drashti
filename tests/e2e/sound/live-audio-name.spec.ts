import { expectLiveWords } from '../helpers/seeing/live-words';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Audio beside the visible LIVE badge names the sound (the lead's ruling of 16 Dec 2026, option 1 for top-bar-still:60): where
 * the top bar has too little room the sound's part gives way, wholly, before any tool folds, and its name stays
 * reachable, in the line's tooltip or accessible name. Console moved tools to its rail, so the sound now has room at
 * both 1024 × 645 and 1280 × 720: the sound's name is in what a screen reader reads of the live line, inside its polite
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
      await expectLiveWords(win, 'Audio');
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
      // E8: the old horizontal tools forced this sound away at 1024; the approved rail leaves it visible.
      const givenWay = (await win.locator('[data-header-sound-hidden]').count()) > 0;
      if (size.width === 1024)
        expect({ givenWay, drawn }, 'Console rail leaves room for the named sound at 1024').toEqual({
          givenWay: false,
          drawn: true,
        });
      if (!drawn) {
        await status.getByTestId('live-text').hover();
        await expect(win.getByRole('tooltip'), 'the line’s tooltip names the sound').toContainText(SOUND);
      } else {
        const label = status.getByTestId('audio-status').getByText(SOUND, { exact: true });
        await expect(label).toBeVisible();
        if (await label.evaluate((el) => el.scrollWidth > el.clientWidth)) {
          await label.hover();
          const tooltip = win.getByRole('tooltip').filter({ hasText: SOUND });
          await expect(tooltip, 'a shortened visible sound names itself on pointing').toBeVisible();
          await expect(tooltip).toContainText(SOUND);
        }
      }
    } finally {
      await app.close();
    }
  });
