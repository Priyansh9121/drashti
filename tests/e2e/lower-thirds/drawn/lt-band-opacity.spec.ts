import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contrastRatio, over, WORDS_CONTRAST_MIN } from '../../../../src/shared/words/contrast';
import {
  bandFloor29,
  lookFill29,
} from '../../../../src/shared/lower-thirds/lifecycle/lower-third-band-floor';
import {
  motionPieces,
  motionWordsShare,
} from '../../../../src/shared/lower-thirds/templates/lower-third-styles';
import { TEMPLATE_DESIGNS_29 } from '../../../../src/shared/lower-thirds/templates/lower-third-template-data';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  type LowerThirdLook,
} from '../../../../src/shared/lower-thirds/lower-thirds';
import {
  type PageGlobals,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
} from '../../helpers/helpers';
import {
  engineState,
  goLive,
  holdClock,
  makeSlides,
  setMovement,
} from '../../helpers/shows/placeholder-slides';
import { near, pixels } from '../../helpers/seeing/pixels';

/*
 * The Studio's "How solid the band is" on an alpha.29 template (SC-SCOPE row 3; the lead's ruling: wire it, with a
 * readability floor). The slider lightens the template's reading grounds in the Studio's preview, on the hall screen
 * and in the operator's preview, and at its minimum the words still read at 4.5:1 (shared/words/contrast.ts's rule for words)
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

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
const alphaOf = (fill: string) => parseInt(fill.slice(7, 9), 16) / 255;
const rgbOf = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

test('Light and the second colour moving over an older lower third’s band keep its words at 4.5:1 over a white slide: capped behind the words’ box, whole outside it; the colours changing gently come only as far as the words read', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    // Screens follow the room's Movement (owner ruling 15 Dec 2026), and every room starts Calm: drawn in Bold.
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    await outputReady(out);
    const white = await makeSlides(win, 'Placeholder white', [{ background: '#ffffff' }], {
      kind: 'cut',
      durationMs: 0,
    });
    await goLive(win, white, 0);
    const layer = out.getByTestId('lower-third-layer');

    /** Up over the white slide, its engine clock held `t` ms in; the band's box and its words' box (page pixels). */
    const up = async (id: string, look: LowerThirdLook, t: number) => {
      await holdClock(app, Date.now() - 60_000);
      const shown = await dispatch(win, {
        type: 'showLowerThird',
        // The second line short and on the right (align right): room in its line, left of its words, for a point.
        lowerThird: {
          id,
          lines: ['Placeholder name for the check', 'P'],
          look,
          where: 'both',
          animation: 'fade-steady',
        },
      });
      expect(shown).toMatchObject({ ok: true });
      const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
      expect(shownAt).toBeGreaterThan(0);
      await holdClock(app, shownAt + t);
      await expect(layer).toHaveAttribute('data-lt-phase', 'still');
      await expect(layer).toHaveAttribute('data-lt-motion-at', String(t));
      const band = layer.locator('[data-lt-band]');
      const [box, room, second] = await Promise.all([
        band.boundingBox(),
        band.evaluate((e) => {
          const s = getComputedStyle(e);
          return {
            width: (e as HTMLElement).offsetWidth,
            top: parseFloat(s.paddingTop),
            left: parseFloat(s.paddingLeft),
            bottom: parseFloat(s.paddingBottom),
          };
        }),
        layer.locator('[data-lt-line]').nth(1).boundingBox(),
      ]);
      if (!box || !second) throw new Error('Expected the band and its second line on screen');
      const scale = box.width / room.width;
      return { box, second, scale, room };
    };

    // Light passing over (white, 0.34 at its middle) with the band at 70%: at full strength it would take white words
    // under 4.5:1 over the white slide; behind the words' box it keeps only its share, outside it all of it.
    const shine: LowerThirdLook = {
      ...DEFAULT_LOWER_THIRD_LOOK,
      motion: 'shine',
      align: 'right',
      bandOpacity: 0.7,
    };
    const share = motionWordsShare('shine', shine);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(1);
    expect(motionPieces('shine', shine)).toHaveLength(1);
    // A third of the way along the band in the period after its first: its middle crosses the band's left half.
    const { box, second, scale, room } = await up('placeholder-shine-floor', shine, 4603);
    const capped = layer.locator('[data-lt-words-cap]');
    await expect(capped).toHaveCount(1);
    expect(await capped.getAttribute('data-lt-words-cap')).toBe(String(share));
    expect(await capped.evaluate((e) => getComputedStyle(e).maskComposite)).toBe('subtract, add');
    const piece = await layer.locator('[data-lt-piece="0"]').boundingBox();
    if (!piece) throw new Error('Expected the light on screen');
    // Its middle, slanted 20° (skewX(-20deg) about its centre): where it crosses a height `y`.
    const middle = (y: number) =>
      piece.x + piece.width / 2 - Math.tan((20 * Math.PI) / 180) * (y - (piece.y + piece.height / 2));
    const inY = second.y + second.height / 2;
    const outY = box.y + box.height - (room.bottom * scale) / 2;
    const inside = { x: middle(inY), y: inY };
    const outside = { x: middle(outY), y: outY };
    expect(inside.x, 'the light crosses the second line left of its words').toBeGreaterThan(
      box.x + room.left * scale + 4,
    );
    expect(inside.x).toBeLessThan(box.x + box.width * 0.75);
    const [inPx, outPx] = await pixels(out, [inside, outside]);
    const ground = over(
      shine.band,
      alphaOf(lookFill29(shine.band, shine.bandOpacity, shine.text)),
      '#ffffff',
    );
    const full = over('#ffffff', 0.34, ground);
    const kept = over('#ffffff', 0.34 * share, ground);
    expect(contrastRatio(shine.text, full), 'at full strength the light takes the words under').toBeLessThan(
      WORDS_CONTRAST_MIN,
    );
    expect(near(outPx, rgbOf(full), 12), `outside the words' box ${hexOf(outPx ?? [])} for ${full}`).toBe(
      true,
    );
    expect(near(inPx, rgbOf(kept), 12), `behind the words ${hexOf(inPx ?? [])} for ${kept}`).toBe(true);
    expect(
      contrastRatio(shine.text, hexOf(inPx ?? [])),
      `${shine.text} on ${hexOf(inPx ?? [])}`,
    ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);

    // The colours changing gently, at their most (halfway over the band): pale yellow over a deep blue band at 100%
    // would take white words under; it comes only as far as they read over the mix.
    const tint: LowerThirdLook = {
      ...DEFAULT_LOWER_THIRD_LOOK,
      motion: 'tint',
      align: 'right',
      band: '#1e3a8a',
      accent: '#fde047',
      bandOpacity: 1,
    };
    expect(contrastRatio(tint.text, over('#fde047', 0.5, tint.band))).toBeLessThan(WORDS_CONTRAST_MIN);
    const start = /#[\da-f]{8}/u.exec(String(motionPieces('tint', tint)[0]?.['background']))?.[0] ?? '';
    expect(alphaOf(start), 'capped').toBeLessThan(1);
    const t = await up('placeholder-tint-floor', tint, 15_000);
    await expect(layer.locator('[data-lt-piece="0"]')).toHaveCSS('opacity', '0.5');
    await expect(layer.locator('[data-lt-words-cap]')).toHaveCount(0);
    // Near the band's start (the second colour's strongest), in the second line left of its words.
    const at = { x: t.box.x + t.room.left * t.scale + 4, y: t.second.y + t.second.height / 2 };
    const along = (at.x - t.box.x) / t.box.width;
    const strength = 0.5 * alphaOf(start) * (1 - 0.7 * along);
    const [tintPx] = await pixels(out, [at]);
    const mixed = over('#fde047', strength, tint.band);
    expect(near(tintPx, rgbOf(mixed), 12), `${hexOf(tintPx ?? [])} for ${mixed}`).toBe(true);
    expect(
      contrastRatio(tint.text, hexOf(tintPx ?? [])),
      `${tint.text} on ${hexOf(tintPx ?? [])}`,
    ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    await dispatch(win, { type: 'hideLowerThird' });
  } finally {
    await app.close();
  }
});
