import { activePaint, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { barGround, panelsDrawn, panelsOf, paintsBehind } from '../helpers/seeing/panel-paints';

const state = (win: Page) => win.locator('html').getAttribute('data-live-surfaces');
const moving = (win: Page) =>
  win.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift')
      .map((a) => ({ state: a.playState, frames: (a.effect as KeyframeEffect).getKeyframes() })),
  );

/*
 * The White the window shows is the owner's first light colour (approved-colours30.json, 22 to 23 Dec 2026), no longer
 * alpha.29's catalogue White nor alpha.28's cream. Its ground is `body`'s, its top bar the header's; the left column, the
 * middle, and each slot of the right column and the bar are its panel, one glass over the moving light (panel-paints.ts).
 * Each part is found by its own slot or test id. The old live decoration (data-live-surfaces) is gone, as before.
 */

/** "#rrggbb" as getComputedStyle writes it. */
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

test('White has its exact ground, header and panels: every part of the window one glass of its own panel over its own ground (alpha.31; solid panels before)', async () => {
  const white = DEFAULT_LIGHT;
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_LIGHT.id });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', white.id);
    const paint = activePaint(white.id);
    await expect(win.locator('body')).toHaveCSS('background-color', rgb(paint.bg));
    await expect(win.locator('[data-header]')).toHaveCSS('background-color', barGround(white.id));
    const { panel, zones } = await panelsOf(win, white.id);
    expect(await panelsDrawn(win)).toEqual(zones);
    for (const part of [
      '[data-arrangement-slot="tool"]',
      '[data-arrangement-slot="desk"]',
      '[data-arrangement-slot="bar"]',
    ])
      expect(await paintsBehind(win, part), `${part}: White's`).toEqual(panel);
  } finally {
    await app.close();
  }
});

test('White has no live decoration', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_LIGHT.id });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', DEFAULT_LIGHT.id);
    expect(await state(win)).toBeNull();
    expect(await moving(win)).toEqual([]);
  } finally {
    await app.close();
  }
});

/*
 * Retired, a lead-approved supersede (16 Dec): alpha.29 has no live appearance. The old appearances are gone, the
 * moving ones with them (CHANGES-29.md Colour §1 "The old appearances are gone", §4 "every other old appearance ->
 * Black or White by that setting"): Main starts with the bundled colour catalogues alone (cf6f14bd1 "Start Main with
 * the twenty bundled colour catalogues", on bc490edcf "Prepare strict catalogue service mount"; 0fa3a7e34 sc-pstart),
 * whose sets (combinationAppearance) have no `moving`, so LiveSurfaces never sets data-live-surfaces and no
 * live-surface-drift runs; Dusk Slate and Diwali are read as Follow the computer (59c653fd4 "Persist arrangement
 * choices"; legacy-appearance-ids.v1.json). Each test block removed:
 *  - "a live appearance lights the ground and panel headings by transform alone, while every show control stays still"
 *    (Dusk Slate);
 *  - "Moving Off, Motion Off, reduced motion, forced colours and no chip suppress the surface animation" (Diwali, and
 *    Dusk Slate without a chip);
 *  - "native hide pauses live surfaces even while page visibility stays visible, and show resumes them" (Dusk Slate,
 *    with the tests' chip; alpha.27 P1's commit of each pause, src/preload/index.ts, has no surface to pause).
 * A saved alpha.28 live appearance opening in its still form, with no surface light: appearance-moving.spec.ts.
 */
