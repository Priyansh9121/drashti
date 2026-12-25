import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { LOWER_THIRD_29_IDS } from '../../../src/shared/lower-thirds/lower-third';
import { reviewedPickName29 } from '../../../src/shared/lower-thirds/templates/lower-third-picker';
import { OFFERED_LIST } from '../../../src/shared/lower-thirds/templates/lower-third-studio';
import { REVIEWED_LOWER_THIRD_TIERS_29 } from '../../../src/shared/lower-thirds/lifecycle/lower-third-tier-data';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, openSection, operatorPage, operatorReady, windowShowing } from '../helpers/helpers';

/*
 * sc-picker (15 Dec 2026, the lead: "the operator can pick all 48"): in the built app, the Lower Thirds studio's
 * Animation tab lists each of the 48 reviewed alpha.29 lower thirds by its name; choosing one names it, says how
 * it plays, and plays it in the live preview with its own drawing (its LtMotion29 overlay); Save keeps its id in the
 * library. Held still (the computer asking for reduced motion), the preview still draws it, landed. Placeholder words.
 */

const isStudio = (p: Page) => p.url().includes('lower-thirds.html');
const NAME = 'Placeholder picker';

async function openStudio(app: ElectronApplication, win: Page): Promise<Page> {
  await openSection(win, 'lower-thirds');
  const panel = win.getByTestId('lower-thirds-panel');
  await panel.scrollIntoViewIfNeeded();
  await panel.getByTestId('lower-third-studio').click();
  const studio = await windowShowing(app, isStudio, 'the Lower Thirds studio');
  await expect(studio.getByTestId('lt-studio')).toBeVisible({ timeout: 30_000 });
  return studio;
}

async function tab(studio: Page, name: string): Promise<void> {
  await studio.getByRole('tab', { name }).click();
  await expect(studio.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
}

/** What the library keeps for the lower third made here (read from the main process, as the next start reads it). */
const kept = (win: Page) =>
  win.evaluate(
    async (name) =>
      (await (globalThis as PageGlobals).drashti.lowerThirds.list())
        .filter((l) => l.lines[0] === name)
        .map((l) => ({ animation: l.animation, outAnimation: l.outAnimation ?? null })),
    NAME,
  );

test('the 48 reviewed lower thirds: each chosen in the Studio by its name, how it plays said, previewed with its own drawing, and saved with its id; held still, the preview draws it landed', async () => {
  test.setTimeout(420_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1440, height: 900 });
  const studio = await openStudio(app, win);

  await tab(studio, 'Words');
  const lines = studio.getByTestId('lower-third-line');
  await lines.nth(0).fill(NAME);
  await lines.nth(1).fill('નમૂના ભૂમિકા');

  await tab(studio, 'Animation');
  const designs = studio.getByTestId('lower-third-design');
  await expect(designs).toHaveCount(48);
  await expect(studio.getByTestId('lower-third-designs-count')).toHaveText('48');
  // The library's ways in and out, as they were.
  await expect(studio.getByTestId('lower-third-animation')).toHaveCount(OFFERED_LIST.length);
  const names = await designs.allTextContents();
  const ids = await designs.evaluateAll((els) => els.map((el) => el.getAttribute('data-id') ?? ''));
  expect([...ids].sort()).toEqual([...LOWER_THIRD_29_IDS].sort());
  for (const [i, id] of ids.entries()) {
    expect(names[i], id).toBe(reviewedPickName29(id));
    expect(names[i], id).not.toContain(id);
  }

  const preview = studio.getByTestId('lower-third-preview');
  const chosen = studio.getByTestId('lower-third-animation-chosen');
  const note = studio.getByTestId('lower-third-design-note');
  const save = studio.getByTestId('lower-third-save');
  const drawn: Record<string, number> = {};
  for (const id of LOWER_THIRD_29_IDS) {
    const name = reviewedPickName29(id) ?? '';
    const row = designs.and(studio.locator(`[data-id="${id}"]`));
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await expect(row, id).toHaveAttribute('aria-pressed', 'true');
    await expect(chosen, id).toHaveText(name);
    await expect(studio.getByTestId('lower-third-out-chosen'), id).toHaveText('Its own way out');
    await expect(note, id).toContainText(
      REVIEWED_LOWER_THIRD_TIERS_29[id] === 'max'
        ? 'Drawn in 3D where the computer has a graphics chip; without one it plays flat.'
        : 'It has its own way in, its own life while up, and its own way out.',
    );
    // The preview plays it with its own drawing: its overlay, measured and drawn with its scene's nodes.
    const overlay = preview.locator(`svg[data-lt-motion29="${id}"]`);
    await expect(overlay, id).toHaveCount(1);
    await expect.poll(() => overlay.locator('[data-lt29-node]').count(), { message: id }).toBeGreaterThan(0);
    drawn[id] = await overlay.locator('[data-lt29-node]').count();
    // Saved: the library keeps its id coming in, and its own way out.
    await save.click();
    await expect.poll(() => kept(win), { message: id }).toEqual([{ animation: id, outAnimation: null }]);
  }
  console.log(`sc-picker: overlay nodes drawn per design ${JSON.stringify(drawn)}`);
  console.log(`sc-picker: the note in this run: ${JSON.stringify(await note.allInnerTexts())}`);
  await expectNoSeriousA11yIssues(studio, 'the studio: the 48 designs listed, one chosen');

  // Found by the one box, by its name; "max" still finds what it found.
  const box = studio.getByTestId('lower-third-search');
  await box.fill('cluster');
  expect(await designs.evaluateAll((els) => els.map((el) => el.getAttribute('data-id')))).toEqual([
    'hairline-type',
    'letter-drop',
  ]);
  await box.fill('max');
  await expect(designs).toHaveCount(
    LOWER_THIRD_29_IDS.filter((id) => REVIEWED_LOWER_THIRD_TIERS_29[id] === 'max').length,
  );
  await box.fill('');

  // Held still (the computer set to reduce motion): it says so, and the preview draws it where it lands.
  // First with movement allowed, and lively, as a new install is: the same words and mark say that it plays.
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively')),
  ).toEqual({
    ok: true,
  });
  await studio.emulateMedia({ reducedMotion: 'no-preference' });
  const three = ['letter-drop', 'name-first', 'gold-thread'];
  for (const id of three) {
    await designs.and(studio.locator(`[data-id="${id}"]`)).click();
    await expect(preview, `${id}, movement allowed`).toHaveAttribute('data-playing', 'true');
    await expect(note, `${id}, movement allowed`).not.toContainText('holds it still');
  }
  await studio.emulateMedia({ reducedMotion: 'reduce' });
  for (const id of three) {
    await designs.and(studio.locator(`[data-id="${id}"]`)).click();
    await expect(note, id).toContainText(
      'This preview holds it still: this computer is set to reduce motion.',
    );
    await expect(preview, id).not.toHaveAttribute('data-playing', 'true');
    const overlay = preview.locator(`svg[data-lt-motion29="${id}"]`);
    await expect(overlay, id).toHaveCount(1);
    await expect.poll(() => overlay.locator('[data-lt29-node]').count(), { message: id }).toBeGreaterThan(0);
    // Its parts are shown (the item draws 'still'), not hidden as an un-owned phase would be.
    expect(await overlay.evaluate((svg) => (svg as SVGElement).style.opacity), id).not.toBe('0');
    await save.click();
    await expect.poll(() => kept(win), { message: id }).toEqual([{ animation: id, outAnimation: null }]);
  }
  await app.close();
});
