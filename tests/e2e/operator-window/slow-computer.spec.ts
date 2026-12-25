import { expect, test, type Page } from '@playwright/test';
import { letTimePass, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';

/*
 * alpha.31, the owner: "We want the best app, which also shouldnt lag, shouldnt get stuck … older PCs can't handle it."
 * On a computer that draws slowly (<html data-perf="light">, render/warm-up/capability.ts) the big showpieces stay off, and
 * words that say work is running stand still at their full strength. On any other the same press plays them. Placeholder names only.
 */
type Seen = typeof globalThis & { played31?: number };

async function drawn(win: Page) {
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.playlists.create('Placeholder list', null, false);
    await d.engine.dispatch({ type: 'clearAll' });
    (globalThis as Seen).played31 = 0;
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLCanvasElement && node.dataset['showpiece31'])
            (globalThis as Seen).played31 = ((globalThis as Seen).played31 ?? 0) + 1;
    }).observe(document.body, { childList: true });
  });
  const row = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder list' });
  await expect(row).toBeVisible();
  // The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/movement/motion.ts).
  await letTimePass(win, 900, 'the window’s own quiet after the show changed');
  const light = await win.evaluate(() => {
    const said = document.createElement('span');
    said.dataset['working31'] = '';
    said.style.setProperty('--work-base31', 'rgb(1, 2, 3)');
    said.innerHTML = '<span>Converting…</span><span data-work-light31=""><i></i></span>';
    document.body.append(said);
    const [words, band] = said.children;
    const seen = {
      band: band ? getComputedStyle(band).display : null,
      quieter: words ? getComputedStyle(words).color === 'rgb(1, 2, 3)' : null,
    };
    said.remove();
    return seen;
  });
  await row.click({ button: 'right' });
  await win.getByRole('menuitem', { name: 'Delete…' }).click();
  await win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row).toHaveCount(0);
  await letTimePass(win, 300, 'the dust, where there is any');
  return { light, played: await win.evaluate(() => (globalThis as Seen).played31) };
}

for (const perf of ['light', 'capable'] as const)
  test(`a ${perf} computer: ${perf === 'light' ? 'no showpiece, no light over the words' : 'both, as made'}`, async () => {
    const { app, win } = await launchMotionApp({
      DRASHTI_TEST_MOTION_AT_START: 'lively',
      DRASHTI_TEST_PERFORMANCE: perf,
    });
    try {
      await expect(win.locator('html')).toHaveAttribute('data-perf', perf);
      const seen = await drawn(win);
      expect(seen.light).toEqual(
        perf === 'light' ? { band: 'none', quieter: false } : { band: 'block', quieter: true },
      );
      expect(seen.played).toBe(perf === 'light' ? 0 : 1);
    } finally {
      await app.close();
    }
  });
