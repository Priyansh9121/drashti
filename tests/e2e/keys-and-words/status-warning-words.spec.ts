import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  closeLibrary,
  dropFiles,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';

/*
 * A failed import's line among the status cards (operator-ui.spec.ts:175 on Windows, GitHub run 49657576341: axe's
 * serious color-contrast at 1.16:1, #14171c on #000000). Since alpha.29 the cards stand in LIVE's column, the right
 * zone, on its surface. The line drew a warning's words (text-warning-fg) with no warning wash under them: in a colour
 * set those are the window's words, the left zone's, made for the left zone's surface (the wash), and on LIVE's
 * surface they fall under 4.5:1 in 974 of the 2,000 sets. White's are #14171c and its LIVE column is #000000. Now the
 * warning's icon and words stand on their own wash, as the other warning cards' do (NodeWarnings, CaptionsWarning,
 * BackupWarning); its Dismiss stays on the card. In White and Black here, axe finds nothing serious on the line, and its
 * words reach 4.5:1 on the colour they are drawn on.
 */

/** The line's words' colour and the colour under them: each box's own background, from the words' box up. */
const wordsOnGround = (win: Page) =>
  win.getByTestId('import-result').evaluate((line) => {
    const words = line.querySelector<HTMLElement>('.truncate');
    if (!words) throw new Error('the line has no words');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No colour resolver');
    const read = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
      return { rgb: [r, g, b], alpha: a / 255 };
    };
    const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    const layers: { rgb: number[]; alpha: number }[] = [];
    for (let at: HTMLElement | null = words; at; at = at.parentElement) {
      const paint = read(getComputedStyle(at).backgroundColor);
      if (paint.alpha === 0) continue;
      layers.push(paint);
      if (paint.alpha === 1) break;
    }
    let ground = [0, 0, 0];
    for (const layer of layers.reverse())
      ground = layer.rgb.map((v, i) => v * layer.alpha + (ground[i] ?? 0) * (1 - layer.alpha));
    return {
      words: hex(read(getComputedStyle(words).color).rgb),
      ground: hex(ground),
      layers: layers.length,
    };
  });

for (const id of [DEFAULT_LIGHT.id, DEFAULT_DARK.id] as const)
  test(`${id}: a failed import's line among the status cards reads, its warning on its own wash`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      expect(
        await win.evaluate((choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice), id),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
      // As operator-ui.spec.ts does: one song that imports and one empty file that cannot.
      const dir = mkdtempSync(join(tmpdir(), 'drashti-warning-'));
      const song = join(dir, 'Placeholder Dropped Song.txt');
      const empty = join(dir, 'Placeholder Empty Song.txt');
      writeFileSync(song, 'Placeholder dropped line\n');
      writeFileSync(empty, '\n');
      await openLibrary(win);
      await dropFiles(win, win.getByTestId('library-drop'), [song, empty]);
      const notice = win.getByTestId('import-notice').filter({ hasText: 'Placeholder Empty Song' });
      await expect(notice).toBeVisible();
      await notice.getByRole('button', { name: 'Dismiss import notice' }).click();
      await closeLibrary(win);
      const line = win.getByTestId('import-result');
      await expect(line.getByLabel('Problems')).toBeVisible();
      await expectNoSeriousA11yIssues(
        win,
        `${id}: the failed import's line`,
        '[data-testid="import-result"]',
      );
      const drawn = await wordsOnGround(win);
      expect(drawn.layers, `${id}: something is drawn under the words`).toBeGreaterThan(0);
      expect(
        contrastRatio(drawn.words, drawn.ground),
        `${id}: the line's words ${drawn.words} on ${drawn.ground}`,
      ).toBeGreaterThanOrEqual(4.5);
      await expect(line.getByRole('button', { name: 'Dismiss', exact: true })).toBeVisible();
    } finally {
      await app.close();
    }
  });
