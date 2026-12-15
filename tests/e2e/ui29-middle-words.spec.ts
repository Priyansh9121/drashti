import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import axe from 'axe-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { settled } from './a11y';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';

/*
 * The middle's words under alpha.29's colour sets, in the window (the lead's batch 2). The window's words are a set's
 * left zone's, so the middle drew them on its own surface: 1.00 to 1.05:1 in the sets below, the worst of their
 * catalogues (the core Slate among them). In a set the middle's words are now its own, and its title strip is its
 * own band (styles/app.css, playlists/layout-middle.css; src/main/middle-words-contrast.test.ts measures all 2,000).
 * Here axe reads the middle as drawn, with the kirtan's rows up (LIVE, NEXT and a group chip on them): no ordinary
 * or secondary word under 4.5:1. Any other word axe finds there is listed in the log (MIDDLE_OTHER_WORDS), for the
 * colour owners.
 *
 * In the same sets the tool rail's one Tab stop is in a landmark wherever the arrangement puts it: the header in the
 * top bar, a region named Tools in a rail of its own and above LIVE in the grid (ArrangementTools.tsx).
 */

const SAMPLES = [
  { arrangement: 'companion-desk', id: 'slate' }, // the rail
  { arrangement: 'reading-desk', id: 'reading-desk-warm-cap-cool-body' }, // the grid
  { arrangement: 'cross-desk', id: 'q-current-line-asset-cap-sound' }, // the top bar
  { arrangement: 'inner-spine', id: 'r-frame-two-content-bodies' }, // a light base, the rail
  { arrangement: 'stage-cues', id: 'o-autumn-footnote' }, // a light base, cue rows
] as const;

type AxeWindow = typeof globalThis & { axe?: typeof axe };

function tokensOf(arrangement: string, id: string): Record<string, string> {
  const file = join(
    __dirname,
    '..',
    '..',
    'src',
    'shared',
    'appearance',
    'catalogues',
    `${arrangement}.json`,
  );
  const catalogue = JSON.parse(readFileSync(file, 'utf8')) as {
    combinations: { id: string; tokens: Record<string, string> }[];
  };
  const entry = catalogue.combinations.find((c) => c.id === id);
  if (!entry) throw new Error(`${arrangement}/${id} is not in its catalogue`);
  return entry.tokens;
}

async function chooseSet(app: ElectronApplication, win: Page, arrangement: string, id: string) {
  await chooseMenuItem(app, 'appearance-window');
  const dialog = win.getByTestId('appearance-dialog');
  await expect(dialog).toBeVisible();
  const choice = dialog.getByTestId(`arrangement-choice-${arrangement}`);
  await choice.click();
  await expect(choice).toHaveAttribute('aria-checked', 'true');
  const card = dialog.locator(`[data-testid="appearance-choice"][data-choice="${id}"]`);
  await card.click();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', arrangement);
  const middleText = (tokensOf(arrangement, id)['--zone-middle-text'] ?? '').toLowerCase();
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
  await settled(win);
}

/** The colour-contrast findings in the middle, each as an ordinary or secondary word or another. */
async function middleContrast(win: Page) {
  if (!(await win.evaluate(() => Boolean((globalThis as AxeWindow).axe)))) await win.evaluate(axe.source);
  return win.evaluate(async () => {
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
  });
}

/** The landmark the tool rail's toolbar is in, as a11y-keyboard.spec.ts reads a stop's. */
const railLandmark = (win: Page) =>
  win.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
    const landmark = bar?.closest('header, nav, main, aside, footer, section[aria-label], [role="dialog"]');
    return landmark ? (landmark.getAttribute('aria-label') ?? landmark.tagName.toLowerCase()) : 'none';
  });

test('the middle’s words reach 4.5:1 in the worst colour sets, and the tool rail is in a landmark in each placement', async () => {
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
    ).toBe((tokensOf(arrangement, id)['--zone-middle-text'] ?? '').toLowerCase());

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
  expect([...placements].sort(), 'a rail, a grid and a top bar').toEqual(['grid', 'rail', 'topbar']);
  await app.close();
});
