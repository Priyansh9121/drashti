import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { LOWER_THIRD_FONT_CHOICES } from '../../../src/shared/lower-thirds/templates/lower-third-fonts';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from '../helpers/helpers';

/*
 * The warm-up's alpha.29 templates on the real app (SC-SCOPE row 1; render/warm-up/WarmUp.tsx): where Chromium draws with a
 * graphics chip, every page draws, unseen and part-way through their ins, a Pro template's authored scene in both
 * Movements and a Max template in Bold, so the first template or Max item on air does not hitch: a hall screen and the
 * stream's page its GPU volumes, the LIVE picture (an operator's page) its Pro version, as each draws one on air. No
 * studio font is asked for meanwhile. The warm-up is kept drawn for the test to look at (its shadow tree is open only
 * then). Placeholder words only.
 */

const HOLD = { DRASHTI_TEST_HOLD_WARM_UP: '1' };
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const PRO = 'lt29-nested-offset-cut';
const MAX = 'lt29-three-plane-perforation';
const STUDIO_FAMILIES = LOWER_THIRD_FONT_CHOICES.filter((c) => c.bundled === 'studio').flatMap(
  (c) => c.families,
);

/** Each template scene the warm-up in `scope` draws now: its template, phase, and its Max layer's state. */
const templatesIn = (page: Page, scope: string) =>
  page.evaluate((scope) => {
    const tree = document.querySelector(scope)?.querySelector('[data-warm-up]')?.shadowRoot;
    return [
      ...(tree?.querySelectorAll<HTMLElement>('[data-warm-scene^="lower-third-template29"]') ?? []),
    ].map((s) => {
      const shown = s.querySelector<HTMLElement>('[data-lt-template]');
      const layer = s.querySelector<HTMLElement>('[data-lt29-max-volume]');
      const canvas = s.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]');
      return {
        key: s.dataset['warmScene'] ?? '',
        template: shown?.dataset['ltTemplate'] ?? null,
        phase: shown?.dataset['ltTemplatePhase'] ?? null,
        tier: shown?.dataset['ltLiveTier'] ?? null,
        words: [...s.querySelectorAll('[data-lt-line]')].map((e) => e.textContent).join('|'),
        max: layer ? { mode: layer.dataset['lt29MaxVolume'], reason: layer.dataset['lt29MaxReason'] } : null,
        drawn: Number(canvas?.dataset['lt29MaxDrawn'] ?? 0),
      };
    });
  }, scope);

/** How many of the studio's font faces a page has asked for (none while it starts, Session 55). */
const studioFontsAsked = (page: Page) =>
  page.evaluate(
    (families) =>
      Array.from(document.fonts).filter(
        (face) => families.includes(face.family.replace(/["']/gu, '')) && face.status !== 'unloaded',
      ).length,
    STUDIO_FAMILIES,
  );

async function streamPage(app: ElectronApplication): Promise<Page> {
  const isStream = (p: Page) => p.url().includes('stream.html');
  return app.windows().find(isStream) ?? app.waitForEvent('window', { predicate: isStream });
}

/** A page's warm-up draws the three template scenes part-way, the Max one's volumes on the GPU where `gpu`. */
async function expectTemplates(page: Page, scope: string, what: string, gpu: boolean): Promise<void> {
  await expect(page.locator(`${scope} [data-warm-up="during"]`), what).toHaveCount(1, { timeout: 30_000 });
  await expect
    .poll(async () => (await templatesIn(page, scope)).filter((s) => s.template !== null).length, {
      message: `${what}: the template scenes drawn (their designs loaded first)`,
    })
    .toBe(3);
  if (gpu)
    await expect
      .poll(async () => (await templatesIn(page, scope)).find((s) => s.template === MAX)?.drawn ?? 0, {
        message: `${what}: the Max volumes drawn on the GPU`,
      })
      .toBeGreaterThan(0);
  const scenes = await templatesIn(page, scope);
  expect(
    scenes.map((s) => [s.key, s.template, s.phase, s.tier]),
    `${what}: ${JSON.stringify(scenes)}`,
  ).toEqual([
    [`lower-third-template29/${PRO}/calm`, PRO, 'in', 'pro'],
    [`lower-third-template29/${PRO}/bold`, PRO, 'in', 'pro'],
    [`lower-third-template29-max/${MAX}/bold`, MAX, 'in', 'max'],
  ]);
  const max = scenes[2];
  expect(max?.max, `${what}: the Max layer`).toEqual(
    gpu ? { mode: 'max', reason: 'drawn' } : { mode: 'pro', reason: 'operator' },
  );
  if (!gpu) expect(max?.drawn, `${what}: nothing drawn on the GPU`).toBe(0);
  for (const s of scenes) expect(s.words, `${what}: ${s.key}`).toContain('Placeholder name');
  expect(await studioFontsAsked(page), `${what}: no studio font asked for while it starts`).toBe(0);
}

test('every page warms an alpha.29 Pro template and a Max one: its GPU volumes on a hall screen and the stream, its Pro version on the LIVE picture', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({
    ...HOLD,
    ...WITH_A_CHIP,
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expectTemplates(win, '[data-testid="live-preview"]', 'the LIVE picture', false);
    await setUpScreen(win);
    const out = await outputPage(app);
    await expectTemplates(out, '[data-testid="output-root"]', 'an output', true);
    await win.getByTestId('open-stream').click();
    const program = await streamPage(app);
    await expectTemplates(program, '[data-testid="program-root"]', 'the stream’s page', true);
  } finally {
    await app.close();
  }
});
