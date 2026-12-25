import {
  activeAppearance,
  activePaint,
  ACTIVE_ARRANGEMENTS,
} from '../helpers/seeing/approved-appearance-axis';
import { appearanceVars } from '../../../src/shared/appearance/colours/vars';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import axe from 'axe-core';
import { onPlainGround, settled } from '../helpers/a11y';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * Runtime Console coverage for the owner's approved colours: dark, light and light-body/dark-header edges.
 * The original 2,000 legacy colour-set proofs remain in middle-words-contrast.test.ts. Here axe checks the real
 * middle with LIVE, NEXT and group chips: ordinary and secondary words must still reach 4.5:1. Console's tools
 * must remain inside their rail landmark. Retired arrangement placements are covered by the retained pure tests.
 */

const SAMPLES = [
  { arrangement: 'console', id: 's76' },
  { arrangement: 'console', id: 's79' },
  { arrangement: 'console', id: 's52' },
  { arrangement: 'console', id: 's75' },
  { arrangement: 'console', id: 's37' },
  { arrangement: 'console', id: 's45' },
] as const;

type AxeWindow = typeof globalThis & { axe?: typeof axe };

/** Approved non-combination appearances leave retired zone text overrides unset. */
function middleToken(id: string): string {
  return (appearanceVars(activeAppearance(id))['--zone-middle-text'] ?? '').toLowerCase();
}

async function chooseSet(app: ElectronApplication, win: Page, arrangement: string, id: string) {
  await chooseMenuItem(app, 'appearance-window');
  const dialog = win.getByTestId('appearance-dialog');
  await expect(dialog).toBeVisible();
  expect(arrangement).toBe(ACTIVE_ARRANGEMENTS[0]);
  const card = dialog.locator(`[data-testid="appearance-choice"][data-choice="${id}"]`);
  await card.click();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', arrangement);
  const middleText = middleToken(id);
  await expect
    .poll(() =>
      win.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--zone-middle-text')
          .trim()
          .toLowerCase(),
      ),
    )
    .toBe(middleText);
  await expect
    .poll(() =>
      win.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--color-on-header').trim().toLowerCase(),
      ),
    )
    .toBe(activePaint(id).hdt.toLowerCase());
  await settled(win);
}

/** The colour-contrast findings in the middle, each as an ordinary or secondary word or another. */
async function middleContrast(win: Page) {
  if (!(await win.evaluate(() => Boolean((globalThis as AxeWindow).axe)))) await win.evaluate(axe.source);
  return onPlainGround(win, () =>
    win.evaluate(async () => {
      const engine = (globalThis as AxeWindow).axe;
      if (!engine) throw new Error('axe-core did not load');
      const result = await engine.run(
        { include: [['[data-testid="column-middle"]']], exclude: [['[data-a11y-picture]']] },
        { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations'] },
      );
      // A word's colour as a colour, so a token's spelling never matters.
      const probe = document.createElement('i');
      document.body.append(probe);
      const resolve = (value: string) => {
        probe.style.color = value;
        return getComputedStyle(probe).color;
      };
      const found: { words: boolean; at: string; summary: string }[] = [];
      for (const v of result.violations)
        for (const node of v.nodes) {
          const selector = node.target.join(' ');
          const el = document.querySelector(selector);
          if (!el) continue;
          const style = getComputedStyle(el);
          const own = ['--color-fg', '--color-muted', '--color-faint'].map((name) =>
            resolve(style.getPropertyValue(name).trim()),
          );
          found.push({ words: own.includes(style.color), at: selector, summary: node.failureSummary ?? '' });
        }
      probe.remove();
      return found;
    }),
  );
}

/** The landmark the tool rail's toolbar is in, as a11y-keyboard.spec.ts reads a stop's. */
const railLandmark = (win: Page) =>
  win.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
    const landmark = bar?.closest('header, nav, main, aside, footer, section[aria-label], [role="dialog"]');
    return landmark ? (landmark.getAttribute('aria-label') ?? landmark.tagName.toLowerCase()) : 'none';
  });

test('the middle’s words reach 4.5:1 in five approved dark/light/header-edge colours, and Console tools stay in a landmark', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUpPlaceholderShow(win, { video: false });
  await win.reload();
  await operatorReady(win);
  // The kirtan's rows in the middle: its first slide LIVE, its second NEXT, each with its group chip.
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).first().click();
  await expect(win.getByTestId('playlist-items')).toBeVisible();
  // The middle's own row (the arranged list column shows the playlist's items too), shown with Enter as
  // a11y-keyboard's sabha does: a click marks it, Enter shows its slides.
  const kirtan = win
    .getByTestId('column-middle')
    .getByTestId('playlist-item')
    .filter({ hasText: KIRTAN })
    .first();
  await kirtan.click();
  await expect(kirtan).toBeFocused();
  await win.keyboard.press('Enter');
  await expect(
    win.getByTestId('column-middle').getByRole('list', { name: `Slides of ${KIRTAN}` }),
  ).toBeVisible();
  // Up from its own row, as an operator puts it up: NEXT is the playlist's next place, so an engine Take with no row
  // behind it marks none.
  await win
    .getByTestId('column-middle')
    .getByRole('button', { name: new RegExp(`^${KIRTAN}_1:`, 'u') })
    .click();
  await expect(
    win.getByTestId('column-middle').getByRole('button', { name: new RegExp(`^${KIRTAN}_2:.*, next`, 'u') }),
  ).toBeVisible();

  const placements = new Set<string>();
  for (const { arrangement, id } of SAMPLES) {
    await chooseSet(app, win, arrangement, id);
    const middle = win.getByTestId('column-middle');
    await expect(
      // The chorus comes round three times, so three rows are LIVE.
      middle.locator('[data-testid="slide-thumb"][aria-current="true"]').first(),
      `${id}: LIVE`,
    ).toBeVisible();
    await expect(
      middle.locator('[data-testid="slide-thumb"][data-next="true"]').first(),
      `${id}: NEXT`,
    ).toBeVisible();
    await expect(middle.locator('[data-testid="slide-thumb"]').first()).toBeVisible();
    // The middle's words are its own: its --color-fg is the set's middle text.
    expect(
      await middle.evaluate((el) => getComputedStyle(el).getPropertyValue('--color-fg').trim().toLowerCase()),
      `${arrangement}/${id}: the middle's words`,
    ).toBe(activeAppearance(id).colours.fg.toLowerCase());

    const found = await middleContrast(win);
    for (const other of found.filter((f) => !f.words))
      console.log(
        `MIDDLE_OTHER_WORDS ${arrangement}/${id} :: ${other.at}: ${other.summary.replace(/\s+/gu, ' ')}`,
      );
    expect(
      found.filter((f) => f.words).map((f) => `${f.at}: ${f.summary.replace(/\s+/gu, ' ')}`),
      `${arrangement}/${id}: ordinary and secondary words in the middle under 4.5:1`,
    ).toEqual([]);

    const placement = (await win.getByTestId('arrangement-grid').getAttribute('data-tool-placement')) ?? '';
    placements.add(placement);
    expect(await railLandmark(win), `${arrangement}/${id}: the tool rail's landmark (${placement})`).toBe(
      placement === 'topbar' ? 'header' : 'Tools',
    );
  }
  expect([...placements], 'Console keeps its tools in the rail landmark').toEqual(['rail']);
  await app.close();
});
