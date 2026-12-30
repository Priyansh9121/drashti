import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LONGEST_CHOSEN_MS31 } from '../../../src/shared/slides/transition-registry';
import { isBigMoment30 } from '../../../src/shared/wallpapers/big-moments';
import { gpuKindOf } from '../../../src/shared/screens/capability-profile';
import { HALL_DEPTHS, isHallMove } from '../../../src/shared/slides/hall-moves';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { PHASE2_TRANSITIONS } from '../../../src/shared/decks/phase2-transition-registry';
import { isTransitionRework } from '../../../src/shared/slides/transition-reworks';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';
import {
  drawPicture,
  engineState,
  goLive,
  holdClock,
  makeSlides,
  setMovement,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { holdContexts, loseContexts } from '../stream/webgl-reading';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { skipOnCiEpyc7763 } from '../helpers/software-gl-crash-runner';

/*
 * Native proof for the 23 new slide transitions that are not reworks (SC-SCOPE row 11, and alpha.31's Curved reveal):
 * the 16 CSS ones and the 7 WebGL ones, played in the built app on a real audience screen and the stream's page, frame by frame from the shared
 * held clock. Each must end on the incoming slide with its words and logo clear (BASICS point 12, as the review page's
 * end-state gate checks it: at the end and in the hold every incoming word is revealed, at least 95 % opaque, with
 * nothing that draws stacked above it; a GL tile's pixels settled by its end). Calm plays each as itself
 * (alpha.31: a chosen change plays); Reduced and a computer without a graphics chip get the 500 ms Fade.
 * Generated pictures and placeholder words only.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const NEW22 = PHASE2_TRANSITIONS.filter((item) => !isTransitionRework(item.kind));
const GL = NEW22.filter((item) => 'shader' in item);
const FADE_MS = 500;
/** UI29_KIND=<kind> plays that one alone, while it is worked on; the suite plays them all. */
const ASKED = process.env['UI29_KIND'];
if (ASKED && !NEW22.some((item) => item.kind === ASKED)) throw new Error('Unknown requested transition');
const chosenOf = (rows: typeof NEW22) => (ASKED ? rows.filter((item) => item.kind === ASKED) : rows);
/** The least pixel change from p 0.1 that shows a GL transition's picture moving on the GPU, on every GPU. */
const MOVE_FLOOR = 0.5;
/**
 * The moment a GL transition's move is read at, against p 0.1: 0.3, but gl-noise 0.5. gl-noise's field hashes with
 * fract(sin(…) * 43758.5453) (output-effect-shaders.ts), whose large arguments each GPU reduces with its own precision,
 * so each GPU draws its own noise field. By 0.3 its threshold (1.24p − 0.12) reaches only that field's low tail, and
 * whether that lies on the words is luck: 0.73–0.76 on an Apple M5, 0.33 on Windows' software WebGL, 0.18–0.20 on
 * GitHub's paravirtual Mac. By 0.5 about half of any field has crossed (0.90 here), and its words settle only at 0.6,
 * so the shader still draws. One floor on every GPU: the lead's ruling of 16 Dec (SC-TRPROOF-REPORT-5, option A).
 * A frozen frame reads 0.
 */
const moveMoment = (kind: TransitionKind): number => (kind === 'gl-noise' ? 0.5 : 0.3);
const words = [
  'Placeholder first slide\nપહેલી સ્લાઇડ',
  'Placeholder second slide\nબીજી સ્લાઇડ\nदूसरी स्लाइड',
  'Placeholder third slide\nત્રીજી સ્લાઇડ',
] as const;
const root = (page: Page) => page.locator('[data-layer="slide"]').first();

/**
 * What WebGL draws with on this page, read as the capability probe reads it (render/warm-up/capability.ts): a context Chromium
 * refuses where WebGL would be drawn in software, else the plain one, named by WEBGL_debug_renderer_info; classed by the
 * app's own gpuKindOf (shared/screens/capability-profile.ts). The tests pin the capable profile, so the page itself never says.
 */
async function webglRenderer(page: Page): Promise<{ name: string; software: boolean }> {
  const reading = await page.evaluate(() => {
    const read = (strict: boolean) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const gl = canvas.getContext(
        'webgl',
        strict ? { failIfMajorPerformanceCaveat: true, antialias: false, depth: false } : undefined,
      );
      if (!gl) return null;
      try {
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        const text = (name: number | undefined) =>
          name === undefined ? '' : String(gl.getParameter(name) ?? '');
        return {
          renderer: text(info?.UNMASKED_RENDERER_WEBGL),
          vendor: text(info?.UNMASKED_VENDOR_WEBGL),
          caveat: !strict,
        };
      } finally {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    };
    return read(true) ?? read(false);
  });
  if (!reading) throw new Error('No WebGL context on this screen');
  return {
    name: `${reading.renderer || 'renderer masked'} (${reading.vendor || 'vendor masked'})`,
    software: reading.caveat || gpuKindOf(reading.renderer, reading.vendor) === 'software',
  };
}

/** One background picture and one logo for every slide, as a song's slides share them; the words differ. */
async function richSlides(win: Page, folder: string): Promise<{ id: string; logo: string }> {
  const groundFile = await drawPicture(
    win,
    join(folder, 'placeholder-ground.png'),
    [
      { x: 0, y: 0, width: 1, height: 1, rgb: '24,32,52' },
      { x: 0, y: 0.62, width: 1, height: 0.38, rgb: '46,24,37' },
    ],
    { width: 1280, height: 720 },
  );
  const logoFile = await drawPicture(
    win,
    join(folder, 'placeholder-logo.png'),
    [
      { x: 0, y: 0, width: 1, height: 1, rgb: '194,162,108' },
      { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rgb: '30,37,48' },
    ],
    { width: 256, height: 256 },
  );
  const [ground, logo] = await importAndGetIds(win, [groundFile, logoFile]);
  if (!ground || !logo) throw new Error('The placeholder pictures were not imported');
  const id = await makeSlides(
    win,
    'Placeholder rich transition slides',
    words.map((text, index) => ({
      picture: ground,
      words: text,
      wordsColor: '#ffffff',
      // A small rule is an ornament: it moves with the words' ornament part, behind the words.
      shapes: [{ x: 360, y: 236, width: 1200, height: 6, fill: '#c2a26c' }],
      elements: [
        {
          id: `placeholder-logo-${String(index)}`,
          kind: 'image' as const,
          mediaId: logo,
          frame: { x: 1680, y: 48, width: 180, height: 180 },
          fit: 'fit' as const,
        },
      ],
    })),
    { kind: 'cut', durationMs: 0 },
  );
  return { id, logo };
}

async function programPage(app: ElectronApplication, win: Page): Promise<Page> {
  await win.getByTestId('open-stream').click();
  await win.getByTestId('stream-layout-slides').click();
  const page = await windowShowing(app, (page) => page.url().includes('stream.html'), 'program');
  await expect(page.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
  await expect(page.getByTestId('program-root')).toHaveAttribute(
    'data-warm-up',
    /^(done|skipped|not-needed)$/u,
    { timeout: 60_000 },
  );
  return page;
}

/** Cut to the first slide, then go to the second with `kind` on a clock held at its start; the start. */
async function begin(
  app: ElectronApplication,
  win: Page,
  id: string,
  kind: TransitionKind,
  ms: number,
  pages: Page[],
  outgoingDevice?: Buffer[],
): Promise<number> {
  await holdClock(app, null);
  await setTransition(win, id, { kind: 'cut', durationMs: 0 });
  expect((await goLive(win, id, 0)).ok).toBe(true);
  for (const page of pages) {
    await expect(root(page)).toHaveText(words[0]);
    await expect(page.locator('[data-fading="true"]')).toHaveCount(0);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    if (outgoingDevice) {
      const box = await root(page).boundingBox();
      if (!box) throw new Error('No outgoing slide box');
      outgoingDevice.push(await page.screenshot({ scale: 'device', clip: box }));
    }
  }
  await setTransition(win, id, { kind, durationMs: ms });
  expect(await holdClock(app, 0)).toBeGreaterThanOrEqual(pages.length);
  expect((await goLive(win, id, 1)).ok).toBe(true);
  const at = (await engineState(win)).layers.slide?.shownAt;
  expect(at).toBeDefined();
  if (at === undefined) throw new Error('No transition clock');
  for (const page of pages) await expect(root(page)).toHaveAttribute('data-fade-start', String(at));
  return at;
}

/** What the transition has painted on the words' side now (pictures apart: they only dissolve). */
const sample = (page: Page) =>
  root(page).evaluate((layer) => {
    const part = (selector: string) => {
      const node = layer.querySelector<HTMLElement>(selector);
      return node
        ? {
            opacity: node.style.opacity,
            transform: node.style.transform,
            clip: node.style.clipPath,
            mask: node.style.mask,
            origin: node.style.transformOrigin,
          }
        : null;
    };
    const wordsIn = layer.querySelector<HTMLElement>('[data-words-in]');
    const light = layer.querySelector<HTMLElement>('[data-transition-light]');
    const shader = layer.querySelector<HTMLCanvasElement>('canvas[data-transition-shader]');
    return {
      kind: layer.getAttribute('data-transition'),
      parts: layer.querySelector('[data-transition-parts]')?.getAttribute('data-transition-parts') ?? null,
      pictures: {
        in: Number(layer.querySelector<HTMLElement>('[data-slide-in]')?.style.opacity ?? Number.NaN),
        out: Number(layer.querySelector<HTMLElement>('[data-slide-out]')?.style.opacity ?? Number.NaN),
      },
      motion: {
        words: { in: part('[data-words-in]'), out: part('[data-words-out]') },
        ornaments: { in: part('[data-ornaments-in]'), out: part('[data-ornaments-out]') },
        units: wordsIn
          ? [
              ...wordsIn.querySelectorAll<HTMLElement>(
                '[data-reveal-line], [data-reveal-word], [data-reveal-grapheme]',
              ),
            ]
              .filter((unit) => unit.dataset['revealEmpty'] === undefined)
              .map((unit) => ({ opacity: unit.style.opacity, transform: unit.style.transform }))
          : [],
        light: light
          ? { opacity: light.style.opacity, transform: light.style.transform, ground: light.style.background }
          : null,
      },
      shader: shader ? { name: shader.dataset['transitionShader'], display: shader.style.display } : null,
    };
  });

/** What two screens of different sizes draw alike at one moment: transforms are in each screen's own pixels. */
const shared = (frame: Awaited<ReturnType<typeof sample>> | undefined) => {
  const flat = (value: { opacity: string; clip: string; mask: string } | null | undefined) =>
    value ? [value.opacity, value.clip, value.mask] : null;
  const motion = frame?.motion;
  return motion
    ? {
        words: [flat(motion.words.in), flat(motion.words.out)],
        ornaments: [flat(motion.ornaments.in), flat(motion.ornaments.out)],
        units: motion.units.map((unit) => unit.opacity),
        light: motion.light?.opacity ?? null,
      }
    : null;
};

/**
 * BASICS point 12 on a live screen, as review/basics-ornaments.cjs gates a transition tile's end and hold: every
 * incoming word (and the logo) shown, at least 95 % opaque, hit where it is drawn, and nothing that draws anything
 * stacked above it. `incoming` reads the words' own layer while the transition still runs; `settled`, the slide.
 */
const clearance = (page: Page, scope: 'incoming' | 'settled', logo: string) =>
  root(page).evaluate(
    (layer, { scope, logo }) => {
      const probe = document.createElement('style');
      // Pointer events on, so a light, flash or GL layer that ignores the mouse is still found above a word.
      probe.textContent = '[data-layer="slide"], [data-layer="slide"] * { pointer-events: auto !important; }';
      document.head.append(probe);
      const bad: string[] = [];
      let points = 0;
      try {
        const top = layer.parentElement;
        const seen = (el: Element) => {
          let opacity = 1;
          for (let node: Element | null = el; node && node !== top; node = node.parentElement) {
            const css = getComputedStyle(node);
            if (css.visibility === 'hidden' || css.display === 'none') return 0;
            opacity *= Number(css.opacity);
          }
          return opacity;
        };
        const masked = (el: Element) => {
          for (let node: Element | null = el; node && node !== top; node = node.parentElement) {
            const css = getComputedStyle(node);
            if (css.maskImage !== 'none' && css.maskImage !== '') return true;
          }
          return false;
        };
        const alpha = (colour: string) => {
          const match = /rgba?\(([^)]+)\)/u.exec(colour);
          if (!match) return colour && colour !== 'transparent' ? 1 : 0;
          const values = (match[1] ?? '').split(/[ ,/]+/u).filter(Boolean);
          return values.length > 3 ? Number(values[3]) : 1;
        };
        const boxPaints = (css: CSSStyleDeclaration) =>
          alpha(css.backgroundColor) > 0 ||
          (css.backgroundImage !== '' && css.backgroundImage !== 'none') ||
          (css.boxShadow !== '' && css.boxShadow !== 'none') ||
          (['Top', 'Right', 'Bottom', 'Left'] as const).some(
            (side) =>
              parseFloat(css.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
              alpha(css.getPropertyValue(`border-${side.toLowerCase()}-color`)) > 0,
          ) ||
          (css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) > 0);
        const SHAPES = new Set([
          'path',
          'rect',
          'circle',
          'ellipse',
          'line',
          'polyline',
          'polygon',
          'text',
          'image',
          'use',
        ]);
        const paints = (el: Element) => {
          const tag = el.tagName.toLowerCase();
          if (el instanceof SVGElement) return SHAPES.has(tag);
          if (tag === 'canvas' || tag === 'img' || tag === 'video') return true;
          const pseudo = (which: string) => {
            const css = getComputedStyle(el, which);
            return css.content !== 'none' && css.content !== 'normal' && boxPaints(css);
          };
          return boxPaints(getComputedStyle(el)) || pseudo('::before') || pseudo('::after');
        };
        const ownText = (el: Element) =>
          [...el.childNodes].some((node) => node.nodeType === 3 && (node.textContent ?? '').trim() !== '');
        const box = scope === 'incoming' ? layer.querySelector('[data-words-in]') : layer;
        if (!box) return { words: 0, logos: 0, points, bad: ['no incoming words layer'] };
        const pictures = scope === 'incoming' ? layer.querySelector('[data-slide-in]') : layer;
        const wordsShown = [...box.querySelectorAll('*'), box].filter(ownText);
        const logos = pictures ? [...pictures.querySelectorAll(`img[data-media-id="${logo}"]`)] : [];
        const check = (target: Element, name: string, isWord: boolean) => {
          // Each line box on its own: a run of two lines is drawn in two fragments, not in their union.
          const fragments = [...target.getClientRects()].filter(
            (rect) => rect.width >= 2 && rect.height >= 2,
          );
          if (fragments.length === 0) {
            bad.push(`${name}: not shown`);
            return;
          }
          const opacity = seen(target);
          if (opacity < 0.95) bad.push(`${name}: ${String(Math.round(opacity * 100))} % opaque`);
          if (masked(target)) bad.push(`${name}: still masked`);
          for (const rect of fragments)
            for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9])
              for (const fy of [0.25, 0.5, 0.75]) {
                const x = rect.left + rect.width * fx;
                const y = rect.top + rect.height * fy;
                if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
                points++;
                const hits = document.elementsFromPoint(x, y);
                if (!hits.some((el) => el === target || target.contains(el))) {
                  bad.push(`${name}: not revealed at ${fx},${fy}`);
                  continue;
                }
                for (const el of hits) {
                  if (el === target || target.contains(el) || el.contains(target)) break;
                  // The words' own neighbours (letter boxes overlap); words may sit over the logo.
                  if (ownText(el) && (isWord ? box.contains(el) : layer.contains(el))) continue;
                  if (!layer.contains(el) || !paints(el) || seen(el) <= 0.01) continue;
                  bad.push(
                    `${name}: under ${el.tagName.toLowerCase()}${[...el.attributes]
                      .filter((attribute) => attribute.name.startsWith('data-'))
                      .map((attribute) => `[${attribute.name}]`)
                      .join('')} at ${String(Math.round(seen(el) * 100))} %`,
                  );
                  break;
                }
              }
        };
        for (const word of wordsShown) check(word, `“${word.textContent.trim().slice(0, 24)}”`, true);
        for (const image of logos) check(image, 'logo', false);
        return { words: wordsShown.length, logos: logos.length, points, bad: [...new Set(bad)] };
      } finally {
        probe.remove();
      }
    },
    { scope, logo },
  );

async function expectClear(page: Page, scope: 'incoming' | 'settled', logo: string, label: string) {
  const result = await clearance(page, scope, logo);
  // Soft, so one run reports every transition and moment that is not clear.
  expect.soft(result.bad, label).toEqual([]);
  expect.soft(result.words, label).toBeGreaterThan(0);
  expect.soft(result.logos, label).toBe(1);
  expect.soft(result.points, label).toBeGreaterThan(0);
  return result;
}

/** The layer's picture as a 16 × 16 grid of mean colours, from a screenshot decoded here (never saved). */
async function signature(page: Page): Promise<number[]> {
  const box = await root(page).boundingBox();
  if (!box) throw new Error('The slide layer has no box');
  return pixelSignature(decodePng(await page.screenshot({ scale: 'css', clip: box })));
}
function pixelSignature({ width, height, rgba }: ReturnType<typeof decodePng>): number[] {
  const grid = 16;
  const sums = new Array<number>(grid * grid * 3).fill(0);
  const counts = new Array<number>(grid * grid).fill(0);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const cell = Math.floor((y * grid) / height) * grid + Math.floor((x * grid) / width);
      const at = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) sums[cell * 3 + c] = (sums[cell * 3 + c] ?? 0) + (rgba[at + c] ?? 0);
      counts[cell] = (counts[cell] ?? 0) + 1;
    }
  return sums.map((sum, index) => sum / Math.max(1, counts[Math.floor(index / 3)] ?? 1));
}
function referenceInk(
  actual: ReturnType<typeof decodePng> | undefined,
  reference: ReturnType<typeof decodePng>,
  region: { x: number; y: number; right: number; bottom: number },
) {
  let ink = 0,
    clear = 0;
  for (
    let y = Math.max(0, Math.floor(region.y * reference.height));
    y < Math.min(reference.height, Math.ceil(region.bottom * reference.height));
    y++
  )
    for (
      let x = Math.max(0, Math.floor(region.x * reference.width));
      x < Math.min(reference.width, Math.ceil(region.right * reference.width));
      x++
    ) {
      const offset = (y * reference.width + x) * 4;
      if (Math.max(...reference.rgba.subarray(offset, offset + 3)) <= 100) continue;
      ink++;
      if (
        [0, 1, 2].every(
          (c) => Math.abs((reference.rgba[offset + c] ?? 0) - (actual?.rgba[offset + c] ?? 0)) <= 13,
        )
      )
        clear++;
    }
  return { ink, clear };
}
const difference = (a: number[], b: number[]) =>
  a.reduce((total, value, index) => total + Math.abs(value - (b[index] ?? 0)), 0) / Math.max(1, a.length);

/** The slide is over: no fade, no parts, only the incoming slide, its words and logo clear. */
async function expectSettled(page: Page, logo: string, label: string) {
  await expect(page.locator('[data-fading="true"]'), label).toHaveCount(0);
  await expect(page.locator('[data-transition-parts]'), label).toHaveCount(0);
  await expect(page.locator('canvas[data-transition-shader]'), label).toHaveCount(0);
  await expect(root(page).locator('[data-slide-out]'), label).toHaveCount(0);
  await expect(root(page), label).toHaveText(words[1]);
  return expectClear(page, 'settled', logo, label);
}

// The original22 with Curved reveal, the five Big moments, and the seven of "Water, glass and light" with the doors and the
// passage under Depth: each a proof of its own, so one can be run while its drawing is worked on.
for (const proof of [
  { name: '23 non-rework transitions', rows: chosenOf(NEW22.filter((item) => !('nativeEffect' in item))) },
  { name: 'six native big moments', rows: chosenOf(NEW22.filter((item) => isBigMoment30(item.kind))) },
  {
    name: 'seven of Water, glass and light and two under Depth',
    rows: chosenOf(NEW22.filter((item) => isHallMove(item.kind))),
  },
])
  test(`the ${proof.name} play frame by frame on audience and program and end clear`, async ({
    browserName: _browserName,
  }, info) => {
    test.setTimeout(420_000);
    expect(NEW22).toHaveLength(38);
    expect(NEW22.filter((item) => 'nativeEffect' in item).map((item) => item.kind)).toEqual([
      'barn-doors-v',
      'zoom-through',
      'gold-dust',
      'photo-tunnel',
      'letter-portal',
      'line-drawing',
      'whirlwind',
      'universes',
      'liquid',
      'fluted-glass',
      'ink-in-water',
      'lens',
      'silk-curtain',
      'dawn',
      'mandir-doors',
    ]);
    expect(GL).toHaveLength(7);
    const data = info.outputPath('retained-user-data');
    const pictures = info.outputPath('generated-pictures');
    mkdirSync(data, { recursive: true });
    mkdirSync(pictures, { recursive: true });
    const { app } = await launchApp(
      {
        DRASHTI_TEST_APPEARANCE: 's36',
        DRASHTI_TEST_CLOCK_HOLD: '1',
        DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      },
      data,
    );
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
      // The operator's own comfort preference never reaches a screen.
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off')),
      ).toMatchObject({ ok: true });
      const { id, logo } = await richSlides(win, pictures);
      await setUpScreen(win);
      const audience = await outputPage(app);
      await outputReady(audience);
      const program = await programPage(app, win);
      const pages = [audience, program];
      await setMovement(app, 'bold');
      for (const page of pages) await page.emulateMedia({ reducedMotion: 'no-preference' });
      const webgl = await webglRenderer(audience);
      console.log(`TRPROOF webgl ${webgl.software ? 'software' : 'chip'}: ${webgl.name}`);

      for (const item of proof.rows) {
        const ms = item.durationMs;
        const shader = 'shader' in item ? item.shader : 'nativeEffect' in item ? item.nativeEffect : null;
        const outgoingDevicePngs: Buffer[] = [];
        const at = await begin(
          app,
          win,
          id,
          item.kind,
          ms,
          pages,
          'nativeEffect' in item ? outgoingDevicePngs : undefined,
        );

        if ('nativeEffect' in item) {
          // Full-slide native textures own pictures as well as words; DOM picture alpha is intentionally zero.
          // Prove the actual surface moves and seeks, then retain the same clear/end/hold checks as the original22.
          const firstPixels: number[][] = [];
          for (const page of pages) {
            await holdClock(app, at + ms * 0.1);
            await expect
              .poll(async () => (await sample(page)).shader)
              .toEqual({ name: item.nativeEffect, display: '' });
            firstPixels.push(await signature(page));
          }
          await holdClock(app, at + ms * 0.3);
          for (const [index, page] of pages.entries())
            await expect
              .poll(async () => difference(await signature(page), firstPixels[index] ?? []), {
                message: `${item.kind} actual texture moves`,
              })
              .toBeGreaterThan(MOVE_FLOOR);
          await holdClock(app, at + ms * 0.1);
          for (const [index, page] of pages.entries())
            await expect
              .poll(async () => difference(await signature(page), firstPixels[index] ?? []), {
                message: `${item.kind} actual texture seeks`,
              })
              .toBeLessThan(2);
          for (const [index, page] of pages.entries()) {
            const cleared = await page.locator('canvas[data-transition-shader]').evaluate((node) => {
              const canvas = node as HTMLCanvasElement;
              const pen = canvas.getContext('2d');
              if (!pen) throw new Error('No native 2D surface');
              const visible = pen
                .getImageData(0, 0, canvas.width, canvas.height)
                .data.some((value, offset) => offset % 4 === 3 && value > 0);
              pen.clearRect(0, 0, canvas.width, canvas.height);
              const alpha = pen.getImageData(0, 0, 1, 1).data[3];
              canvas.dispatchEvent(new Event('contextrestored'));
              return { visible, alpha };
            });
            expect(cleared).toEqual({ visible: true, alpha: 0 });
            await expect
              .poll(async () => difference(await signature(page), firstPixels[index] ?? []), {
                message: `${item.kind} restored context redraws the same held snapshot`,
              })
              .toBeLessThan(2);
          }
          await holdClock(app, at + ms - 1);
          const lastPaint: ReturnType<typeof decodePng>[] = [];
          const lastPngs: Buffer[] = [];
          const lastGeometry: unknown[] = [];
          for (const page of pages) {
            const box = await root(page).boundingBox();
            if (!box) throw new Error('No native slide box');
            // Compare actual output pixels: CSS-scale screenshots rerasterize vectors but downsample canvases on Retina.
            const image = await page.screenshot({ scale: 'device', clip: box });
            lastPaint.push(decodePng(image));
            lastPngs.push(image);
            lastGeometry.push(
              await page.evaluate(() => {
                const layer = document.querySelector<HTMLElement>('[data-layer="slide"]');
                const canvas = layer?.querySelector<HTMLCanvasElement>('canvas[data-transition-shader]');
                const span = layer?.querySelector<HTMLElement>('[data-slide-in] [data-element] span');
                const chain: unknown[] = [];
                for (
                  let node: Element | null = canvas ?? null;
                  node && chain.length < 5;
                  node = node.parentElement
                ) {
                  const css = getComputedStyle(node);
                  chain.push({
                    tag: node.tagName,
                    rect: node.getBoundingClientRect().toJSON() as unknown,
                    client: [node.clientWidth, node.clientHeight],
                    transform: css.transform,
                    origin: css.transformOrigin,
                  });
                }
                return {
                  dpr: devicePixelRatio,
                  fade: layer?.dataset['fade'],
                  fadeStart: layer?.dataset['fadeStart'],
                  duration: layer?.dataset['transitionMs'],
                  buffer: canvas ? [canvas.width, canvas.height] : null,
                  chain,
                  word: span
                    ? {
                        rect: span.getBoundingClientRect().toJSON() as unknown,
                        font: getComputedStyle(span).fontFamily,
                        weight: getComputedStyle(span).fontWeight,
                        size: getComputedStyle(span).fontSize,
                      }
                    : null,
                };
              }),
            );
          }
          await holdClock(app, at + ms);
          const ends: number[][] = [];
          for (const page of pages) {
            await expectSettled(page, logo, `${item.kind} end`);
            ends.push(await signature(page));
            const box = await root(page).boundingBox();
            if (!box) throw new Error('No settled slide box');
            const settledImage = await page.screenshot({ scale: 'device', clip: box });
            const settledPaint = decodePng(settledImage);
            const last = lastPaint[ends.length - 1];
            expect(last?.width).toBe(settledPaint.width);
            expect(last?.height).toBe(settledPaint.height);
            const mismatch = async (region: unknown, ink: number, clear: number) => {
              const index = ends.length - 1;
              writeFileSync(
                info.outputPath(`${item.kind}-last-native-${index}.png`),
                lastPngs[index] ?? Buffer.alloc(0),
              );
              writeFileSync(info.outputPath(`${item.kind}-settled-dom-${index}.png`), settledImage);
              await info.attach(`${item.kind}-last-native-${index}`, {
                body: lastPngs[index] ?? Buffer.alloc(0),
                contentType: 'image/png',
              });
              await info.attach(`${item.kind}-settled-dom-${index}`, {
                body: settledImage,
                contentType: 'image/png',
              });
              console.log(
                'NATIVE_LAST_MISMATCH30',
                JSON.stringify({
                  kind: item.kind,
                  page: index,
                  region,
                  ink,
                  clear,
                  requestedAt: at + ms - 1,
                  geometry: lastGeometry[index],
                  lastVsFirst: last ? difference(pixelSignature(last), firstPixels[index] ?? []) : null,
                }),
              );
            };
            // This fixture's ground is dark (<100). Compare actual bright word/logo/ornament ink,
            // not the zero-alpha DOM copies hidden behind the full-slide texture.
            const regions = await root(page).evaluate((layer, mediaId) => {
              const base = layer.getBoundingClientRect();
              const words = layer;
              const targets = [
                ...words.querySelectorAll('*'),
                words,
                ...layer.querySelectorAll(`[data-slide-in] img[data-media-id="${mediaId}"]`),
              ];
              return targets
                .filter(
                  (node) =>
                    (node.tagName === 'IMG' && node.getAttribute('data-media-id') === mediaId) ||
                    [...node.childNodes].some(
                      (text) => text.nodeType === 3 && (text.textContent ?? '').trim(),
                    ),
                )
                .flatMap((node) =>
                  [...node.getClientRects()]
                    .filter((r) => r.width > 1 && r.height > 1)
                    .map((r) => ({
                      name: node.tagName === 'IMG' ? 'logo' : node.textContent,
                      isLogo: node.tagName === 'IMG',
                      x: (r.left - base.left) / base.width,
                      y: (r.top - base.top) / base.height,
                      right: (r.right - base.left) / base.width,
                      bottom: (r.bottom - base.top) / base.height,
                    })),
                );
            }, logo);
            expect(regions.length).toBeGreaterThan(1);
            for (const region of regions) {
              const { ink, clear } = referenceInk(last, settledPaint, region);
              expect(ink, `${item.kind} ${region.name} has real reference ink`).toBeGreaterThan(0);
              if (clear / ink < 0.95) await mismatch(region, ink, clear);
              expect(
                clear / ink,
                `${item.kind} ${region.name} is clear in the actual last-frame texture`,
              ).toBeGreaterThanOrEqual(0.95);
            }
            const wrong = decodePng(outgoingDevicePngs[ends.length - 1] ?? Buffer.alloc(0));
            expect(wrong.width).toBe(settledPaint.width);
            expect(wrong.height).toBe(settledPaint.height);
            const wordRegions = regions.filter((region) => !region.isLogo);
            expect(wordRegions.length).toBeGreaterThan(0);
            const wrongScores = wordRegions.map((region) => referenceInk(wrong, settledPaint, region));
            const wrongInk = wrongScores.reduce((sum, score) => sum + score.ink, 0),
              wrongClear = wrongScores.reduce((sum, score) => sum + score.clear, 0);
            expect(
              wrongInk,
              'outgoing negative control compares real incoming word ink, with the shared logo excluded',
            ).toBeGreaterThan(100);
            expect(
              wrongClear / wrongInk,
              `${item.kind} actual outgoing words cannot pass the incoming95% gate`,
            ).toBeLessThan(0.95);
            const scores = regions.map((region) => {
              const score = referenceInk(last, settledPaint, region);
              return { name: region.isLogo ? 'logo' : 'words', y: region.y, ratio: score.clear / score.ink };
            });
            console.log(
              'NATIVE_PIXEL_PROOF30',
              JSON.stringify({
                kind: item.kind,
                page: ends.length - 1,
                size: [settledPaint.width, settledPaint.height],
                scores,
                wrongOutgoingWords: wrongClear / wrongInk,
              }),
            );
            const { ink, clear } = referenceInk(last, settledPaint, { x: 0, y: 0, right: 1, bottom: 1 });
            expect(ink, `${item.kind} final words and logo contain real ink`).toBeGreaterThan(100);
            expect
              .soft(clear / ink, `${item.kind} last-frame word/logo ink matches the clear settled paint`)
              .toBeGreaterThanOrEqual(0.95);
          }
          await holdClock(app, at + ms + 1000);
          for (const [index, page] of pages.entries()) {
            await expectSettled(page, logo, `${item.kind} hold`);
            expect(
              difference(await signature(page), ends[index] ?? []),
              `${item.kind} end versus hold`,
            ).toBeLessThan(2);
          }
          await expect(
            win.locator('canvas[data-transition-shader]'),
            'the operator LIVE scene still draws no GPU effect',
          ).toHaveCount(0);
          continue;
        }

        // Frame by frame: each held moment is drawn the same on both screens, moves on, and comes back identical.
        const moments = [0.1, 0.3, 0.5];
        const moveIndex = moments.indexOf(moveMoment(item.kind));
        const first: Awaited<ReturnType<typeof sample>>[][] = [];
        const pixels: number[][] = [];
        for (const [index, p] of moments.entries()) {
          await holdClock(app, at + ms * p);
          const frames: Awaited<ReturnType<typeof sample>>[] = [];
          for (const page of pages) {
            await expect(root(page), item.kind).toHaveAttribute('data-transition', item.kind);
            await expect(root(page), item.kind).toHaveAttribute('data-transition-requested', item.kind);
            await expect(root(page).locator(`[data-transition-parts="${item.kind}"]`)).toHaveCount(1);
            await expect
              .poll(async () => (await sample(page)).pictures.in, { message: `${item.kind} at ${String(p)}` })
              .toBeGreaterThan(0);
            const frame = await sample(page);
            // Pictures dissolve, their opacities one whole; Curved reveal moves both slides whole, each cut on one arc.
            if (item.kind === 'curved-reveal') {
              expect(frame.pictures, item.kind).toEqual({ in: 1, out: 1 });
              for (const part of [
                frame.motion.words.in,
                frame.motion.words.out,
                frame.motion.ornaments.in,
                frame.motion.ornaments.out,
              ])
                expect(part?.clip, item.kind).toMatch(/^shape\(/u);
            } else expect(frame.pictures.in + frame.pictures.out, item.kind).toBeCloseTo(1, 6);
            frames.push(frame);
          }
          expect(frames[0]?.pictures.in, item.kind).toBeCloseTo(frames[1]?.pictures.in ?? -1, 6);
          if (!shader) expect(shared(frames[0]), item.kind).toEqual(shared(frames[1]));
          first.push(frames);
          if (shader && (index < 2 || index === moveIndex)) {
            // The audience's words and ornaments are drawn by the shader while it runs (until its word clock settles).
            await expect
              .poll(async () => (await sample(audience)).shader, { message: `${item.kind} draws on the GPU` })
              .toEqual({ name: shader, display: '' });
            expect((await sample(audience)).motion.words.in?.opacity, item.kind).toBe('0');
            const before = pixels[0];
            if (before && index === moveIndex)
              await expect
                .poll(async () => difference(await signature(audience), before), {
                  message: `${item.kind} moves on the GPU`,
                })
                .toBeGreaterThan(MOVE_FLOOR);
            pixels.push(await signature(audience));
          }
          if (shader && index === 1) {
            // A repeated moment draws the same pixels. Sought back before its word clock settles: at settle the binding
            // releases its context for good (transition-shader-binding.test.ts pins it), as a live screen only runs on.
            // gl-particles' clock settles before half way (1300 ms against a 600 ms word clock).
            await holdClock(app, at + ms * 0.1);
            await expect
              .poll(async () => (await sample(audience)).shader)
              .toEqual({ name: shader, display: '' });
            const again = pixels[0] ?? [];
            await expect
              .poll(async () => difference(await signature(audience), again), {
                message: `${item.kind} seeks again`,
              })
              .toBeLessThan(2);
          }
        }
        // The operator's own LIVE scene draws no GPU effect.
        await expect(win.locator('canvas[data-transition-shader]')).toHaveCount(0);
        if (!shader) {
          for (const [index] of pages.entries()) {
            const states = new Set(first.map((frames) => JSON.stringify(frames[index]?.motion)));
            expect(states.size, `${item.kind} moves its words or ornaments`).toBeGreaterThan(1);
          }
          await holdClock(app, at + ms * 0.3);
          for (const [index, page] of pages.entries())
            await expect.poll(async () => (await sample(page)).motion).toEqual(first[1]?.[index]?.motion);
        }

        // Its last frame: still running, the incoming words and logo already clear.
        await holdClock(app, at + ms - 1);
        const points: number[] = [];
        for (const page of pages) {
          await expect(root(page)).toHaveAttribute('data-transition', item.kind);
          await expect.poll(async () => (await sample(page)).shader?.display ?? 'none').toBe('none');
          points.push((await expectClear(page, 'incoming', logo, `${item.kind} last frame`)).points);
        }
        const last = await signature(audience);
        // The end, and the hold after it.
        await holdClock(app, at + ms);
        for (const page of pages) points.push((await expectSettled(page, logo, `${item.kind} end`)).points);
        await holdClock(app, at + ms + 1500);
        for (const page of pages) points.push((await expectSettled(page, logo, `${item.kind} hold`)).points);
        // A GL tile's rule, for every one: its pixels at the end are the settled slide's (mean within 6 of 255).
        const settle = difference(last, await signature(audience));
        expect.soft(settle, `${item.kind} settled by its end`).toBeLessThanOrEqual(6);
        console.log(
          `TRPROOF ${item.kind} ${String(ms)}ms${shader ? ` gl=${shader} move=${difference(pixels[0] ?? [], pixels[moveIndex] ?? []).toFixed(2)} at=${String(moments[moveIndex])}` : ''} clearPoints=${points.join('/')} endVsHold=${settle.toFixed(2)}`,
        );
      }
    } finally {
      await app.close();
    }
  });

test('Calm plays every chosen change, and each screen’s own Reduced takes the 500 ms Fade', async ({
  browserName: _browserName,
}, info) => {
  skipOnCiEpyc7763('ui29-transitions-22, Calm and Reduced');
  test.setTimeout(420_000);
  const data = info.outputPath('retained-policy-user-data');
  const pictures = info.outputPath('generated-pictures');
  mkdirSync(data, { recursive: true });
  mkdirSync(pictures, { recursive: true });
  const { app } = await launchApp(
    {
      DRASHTI_TEST_APPEARANCE: 'black',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    },
    data,
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    const { id, logo } = await richSlides(win, pictures);
    await setUpScreen(win);
    const audience = await outputPage(app);
    await outputReady(audience);
    const program = await programPage(app, win);
    const pages = [audience, program];
    for (const page of pages) await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Calm: every tier plays as itself at its own length (alpha.31).
    await setMovement(app, 'calm');
    for (const item of chosenOf(NEW22)) {
      const at = await begin(app, win, id, item.kind, item.durationMs, pages);
      await holdClock(app, at + 1);
      for (const page of pages) {
        await expect(root(page)).toHaveAttribute('data-transition-requested', item.kind);
        await expect(root(page), `Calm ${item.kind}`).toHaveAttribute('data-transition', item.kind);
        await expect(page.locator('[data-transition-parts]')).toHaveCount(1);
        await expect(page.locator('canvas[data-transition-shader]')).toHaveCount(
          'nativeEffect' in item || 'shader' in item ? 1 : 0,
        );
      }
      // Particles to words is made longer than a chosen change may run on Calm: its last stillness is cut.
      const length = item.kind === 'gl-particles' ? LONGEST_CHOSEN_MS31 : item.durationMs;
      await holdClock(app, at + length - 1);
      for (const page of pages) await expect(root(page)).toHaveAttribute('data-fading', 'true');
      await holdClock(app, at + length);
      for (const page of pages) await expectSettled(page, logo, `Calm ${item.kind} end`);
    }

    // Reduced on the audience screen only: there every one is the 500 ms Fade; the stream's page still plays it.
    await setMovement(app, 'bold');
    await audience.emulateMedia({ reducedMotion: 'reduce' });
    for (const item of chosenOf(NEW22)) {
      const at = await begin(app, win, id, item.kind, item.durationMs, pages);
      await holdClock(app, at + 1);
      await expect(root(audience), `Reduced ${item.kind}`).toHaveAttribute('data-transition', 'dissolve');
      await expect(root(audience)).toHaveAttribute('data-transition-requested', item.kind);
      await expect(audience.locator('[data-transition-parts]')).toHaveCount(0);
      await expect(audience.locator('canvas[data-transition-shader]')).toHaveCount(0);
      await expect(root(program), `program ${item.kind}`).toHaveAttribute('data-transition', item.kind);
      expect((await engineState(win)).layers.slide?.transition?.kind).toBe(item.kind);
      await holdClock(app, at + FADE_MS - 1);
      await expect(root(audience)).toHaveAttribute('data-fading', 'true');
      await holdClock(app, at + FADE_MS);
      await expectSettled(audience, logo, `Reduced ${item.kind} end`);
      await holdClock(app, at + Math.max(FADE_MS, item.durationMs) + 1000);
      for (const page of pages) await expectSettled(page, logo, `Reduced ${item.kind} hold`);
    }
  } finally {
    await app.close();
  }
});

test('without a graphics chip the 7 GL and 14 native transitions and Curved reveal take the Fade and the 15 others still play', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(300_000);
  const data = info.outputPath('retained-no-gpu-user-data');
  const pictures = info.outputPath('generated-pictures');
  mkdirSync(data, { recursive: true });
  mkdirSync(pictures, { recursive: true });
  const { app } = await launchApp(
    {
      DRASHTI_TEST_APPEARANCE: 's36',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
    },
    data,
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const { id, logo } = await richSlides(win, pictures);
    await setUpScreen(win);
    const audience = await outputPage(app);
    await outputReady(audience);
    await setMovement(app, 'bold');
    await audience.emulateMedia({ reducedMotion: 'no-preference' });
    for (const item of chosenOf(NEW22)) {
      // Curved reveal moves and cuts whole slides at every frame: a Fade here too (the lead's ruling of 23 Dec).
      const fades = 'shader' in item || 'nativeEffect' in item || item.kind === 'curved-reveal';
      const at = await begin(app, win, id, item.kind, item.durationMs, [audience]);
      await holdClock(app, at + 250);
      await expect(root(audience), `no GPU ${item.kind}`).toHaveAttribute(
        'data-transition',
        fades ? 'dissolve' : item.kind,
      );
      await expect(root(audience)).toHaveAttribute('data-transition-requested', item.kind);
      await expect(audience.locator('canvas[data-transition-shader]')).toHaveCount(0);
      const length = fades ? FADE_MS : item.durationMs;
      await holdClock(app, at + length);
      await expectSettled(audience, logo, `no GPU ${item.kind} end`);
    }
  } finally {
    await app.close();
  }
});

/**
 * The page's own visibility signal, as a browser source's page gets it when it is hidden and shown again. The app's own
 * screen windows never report hidden (backgroundThrottling off; schedule-go-check.ts), so the signal is given here.
 */
const pageHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    if (hidden) {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    } else {
      Reflect.deleteProperty(document, 'hidden');
      Reflect.deleteProperty(document, 'visibilityState');
    }
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

/*
 * Shown again on a held clock, a page draws only when its clock moves: since sc-warm's adff9dac38 a transition's frames
 * rest while the clock stands still (held by a test, paused by the warm-up, which ends with a jump), where a live
 * screen's running clock draws every frame. So the cases below hold the clock again at the same moment, one frame each
 * poll: the first finds the canvas its binding gave back and asks for a fresh one, a later one draws on it.
 */

test('a GL transition draws its shader again when sought back or shown again, and a real context loss takes the Fade', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(300_000);
  const data = info.outputPath('retained-again-user-data');
  const pictures = info.outputPath('generated-pictures');
  mkdirSync(data, { recursive: true });
  mkdirSync(pictures, { recursive: true });
  const { app } = await launchApp(
    {
      DRASHTI_TEST_APPEARANCE: 's36',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    },
    data,
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    const { id, logo } = await richSlides(win, pictures);
    await setUpScreen(win);
    const audience = await outputPage(app);
    await outputReady(audience);
    await setMovement(app, 'bold');
    await audience.emulateMedia({ reducedMotion: 'no-preference' });
    const glOf = (kind: TransitionKind) => {
      const item = GL.find((row) => row.kind === kind);
      if (!item || !('shader' in item)) throw new Error(`${kind} is not a GL transition`);
      return item;
    };
    const shaderDisplay = async () => (await sample(audience)).shader?.display ?? 'none';
    /** The audience's words and ornaments drawn by the shader now (`frame`: one more frame at the held moment). */
    const drawing = async (
      kind: TransitionKind,
      shader: string,
      label: string,
      frame?: () => Promise<unknown>,
    ) => {
      await expect(root(audience), label).toHaveAttribute('data-transition', kind);
      await expect
        .poll(
          async () => {
            await frame?.();
            return (await sample(audience)).shader;
          },
          { message: label },
        )
        .toEqual({ name: shader, display: '' });
      expect((await sample(audience)).motion.words.in?.opacity, label).toBe('0');
    };
    /** Its last frame, end and hold: the incoming words and logo clear, as in the frame-by-frame case. */
    const ends = async (at: number, ms: number, label: string) => {
      await holdClock(app, at + ms - 1);
      await expect.poll(shaderDisplay, { message: `${label} last frame` }).toBe('none');
      await expectClear(audience, 'incoming', logo, `${label} last frame`);
      await holdClock(app, at + ms);
      await expectSettled(audience, logo, `${label} end`);
      await holdClock(app, at + ms + 1500);
      await expectSettled(audience, logo, `${label} hold`);
    };

    // Sought back once its words settled: gl-particles' 600 ms word clock settles before half way (1300 ms), and
    // at settle the binding gives its context back. Sought back, it draws again, and plays on.
    const particles = glOf('gl-particles');
    let at = await begin(app, win, id, particles.kind, particles.durationMs, [audience]);
    await holdClock(app, at + particles.durationMs * 0.1);
    await drawing(particles.kind, particles.shader, 'particles at 0.1');
    const before = await signature(audience);
    await holdClock(app, at + particles.durationMs * 0.5);
    await expect.poll(shaderDisplay, { message: 'particles settled at 0.5' }).toBe('none');
    await holdClock(app, at + particles.durationMs * 0.1);
    await drawing(particles.kind, particles.shader, 'particles sought back to 0.1');
    await expect
      .poll(async () => difference(await signature(audience), before), {
        message: 'particles draws the same moment again',
      })
      .toBeLessThan(2);
    await holdClock(app, at + particles.durationMs * 0.3);
    await drawing(particles.kind, particles.shader, 'particles played on to 0.3');
    await expect
      .poll(async () => difference(await signature(audience), before), { message: 'particles moves on' })
      .toBeGreaterThan(0.5);
    await ends(at, particles.durationMs, 'particles sought back');

    // Hidden and shown again mid-run, on the same screen (its GPU kept): it draws again, and plays on.
    const ripple = glOf('gl-ripple');
    at = await begin(app, win, id, ripple.kind, ripple.durationMs, [audience]);
    await holdClock(app, at + ripple.durationMs * 0.1);
    await drawing(ripple.kind, ripple.shader, 'ripple at 0.1');
    const shown = await signature(audience);
    await pageHidden(audience, true);
    await expect.poll(shaderDisplay, { message: 'ripple hidden: context given back' }).toBe('none');
    await pageHidden(audience, false);
    await drawing(ripple.kind, ripple.shader, 'ripple shown again', () =>
      holdClock(app, at + ripple.durationMs * 0.1),
    );
    await expect
      .poll(async () => difference(await signature(audience), shown), {
        message: 'ripple draws the same moment again',
      })
      .toBeLessThan(2);
    await holdClock(app, at + ripple.durationMs * 0.3);
    await drawing(ripple.kind, ripple.shader, 'ripple played on to 0.3');
    await ends(at, ripple.durationMs, 'ripple shown again');

    // A real context loss mid-run: the Fade at once, the slide still ends clear, and this screen's next GL
    // transition is the Fade too (its GPU is marked failed, as before).
    const noise = glOf('gl-noise');
    at = await begin(app, win, id, noise.kind, noise.durationMs, [audience]);
    await holdClock(app, at + noise.durationMs * 0.1);
    await drawing(noise.kind, noise.shader, 'noise at 0.1');
    expect(
      await audience.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
          '[data-layer="slide"] canvas[data-transition-shader]',
        );
        const lose = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
        lose?.loseContext();
        return lose !== undefined && lose !== null;
      }),
    ).toBe(true);
    await expect(audience.locator('canvas[data-transition-shader]'), 'lost: no shader').toHaveCount(0);
    await expect(root(audience), 'lost: the Fade').toHaveAttribute('data-transition', 'dissolve');
    await expect(root(audience)).toHaveAttribute('data-transition-requested', noise.kind);
    await holdClock(app, at + FADE_MS);
    await expectSettled(audience, logo, 'noise lost: end');
    await holdClock(app, at + noise.durationMs + 1500);
    await expectSettled(audience, logo, 'noise lost: hold');
    const curtain = glOf('gl-curtain');
    at = await begin(app, win, id, curtain.kind, curtain.durationMs, [audience]);
    await holdClock(app, at + 250);
    await expect(root(audience), 'after a loss').toHaveAttribute('data-transition', 'dissolve');
    await expect(root(audience)).toHaveAttribute('data-transition-requested', curtain.kind);
    await expect(audience.locator('canvas[data-transition-shader]')).toHaveCount(0);
    await holdClock(app, at + FADE_MS);
    await expectSettled(audience, logo, 'after a loss: the Fade');
  } finally {
    await app.close();
  }
});

/**
 * The same for a rework (not among the 22) and for the doors and the passage: hidden and shown again mid-run, the binding
 * gives its surface back and makes it again. The two draw on the graphics chip, and that release loses their context, so
 * shown again they must draw on a fresh canvas, not mark this screen's GPU failed. The SVG rework (soft-cut) shows the
 * same on its own surface. A real context loss afterwards still takes the Fade.
 */
test('a rework, the doors and the passage draw again when shown again mid-transition, and a real context loss takes the Fade', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(240_000);
  const data = info.outputPath('retained-rework-again-user-data');
  const pictures = info.outputPath('generated-pictures');
  mkdirSync(data, { recursive: true });
  mkdirSync(pictures, { recursive: true });
  const { app } = await launchApp(
    {
      DRASHTI_TEST_APPEARANCE: 's36',
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    },
    data,
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    const { id, logo } = await richSlides(win, pictures);
    await setUpScreen(win);
    const audience = await outputPage(app);
    await outputReady(audience);
    await setMovement(app, 'bold');
    await audience.emulateMedia({ reducedMotion: 'no-preference' });
    /** What draws now: the graphics canvas that shows, by its change, and how many of a rework's shapes there are. */
    const drawn = () =>
      root(audience).evaluate((layer) => {
        const canvas = layer.querySelector<HTMLCanvasElement>('canvas[data-transition-shader]');
        return {
          canvas:
            canvas && canvas.style.display !== 'none' ? canvas.getAttribute('data-transition-shader') : null,
          commands: layer.querySelectorAll('[data-transition-rework] [data-rework-command]').length,
        };
      });
    const items = [...PHASE2_TRANSITIONS.filter((item) => item.kind === 'soft-cut'), ...HALL_DEPTHS];
    expect(items.map((row) => row.kind)).toEqual(['soft-cut', 'barn-doors-v', 'zoom-through']);
    for (const item of items) {
      const chip = isHallMove(item.kind);
      /** Drawn by its own surface now: the graphics canvas shown, or the SVG rework's shapes (`frame`: as above). */
      const drawing = async (label: string, frame?: () => Promise<unknown>) => {
        const now = async () => {
          await frame?.();
          return drawn();
        };
        await expect(root(audience), label).toHaveAttribute('data-transition', item.kind);
        if (chip) await expect.poll(async () => (await now()).canvas, { message: label }).toBe(item.kind);
        else await expect.poll(async () => (await now()).commands, { message: label }).toBeGreaterThan(0);
      };
      const at = await begin(app, win, id, item.kind, item.durationMs, [audience]);
      await holdClock(app, at + item.durationMs * 0.3);
      await drawing(`${item.kind} at 0.3`);
      const shown = await signature(audience);
      await pageHidden(audience, true);
      await expect
        .poll(drawn, { message: `${item.kind} hidden: its surface given back` })
        .toEqual({ canvas: null, commands: 0 });
      await pageHidden(audience, false);
      await drawing(`${item.kind} shown again`, () => holdClock(app, at + item.durationMs * 0.3));
      await expect
        .poll(async () => difference(await signature(audience), shown), {
          message: `${item.kind} draws the same moment again`,
        })
        .toBeLessThan(2);
      await holdClock(app, at + item.durationMs * 0.6);
      await drawing(`${item.kind} played on to 0.6`);
      await holdClock(app, at + item.durationMs);
      await expect(audience.locator('[data-transition-rework], canvas[data-transition-shader]')).toHaveCount(
        0,
      );
      await expectSettled(audience, logo, `${item.kind} shown again: end`);
      await holdClock(app, at + item.durationMs + 1500);
      await expectSettled(audience, logo, `${item.kind} shown again: hold`);
    }

    // A real context loss as the doors open: the Fade, ending clear.
    await holdContexts(audience);
    const at = await begin(app, win, id, 'barn-doors-v', 1200, [audience]);
    await holdClock(app, at + 360);
    await expect.poll(async () => (await drawn()).canvas).toBe('barn-doors-v');
    expect(await loseContexts(audience)).toBeGreaterThan(0);
    await holdClock(app, at + 380);
    await expect(root(audience), 'lost: the Fade').toHaveAttribute('data-transition', 'dissolve');
    await expect(root(audience)).toHaveAttribute('data-transition-requested', 'barn-doors-v');
    await expect(audience.locator('canvas[data-transition-shader]')).toHaveCount(0);
    await holdClock(app, at + FADE_MS);
    await expectSettled(audience, logo, 'barn-doors-v lost: end');
  } finally {
    await app.close();
  }
});
