import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { NEW_LOWER_THIRD_TEMPLATES_29 } from '../../src/shared/lower-third-designs-29';
import { launchApp, openSection, operatorPage, operatorReady, setUpScreen, windowShowing } from './helpers';

/*
 * A064 (SC-DOCS-REPORT): under Reduce motion, does an alpha.29 template's Play preview play? The rule (the lead, 10 Dec
 * 2026; render/lower-third-29-environment.ts reviewedFrozen) is that a hovered tile stays on its settled frame and its
 * Play preview button plays it; lower-thirds-studio.spec.ts checks it for an alpha.28 template only. Here one alpha.29
 * template of each tier, each drawn by its own authored scene (data-lt-template): held on hover, then in and landed
 * once Play preview is pressed.
 */

const isStudio = (p: Page) => p.url().includes('lower-thirds.html');

async function openStudio(app: ElectronApplication, win: Page): Promise<Page> {
  await openSection(win, 'lower-thirds');
  const panel = win.getByTestId('lower-thirds-panel');
  await panel.scrollIntoViewIfNeeded();
  await panel.getByTestId('lower-third-studio').click();
  const studio = await windowShowing(app, isStudio, 'the Lower Thirds studio');
  await expect(studio.getByTestId('lt-studio')).toBeVisible({ timeout: 30_000 });
  return studio;
}

const TEMPLATES = (['standard', 'pro', 'max'] as const).map((tier) => {
  const template = NEW_LOWER_THIRD_TEMPLATES_29.find((t) => t.tier === tier);
  if (!template) throw new Error(`no alpha.29 ${tier} template`);
  return template;
});

test('under Reduce motion an alpha.29 template of each tier stays held on hover, and its Play preview plays it', async () => {
  test.setTimeout(180_000);
  // As a new install starts: the tests' own start is calm.
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1440, height: 900 });
    await setUpScreen(win, 'Main Hall', 0);
    const studio = await openStudio(app, win);
    await studio.emulateMedia({ reducedMotion: 'no-preference' });
    const picker = studio.getByRole('dialog', { name: 'Lower third templates' });
    await studio.getByTestId('studio-templates').click();
    await picker
      .getByRole('group', { name: 'Template collections' })
      .getByRole('button', { name: 'All templates' })
      .click();
    // Marked if it starts coming in before Play preview is pressed.
    const watchTile = (tile: Locator) =>
      tile.evaluate((el) => {
        const button = el as HTMLElement;
        delete button.dataset['played'];
        delete button.dataset['playedOnHover'];
        const observer = new MutationObserver(() => {
          if (button.dataset['played'] === undefined && button.querySelector('[data-lt-phase="in"]'))
            button.dataset['playedOnHover'] = '';
          if (button.dataset['played'] !== undefined) {
            const layer = button.querySelector<HTMLElement>('[data-lt-template]');
            const phase = layer?.dataset['ltPhase'];
            if (phase)
              button.dataset['phases'] = [...(button.dataset['phases'] ?? '').split(' '), phase]
                .join(' ')
                .trim();
          }
        });
        observer.observe(button, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-lt-phase'],
        });
      });
    for (const template of TEMPLATES) {
      await picker.getByTestId('studio-template-search').fill(template.name);
      const tile = picker.getByRole('button', { name: template.name, exact: true });
      await expect(tile, template.name).toHaveCount(1);
      // With movement allowed it does come in as it is pointed at, and the mark says so.
      await studio.emulateMedia({ reducedMotion: 'no-preference' });
      await watchTile(tile);
      await tile.hover();
      await expect(tile, `${template.name}: movement allowed`).toHaveAttribute('data-played-on-hover', '');
      await studio.mouse.move(0, 0);
      await studio.emulateMedia({ reducedMotion: 'reduce' });
      await expect(tile.locator('[data-lt-phase="in"]')).toHaveCount(0);
      // The tile anew, as it is found: the first watch goes with the one before.
      await picker.getByTestId('studio-template-search').fill('no template has this name');
      await expect(tile).toHaveCount(0);
      await picker.getByTestId('studio-template-search').fill(template.name);
      await expect(tile, template.name).toHaveCount(1);
      await watchTile(tile);
      await tile.hover();
      const layer = tile.locator('[data-lt-template]');
      await expect(layer, `${template.name}: drawn by its own scene`).toHaveCount(1);
      await expect(layer, `${template.name}: held on hover`).toHaveAttribute('data-lt-phase', 'still');
      await tile.evaluate((el) => {
        (el as HTMLElement).dataset['played'] = '';
      });
      await picker.getByRole('button', { name: `Play preview of ${template.name}` }).click();
      await expect(tile.locator('[data-template-preview]'), template.name).toHaveAttribute(
        'data-preview-playing',
        'true',
      );
      // It comes in, and lands: a round played, not its settled frame held.
      await expect
        .poll(() => tile.getAttribute('data-phases'), { message: template.name })
        .toMatch(/\bin\b.*\bstill\b/u);
      await expect(tile, template.name).not.toHaveAttribute('data-played-on-hover');
      await studio.mouse.move(0, 0);
    }
  } finally {
    await app.close();
  }
});
