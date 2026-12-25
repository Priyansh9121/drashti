import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contrastRatio, WORDS_CONTRAST_MIN } from '../../../../src/shared/words/contrast';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  type LowerThirdLook,
} from '../../../../src/shared/lower-thirds/lower-thirds';
import { ltMotion29 } from '../../../../src/shared/lower-thirds/motion/kit';
import {
  type PageGlobals,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../../helpers/helpers';
import { decodePng } from '../../helpers/seeing/png-decode';
import {
  drawPicture,
  engineState,
  goLive,
  halves,
  holdClock,
  makeSlides,
  setMovement,
} from '../../helpers/shows/placeholder-slides';

/*
 * The logo's cut (sweep B109) and the words' cap (BAND D159) on the same run of ornaments, on a screen over a white
 * slide, in the built app. The run keeps one group, its mask the words' mask taken inside the logo's cut, so the two
 * masks multiply: under the logo's square none of the run is drawn, over the words' ink only the share at which they
 * read at 4.5:1, and elsewhere all of it. A placeholder logo and placeholder words only.
 */

const AMBER = '#f59e0b';
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .slice(0, 3)
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;

/** A screen with a white slide live, the room in Bold. */
async function whiteScreen(app: ElectronApplication) {
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const out = await outputPage(app);
  await setMovement(app, 'bold');
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
  await outputReady(out);
  const white = await makeSlides(win, 'Placeholder white', [{ background: '#ffffff' }], {
    kind: 'cut',
    durationMs: 0,
  });
  await goLive(win, white, 0);
  return { win, out };
}

/** The screen's pixels (css px), with `hide` hidden for the read (visibility only: nothing is laid out anew). */
async function pixelsWithout(out: Page, layer: Locator, hide: string) {
  await layer.evaluate((root, selector) => {
    for (const element of root.querySelectorAll<HTMLElement | SVGElement>(selector))
      element.style.visibility = 'hidden';
  }, hide);
  try {
    await out.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
    );
    const shot = decodePng(await out.screenshot({ scale: 'css' }));
    return (x: number, y: number) => {
      const i = (Math.round(y) * shot.width + Math.round(x)) * 4;
      return [shot.rgba[i] ?? 0, shot.rgba[i + 1] ?? 0, shot.rgba[i + 2] ?? 0];
    };
  } finally {
    await layer.evaluate((root, selector) => {
      for (const element of root.querySelectorAll<HTMLElement | SVGElement>(selector))
        element.style.visibility = '';
    }, hide);
  }
}

test('A run of ornaments under both the logo’s cut and the words’ cap: none under the logo, the share over the words’ ink, all of it elsewhere (B109, D159)', async () => {
  test.setTimeout(180_000);
  // No graphics chip: ribbon-wave's flat twin, its solid faces over the band's panel (as the D159 test). At device scale
  // 1, as GitHub's Mac and Windows runners draw (the D159 test's da5ad2b3b5): the reads below step one CSS pixel at a
  // time, so a Retina Mac's raster is not what CI sees (1280 × 720 at size 5 read 40 over the words' ink at scale 2 and
  // 20 at scale 1, Windows's own 150 / 20 / 548).
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
    },
    undefined,
    {},
    ['--force-device-scale-factor=1'],
  );
  try {
    const { win, out } = await whiteScreen(app);
    // The screen at 960 × 540, half the stage: it fits the 1024 × 768 display of GitHub's Mac runner, which holds a
    // 1280 × 720 one to 645 high (the D159 test's a803debcea).
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const url = w.webContents.getURL();
        if (url.includes('output.html') && !url.includes('identify=')) w.setContentSize(960, 540);
      }
    });
    await expect.poll(() => out.evaluate(() => [innerWidth, innerHeight].join('x'))).toBe('960x540');
    const dir = mkdtempSync(join(tmpdir(), 'drashti-logo-words-cap-'));
    const file = await drawPicture(
      win,
      join(dir, 'Placeholder logo.png'),
      halves('255, 153, 0', '16, 24, 40'),
      {
        width: 256,
        height: 256,
      },
    );
    const [logo] = await importAndGetIds(win, [file]);
    if (!logo) throw new Error('the placeholder logo was not added to the library');
    // Words at size 10 (of 2-12), as the D159 test's: at scale 1 and 960 × 540, 495 face pixels under the logo's square,
    // 107 over the words' ink and 2199 elsewhere (size 8: 280 / 28 / 1063), each well past the 20 the reads need.
    const look: LowerThirdLook = { ...DEFAULT_LOWER_THIRD_LOOK, accent: AMBER, size: 10 };
    const motion = ltMotion29('ribbon-wave');
    if (!motion) throw new Error('Expected ribbon-wave');
    await holdClock(app, Date.now() - 60_000);
    const lowerThird = {
      id: 'placeholder-logo-words-cap',
      // sc-band's placeholder words (the D159 test): the role's vowel signs rise past its line box onto the ribbon's
      // sheet, so the sheet's faces lie under the words' ink there.
      lines: ['શ્રી ક્ષેત્રપાલ', 'પ્રિય સત્સંગી'],
      look,
      where: 'both',
      animation: 'ribbon-wave',
      logo: { media: logo },
    };
    expect(await dispatch(win, { type: 'showLowerThird', lowerThird })).toMatchObject({ ok: true });
    const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
    expect(shownAt).toBeGreaterThan(0);
    await holdClock(app, shownAt + motion.inMs + 1500);
    const layer = out.getByTestId('lower-third-layer');
    await expect(layer).toHaveAttribute('data-lt-phase', 'still');
    await expect(layer.locator('[data-lt-logo] img')).toBeVisible({ timeout: 10_000 });
    await expect(layer.locator('[data-lt29-logo-hole]')).toBeAttached({ timeout: 10_000 });
    await expect(layer.locator('g[data-lt29-logo-cut][data-lt29-words-cap]').first()).toBeAttached({
      timeout: 10_000,
    });

    // In the page: points on a solid amber face, 1.5 px clear of its edges and of anything drawn over it, under the
    // logo's square (3 px in), over the words' ink (under the run's mask's veils, 1.5 px in) and well outside both.
    const seen = await layer.evaluate((root) => {
      const svg = root.querySelector<SVGSVGElement>('svg[data-lt-motion29]');
      const toPage = svg?.getScreenCTM();
      const logoBox = root.querySelector('[data-lt-logo]')?.getBoundingClientRect();
      if (!svg || !toPage || !logoBox) return null;
      const scale = Math.hypot(toPage.a, toPage.b);
      const clear = 1.5 / scale;
      const nearLogo = (x: number, y: number, by: number) =>
        x >= logoBox.left - by &&
        x <= logoBox.right + by &&
        y >= logoBox.top - by &&
        y <= logoBox.bottom + by;
      const shapes = Array.from(svg.querySelectorAll<SVGGeometryElement>('[data-lt29-node]'));
      const drawn = new Map(shapes.map((s) => [s, s.getBoundingClientRect()]));
      const faces = shapes.filter(
        (s) =>
          s.getAttribute('data-lt29-fill') === 'accent' &&
          getComputedStyle(s).visibility !== 'hidden' &&
          Number(getComputedStyle(s).opacity) >= 0.99,
      );
      const logoSquare: { x: number; y: number }[] = [];
      const ink: { x: number; y: number }[] = [];
      const elsewhere: { x: number; y: number }[] = [];
      const masks: string[] = [];
      for (const face of faces) {
        const group = face.closest('g[data-lt29-logo-cut]');
        const maskId = /url\(#([^)]+)\)/u.exec(group?.getAttribute('mask') ?? '')?.[1];
        if (!group || !maskId) continue;
        masks.push(maskId);
        const veils = Array.from(svg.querySelectorAll(`mask[id="${maskId}"] rect[fill="#000"]`), (r) => ({
          x: Number(r.getAttribute('x')),
          y: Number(r.getAttribute('y')),
          width: Number(r.getAttribute('width')),
          height: Number(r.getAttribute('height')),
        }));
        const inVeil = (x: number, y: number, by = 0) =>
          veils.some(
            (v) => x >= v.x - by && x <= v.x + v.width + by && y >= v.y - by && y <= v.y + v.height + by,
          );
        const faceToPage = face.getScreenCTM();
        if (!faceToPage) continue;
        const faceToSvg = toPage.inverse().multiply(faceToPage);
        const box = face.getBBox();
        for (let y = box.y + clear; y < box.y + box.height; y += 1 / scale)
          for (let x = box.x + clear; x < box.x + box.width; x += 1 / scale) {
            const p = new DOMPoint(x, y);
            const round = [
              p,
              new DOMPoint(x - clear, y - clear),
              new DOMPoint(x + clear, y - clear),
              new DOMPoint(x - clear, y + clear),
              new DOMPoint(x + clear, y + clear),
            ];
            if (!round.every((q) => face.isPointInFill(q))) continue;
            const page = p.matrixTransform(faceToPage);
            const others = shapes.some((s) => {
              if (s === face || !(s.compareDocumentPosition(face) & Node.DOCUMENT_POSITION_PRECEDING))
                return false;
              const r = drawn.get(s);
              if (
                r &&
                (page.x < r.left - 3 || page.x > r.right + 3 || page.y < r.top - 3 || page.y > r.bottom + 3)
              )
                return false;
              const own = s.getScreenCTM()?.inverse();
              const filled = getComputedStyle(s).fill !== 'none';
              return round.some((q) => {
                const at = own ? q.matrixTransform(faceToPage).matrixTransform(own) : q;
                return (filled && s.isPointInFill(at)) || s.isPointInStroke(at);
              });
            });
            if (others) continue;
            if (page.x < 2 || page.y < 2 || page.x > innerWidth - 3 || page.y > innerHeight - 3) continue;
            const at = p.matrixTransform(faceToSvg);
            if (nearLogo(page.x, page.y, -3)) logoSquare.push({ x: page.x, y: page.y });
            else if (nearLogo(page.x, page.y, 3)) continue;
            else if (inVeil(at.x, at.y, -clear)) ink.push({ x: page.x, y: page.y });
            else if (!inVeil(at.x, at.y, 4 / scale)) elsewhere.push({ x: page.x, y: page.y });
          }
      }
      return { faces: faces.length, masks: [...new Set(masks)], logoSquare, ink, elsewhere, scale };
    });
    if (!seen) throw new Error('Expected the motion’s overlay and the logo');
    test.info().annotations.push({
      type: 'B109 with D159',
      description: `${String(seen.logoSquare.length)} face pixels under the logo, ${String(seen.ink.length)} over the ink, ${String(seen.elsewhere.length)} elsewhere, at ${seen.scale.toFixed(3)} px a band pixel; masks ${seen.masks.join(', ')}`,
    });
    expect(seen.faces, 'solid amber faces shown (the flat twin)').toBeGreaterThan(0);
    // The faces' runs are under both: one mask each, the words' taken inside the cut.
    expect(seen.masks.length).toBeGreaterThan(0);
    for (const mask of seen.masks) expect(mask).toMatch(/-words-[\d-]+-cut$/u);
    expect(
      seen.logoSquare.length,
      `face under the logo’s square (${String(seen.ink.length)} over the ink, ${String(seen.elsewhere.length)} elsewhere)`,
    ).toBeGreaterThan(20);
    expect(
      seen.ink.length,
      `face over the words’ ink (${String(seen.logoSquare.length)} under the logo, ${String(seen.elsewhere.length)} elsewhere)`,
    ).toBeGreaterThan(20);
    expect(seen.elsewhere.length, 'face elsewhere').toBeGreaterThan(20);

    // What is painted with the words and the logo hidden, and that again without the runs of ornaments.
    const painted = await pixelsWithout(out, layer, '[data-lt-line], [data-lt-logo]');
    const under = await pixelsWithout(out, layer, '[data-lt-line], [data-lt-logo], g[data-lt29-logo-cut]');
    // Under the logo's square: none of the run (exactly what is there without it).
    for (const p of seen.logoSquare) {
      const [a, b] = [painted(p.x, p.y), under(p.x, p.y)];
      const most = Math.max(...a.map((c, i) => Math.abs(c - (b[i] ?? 0))));
      expect(most, `${hexOf(a)} over ${hexOf(b)} at ${String(p.x)},${String(p.y)}`).toBeLessThanOrEqual(3);
    }
    // Over the words' ink: only the share at which the words read.
    for (const p of seen.ink) {
      const px = hexOf(painted(p.x, p.y));
      expect(
        contrastRatio(look.text, px),
        `${look.text} on ${px} at ${String(p.x)},${String(p.y)}`,
      ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    }
    // Elsewhere: all of it, amber, under which white words would not read.
    const whole = seen.elsewhere.map((p) => contrastRatio(look.text, hexOf(painted(p.x, p.y))));
    expect(Math.max(...whole), `elsewhere: ${String(Math.max(...whole))}`).toBeLessThan(WORDS_CONTRAST_MIN);
  } finally {
    await app.close();
  }
});
