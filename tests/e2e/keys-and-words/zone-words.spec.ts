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
 * Runtime Console coverage across nine approved dark, light and dark-header-edge palettes. The original 2,000
 * legacy colour-set proofs remain in zone-words-contrast.test.ts. Axe still rejects ordinary/secondary words,
 * headings, danger words and NEXT tags below 4.5:1. Every actual Console slot retains its mapped foreground;
 * retired arrangement-only side placements are not runtime axes.
 */

const SAMPLES = [
  { arrangement: 'console', id: 's76', why: 'black, a gold bar with a light over it' },
  { arrangement: 'console', id: 's81', why: 'white, a black bar with a light over it' },
  { arrangement: 'console', id: 's15', why: 'dark onyx with a silver header' },
  { arrangement: 'console', id: 's52', why: 'dark oxblood and jade, three lights' },
  { arrangement: 'console', id: 's75', why: 'light, orange header, five lights' },
  { arrangement: 'console', id: 's59', why: 'light pearl and gold, three lights' },
  { arrangement: 'console', id: 's36', why: 'light body with a blue header' },
  { arrangement: 'console', id: 's37', why: 'light body with a black header' },
  { arrangement: 'console', id: 's38', why: 'light silver with a blue header' },
  { arrangement: 'console', id: 's45', why: 'light body with a ruby header' },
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

interface Finding {
  kind: 'words' | 'danger' | 'next' | 'other';
  zone: string;
  at: string;
  summary: string;
}

/** The window's colour-contrast findings, each as a zone's words, danger's, NEXT's tag or another. */
async function windowContrast(win: Page): Promise<Finding[]> {
  if (!(await win.evaluate(() => Boolean((globalThis as AxeWindow).axe)))) await win.evaluate(axe.source);
  return onPlainGround(win, () =>
    win.evaluate(async () => {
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
              : is(
                    '--color-fg',
                    '--color-muted',
                    '--color-faint',
                    '--color-heading',
                    '--color-on-header',
                    '--color-on-header-muted',
                  )
                ? 'words'
                : 'other';
          const zone = el.closest('[data-zone]')?.getAttribute('data-zone') ?? 'none';
          found.push({
            kind,
            zone,
            at: selector,
            summary: (node.failureSummary ?? '').replace(/\s+/gu, ' '),
          });
        }
      probe.remove();
      return found;
    }),
  );
}

/** Each zone's words as drawn, and the set's own text for it. */
const zoneWordsDrawn = (win: Page) =>
  win.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const out = new Map<string, { zone: string; fg: string; rootText: string }>();
    for (const el of document.querySelectorAll<HTMLElement>(
      '[data-testid="arrangement-grid"] .arrangement-slot[data-zone]',
    )) {
      const zone = el.dataset['zone'];
      if (!zone || out.has(zone)) continue;
      out.set(zone, {
        zone,
        fg: getComputedStyle(el).getPropertyValue('--color-fg').trim().toLowerCase(),
        rootText: root.getPropertyValue(`--zone-${zone}-text`).trim().toLowerCase(),
      });
    }
    return [...out.values()];
  });

test('Console column words, danger and NEXT reach 4.5:1 in nine approved dark/light/header-edge colours', async () => {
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
    for (const { zone, fg, rootText } of await zoneWordsDrawn(win)) {
      const appearance = activeAppearance(id);
      const expected = appearance.colours.fg.toLowerCase();
      expect(rootText, `${arrangement}/${id}: retired ${zone} text override`).toBe(
        (appearanceVars(appearance)[`--zone-${zone}-text`] ?? '').toLowerCase(),
      );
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
    'left',
    'middle',
    'right',
    'top',
  ]);
  await app.close();
});
