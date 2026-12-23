import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { closeLibrary, launchApp, openLibrary, operatorPage, operatorReady } from './helpers';

/**
 * sc-panim, round 3: an opt-in probe (tests/ui29-sc-panim.playwright.config.ts), nothing asserted on the app.
 * - PANIM_R3=strips: what every title strip ([data-strip]) is painted with (its computed background, box and zone) at
 *   rest, with the Library open and with Video inputs open in the tool slot: the first uses that make a GPU pipeline
 *   the warm-up never drew (motionpanels :453, motionpanels-warm-pipelines :129).
 * Results go to PANIM_OUT (default: the temporary folder's sc-panim).
 */
const OUT = process.env['PANIM_OUT'] ?? join(tmpdir(), 'sc-panim');
const WHICH = process.env['PANIM_R3'] ?? '';
const keep = (name: string, value: unknown) => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, name), JSON.stringify(value, null, 2));
};

async function warmedUp(win: Page) {
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
  await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
  await expect
    .poll(() => win.locator('[data-testid="live-preview"] [data-warm-up]').count(), { timeout: 60_000 })
    .toBe(0);
}

const strips = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-strip]')].flatMap((el) => {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return [];
      const s = getComputedStyle(el);
      return [
        {
          owner: el.closest('[data-testid]')?.getAttribute('data-testid') ?? null,
          zone: el.closest<HTMLElement>('[data-zone]')?.dataset['zone'] ?? null,
          tool: el.hasAttribute('data-tool-strip'),
          image: s.backgroundImage,
          colour: s.backgroundColor,
          size: s.backgroundSize,
          repeat: s.backgroundRepeat,
          clip: s.backgroundClip,
          radius: s.borderRadius,
          box: [box.x, box.y, box.width, box.height].map((n) => Math.round(n * 100) / 100),
        },
      ];
    }),
  );

test('strips: what each title strip is painted with', async () => {
  test.skip(WHICH !== 'strips', 'PANIM_R3=strips');
  test.setTimeout(120_000);
  const appearance = process.env['PANIM_APPEARANCE'] ?? 'follow';
  const { app } = await launchApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_APPEARANCE: appearance,
  });
  try {
    const win = await operatorPage(app);
    await warmedUp(win);
    const seen: Record<string, unknown> = {
      root: await win.evaluate(() => ({
        ...Object.fromEntries(Object.entries(document.documentElement.dataset)),
        strip: getComputedStyle(document.documentElement).getPropertyValue('--strip-image'),
      })),
      rest: await strips(win),
    };
    await openLibrary(win);
    seen['library'] = await strips(win);
    await closeLibrary(win);
    await win.getByTestId('tool-rail-video-inputs').click();
    await expect(win.getByTestId('group-video-inputs-toggle')).toHaveAttribute('aria-expanded', 'true');
    seen['video-inputs'] = await strips(win);
    keep(`r3-strips-${appearance}.json`, seen);
  } finally {
    await app.close();
  }
});
