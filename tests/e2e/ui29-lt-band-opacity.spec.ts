import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contrastRatio, WORDS_CONTRAST_MIN } from '../../src/shared/contrast';
import { bandFloor29 } from '../../src/shared/lower-third-band-floor-29';
import { TEMPLATE_DESIGNS_29 } from '../../src/shared/lower-third-template-data-29';
import {
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
} from './helpers';
import { goLive, makeSlides } from './placeholder-slides';
import { pixels } from './pixels';

/*
 * The Studio's "How solid the band is" on an alpha.29 template (SC-SCOPE row 3; the lead's ruling: wire it, with a
 * readability floor). The slider lightens the template's reading grounds in the Studio's preview, on the hall screen
 * and in the operator's preview, and at its minimum the words still read at 4.5:1 (shared/contrast.ts's rule for words)
 * on what is really painted, over a white slide: the hardest background for light words on a dark band.
 * Placeholder words and a plain white slide only.
 */

const design = TEMPLATE_DESIGNS_29.find((d) => d.id === 'lt29-open-interval');
if (!design) throw new Error('Expected the Open interval template');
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

const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .slice(0, 3)
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;
const cssHex = (css: string) => {
  const parts = /rgba?\(([^)]+)\)/u
    .exec(css)?.[1]
    ?.split(',')
    .map((part) => Number(part.trim()));
  if (!parts || parts.length < 3) throw new Error(`Not a colour: ${css}`);
  return { hex: hexOf(parts.map((c) => Math.round(c))), alpha: parts[3] ?? 1 };
};

/** The first line's reading ground on a page, settled: how solid it is said to be, its colour, and its words'. */
async function firstGround(scope: Page | Locator) {
  const template = scope.locator(`[data-lt-template="${design?.id ?? ''}"]`);
  await expect(template).toHaveAttribute('data-lt-template-phase', 'hold');
  await expect
    .poll(() =>
      template.locator('[data-lt-authored-scene] > div').evaluate((e) => (e as HTMLElement).style.opacity),
    )
    .toBe('1');
  const words = template.locator('[data-lt29-role="words"]').first();
  const id = (await words.getAttribute('data-lt29-ground')) ?? '';
  const ground = template.locator(`[data-lt29-role="ground"][data-lt29-target="${id}"]`);
  await expect(ground).toHaveCount(1);
  const [g, w] = await Promise.all([ground.boundingBox(), words.boundingBox()]);
  if (!g || !w) throw new Error('Expected the ground and its words on screen');
  const style = await ground.evaluate((e) => ({
    background: getComputedStyle(e).backgroundColor,
    solid: e.getAttribute('data-lt29-solid'),
  }));
  const ink = cssHex(await words.evaluate((e) => getComputedStyle(e).color)).hex;
  // Inside the ground, in its padding before the words begin: what the ground is painted as there.
  const at = { x: (g.x + w.x) / 2, y: g.y + g.height / 2 };
  expect(w.x - g.x, 'room in the ground before its words').toBeGreaterThan(2);
  return { ...cssHex(style.background), solid: style.solid, ink, at };
}

async function show(studio: Page, out: Page) {
  const button = studio.getByTestId('studio-show');
  await expect(button).toHaveText(/show/iu);
  await button.click();
  await expect(button).toHaveText('Hide');
  await expect(out.locator(`[data-lt-template="${design?.id ?? ''}"]`)).toHaveAttribute(
    'data-lt-template-phase',
    'hold',
  );
}

async function hide(studio: Page, out: Page) {
  await studio.getByTestId('studio-show').click();
  await expect(out.locator('[data-lt-template]')).toHaveCount(0);
}

test('How solid the band is lightens an alpha.29 template on screen, and at its minimum the words still read at 4.5:1 (Studio preview, hall screen, operator preview)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1440, height: 900 });
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    const white = await makeSlides(win, 'Placeholder white', [{ background: '#ffffff' }], {
      kind: 'cut',
      durationMs: 0,
    });
    await goLive(win, white, 0);

    // The template, chosen in the Studio as an operator would, over the preview's Light backdrop.
    const studio = await openStudio(app, win);
    await studio.getByTestId('studio-templates').click();
    const picker = studio.getByRole('dialog', { name: 'Lower third templates' });
    await picker.getByRole('button', { name: 'All templates', exact: true }).click();
    await picker.getByRole('searchbox', { name: 'Find a template' }).fill(design.template.name);
    await picker.locator(`[data-testid="studio-template"][data-template="${design.id}"]`).click();
    const preview = studio.getByTestId('lower-third-preview');
    await expect(preview.locator(`[data-lt-template="${design.id}"]`)).toHaveCount(1);
    await studio
      .getByRole('radiogroup', { name: 'Behind the preview' })
      .getByRole('radio', { name: 'Light' })
      .click();
    await expect(preview).toHaveAttribute('data-backdrop', 'light');
    await studio.getByRole('tab', { name: 'Style' }).click();
    const slider = studio.getByRole('slider', { name: 'How solid the band is' });
    await expect(slider).toHaveValue('100');

    // At 100%: solid, as designed, in the preview and on the hall screen.
    const solidPreview = await firstGround(preview);
    expect(solidPreview.alpha).toBe(1);
    expect(solidPreview.solid).toBeNull();
    const floor = bandFloor29([solidPreview.ink], solidPreview.hex);
    expect(floor, 'the floor leaves the slider room').toBeGreaterThan(0.3);
    expect(floor).toBeLessThan(0.95);
    await show(studio, out);
    const solidOut = await firstGround(out);
    expect(solidOut.alpha).toBe(1);
    const [solidPixel] = await pixels(out, [solidOut.at]);
    await hide(studio, out);

    // Above the floor the slider is followed as it is; under it, the floor holds.
    await slider.focus();
    for (let n = 0; n < 4; n++) await slider.press('ArrowLeft');
    await expect(slider).toHaveValue('80');
    await expect.poll(async () => (await firstGround(preview)).solid).toBe('0.8');
    expect((await firstGround(preview)).alpha).toBeCloseTo(0.8, 2);
    await slider.press('Home');
    await expect(slider).toHaveValue('0');
    await expect.poll(async () => (await firstGround(preview)).solid).toBe(String(floor));
    const least = await firstGround(preview);
    expect(least.alpha).toBeGreaterThanOrEqual(floor);
    expect(least.alpha).toBeLessThan(floor + 1 / 255 + 0.001);

    // Shown at the slider's minimum: lighter on the hall screen than solid, and its words still read on what is painted.
    await show(studio, out);
    const leastOut = await firstGround(out);
    expect(leastOut.solid).toBe(String(floor));
    const [leastPixel] = await pixels(out, [leastOut.at]);
    const painted = hexOf(leastPixel ?? []);
    expect(painted, 'the band is lighter over the white slide').not.toBe(hexOf(solidPixel ?? []));
    expect(
      Math.max(...[0, 1, 2].map((i) => Math.abs((leastPixel?.[i] ?? 0) - (solidPixel?.[i] ?? 0)))),
      `${painted} against solid ${hexOf(solidPixel ?? [])}`,
    ).toBeGreaterThan(30);
    expect(contrastRatio(leastOut.ink, painted), `${leastOut.ink} on ${painted}`).toBeGreaterThanOrEqual(
      WORDS_CONTRAST_MIN,
    );

    // The operator's preview of the hall draws it the same: at the floor, its words reading on what is painted there.
    const live = win.getByTestId('live-preview');
    const leastLive = await firstGround(live);
    expect(leastLive.solid).toBe(String(floor));
    const [livePixel] = await pixels(win, [leastLive.at]);
    const livePainted = hexOf(livePixel ?? []);
    expect(
      contrastRatio(leastLive.ink, livePainted),
      `${leastLive.ink} on ${livePainted}`,
    ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    await hide(studio, out);
  } finally {
    await app.close();
  }
});
