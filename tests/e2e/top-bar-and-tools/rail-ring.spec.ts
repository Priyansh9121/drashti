import {
  ACTIVE_ARRANGEMENTS,
  ACTIVE_APPEARANCES,
  activePaint,
} from '../helpers/seeing/approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { familyOf } from '../../../src/shared/appearance/colours/appearances';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { ringAsDrawn, ringFaults } from '../helpers/seeing/ring-beside';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The owner retained Console's side rail and removed top-bar tool placement. Keep the historical ring regression's
 * actual pixel/neighbour checks on the active tool host: every approved colour, all families, every chip in the first
 * colour. The 3:1 floor, clipping checks, keyboard-only focus and twelve-neighbour coverage remain unchanged.
 * Legacy top-bar geometry and folding remain exercised by pure production-component tests.
 */

const RAIL = '[data-arrangement-slot="rail"] [role="toolbar"][aria-label="Tools"]';
const RAIL_ARRANGEMENTS = ACTIVE_ARRANGEMENTS;

interface Sample {
  id: string;
  name: string;
  family: string;
  tokens: Record<string, string>;
}

function samplesOf(_arrangement: string): Sample[] {
  return ACTIVE_APPEARANCES.map((appearance) => {
    const p = activePaint(appearance.id);
    return {
      id: appearance.id,
      name: appearance.name,
      family: familyOf(appearance),
      tokens: {
        '--color-header': p.hd,
        '--color-header-field': p.fr,
      },
    };
  });
}

async function chooseRailSet(win: Page, arrangement: string, sample: Sample): Promise<void> {
  for (const choice of [`arrangement:${arrangement}`, sample.id])
    expect(
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), choice),
      `${arrangement}: choose ${choice}`,
    ).toEqual({ ok: true });
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', arrangement);
  const want = {
    surface: (sample.tokens['--color-header'] ?? '').toLowerCase(),
    edge: (sample.tokens['--color-header-field'] ?? '').toLowerCase(),
  };
  await expect
    .poll(
      () =>
        win.evaluate(() => {
          const css = getComputedStyle(document.documentElement);
          return {
            surface: css.getPropertyValue('--color-header').trim().toLowerCase(),
            edge: css.getPropertyValue('--color-header-field').trim().toLowerCase(),
          };
        }),
      { message: `${arrangement}/${sample.name}: its top zone applied` },
    )
    .toEqual(want);
  await win.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

test('there are rail arrangements to measure', () => {
  expect(RAIL_ARRANGEMENTS.length).toBeGreaterThan(0);
});

for (const arrangement of RAIL_ARRANGEMENTS)
  test(`${arrangement}: the tool rail's keyboard ring is whole and stands 3:1 against both its neighbours, in every family`, async () => {
    test.setTimeout(180_000);
    const samples = samplesOf(arrangement);
    const { app } = await launchApp({}, undefined, {}, PLAIN_COLOURS);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      const failures: string[] = [];
      const families = new Set<string>();
      for (const [index, sample] of samples.entries()) {
        await chooseRailSet(win, arrangement, sample);
        families.add(sample.family);
        const rail = win.locator(RAIL);
        await expect(rail, `${arrangement}: its tools in their own rail`).toBeVisible();
        const stop = rail.locator('[tabindex="0"]');
        await expect(stop).toHaveCount(1);
        // By the keyboard, so the ring is the keyboard's: onto the stop with Tab from the control before it.
        await stop.focus();
        await win.keyboard.press('Shift+Tab');
        await win.keyboard.press('Tab');
        const chips = index === 0 ? await rail.locator('.placed-tool-trigger').count() : 1;
        expect(chips, `${arrangement}: chips in the rail`).toBeGreaterThan(0);
        for (let chip = 0; chip < chips; chip++) {
          if (chip > 0) await win.keyboard.press('ArrowDown');
          const at = await ringAsDrawn(win);
          const where = `${arrangement}/${sample.name} (${sample.family})${at ? `, ${at.name}` : ''}`;
          expect(at, `${where}: a rail chip has the keyboard`).not.toBeNull();
          if (!at) continue;
          expect(
            await win.evaluate((selector) => document.activeElement?.closest(selector) !== null, RAIL),
            `${where}: in the rail`,
          ).toBe(true);
          expect(at.visible, `${where}: the keyboard's ring shows`).toBe(true);
          expect(at.width, `${where}: an at-least-2px ring`).toBeGreaterThanOrEqual(2);
          failures.push(...ringFaults(at).map((fault) => `${where}: ${fault}`));
        }
      }
      expect(families.size, `${arrangement}: every family sampled`).toBe(
        new Set(samples.map((s) => s.family)).size,
      );
      expect(failures, `${arrangement}: rail rings under 3:1 or cut`).toEqual([]);
    } finally {
      await app.close();
    }
  });
