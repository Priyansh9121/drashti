import type { Locator } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contrastRatio } from '../../src/shared/contrast';
import { expectNoSeriousA11yIssues } from './a11y';
import {
  chooseMenuItem,
  launchApp,
  NO_PLACEHOLDERS,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';

/*
 * The captions warning's Live Captions… among the status cards (captions.spec.ts :168, :226 and :366 on GitHub's
 * Windows and Macs: axe's serious color-contrast at 1.16:1, #14171c on #000000, on captions-warning-open). The cards
 * stand in LIVE's column since alpha.29, the right zone. The warning's line is on the warning's own wash, and there a
 * colour set's words are the window's (styles/app.css), but a secondary button draws its raised fill in the zone's
 * colours: the window's words on LIVE's surface. Now it is a warning's button, on the warning's wash in the warning's
 * words (captions/CaptionsWarning.tsx). Here, in White and Black (the runners' Follow is White, this Mac's is Black),
 * axe finds nothing serious on the line, and the button's words and the warning's reach 4.5:1 on what is drawn under
 * them. Placeholder phrases only.
 */

const SPEECH = {
  DRASHTI_TEST_SPEECH: 'alpha beta gamma कखग|delta epsilon zeta कखग',
  DRASHTI_TEST_SPEECH_HOLD: '1',
};

/** An element's words' colour and the colour under them: each box's own background, from its box up. */
const wordsOnGround = (target: Locator) =>
  target.evaluate((element) => {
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
    const layers: { rgb: number[]; alpha: number; at: string }[] = [];
    for (let at: HTMLElement | null = element as HTMLElement; at; at = at.parentElement) {
      const paint = read(getComputedStyle(at).backgroundColor);
      if (paint.alpha === 0) continue;
      layers.push({ ...paint, at: at.dataset['testid'] ?? at.className.slice(0, 60) });
      if (paint.alpha === 1) break;
    }
    let ground = [0, 0, 0];
    for (const layer of [...layers].reverse())
      ground = layer.rgb.map((v, i) => v * layer.alpha + (ground[i] ?? 0) * (1 - layer.alpha));
    const style = getComputedStyle(element);
    return {
      words: hex(read(style.color).rgb),
      ground: hex(ground),
      layers: layers.map((l) => `${hex(l.rgb)}@${l.alpha.toFixed(2)} ${l.at}`),
      zone: element.closest('[data-zone]')?.getAttribute('data-zone') ?? null,
      tokens: ['--color-fg', '--color-panel-2', '--color-field', '--window-words', '--window-panel-2'].map(
        (name) => `${name}: ${style.getPropertyValue(name).trim()}`,
      ),
    };
  });

for (const id of ['white', 'black'] as const)
  test(`${id}: the captions warning's Live Captions… reads on its warning, among the status cards`, async () => {
    test.setTimeout(120_000);
    const { app } = await launchApp({ ...NO_PLACEHOLDERS, ...SPEECH });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      expect(
        await win.evaluate((choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice), id),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
      // As captions.spec.ts:168 does: on, then the dialog closed, and the stand-in rests after its first phrase.
      await chooseMenuItem(app, 'live-captions');
      const dialog = win.getByTestId('captions-dialog');
      await dialog.getByTestId('captions-on').click();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      const line = win.getByTestId('captions-warning');
      await expect(line).toHaveText('Captions are resting: this computer cannot keep up.Live Captions…', {
        timeout: 15_000,
      });
      // A picture of the cards for a look's review, when asked for (CAPTIONS_SHOTS, a folder: as RING_SHOTS).
      const shots = process.env['CAPTIONS_SHOTS'];
      if (shots)
        await win.getByTestId('status-cards').screenshot({ path: `${shots}/captions-warning-${id}.png` });
      const open = line.getByTestId('captions-warning-open');
      const drawn = await wordsOnGround(open);
      const where = `${id}: Live Captions…'s words ${drawn.words} on ${drawn.ground} (${drawn.zone ?? 'no'} zone; ${drawn.layers.join(', ')}; ${drawn.tokens.join(', ')})`;
      await expectNoSeriousA11yIssues(win, `${id}: the captions warning`, '[data-testid="captions-warning"]');
      expect(drawn.layers.length, `${where}: something is drawn under the words`).toBeGreaterThan(0);
      expect(contrastRatio(drawn.words, drawn.ground), where).toBeGreaterThanOrEqual(4.5);
      // The warning's own words, beside it, on the wash: as the status cards' other warnings.
      const words = await wordsOnGround(line.locator('.truncate'));
      expect(
        contrastRatio(words.words, words.ground),
        `${id}: the warning's words ${words.words} on ${words.ground}`,
      ).toBeGreaterThanOrEqual(4.5);
      // It still opens the dialog.
      await open.click();
      await expect(dialog).toBeVisible();
    } finally {
      await app.close();
    }
  });
