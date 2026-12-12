import type { Page } from '@playwright/test';

/**
 * A side column's surface as Saral, the default Layout, draws it (alpha.28 UI P2, src/renderer/src/operator/
 * layout-left.css; the art director's ruling, 95/5): the look's own surface warmed 5 % toward its next colour (bhagwa),
 * mixed in oklab. The page resolves that very mix of the two colours, so it is written as getComputedStyle writes the
 * column's own.
 */
export const saralSide = (win: Page, surface: string, warm: string): Promise<string> =>
  win.evaluate(
    ({ surface, warm }) => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = `color-mix(in oklab, ${surface} 95%, ${warm} 5%)`;
      document.body.append(probe);
      const drawn = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return drawn;
    },
    { surface, warm },
  );
