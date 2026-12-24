import { expect, test, type Locator } from '@playwright/test';
import { activePaint } from './approved-appearance-axis';
import {
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { sizeOperatorWindow } from './window-size';
import { decodePng } from './png-decode';
import { contrastRatio } from '../../src/shared/contrast';

const LONG_NAME = 'Evening sabha with a long programme name and Gujarati guests — '.repeat(3).trim();

/**
 * A button of the show bar as the owner chose it (alpha.31, 22 Dec 2026, "the buttons need to be like 3D"): the one key
 * they all are, its side wall under it; what cannot be pressed is flat in the bar, no key at all. No outline in either.
 */
async function expectBarKey(button: Locator): Promise<void> {
  const face = await button.evaluate((el) => {
    const probe = document.createElement('i');
    probe.style.backgroundColor = 'var(--k3-face-b)';
    el.ownerDocument.body.append(probe);
    const key = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { key, disabled: el.matches(':disabled, [aria-disabled="true"]') };
  });
  expect(face.key, 'the key has a face of its own').not.toBe('rgba(0, 0, 0, 0)');
  await expect(button).toHaveCSS('background-color', face.disabled ? 'rgba(0, 0, 0, 0)' : face.key);
  await expect(button).toHaveCSS('background-image', face.disabled ? 'none' : /linear-gradient/u);
  await expect(button).toHaveCSS('border-color', 'rgba(0, 0, 0, 0)');
  await expect(button).toHaveCSS('border-radius', '11px');
}

for (const id of ['s58', 's76', 's75', 's37']) {
  test(`${id}: no second mark by Next, the bar's keys alike, a spaced rail, and a readable narrow header`, async () => {
    const testInfo = test.info();
    const { app } = await launchApp(
      {
        DRASHTI_TEST_MOTION_AT_START: 'off',
        DRASHTI_TEST_SEED_PLACEHOLDERS: '',
      },
      undefined,
      {},
      ['--force-color-profile=srgb'],
    );
    try {
      const win = await operatorPage(app);
      // These cases ask for motion; Windows CI otherwise inherits the runner's reduced-motion setting.
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      expect(await win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
      await operatorReady(win);
      await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
      const made = await win.evaluate(async (name) => {
        const result = await (globalThis as PageGlobals).drashti.library.newFromWords(
          name,
          'જય સ્વામિનારાયણ\n\nઅગામી સ્લાઇડ',
        );
        if (!result.ok) throw new Error(result.message);
        return result.id;
      }, LONG_NAME);
      const sheet = await openLibrary(win);
      await sheet.getByTestId('presentation-row').filter({ hasText: LONG_NAME }).click();
      await win.getByTestId('slide-thumb').first().click();
      await closeLibrary(win);
      expect(
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers.slide,
      ).toMatchObject({ presentationId: made, slideIndex: 0 });
      expect(
        await win.evaluate((choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice), id),
      ).toEqual({ ok: true });
      const paint = activePaint(id);
      for (const width of [1376, 1024]) {
        await sizeOperatorWindow(app, win, { width, height: 860 });
        for (const mode of ['pro', 'simple'] as const) {
          await win.evaluate((mode) => (globalThis as PageGlobals).drashti.app.setMode(mode), mode);
          await expect(win.locator('.console-mode-group')).toHaveAttribute('data-console-mode', mode);
          const action = win.locator('[data-console-mode-action]');
          await expect(action).toBeVisible();
          await expect(win.getByTestId('show-next')).toBeEnabled();
          await expect(win.getByTestId('live-text')).toContainText(LONG_NAME);
          await expect(win.getByTestId('live-status')).toHaveCSS('padding-inline-end', '12px');
          await expect(win.getByTestId('live-text')).toHaveCSS('text-overflow', 'ellipsis');
          const header = await win.locator('[data-header]').evaluate((n) => {
            const pill = n.querySelector('[data-testid="live-status"]');
            const text = n.querySelector('[data-testid="live-text"]');
            const button = n.querySelector('[data-console-mode-action]');
            if (!pill || !text || !button) throw new Error('Missing native header parts');
            const label = button.querySelector('.console-mode-label-short');
            if (!label) throw new Error('Missing native mode label');
            const range = document.createRange();
            range.selectNodeContents(label);
            const words = range.getBoundingClientRect();
            const box = button.getBoundingClientRect();
            return {
              left: words.left - box.left,
              right: box.right - words.right,
              width: box.width,
              overflow: n.scrollWidth - n.clientWidth,
              clipped: text.scrollWidth > text.clientWidth,
              title: text.getAttribute('title'),
              pillRight: pill.getBoundingClientRect().right - text.getBoundingClientRect().right,
            };
          });
          expect(header.left, `${width} ${mode} label left inset`).toBeGreaterThanOrEqual(9.5);
          expect(header.right, `${width} ${mode} label right inset`).toBeGreaterThanOrEqual(9.5);
          expect(header.width).toBeGreaterThanOrEqual(44);
          expect(header.overflow).toBeLessThanOrEqual(1);
          expect(header.clipped, 'long LIVE text really shortens').toBe(true);
          expect(header.title).toContain(LONG_NAME);
          expect(header.pillRight).toBeGreaterThanOrEqual(6);
          await expect(win.getByTestId('live-text')).not.toContainText('Live:');
          // The approved picture (22 Dec 2026): Next is gold itself, with no mark over it and no line under it.
          await expect(win.locator('[data-next-flame]')).not.toHaveCount(0);
          await expect(win.locator('[data-next-flame]:visible')).toHaveCount(0);
          if (mode === 'simple') {
            await expect(win.getByTestId('screens-summary')).toContainText('screen');
            await expect(win.locator('[data-header]').getByText('Simple Mode', { exact: true })).toHaveCount(
              0,
            );
            const ordinal = win.locator('[data-next-ordinal30]');
            await expect(ordinal).toBeVisible();
            const number = await ordinal.boundingBox();
            const caption = await win.getByTestId('next-caption').boundingBox();
            if (!number || !caption) throw new Error('Missing next slide ordinal');
            expect(number.x + number.width).toBeLessThanOrEqual(caption.x + caption.width + 0.5);
            const preview = await win.getByTestId('next-line').boundingBox();
            const back = await win.getByTestId('show-back').boundingBox();
            const next = await win.getByTestId('show-next').boundingBox();
            if (!preview || !back || !next) throw new Error('Missing Simple transport preview');
            expect(preview.y - Math.max(back.y + back.height, next.y + next.height)).toBeCloseTo(10, 1);
            const nameFit = await win.locator('[data-next-name30]').evaluate((node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              const text = range.getBoundingClientRect(),
                number = node.nextElementSibling?.getBoundingClientRect();
              return {
                text: node.textContent,
                gap: number ? number.left - text.right : Infinity,
                over: node.scrollWidth - node.clientWidth,
              };
            });
            const record = await win.getByTestId('start-recording').boundingBox();
            if (!record) throw new Error('Missing Simple Record');
            console.log(
              'SIMPLE_POLISH',
              JSON.stringify({ id, width, nameFit, recordGap: record.y - (preview.y + preview.height) }),
            );
            expect(nameFit.text).toMatch(/[^\s]…$/u);
            expect(
              nameFit.over,
              'measured name fits without a CSS ellipsis leaving a punctuation gap',
            ).toBeLessThanOrEqual(1);
            expect(nameFit.gap, 'no unused box before the comma').toBeLessThanOrEqual(1);
            expect(nameFit.gap).toBeGreaterThanOrEqual(-0.5);
            expect(record.y - (preview.y + preview.height), 'usual10px before Record').toBeCloseTo(10, 0);
            const clears = win.getByTestId('simple-buttons').locator('[data-clear-room] > button');
            await expect(clears).toHaveCount(3);
            for (const button of await clears.all()) await expectBarKey(button);
          }
          if (mode === 'pro') {
            await expect(win.getByTestId('sound-level-audio').getByTestId('sound-status')).toHaveCount(1);
            await expect(win.getByTestId('sound-level-video').getByTestId('sound-status')).toHaveCount(0);
            await expect(win.getByTestId('sound-desk')).toHaveCSS('border-top-width', '1px');
            for (const kind of ['audio', 'video'] as const) {
              expect(
                await win.evaluate(
                  (kind) => (globalThis as PageGlobals).drashti.sound.setLevel(kind, 0.5),
                  kind,
                ),
              ).toMatchObject({ ok: true, levels: { [kind]: { level: 0.5 } } });
              await expect(win.getByTestId(`sound-level-${kind}-slider`)).toHaveValue('50');
            }
            const rails = win.locator('.sound-desk .live-level');
            await expect(rails).toHaveCount(2);
            const railPaint = await rails.evaluateAll((nodes) =>
              nodes.map((node) => {
                const style = getComputedStyle(node);
                const rect = node.getBoundingClientRect();
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 1;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('Cannot resolve native rail colours');
                const colour = (key: string, of = style) => {
                  const value = of.getPropertyValue(key).trim();
                  if (!value) throw new Error(`Undefined native rail paint: ${key}`);
                  ctx.clearRect(0, 0, 1, 1);
                  ctx.fillStyle = value;
                  ctx.fillRect(0, 0, 1, 1);
                  return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
                };
                // alpha.31 (the owner's recording of 25 Dec 2026): each level is a round knob in a ring of lamps.
                const knob = node.closest('[data-round-level]')?.querySelector('.level-knob');
                const cap = knob?.querySelector('i')?.getBoundingClientRect();
                const lamps = [...(knob?.querySelectorAll('circle') ?? [])].map((lamp) => {
                  const { x, y, width, height } = lamp.getBoundingClientRect();
                  return {
                    lit: lamp.hasAttribute('data-lit'),
                    at: { x, y, width, height },
                    colour: colour('fill', getComputedStyle(lamp)),
                  };
                });
                if (!knob?.checkVisibility() || !cap) throw new Error('Missing the level’s knob');
                return {
                  x: rect.x,
                  y: rect.y,
                  width: rect.width,
                  height: rect.height,
                  cap: { x: cap.x, y: cap.y, width: cap.width },
                  lamps,
                };
              }),
            );
            const bottom = win.locator(
              '[data-testid="layer-bar"] :is([data-clear-room] > button,[data-testid="bar-lower-thirds"])',
            );
            await expect(bottom).toHaveCount(5);
            for (const button of await bottom.all()) await expectBarKey(button);
            await win.mouse.move(0, 0);
            const tools = win.locator('.placed-tools[data-tool-placement="rail"] .placed-tool-trigger');
            expect(await tools.count()).toBeGreaterThanOrEqual(8);
            for (const tool of await tools.all()) {
              const box = await tool.boundingBox();
              const available = await tool.evaluate((button) => {
                const toolbar = button.closest('[role=toolbar]');
                if (!(toolbar instanceof HTMLElement)) throw new Error('Missing native toolbar');
                const style = getComputedStyle(toolbar);
                return toolbar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
              });
              expect(box?.width, 'native target fills the approved room rail').toBeCloseTo(available, 5);
              expect(box?.width).toBeGreaterThanOrEqual(60);
              await expect(tool).toHaveCSS('border-radius', '11px');
              const room = await tool.evaluate((button) => {
                const icon = button.querySelector('[data-tool-icon]');
                const shape = icon?.querySelector('svg');
                const caption = button.querySelector('.placed-tool-name');
                if (!icon || !shape || !caption) throw new Error('Missing native rail icon or caption');
                const range = document.createRange();
                range.selectNodeContents(caption);
                const text = range.getBoundingClientRect();
                const target = button.getBoundingClientRect();
                const mark = icon.getBoundingClientRect();
                const svg = shape.getBoundingClientRect();
                return {
                  above: svg.top - target.top,
                  below: target.bottom - text.bottom,
                  left: text.left - target.left,
                  right: target.right - text.right,
                  icon: [mark.width, mark.height],
                  svg: [svg.width, svg.height],
                  shapeInside: svg.top >= target.top + 3 && svg.bottom <= target.bottom - 3,
                };
              });
              expect(room.below, 'caption descenders clear the painted tile edge').toBeGreaterThan(3);
              expect(room.left).toBeGreaterThanOrEqual(3);
              expect(room.right).toBeGreaterThanOrEqual(3);
              expect(
                Math.abs(room.above - room.below),
                'icon and caption have balanced vertical breathing',
              ).toBeLessThanOrEqual(2);
              expect(room.icon).toEqual([30, 20]);
              expect(room.svg).toEqual([20, 20]);
              expect(room.shapeInside).toBe(true);
            }
            // Enable the real preference so private paint wrappers exist: a transparent-span check must not
            // pass vacuously while motion is Off and those decorative spans are absent.
            expect(
              await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively')),
            ).toEqual({ ok: true });
            await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
            const headerPaint = win.locator(
              '[data-header] [data-testid="screen-switches"] [data-on] > span[aria-hidden="true"]:not(.rounded-full)',
            );
            expect(
              await headerPaint.count(),
              'both native screen controls retain real private paint',
            ).toBeGreaterThanOrEqual(2);
            for (const span of await headerPaint.all())
              await expect(span, 'decorative paint cannot become an opaque header status dot').toHaveCSS(
                'background-color',
                'rgba(0, 0, 0, 0)',
              );
            const muteGlyphs = [];
            for (const kind of ['audio', 'video']) {
              const mute = win.getByTestId(`sound-mute-${kind}`);
              await expect(mute).toBeVisible();
              const svg = mute.locator('svg');
              await expect(svg).toHaveCount(1);
              const rect = await svg.boundingBox();
              if (!rect) throw new Error(`Missing native ${kind} mute SVG`);
              expect(rect.width).toBeGreaterThanOrEqual(10);
              expect(rect.height).toBeGreaterThanOrEqual(10);
              const background = await mute.evaluate((button) => {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 1;
                const context = canvas.getContext('2d');
                if (!context) throw new Error('Cannot resolve native mute ground to sRGB');
                context.fillStyle = getComputedStyle(button).backgroundColor;
                context.fillRect(0, 0, 1, 1);
                return [...context.getImageData(0, 0, 1, 1).data];
              });
              expect(background[3], 'the actual mute button provides an opaque contrast ground').toBe(255);
              muteGlyphs.push({ kind, rect, background });
            }
            const image = decodePng(
              await win.screenshot({ path: testInfo.outputPath(`${id}-pro-${width}-long-live.png`) }),
            );
            const viewport = await win.evaluate(() => ({ width: innerWidth, height: innerHeight }));
            const box = await tools.first().boundingBox();
            if (!box) throw new Error('Missing native tool target');
            const pixelOf = (image: ReturnType<typeof decodePng>) => (x: number, y: number) => {
              const offset =
                (Math.floor((y * image.height) / viewport.height) * image.width +
                  Math.floor((x * image.width) / viewport.width)) *
                4;
              return [...image.rgba.slice(offset, offset + 3)];
            };
            const pixel = pixelOf(image);
            const hex = (channels: readonly number[]) =>
              `#${channels
                .slice(0, 3)
                .map((channel) => channel.toString(16).padStart(2, '0'))
                .join('')}`;
            for (const { kind, rect, background } of muteGlyphs) {
              let ink = 0;
              const xScale = image.width / viewport.width;
              const yScale = image.height / viewport.height;
              // Count actual screenshot ink inside the SVG's native rectangle, excluding target borders,
              // labels and unrelated status marks. A clipped parent can leave a valid DOM/SVG rect but no ink.
              for (let y = Math.ceil(rect.y * yScale); y < Math.floor((rect.y + rect.height) * yScale); y++) {
                for (
                  let x = Math.ceil(rect.x * xScale);
                  x < Math.floor((rect.x + rect.width) * xScale);
                  x++
                ) {
                  const offset = (y * image.width + x) * 4;
                  if (contrastRatio(hex([...image.rgba.slice(offset, offset + 3)]), hex(background)) >= 3)
                    ink++;
                }
              }
              expect(
                ink,
                `${id} ${width} ${kind}: actual mute SVG has visible 3:1 ink pixels`,
              ).toBeGreaterThanOrEqual(10);
            }
            for (const { cap, lamps } of railPaint) {
              const what = `${id} ${width}: actual`;
              // Half-way: half the lamps burn, one after the other from the left foot to the top.
              expect(
                lamps.map((lamp) => lamp.lit),
                `${what} lamps`,
              ).toEqual(Array.from({ length: 21 }, (_, at) => at < 11));
              // Each burning lamp's own colour is truly painted in its place, clear of the ground between ring and knob.
              const beside = pixel(cap.x + cap.width / 2, cap.y - 2);
              for (const { at, colour } of lamps.filter((lamp) => lamp.lit)) {
                const inks = [0.3, 0.5, 0.7].flatMap((x) =>
                  [0.3, 0.5, 0.7].map((y) => pixel(at.x + at.width * x, at.y + at.height * y)),
                );
                const off = Math.min(
                  ...inks.map((ink) => Math.max(...ink.map((c, i) => Math.abs(c - (colour[i] ?? 0))))),
                );
                expect(off, `${what} burning lamp’s colour`).toBeLessThanOrEqual(30);
                expect(
                  Math.max(...inks.map((ink) => contrastRatio(hex(ink), hex(beside)))),
                  `${what} burning lamp on its ground`,
                ).toBeGreaterThanOrEqual(3);
              }
              // The mark, straight up half-way, against the knob it stands on.
              const middle = cap.x + cap.width / 2;
              expect(
                contrastRatio(hex(pixel(middle, cap.y + 7)), hex(pixel(middle + 6, cap.y + 7))),
                `${what} knob’s mark`,
              ).toBeGreaterThanOrEqual(3);
            }
            const ground = [1, 3, 5].map((at) => parseInt(paint.s1.slice(at, at + 2), 16));
            const nextBox = await tools.nth(1).boundingBox();
            if (!nextBox) throw new Error('Missing second native tool');
            const expectedGap = width < 1200 ? 4 : 8;
            expect(
              nextBox.y - (box.y + box.height),
              'real spacing between complete tool targets',
            ).toBeGreaterThanOrEqual(expectedGap);
            // One pane of glass in place of ten boxes (the owner, 25 Dec 2026): no tool has a wall of its own, so nothing
            // stands in the room between two, and the pane they lie on is clear of the window by its own line.
            for (const tool of await tools.all())
              expect(
                await tool.evaluate((el) => {
                  const s = getComputedStyle(el);
                  return [s.backgroundImage, s.backgroundColor, s.boxShadow];
                }),
                'a tool that is not open lies on the pane without a box',
              ).toEqual(['none', 'rgba(0, 0, 0, 0)', 'none']);
            const centre = box.x + box.width / 2;
            const between = Array.from({ length: Math.floor(nextBox.y - (box.y + box.height)) }, (_, at) =>
              pixel(centre, box.y + box.height + at + 0.5),
            );
            for (const c of [0, 1, 2]) {
              const one = between.map((colour) => colour[c] ?? 0);
              expect(
                Math.max(...one) - Math.min(...one),
                'real pixels: nothing stands between the tiles',
              ).toBeLessThanOrEqual(4);
            }
            const pane = await tools.first().evaluate((el) => {
              const r = el.closest('[role=toolbar]')?.getBoundingClientRect();
              return { x: r?.x ?? 0, y: (r?.y ?? 0) + (r?.height ?? 0) / 2 };
            });
            const line = hex(pixel(pane.x + 0.5, pane.y));
            expect(
              contrastRatio(line, hex(ground)),
              'real pixels: the pane’s line stands out from the rail’s ground',
            ).toBeGreaterThanOrEqual(1.5);
            // On that pane the open tool stands out by its ring, and the one pointed at by the light under it.
            const [open, pointed] = [tools.nth(1), tools.nth(3)];
            await open.click();
            await expect(open).toHaveAttribute('data-chosen');
            await pointed.hover();
            await expect(pointed).toHaveCSS('background-image', /linear-gradient/u);
            // Read by Main: the page's own screenshot takes the mouse off what it points at.
            const png = await app.evaluate(async ({ BrowserWindow }) => {
              const w = BrowserWindow.getAllWindows().find((one) =>
                one.webContents.getURL().includes('index.html'),
              );
              const frame = await w?.webContents.capturePage(undefined, { stayHidden: true });
              return frame?.toPNG().toString('base64') ?? '';
            });
            const lit = pixelOf(decodePng(Buffer.from(png, 'base64')));
            const [ring, light] = [await open.boundingBox(), await pointed.boundingBox()];
            if (!ring || !light) throw new Error('Missing lit tool');
            const beside = (at: { x: number }, y: number) => hex(lit(at.x - 0.5, y));
            const half = ring.y + ring.height / 2;
            expect(
              contrastRatio(hex(lit(ring.x + 1, half)), beside(ring, half)),
              'real pixels: the open tool’s ring on the pane',
            ).toBeGreaterThanOrEqual(3);
            expect(
              contrastRatio(hex(lit(light.x + light.width / 2, light.y + 2.5)), beside(light, light.y + 2.5)),
              'real pixels: the light under the tool pointed at, on the pane',
            ).toBeGreaterThanOrEqual(1.25);
            await open.click();
            await expect(open).not.toHaveAttribute('data-chosen');
            await win.mouse.move(0, 0);
          }
          await win.screenshot({ path: testInfo.outputPath(`${id}-${mode}-${width}-polish.png`) });
        }
      }
    } finally {
      await app.close();
    }
  });
}
