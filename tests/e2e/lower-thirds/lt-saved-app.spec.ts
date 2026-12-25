import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import original from '../../../src/shared/__fixtures__/lower-third-legacy-inputs-29.json';
import { LEGACY_LOWER_THIRD_TEMPLATES } from '../../../src/shared/lower-thirds/templates/lower-third-templates';
import { lowerThirdInputSchema, type LowerThirdInput } from '../../../src/shared/lower-thirds/lower-thirds';
import { shownLines } from '../../../src/shared/lower-thirds/lower-third-words';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  relaunchApp,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { makeTestImage } from '../helpers/shows/test-media';

/*
 * The 108 lower thirds from before alpha.29, each saved in a library: as it came, and twice with somebody's own words
 * (English, Gujarati) and logo. Drashti quits and starts again. Then each goes up on the hall's screen in its own
 * style, moving background and font, with those words and that logo, and the Studio still finds its template.
 *
 * A long sweep, so it is started by hand, after electron-vite build:
 * UI29_LT_SAVED=1 playwright test tests/e2e/lower-thirds/lt-saved-app.spec.ts (playwright.config.ts).
 * UI29_LT_SAVED_IDS=glass,hairline takes only those.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const asked = (process.env['UI29_LT_SAVED_IDS'] ?? '').split(',').filter(Boolean);
const designs = LEGACY_LOWER_THIRD_TEMPLATES.filter((t) => asked.length === 0 || asked.includes(t.id));
const PART = 27;
const parts = Array.from({ length: Math.ceil(designs.length / PART) }, (_, i) =>
  designs.slice(i * PART, (i + 1) * PART),
);
const OWN_WORDS = [
  ['Saved user name', 'Saved user role', 'Saved user line'],
  ['મારા સાચવેલ શબ્દો', 'સાચવેલ ભૂમિકા', 'ત્રીજી સાચવેલ પંક્તિ'],
];

const save = (win: Page, input: LowerThirdInput) =>
  win.evaluate(async (value) => {
    const result = await (globalThis as PageGlobals).drashti.lowerThirds.save(null, value);
    if (!result.ok) throw new Error(result.message);
    return result.id;
  }, input);

for (const [index, part] of parts.entries())
  test(`the lower thirds from before alpha.29, part ${String(index + 1)} of ${String(parts.length)}: saved, Drashti started again, each on the hall’s screen with its own look, words and logo`, async () => {
    test.setTimeout(120_000 + part.length * 20_000);
    const folder = mkdtempSync(join(tmpdir(), 'lt-saved-'));
    const saved: { id: string; input: LowerThirdInput }[] = [];

    const first = await launchApp();
    try {
      const win = await operatorPage(first.app);
      await operatorReady(win);
      const picture = await makeTestImage(win, join(folder, 'Placeholder logo.png'), {
        width: 32,
        height: 32,
        color: '#737373',
      });
      const [media] = await importAndGetIds(win, [picture]);
      if (!media) throw new Error('the placeholder logo was not imported');
      for (const { id } of part) {
        // As alpha.28 kept it, not as today's list has it.
        const input = lowerThirdInputSchema.parse(original.find((o) => o.id === id)?.input);
        saved.push({ id: await save(win, input), input });
        for (const lines of OWN_WORDS) {
          const own = lowerThirdInputSchema.parse({
            ...input,
            lines,
            logo: { media, fit: 'contain' },
            seconds: 37,
            outAnimation: input.animation,
          });
          saved.push({ id: await save(win, own), input: own });
        }
      }
    } finally {
      await first.app.close();
    }

    const { app } = await relaunchApp(first.userData, { DRASHTI_WINDOWED_OUTPUTS: '1' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const listed = await win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.list());
      for (const { id, input } of saved)
        expect(
          listed.find((l) => l.id === id),
          input.animation,
        ).toEqual({ id, ...input });

      await setUpScreen(win, 'Placeholder hall', 0);
      const out = await outputPage(app);
      await outputReady(out);
      const drawn = out.getByTestId('lower-third-layer');
      for (const { id, input } of saved) {
        expect(
          await win.evaluate((i) => (globalThis as PageGlobals).drashti.lowerThirds.show(i), id),
        ).toMatchObject({ ok: true });
        await expect(drawn).toHaveAttribute('data-lt-id', id);
        await expect(drawn).toHaveAttribute('data-lt-phase', 'still');
        await expect(drawn).toHaveAttribute('data-lt-style', input.look.style ?? 'box');
        await expect(drawn).toHaveAttribute('data-lt-motion', input.look.motion ?? 'none');
        await expect(drawn).toHaveAttribute('data-lt-font', input.look.font);
        expect(await drawn.locator('[data-lt-line]').allTextContents()).toEqual(shownLines(input.lines));
        const logo = drawn.locator('[data-lt-logo] img');
        await expect(logo).toHaveCount(input.logo ? 1 : 0);
        if (input.logo) {
          expect(await logo.getAttribute('src')).toContain(`drashti-media://media/${input.logo.media}`);
          await expect
            .poll(() => logo.evaluate((image) => (image as HTMLImageElement).naturalWidth))
            .toBeGreaterThan(0);
        }
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.hide()),
        ).toMatchObject({ ok: true });
        await expect(drawn).toHaveCount(0);
      }

      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.studio(null)),
      ).toMatchObject({ ok: true });
      const studio = await windowShowing(
        app,
        (page) => page.url().includes('lower-thirds.html'),
        'Lower Thirds studio',
      );
      await studio.getByTestId('studio-templates').click();
      const picker = studio.getByRole('dialog', { name: 'Lower third templates' });
      await picker.getByRole('button', { name: 'All templates', exact: true }).click();
      for (const { id, name, tier } of part) {
        await picker.getByRole('searchbox', { name: 'Find a template' }).fill(`${tier} ${name}`);
        const tile = picker.locator(`[data-testid="studio-template"][data-template="${id}"]`);
        await expect(tile).toHaveCount(1);
        await expect(tile).toHaveAttribute('data-tier', tier);
      }
    } finally {
      await app.close();
    }
  });
