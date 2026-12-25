import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import { lowerThirdInputSchema } from '../../../src/shared/lower-thirds/lower-thirds';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { setMovement } from '../helpers/shows/placeholder-slides';

/*
 * A Standard alpha.29 template saved with a Pro animation, on a real screen (SC-RVSEAM finding 7): it keeps its own
 * Standard tier and draws its own look for as long as it is up. It took the animation's Pro tier before, and as it has
 * no loop of its own its scene had no frame to draw: the screen went blank when its in ended. Placeholder words only.
 */
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** Each frame for this long: the template's screen phase, its tier and whether its scene is drawn, or none. */
const watch = (out: Page, ms: number) =>
  out.evaluate(async (span) => {
    const seen: string[] = [];
    const end = performance.now() + span;
    while (performance.now() < end) {
      await new Promise((go) => requestAnimationFrame(go));
      const root = document.querySelector<HTMLElement>('[data-lt-template]');
      const scene = root?.querySelector('[data-lt-authored-scene]') ? 'scene' : 'empty';
      seen.push(
        root ? `${root.dataset['ltPhase'] ?? ''}:${root.dataset['ltLiveTier'] ?? ''}:${scene}` : 'none',
      );
    }
    return seen;
  }, ms);

const inputOf = (design: (typeof TEMPLATE_DESIGNS_29)[number], id: string, animation?: string) => ({
  ...lowerThirdInputSchema.parse({
    ...design.template.input,
    ...(animation === undefined ? {} : { animation, outAnimation: animation }),
    lines: ['Placeholder name', 'Placeholder role'],
    where: 'hall',
  }),
  id,
});

test('a Standard template saved with a Pro animation keeps its own tier and stays drawn while it is up', async () => {
  test.setTimeout(180_000);
  const design = TEMPLATE_DESIGNS_29.find((d) => d.template.tier === 'standard');
  if (!design) throw new Error('Expected a Standard template');
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    // Once as designed, to load the designs (their own chunk), then off.
    await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(design, 'warm') });
    await expect(out.locator(`[data-lt-template="${design.id}"]`)).toHaveAttribute(
      'data-lt-template-phase',
      'hold',
    );
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.locator('[data-lt-template]')).toHaveCount(0);

    // A reviewed alpha.29 motion, and the native Pro default.
    for (const animation of ['plate-shutter', 'slide-left-steady']) {
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: inputOf(design, `saved-${animation}`, animation),
      });
      const up = await watch(out, 2500);
      const first = up.findIndex((f) => f !== 'none');
      expect(first, `${animation}: drawn at all (${up.slice(0, 4).join(' / ')})`).toBeGreaterThanOrEqual(0);
      const drawn = up.slice(first);
      const blank = drawn.filter((f) => f === 'none').length;
      expect(
        blank,
        `${animation}: frames with no template once it was drawn, of ${String(drawn.length)}`,
      ).toBe(0);
      const tiers = [...new Set(drawn.map((f) => f.split(':')[1]))];
      expect(tiers, `${animation}: its own tier`).toEqual(['standard']);
      expect(drawn.at(-1), `${animation}: up and drawn`).toBe('still:standard:scene');
      await expect(out.locator(`[data-lt-template="${design.id}"]`)).toContainText('Placeholder name');
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.locator('[data-lt-template]')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});
