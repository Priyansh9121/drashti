import { expect, test, type Page } from '@playwright/test';
import type { Appearance } from '../../src/shared/appearance/appearances';
import consoleCatalogue from '../../src/shared/appearance/catalogues/console.json';
import { combinationAppearance } from '../../src/shared/appearance/combination-appearance';
import { parseDraftCatalogue } from '../../src/shared/appearance/draft-combination-schema';
import { launchApp, operatorPage, operatorReady } from './helpers';

const state = (win: Page) => win.locator('html').getAttribute('data-live-surfaces');
const moving = (win: Page) =>
  win.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift')
      .map((a) => ({ state: a.playState, frames: (a.effect as KeyframeEffect).getKeyframes() })),
  );

/*
 * alpha.29 (lead-approved, 16 Dec, under the owner's delegation: APPEARANCE-CATALOGUE and WHITE-GROUND): the White the
 * window shows is the Console catalogue's, no longer alpha.28's built-in light cream #f3eee3 (appearances.ts WHITE; the
 * owner on the warm white #fbf8f1: "this is tooo white"; #FFFFFF before). The old appearances are gone, White beige by
 * name (CHANGES-29 Colour §1; §4: the old White -> White); Main always mounts the bundled catalogues (cf6f14bd1 "Start
 * Main with the twenty bundled colour catalogues"), so the shown White is combinationAppearance of console.json's
 * "white" (appearance-service.ts shown()), as promoted in 1d450e89c "Promote fully validated Console and Daylight
 * catalogues" (BUILD-SPEC §8.8 "Core defaults"). A colour set paints each zone its own surface (CHANGES-29 Colour §2), so
 * "one exact colour for every part" is gone by design: each part is its own exact colour, read from the set's own
 * catalogue tokens as the app paints them, where Pro Mode's Console arrangement (68105b6ba) draws each part:
 * - the ground, `body`: `background: var(--color-ink)` (app.css), a set's ink its left zone's surface
 *   (combination-appearance.ts): --zone-left-surface;
 * - the header, `[data-header]` (the arranged header, Header.tsx), and its top slot: --zone-top-surface
 *   (header-arrangement.css `[data-header-arranged]`; arrangement-grid.css `.arrangement-slot[data-zone='top']`;
 *   badcdf7ba, 4dd45994e);
 * - the panels, each a slot of the grid painting its zone's surface (arrangement-grid.css
 *   `.arrangement-slot[data-zone=…] { background: var(--zone-…-surface) }`; 6883eeb92): the left column (`column-left`),
 *   the middle (`column-middle`), and the right column, which paints nothing of its own (`column-right`,
 *   `.arrangement-right`), so its slots: LIVE's and the open tool's on the right zone's surface, the Sound desk's on the
 *   desk's (as appearance-decoration.spec.ts reads the right column on its LIVE slot, 49fc0c89f);
 * - the bar: the grid's bar slot and the layer bar in it, --zone-bar-surface (arrangement-grid.css; arrangement-bottom.css
 *   `[data-testid='layer-bar'][data-arrangement-bottom='true']`; 6d21cc92d).
 * alpha.28's `[data-zone=…]` locators now match more than one element (the right column and its slots, the bar slot and
 * the layer bar), so each part is found by its own slot or test id. No live decoration, as before.
 */
const CATALOGUE = parseDraftCatalogue(consoleCatalogue).combinations.map(combinationAppearance);

/** One of the Console catalogue White's own tokens, as supplied (combination-appearance.ts keeps them on the set). */
function token(a: Appearance, name: string): string {
  const value = a.combination?.tokens[name];
  if (value === undefined) throw new Error(`${a.id} has no ${name}: it is not a Console colour set`);
  return value;
}

/** "#rrggbb" as getComputedStyle writes it. */
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

test('White has its exact ground, header and panels, each the Console catalogue White’s own (#f8fbf9 its ground; alpha.28’s one light cream #f3eee3 went with the old appearances: 1d450e89c, cf6f14bd1), with no live decoration', async () => {
  const white = CATALOGUE.find((a) => a.id === 'white');
  if (!white) throw new Error('White is not in the Console catalogue');
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'white' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', white.id);
    for (const [part, surface] of [
      ['body', '--zone-left-surface'],
      ['[data-header]', '--zone-top-surface'],
      ['[data-testid="column-left"]', '--zone-left-surface'],
      ['[data-testid="column-middle"]', '--zone-middle-surface'],
      ['[data-testid="column-right"] > [data-arrangement-slot="live"]', '--zone-right-surface'],
      ['[data-arrangement-slot="tool"]', '--zone-right-surface'],
      ['[data-arrangement-slot="desk"]', '--zone-desk-surface'],
      ['[data-arrangement-slot="bar"]', '--zone-bar-surface'],
      ['[data-testid="layer-bar"]', '--zone-bar-surface'],
    ] as const)
      await expect(win.locator(part), `${part}: White's ${surface}`).toHaveCSS(
        'background-color',
        rgb(token(white, surface)),
      );
    // The ground exactly the catalogue White's own, #f8fbf9 (BUILD-SPEC §8.8), by its token, as appearance-professional
    // .spec.ts holds it (b98c81478).
    expect(token(white, '--zone-left-surface')).toBe('#f8fbf9');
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
