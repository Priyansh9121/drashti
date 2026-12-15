import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import axe from 'axe-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { settled } from './a11y';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';

/*
 * Every column's words under alpha.29's colour sets, in the window (the lead's batch 3, after the middle's:
 * ui29-middle-words.spec.ts). The window's words are a set's left zone's, so the other columns drew them on their own
 * surfaces: 1.00:1 in the worst sets below, one for each zone. Danger's red and NEXT's tag were a set's fills drawn as
 * words (2.51:1 in first-run Black). In a set each zone now draws its own words, headings and strips, and danger's red
 * and NEXT's tag are readable where they are drawn (styles/app.css, shared/appearance/set-words.ts;
 * src/main/zone-words-contrast.test.ts measures all 2,000). Here axe reads the whole window as drawn, with the kirtan's
 * rows up: no ordinary or secondary word, heading, danger word or NEXT tag under 4.5:1 in any column. Any other word
 * axe finds is listed in the log (ZONE_OTHER_WORDS), for the colour owners.
 */

const SAMPLES = [
  { arrangement: 'console', id: 'black', why: 'first-run Black: danger at 2.51:1' },
  { arrangement: 'companion-desk', id: 'companion-desk-resting-needle', why: 'the right column, 1.00:1' },
  { arrangement: 'daylight', id: 'daylight-contrast-ink-window', why: 'the desk, 1.00:1' },
  { arrangement: 'paired-bays', id: 't-dark-rail-paper-reading', why: 'the top, 1.00:1' },
  { arrangement: 'mirror', id: 'peach-cloud', why: 'the bar, 1.00:1' },
  { arrangement: 'paired-bays', id: 't-dark-flow-pale-choices', why: 'the side, 1.00:1' },
  {
    arrangement: 'laptop-deck',
    id: 'laptop-deck-pale-preparation-dark-witness',
    why: 'a pale set’s dark side',
  },
  { arrangement: 'media-workbench', id: 'media-workbench-night-workbench', why: 'danger’s red, 1.01:1' },
  { arrangement: 'companion-desk', id: 'companion-desk-open-horizon', why: 'NEXT’s tag, 1.00:1' },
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

interface Finding {
  kind: 'words' | 'danger' | 'next' | 'other';
  zone: string;
  at: string;
  summary: string;
}

/** The window's colour-contrast findings, each as a zone's words, danger's, NEXT's tag or another. */
async function windowContrast(win: Page): Promise<Finding[]> {
  if (!(await win.evaluate(() => Boolean((globalThis as AxeWindow).axe)))) await win.evaluate(axe.source);
  return win.evaluate(async () => {
    const engine = (globalThis as AxeWindow).axe;
    if (!engine) throw new Error('axe-core did not load');
    const result = await engine.run(
      { include: [['[data-testid="arrangement-grid"]']], exclude: [['[data-a11y-picture]']] },
      { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations'] },
    );
    const probe = document.createElement('i');
    document.body.append(probe);
    const resolve = (value: string) => {
      probe.style.color = value;
      return getComputedStyle(probe).color;
    };
    const found: Finding[] = [];
    for (const v of result.violations)
      for (const node of v.nodes) {
        const selector = node.target.join(' ');
        const el = document.querySelector(selector);
        if (!el) continue;
        const style = getComputedStyle(el);
        const is = (...names: string[]) =>
          names.some((name) => resolve(style.getPropertyValue(name).trim()) === style.color);
        const kind = el.closest('[data-next-tag]')
          ? 'next'
          : is('--color-danger')
            ? 'danger'
            : is('--color-fg', '--color-muted', '--color-faint', '--color-heading')
              ? 'words'
              : 'other';
        const zone = el.closest('[data-zone]')?.getAttribute('data-zone') ?? 'none';
        found.push({ kind, zone, at: selector, summary: (node.failureSummary ?? '').replace(/\s+/gu, ' ') });
      }
    probe.remove();
    return found;
  });
}

/** Each zone's words as drawn, and the set's own text for it. */
const zoneWordsDrawn = (win: Page) =>
  win.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const out: { zone: string; fg: string; expected: string }[] = [];
    for (const zone of ['right', 'bar', 'top', 'desk', 'side']) {
      const el = document.querySelector(`.arrangement-slot[data-zone="${zone}"]`);
      if (!el) continue;
      out.push({
        zone,
        fg: getComputedStyle(el).getPropertyValue('--color-fg').trim().toLowerCase(),
        expected: root.getPropertyValue(`--zone-${zone}-text`).trim().toLowerCase(),
      });
    }
    return out;
  });

test('every column’s words, danger’s red and NEXT’s tag reach 4.5:1 in the worst colour sets', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUpPlaceholderShow(win, { video: false });
  await win.reload();
  await operatorReady(win);
  // The kirtan's rows in the middle, its first slide up from its own row: LIVE, NEXT and a group chip.
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).first().click();
  await expect(win.getByTestId('playlist-items')).toBeVisible();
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
  await win
    .getByTestId('column-middle')
    .getByRole('button', { name: new RegExp(`^${KIRTAN}_1:`, 'u') })
    .click();
  await expect(
    win.getByTestId('column-middle').getByRole('button', { name: new RegExp(`^${KIRTAN}_2:.*, next`, 'u') }),
  ).toBeVisible();

  const zonesSeen = new Set<string>();
  for (const { arrangement, id, why } of SAMPLES) {
    await chooseSet(app, win, arrangement, id);
    await expect(
      win.getByTestId('column-middle').locator('[data-testid="slide-thumb"][data-next="true"]').first(),
      `${id}: NEXT`,
    ).toBeVisible();
    for (const { zone, fg, expected } of await zoneWordsDrawn(win)) {
      zonesSeen.add(zone);
      expect(expected, `${arrangement}/${id}: --zone-${zone}-text`).toMatch(/^#[0-9a-f]{6}$/u);
      expect(fg, `${arrangement}/${id}: the ${zone}'s words`).toBe(expected);
    }
    const found = await windowContrast(win);
    for (const other of found.filter((f) => f.kind === 'other'))
      console.log(`ZONE_OTHER_WORDS ${arrangement}/${id} [${other.zone}] :: ${other.at}: ${other.summary}`);
    expect(
      found.filter((f) => f.kind !== 'other').map((f) => `${f.kind} [${f.zone}] ${f.at}: ${f.summary}`),
      `${arrangement}/${id} (${why}): words under 4.5:1`,
    ).toEqual([]);
  }
  expect([...zonesSeen].sort(), 'every zone drawn in some sample').toEqual([
    'bar',
    'desk',
    'right',
    'side',
    'top',
  ]);
  await app.close();
});
