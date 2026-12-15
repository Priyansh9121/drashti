import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contrastRatio, WORDS_CONTRAST_MIN } from '../../src/shared/contrast';
import {
  bandFloor29,
  layersReadOverAnything29,
  wordsShare29,
} from '../../src/shared/lower-third-band-floor-29';
import { LIVE_ORNAMENT_PEAK } from '../../src/shared/lower-third-live';
import { groundUnder } from '../../src/shared/lower-third-styles';
import { TEMPLATE_DESIGNS_29 } from '../../src/shared/lower-third-template-data-29';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdLook } from '../../src/shared/lower-thirds';
import { ltMotion29 } from '../../src/shared/lt-motion-29';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from './devices';
import {
  type PageGlobals,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from './helpers';
import { decodePng } from './png-decode';
import { engineState, goLive, holdClock, makeSlides, setMovement } from './placeholder-slides';
import { pixels } from './pixels';

/*
 * The alpha.29 ornaments over a band's words (BAND round 4), on a screen over a white slide (the hardest background for
 * light words on a dark band), in the built app:
 * - D159: an alpha.29 motion's ribbon face, solid second colour, passing behind the words keeps over their ink only the
 *   share of its strength at which they read at 4.5:1; outside the ink it is whole.
 * - E158 and E159: Gujarati words in a Latin face (their vowel signs fall back to the Gujarati face and reach past the
 *   line box): every glyph pixel painted lies inside the capped area of each cap: the moving background's, the
 *   motion's and the Pro and Max live ray's.
 * - A209: an alpha.29 template at the slider's minimum, on a phone's remote (LIVE and Look closer): the band's floor,
 *   its words reading at 4.5:1 on what is painted.
 * Placeholder words only.
 */

const AMBER = '#f59e0b';
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .slice(0, 3)
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
const inside = (inner: Rect, outer: Rect, slack = 0.5) =>
  inner.x >= outer.x - slack &&
  inner.y >= outer.y - slack &&
  inner.x + inner.width <= outer.x + outer.width + slack &&
  inner.y + inner.height <= outer.y + outer.height + slack;

/** A screen with a white slide live, the room in Bold, its engine clock held. */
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

/** Up on the screen with its clock held `t` ms after it landed (the alpha.29 motion's own in, then on air). */
async function upAt(app: ElectronApplication, win: Page, out: Page, lowerThird: object, t: number) {
  await holdClock(app, Date.now() - 60_000);
  expect(await dispatch(win, { type: 'showLowerThird', lowerThird })).toMatchObject({ ok: true });
  const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
  expect(shownAt).toBeGreaterThan(0);
  await holdClock(app, shownAt + t);
  const layer = out.getByTestId('lower-third-layer');
  await expect(layer).toHaveAttribute('data-lt-phase', 'still');
  return layer;
}

/** The screen's pixels (css px): each one's colour, and whether a glyph (near white) lies within `reach` of it. */
async function screenPixels(out: Page) {
  const shot = decodePng(await out.screenshot({ scale: 'css' }));
  const at = (x: number, y: number) => {
    const i = (Math.round(y) * shot.width + Math.round(x)) * 4;
    return [shot.rgba[i] ?? 0, shot.rgba[i + 1] ?? 0, shot.rgba[i + 2] ?? 0];
  };
  const glyph = (x: number, y: number) => at(x, y).every((c) => c > 230);
  const nearGlyph = (x: number, y: number, reach = 3) => {
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) if (glyph(x + dx, y + dy)) return true;
    return false;
  };
  return { shot, at, glyph, nearGlyph };
}

test('An alpha.29 motion’s ribbon face behind the words keeps them at 4.5:1 over a white slide: capped over their ink, whole outside it (D159)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const { win, out } = await whiteScreen(app);
    const look: LowerThirdLook = { ...DEFAULT_LOWER_THIRD_LOOK, accent: AMBER };
    const motion = ltMotion29('ribbon-wave');
    if (!motion) throw new Error('Expected ribbon-wave');
    const layer = await upAt(
      app,
      win,
      out,
      {
        id: 'placeholder-ribbon-floor',
        lines: ['Placeholder name', 'Placeholder role'],
        look,
        where: 'both',
        animation: 'ribbon-wave',
      },
      motion.inMs + 1500,
    );
    // The ribbon's faces, solid amber: at full strength white words on them would not read.
    expect(contrastRatio(look.text, AMBER)).toBeLessThan(WORDS_CONTRAST_MIN);
    await expect(layer.locator('[data-lt-words-cap]')).toHaveCount(0);
    await expect(layer.locator('g[data-lt29-words-cap]').first()).toBeAttached({ timeout: 10_000 });

    // In the page: points on a solid amber face, every 2 px, inside the words' ink (under the run's mask's veils) and
    // well outside it (no veil, nor any other part, within 4 px).
    const seen = await layer.evaluate((root) => {
      const svg = root.querySelector<SVGSVGElement>('svg[data-lt-motion29]');
      const toPage = svg?.getScreenCTM();
      if (!svg || !toPage) return null;
      const shapes = Array.from(svg.querySelectorAll<SVGGeometryElement>('[data-lt29-node]'));
      const faces = shapes.filter(
        (s) => s.getAttribute('data-lt29-fill') === 'accent' && Number(getComputedStyle(s).opacity) >= 0.99,
      );
      const inside: { x: number; y: number }[] = [];
      const outside: { x: number; y: number }[] = [];
      const shares: string[] = [];
      for (const face of faces) {
        const group = face.closest('g');
        const maskId = /url\(#([^)]+)\)/u.exec(group?.getAttribute('mask') ?? '')?.[1];
        if (!maskId) continue;
        shares.push(group?.getAttribute('data-lt29-words-cap') ?? '');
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
        const box = face.getBBox();
        for (let y = box.y + 1; y < box.y + box.height; y += 2)
          for (let x = box.x + 1; x < box.x + box.width; x += 2) {
            const p = new DOMPoint(x, y);
            // Well inside the face: none of its edge, eased into what is under it.
            const round = [
              p,
              new DOMPoint(x - 2, y - 2),
              new DOMPoint(x + 2, y - 2),
              new DOMPoint(x - 2, y + 2),
              new DOMPoint(x + 2, y + 2),
            ];
            if (!round.every((q) => face.isPointInFill(q))) continue;
            const others = shapes.some(
              (s) =>
                s !== face &&
                s.compareDocumentPosition(face) & Node.DOCUMENT_POSITION_PRECEDING &&
                (s.isPointInFill(p) || s.isPointInStroke(p)),
            );
            if (others) continue;
            const page = p.matrixTransform(toPage);
            if (page.x < 2 || page.y < 2 || page.x > innerWidth - 3 || page.y > innerHeight - 3) continue;
            if (inVeil(x, y, -2)) inside.push({ x: page.x, y: page.y });
            else if (!inVeil(x, y, 4)) outside.push({ x: page.x, y: page.y });
          }
      }
      return { faces: faces.length, shares, inside, outside };
    });
    if (!seen) throw new Error('Expected the motion’s overlay');
    expect(seen.faces, 'solid amber faces').toBeGreaterThan(0);
    expect(seen.inside.length, 'face over the words’ ink').toBeGreaterThan(20);
    expect(seen.outside.length, 'face outside the words’ ink').toBeGreaterThan(20);
    for (const shares of seen.shares)
      for (const share of shares.split(' ').map(Number)) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThan(1);
      }

    const screen = await screenPixels(out);
    // Outside the ink, the face is whole: amber, under which white words would not read.
    const whole = seen.outside.map((p) => contrastRatio(look.text, hexOf(screen.at(p.x, p.y))));
    expect(Math.max(...whole), `outside the ink: ${String(Math.max(...whole))}`).toBeLessThan(
      WORDS_CONTRAST_MIN,
    );
    // Over the ink, between and round the glyphs: they read on every pixel painted.
    const between = seen.inside.filter((p) => !screen.nearGlyph(p.x, p.y));
    expect(between.length, 'pixels in the ink clear of the glyphs').toBeGreaterThan(10);
    for (const p of between) {
      const px = hexOf(screen.at(p.x, p.y));
      expect(
        contrastRatio(look.text, px),
        `${look.text} on ${px} at ${String(p.x)},${String(p.y)}`,
      ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
    }
  } finally {
    await app.close();
  }
});

test('Gujarati words in a Latin face, their vowel signs past the line box: every glyph pixel lies under each cap, the moving background’s, the motion’s and the live ray’s (E158, E159)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const { win, out } = await whiteScreen(app);
    const look: LowerThirdLook = {
      ...DEFAULT_LOWER_THIRD_LOOK,
      accent: AMBER,
      font: 'Montserrat',
      motion: 'shine',
      bandOpacity: 0,
    };
    // The live ray at its brightest, white over the band at the slider's minimum: the words would go under it.
    const ray = 0.4 * LIVE_ORNAMENT_PEAK;
    const below = groundUnder(look) ?? [];
    expect(layersReadOverAnything29(look.text, [...below, { colour: '#ffffff', alpha: ray }])).toBe(false);
    expect(wordsShare29(look.text, below, ['#ffffff'], ray)).toBeLessThan(1);
    const motion = ltMotion29('ribbon-wave');
    if (!motion) throw new Error('Expected ribbon-wave');
    const layer = await upAt(
      app,
      win,
      out,
      {
        id: 'placeholder-gujarati-ink',
        lines: ['શ્રી ક્ષેત્રપાલ', 'પ્રિય સત્સંગી'],
        look,
        where: 'both',
        animation: 'ribbon-wave',
      },
      motion.inMs + 1500,
    );
    await expect(layer.locator('g[data-lt29-words-cap]').first()).toBeAttached({ timeout: 10_000 });
    await expect(layer.locator('[data-lt-words-cap]')).toHaveCount(1);
    await expect
      .poll(() => layer.locator('[data-lt-live-ornament]').evaluate((e) => getComputedStyle(e).maskImage))
      .not.toBe('none');

    // What each cap keeps its share over (page pixels), and the band's box and its words' room.
    const caps = await layer.evaluate((root) => {
      const band = root.querySelector<HTMLElement>('[data-lt-band]');
      if (!band) return null;
      const frame = band.getBoundingClientRect();
      const scale = frame.width / band.offsetWidth;
      const px = (v: string) => parseFloat(v) || 0;
      /** `css` split at `at` outside any brackets (a mask's layers at commas, a layer's two values at spaces). */
      const outside = (css: string, at: string) => {
        const parts: string[] = [];
        let part = '';
        let depth = 0;
        for (const c of css) {
          if (c === '(') depth++;
          if (c === ')') depth--;
          if (c === at && depth === 0) {
            parts.push(part);
            part = '';
          } else part += c;
        }
        parts.push(part);
        return parts.map((each) => each.trim()).filter((each) => each !== '');
      };
      /** A CSS-masked element's veils (its mask's layers after the first), in page pixels. */
      const veils = (element: Element) => {
        const s = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const sizes = outside(s.maskSize, ',').slice(1);
        const places = outside(s.maskPosition, ',').slice(1);
        return sizes.map((size, i) => {
          const [w = '0', h = '0'] = outside(size, ' ');
          const [x = '0', y = '0'] = outside(places[i] ?? '', ' ');
          return {
            x: box.left + px(x) * scale,
            y: box.top + px(y) * scale,
            width: px(w) * scale,
            height: px(h) * scale,
          };
        });
      };
      // The moving background's: its box less the insets (round 3's calc(100% - ...) sizes).
      const shape = root.querySelector('[data-lt-words-cap]');
      const background = (() => {
        if (!shape) return null;
        const s = getComputedStyle(shape);
        const box = shape.getBoundingClientRect();
        const [left = '0', top = '0'] = outside(outside(s.maskPosition, ',')[1] ?? '', ' ');
        // Each of the second layer's sizes: the whole, less the insets ("100% - 76.8px" in a calc, or none).
        const less = outside(outside(s.maskSize, ',')[1] ?? '', ' ').map((size) =>
          Number(/100% - ([\d.]+)px/u.exec(size)?.[1] ?? 0),
        );
        return {
          x: box.left + px(left) * scale,
          y: box.top + px(top) * scale,
          width: box.width - (less[0] ?? 0) * scale,
          height: box.height - (less[1] ?? 0) * scale,
        };
      })();
      const svg = root.querySelector<SVGSVGElement>('svg[data-lt-motion29]');
      const toPage = svg?.getScreenCTM();
      const motionVeils =
        svg && toPage
          ? Array.from(svg.querySelectorAll('mask rect[fill="#000"]'), (r) => {
              const at = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(toPage);
              const x = Number(r.getAttribute('x'));
              const y = Number(r.getAttribute('y'));
              const a = at(x, y);
              const b = at(x + Number(r.getAttribute('width')), y + Number(r.getAttribute('height')));
              return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
            })
          : [];
      const ray = root.querySelector('[data-lt-live-ornament]');
      const room = getComputedStyle(band);
      return {
        band: { x: frame.left, y: frame.top, width: frame.width, height: frame.height },
        content: {
          x: frame.left + px(room.paddingLeft) * scale,
          y: frame.top + px(room.paddingTop) * scale,
          width: frame.width - (px(room.paddingLeft) + px(room.paddingRight)) * scale,
          height: frame.height - (px(room.paddingTop) + px(room.paddingBottom)) * scale,
        },
        lines: Array.from(root.querySelectorAll('[data-lt-line]'), (l) => {
          const r = l.getBoundingClientRect();
          return { x: r.left, y: r.top, width: r.width, height: r.height };
        }),
        background,
        motionVeils,
        rayVeils: ray ? veils(ray) : [],
      };
    });
    if (!caps?.background) throw new Error('Expected the band and its moving background’s cap');

    // The glyphs as painted: the near-white pixels in the band (the shine, the ray and the ribbon are never that white
    // over its dark ground).
    const shot = decodePng(await out.screenshot({ scale: 'css' }));
    const glyphs: { x: number; y: number }[] = [];
    for (let y = Math.floor(caps.band.y); y < caps.band.y + caps.band.height; y++)
      for (let x = Math.floor(caps.band.x); x < caps.band.x + caps.band.width; x++) {
        const at = (y * shot.width + x) * 4;
        if ([0, 1, 2].every((c) => (shot.rgba[at + c] ?? 0) > 238)) glyphs.push({ x, y });
      }
    expect(glyphs.length, 'glyph pixels').toBeGreaterThan(400);
    const all = {
      x: Math.min(...glyphs.map((g) => g.x)),
      y: Math.min(...glyphs.map((g) => g.y)),
      width: Math.max(...glyphs.map((g) => g.x + 1)) - Math.min(...glyphs.map((g) => g.x)),
      height: Math.max(...glyphs.map((g) => g.y + 1)) - Math.min(...glyphs.map((g) => g.y)),
    };
    // Where round 3's box stopped (the words' room in the band), and the line boxes: how far the glyphs reach past.
    const past = [
      caps.content.y - all.y,
      all.x + all.width - (caps.content.x + caps.content.width),
      all.y + all.height - (caps.content.y + caps.content.height),
      caps.content.x - all.x,
    ].map((n) => Math.round(Math.max(0, n) * 100) / 100);
    const outOfLines = glyphs.filter(
      (g) => !caps.lines.some((box) => inside({ ...g, width: 1, height: 1 }, box)),
    ).length;
    test.info().annotations.push({
      type: 'E158 ink past the boxes',
      description: `past the room (top, right, bottom, left) ${past.join(' ')} px; glyph pixels outside every line box ${String(outOfLines)} of ${String(glyphs.length)}`,
    });
    // Every glyph pixel lies under each cap: the moving background's box, the motion's veils and the ray's.
    const under = (veils: readonly Rect[]) =>
      glyphs.filter((g) => !veils.some((v) => inside({ ...g, width: 1, height: 1 }, v)));
    const missed = {
      background: under([caps.background]),
      motion: under(caps.motionVeils),
      ray: under(caps.rayVeils),
    };
    for (const [cap, left] of Object.entries(missed))
      expect(left, `glyph pixels outside the ${cap}'s cap: ${JSON.stringify(left.slice(0, 8))}`).toHaveLength(
        0,
      );
  } finally {
    await app.close();
  }
});

const design = TEMPLATE_DESIGNS_29.find((d) => d.id === 'lt29-open-interval');
if (!design) throw new Error('Expected the Open interval template');

const cssHex = (css: string) =>
  hexOf(
    /rgba?\(([^)]+)\)/u
      .exec(css)?.[1]
      ?.split(',')
      .map((v) => Math.round(Number(v.trim()))) ?? [],
  );

/** A template's first reading ground in `scope`, settled: its colour, how solid, its words' ink, a point in it. */
async function firstGround(scope: Locator) {
  const template = scope.locator(`[data-lt-template="${design?.id ?? ''}"]`);
  await expect(template).toHaveAttribute('data-lt-template-phase', 'hold', { timeout: 20_000 });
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
  if (!g || !w) throw new Error('Expected the ground and its words');
  const seen = await ground.evaluate((e) => ({
    colour: getComputedStyle(e).backgroundColor,
    solid: e.getAttribute('data-lt29-solid'),
  }));
  const ink = cssHex(await words.evaluate((e) => getComputedStyle(e).color));
  return {
    solid: seen.solid,
    colour: cssHex(seen.colour),
    ink,
    at: { x: (g.x + w.x) / 2, y: g.y + g.height / 2 },
    room: w.x - g.x,
  };
}

test('An alpha.29 template at the slider’s minimum on a phone’s remote, LIVE and Look closer: the band at its floor, its words at 4.5:1 on what is painted (A209)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ ...NETWORK_ENV, DRASHTI_WINDOWED_OUTPUTS: '1' });
  const phone = await device('chromium');
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    const white = await makeSlides(win, 'Placeholder white', [{ background: '#ffffff' }], {
      kind: 'cut',
      durationMs: 0,
    });
    await goLive(win, white, 0);
    const input = design.template.input;
    const look = { ...input.look, bandOpacity: 0 };
    expect(
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: {
          ...input,
          id: 'placeholder-template-phone',
          lines: ['Placeholder name', 'Placeholder role'],
          look,
          where: 'both',
        },
      }),
    ).toMatchObject({ ok: true });

    // On the screen: at the floor, the least its words read over.
    const onScreen = await firstGround(out.getByTestId('lower-third-layer'));
    expect(onScreen.solid).toBe(String(bandFloor29([onScreen.ink], onScreen.colour)));
    expect(Number(onScreen.solid)).toBeLessThan(1);

    const { base } = await networkOn(win);
    const p = phone.page;
    await pairByQr(p, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');

    const check = async (scope: Locator, where: string) => {
      const seen = await firstGround(scope);
      expect(seen.solid, `${where}: the same floor as the screen`).toBe(onScreen.solid);
      expect(seen.room, `${where}: room in the ground before its words`).toBeGreaterThan(1);
      expect(seen.colour, `${where}: the same ground`).toBe(onScreen.colour);
      const [px] = await pixels(p, [seen.at]);
      expect(
        contrastRatio(seen.ink, hexOf(px ?? [])),
        `${where}: ${seen.ink} on ${hexOf(px ?? [])}`,
      ).toBeGreaterThanOrEqual(WORDS_CONTRAST_MIN);
      return hexOf(px ?? []);
    };
    const live = await check(p.getByTestId('remote-live'), 'the remote’s LIVE');
    await p.getByTestId('remote-look-closer').click();
    await expect(p.getByTestId('viewer')).toBeVisible();
    const closer = await check(p.getByTestId('viewer'), 'Look closer');
    // The white slide shows through the floor on both: neither is drawn at the template's own 100%.
    const solidOnWhite = onScreen.colour;
    expect(live).not.toBe(solidOnWhite);
    expect(closer).not.toBe(solidOnWhite);
    await p.getByTestId('viewer-close').click();
  } finally {
    await phone.close();
    await app.close();
  }
});
