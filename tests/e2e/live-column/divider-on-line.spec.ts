import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * A Pro Mode column's divider is on its column's line whatever width the window last said it had (sc-a11y-2, 16 Dec
 * 2026): reh1's Mac had a11y-display:72's "Pro Mode at 200%" find Oops (F9) and the levels' Sound on under the LIVE
 * column's divider, its 25 px target still where the line was before the zoom (940 px into a grid already 960 px wide,
 * its LIVE column's line at 620). The divider stood at a width in pixels from the window's last resize event, which a
 * busy page gets a frame or more late, while the grid's own lines move at once. Here the grid is made narrower than the
 * window, in one task with no frame and no resize event, as it was for that moment: its divider must be on its line.
 */

interface Place {
  divider: number;
  line: number;
  grid: number;
}

test('the LIVE column’s divider is on the LIVE column’s line when the grid is narrower than the window it last heard of', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    // Console's approved minimum is1008; keep the original300px shrink wholly above that floor.
    await win.setViewportSize({ width: 1440, height: 720 });
    await operatorReady(win);
    const [before, narrowed] = await win.evaluate((): [Place | null, Place | null] => {
      const place = (): Place | null => {
        const grid = document.querySelector('[data-testid="arrangement-grid"]');
        const divider = document.querySelector('[data-arrangement-divider="live"]');
        const live = document.querySelector('[data-testid="column-right"]');
        if (!grid || !divider || !live) return null;
        const at = grid.getBoundingClientRect();
        const back = divider.hasAttribute('data-arrangement-line-back') ? 1 : 0;
        return {
          divider: Math.round(divider.getBoundingClientRect().left - at.left) + back,
          line: Math.round(live.getBoundingClientRect().left - at.left),
          grid: Math.round(at.width),
        };
      };
      const first = place();
      // The grid's holder 300 px narrower, the window as it was: no resize event, no frame, until it is put back.
      const holder = document.querySelector<HTMLElement>('[data-testid="arrangement-grid"]')?.parentElement;
      if (!holder) return [first, null];
      const was = holder.style.paddingRight;
      holder.style.paddingRight = '300px';
      const second = place();
      holder.style.paddingRight = was;
      return [first, second];
    });
    expect(before, 'the LIVE column and its divider').not.toBeNull();
    expect(before?.divider, 'as it opened').toBe(before?.line);
    expect(narrowed?.grid, 'the grid narrower than the window').toBe((before?.grid ?? 0) - 300);
    expect(narrowed?.divider, 'the LIVE divider on the LIVE column’s line').toBe(narrowed?.line);
  } finally {
    await app.close();
  }
});
