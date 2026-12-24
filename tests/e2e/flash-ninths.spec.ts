import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isBigMoment30 } from '../../src/shared/big-moments30';
import { type LightGrid, ninths, redWatch, swings } from '../../src/shared/flash';
import { TRANSITION_KINDS, type TransitionKind } from '../../src/shared/model';
import { chosen } from './flash-29';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from './helpers';
import { gridOf, PLAIN_COLOURS } from './pixels';
import { engineState, goLive, holdClock, makeSlides, setTransition } from './placeholder-slides';

/*
 * Slide changes judged as WCAG 2.3.1 judges them, on the hall's real frames (alpha.31): not only over the frame and
 * its quarters (flash-pixels.spec.ts), but over any ninth of it, wherever that ninth lies (its flash area, 341 x 256 of
 * 1024 x 768), at the lengths a volunteer picks, and on the slides that showed Whirlwind flashing 4 to 4.5 times a
 * second: white to white first of all, as its pieces passed over a darkened ground.
 *
 *   - The frame and each quarter: at most 3 swings of light in any second, as flash-pixels.spec.ts has it.
 *   - Any ninth: at most 3 flashes in any second, WCAG's own limit. A flash is there and back: two swings.
 *   - Saturated red (red to black shows it most): the same, by the design lab's rule or W3C's own, whichever counts more.
 *
 * The suite runs Whirlwind, the boldest, on the pairs and lengths that failed, Through the universes, where whole worlds
 * go by, at its longest in each shape and at its shortest with two of them, and Through a letter, whose black letters go
 * past as tall as the hall (3.5 flashes a second on a portrait screen). UI29_FLASH_IDS=<kinds> (as
 * flash-pixels) judges those kinds, on every pair, shape and length: 14 to 40 minutes a kind.
 * FLASH_NINTHS_ONLY='white to white, 16:9, 1200 ms;red to red, 16:9' judges those alone. FLASH_NINTHS_OUT=<folder>
 * keeps nine pictures of each 1200 ms change, how its worst ninth went, and the table.
 */

const FULL = Boolean(process.env['UI29_FLASH_IDS'] ?? process.env['UI29_FLASH_SLICE']);
const KINDS: readonly TransitionKind[] = FULL
  ? chosen(
      TRANSITION_KINDS.filter((k) => k !== 'cut'),
      (k) => k,
    )
  : ['whirlwind', 'universes', 'letter-portal'];
const OUT = process.env['FLASH_NINTHS_OUT'];
const ONLY = process.env['FLASH_NINTHS_ONLY']?.split(';');

const SHAPES = [
  { name: '16:9', width: 1920, height: 1080 },
  { name: '4:3', width: 1440, height: 1080 },
  { name: 'portrait', width: 1080, height: 1920 },
] as const;
const PAIRS = [
  { name: 'white to white', from: 0, to: 1 },
  { name: 'black to white', from: 2, to: 1 },
  { name: 'white to a photo', from: 0, to: 3 },
  { name: 'photo to photo', from: 3, to: 4 },
  { name: 'red to red', from: 5, to: 6 },
  { name: 'red to black', from: 5, to: 2 },
  { name: 'white to red', from: 0, to: 6 },
  { name: 'black to red', from: 2, to: 6 },
  { name: 'red to white', from: 5, to: 1 },
  { name: 'red to a photo', from: 5, to: 4 },
] as const;
/** Each length, and how many frames of it a second: a slow change moves less from frame to frame. */
const LENGTHS = [
  { ms: 600, fps: 60 },
  { ms: 1200, fps: 60 },
  { ms: 2000, fps: 30 },
  { ms: 3000, fps: 30 },
] as const;
/** The suite's own part: what failed, once in each shape. */
const inSuite = (kind: TransitionKind, shape: string, pair: string, ms: number): boolean =>
  kind === 'letter-portal'
    ? ms === 600 && (pair === 'white to white' || (pair === 'black to white' && shape === 'portrait'))
    : kind === 'universes'
      ? (ms === 3000 && (pair === 'photo to photo' || (pair === 'red to red' && shape === '16:9'))) ||
        (ms === 1200 && pair === 'white to white' && shape !== '4:3')
      : (pair === 'white to white' && (ms === 1200 || (shape === '16:9' && ms === 2000))) ||
        (shape === '16:9' && ms === 1200 && (pair === 'photo to photo' || pair === 'red to red')) ||
        (shape !== '4:3' && ms === 1200 && pair === 'red to black');

/** A picture with a photo's lights and darks: a pale sky, dark hills, a bed of small bright flowers. Drawn here. */
async function drawPlace(page: Page, file: string, evening: boolean): Promise<string> {
  const base64 = await page.evaluate((evening) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('no 2d context');
    let seed = evening ? 7 : 11;
    const chance = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const sky = c.createLinearGradient(0, 0, 0, 720);
    (evening ? ['#fff3d6', '#f7b267', '#7a4b7a'] : ['#cfe9ff', '#8fc7ee', '#f4f9ff']).forEach((colour, i) =>
      sky.addColorStop(i / 2, colour),
    );
    c.fillStyle = sky;
    c.fillRect(0, 0, 1280, 720);
    (evening ? ['#8a5a6d', '#4a3350', '#1d1626'] : ['#7fb069', '#3f7d3a', '#1f4a24']).forEach((colour, i) => {
      c.fillStyle = colour;
      c.beginPath();
      c.moveTo(0, 720);
      for (let x = 0; x <= 1280; x += 32)
        c.lineTo(x, 720 * (0.52 + i * 0.15 + 0.07 * Math.sin(i * 2 + (x / 32) * (0.16 + 0.05 * i))));
      c.lineTo(1280, 720);
      c.fill();
    });
    for (let i = 0; i < 260; i++) {
      const near = chance();
      c.fillStyle =
        (evening ? ['#ffb45a', '#ffe08a', '#d97a4a'] : ['#ffffff', '#ffd23f', '#ff5d8f'])[i % 3] ?? '';
      c.beginPath();
      c.arc(chance() * 1280, 720 * (0.7 + 0.3 * near), 2 + 9 * near, 0, 7);
      c.fill();
    }
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  }, evening);
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

/** The hall's canvas, and the slides, made this shape: every slide fills it. */
async function setShape(win: Page, screenId: string, id: string, size: { width: number; height: number }) {
  await win.evaluate(
    async ({ screenId, id, size }) => {
      const d = (globalThis as PageGlobals).drashti;
      const set = await d.screens.updateScreen(screenId, {
        canvasWidth: size.width,
        canvasHeight: size.height,
      });
      if (!set.ok) throw new Error(set.message);
      const opened = await d.library.slidesForEdit(id);
      if (!opened.ok) throw new Error(opened.message);
      const { doc } = opened;
      doc.width = size.width;
      doc.height = size.height;
      for (const slide of doc.groups.flatMap((g) => g.slides))
        for (const e of slide.elements)
          if (e.kind === 'image') e.frame = { x: 0, y: 0, ...size };
          else if (e.kind === 'text')
            e.frame = {
              x: size.width * 0.05,
              y: size.height * 0.35,
              width: size.width * 0.9,
              height: size.height * 0.3,
            };
      const saved = await d.library.saveSlides(id, doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
    },
    { screenId, id, size },
  );
}

/** Each frame of one change as the hall draws it, its clock held at each moment, from its start until just after it. */
async function framesOf(
  app: ElectronApplication,
  win: Page,
  hall: Page,
  id: string,
  pair: (typeof PAIRS)[number],
  fps: number,
  pictures?: string,
): Promise<{ frames: LightGrid[]; ms: number; drawn: string }> {
  const layer = hall.locator('[data-layer="slide"]');
  const go = async (slide: number) => {
    await holdClock(app, Date.now() - 60_000);
    expect(await goLive(win, id, slide)).toMatchObject({ ok: true });
    return (await engineState(win)).layers.slide?.shownAt ?? 0;
  };
  const settled = async (at: number) => {
    // Begun before the clock leaps: a change whose picture is not decoded yet begins when it is, by the hall's clock;
    // on one that already stands four seconds on it would begin there, and never end.
    await expect(layer).toHaveAttribute('data-fade', '0.000');
    await holdClock(app, at + 4000);
    await expect(hall.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
    // The held clock is the hall's alone. By the engine's, which goes on, the slide before must be over too, or the
    // change measured is one pressed in the middle of another (asPressed).
    const comes = (await engineState(win)).layers.slide?.transition?.durationMs ?? 0;
    await expect.poll(() => Date.now() > at + comes, { intervals: [50] }).toBe(true);
  };
  await settled(await go(pair.from));
  let shownAt = await go(pair.to);
  await expect(layer).toHaveAttribute('data-transition-ms', /^\d+$/);
  const ms = Number(await layer.getAttribute('data-transition-ms'));
  const drawn = (await layer.getAttribute('data-transition')) ?? '';
  const at = async (t: number) => {
    await holdClock(app, shownAt + t);
    if (t >= ms) await expect(hall.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
    else await expect(layer).toHaveAttribute('data-fade', Math.max(0, t / ms).toFixed(3));
  };
  // A Big moment's own drawing is ready before a frame is judged, not the plain fade it stands in for until then; then
  // back to the start, as it is drawn when it is ready in time.
  const ready = async () => {
    if (!isBigMoment30(drawn)) return;
    const moment = hall.locator(`[data-transition-shader="${drawn}"]`);
    // The worlds of this one are made while Next shows the slide. The clock leaps here, and a change whose worlds come
    // after it has begun is left to its fade to the end: so they are waited for at its own first frame.
    if (drawn === 'universes') {
      await at(0);
      await expect(moment).toBeVisible();
    }
    await at(Math.round(ms * 0.3));
    await expect(moment).toBeVisible();
    await at(0);
  };
  await ready();
  const clip = (await hall.getByTestId('scene').first().boundingBox()) ?? undefined;
  const frames: LightGrid[] = [];
  const watch = redWatch();
  const count = Math.round((ms * fps) / 1000);
  for (let i = -2; i <= count + 4; i++) {
    await at(Math.round((i * 1000) / fps));
    frames.push(await gridOf(hall, clip, watch));
  }
  if (pictures) {
    await holdClock(app, null);
    await settled(await go(pair.from));
    shownAt = await go(pair.to);
    await ready();
    for (let i = 1; i <= 9; i++) {
      await at(Math.round((ms * i) / 10));
      await hall.screenshot({ path: `${pictures}-${String(i)}.png`, ...(clip ? { clip } : {}) });
    }
  }
  return { frames, ms, drawn };
}

/** The frame's own light, and its quarters', out of the grid. */
function quartersOf(frames: readonly LightGrid[]): number[][] {
  const areas = [
    [0, 0, 1, 1],
    [0, 0, 0.5, 0.5],
    [0.5, 0, 1, 0.5],
    [0, 0.5, 0.5, 1],
    [0.5, 0.5, 1, 1],
  ] as const;
  return areas.map(([left, top, right, bottom]) =>
    frames.map(({ columns, rows, light }) => {
      let sum = 0;
      let n = 0;
      for (let y = top * rows; y < bottom * rows; y++)
        for (let x = left * columns; x < right * columns; x++, n++) sum += light[y * columns + x] ?? 0;
      return sum / n;
    }),
  );
}

for (const kind of KINDS)
  test(`${kind}: any ninth of the hall's screen flashes at most 3 times a second, on white, dark, photo and red slides`, async () => {
    test.setTimeout(FULL ? 3_600_000 : 420_000);
    const { app } = await launchApp(
      {
        DRASHTI_WINDOWED_OUTPUTS: '1',
        DRASHTI_TEST_CLOCK_HOLD: '1',
        DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      },
      undefined,
      {},
      PLAIN_COLOURS,
    );
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-ninths-'));
    const [evening = '', garden = ''] = await importAndGetIds(win, [
      await drawPlace(win, join(dir, 'Placeholder evening.png'), true),
      await drawPlace(win, join(dir, 'Placeholder garden.png'), false),
    ]);
    const id = await makeSlides(
      win,
      'Placeholder ninths',
      [
        { background: '#ffffff', words: 'Placeholder evening', wordsColor: '#111111' },
        { background: '#ffffff', words: 'Placeholder words', wordsColor: '#111111' },
        { background: '#000000', words: 'Placeholder evening', wordsColor: '#ffffff' },
        { picture: evening },
        { picture: garden },
        { background: '#ff0000', words: 'Placeholder evening', wordsColor: '#ffffff' },
        { background: '#ff0000', words: 'Placeholder words', wordsColor: '#ffffff' },
      ],
      { kind: 'cut', durationMs: 0 },
    );
    const screen = await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
    if (OUT) mkdirSync(OUT, { recursive: true });
    const table: string[] = [];
    const failures: string[] = [];
    for (const shape of SHAPES) {
      await setShape(win, screen, id, shape);
      await expect(hall.getByTestId('scene').first()).toHaveAttribute(
        'data-canvas',
        `${String(shape.width)}x${String(shape.height)}`,
      );
      for (const length of LENGTHS) {
        const nameOf = (pair: string) => `${pair}, ${shape.name}, ${String(length.ms)} ms`;
        const pairs = PAIRS.filter(({ name }) =>
          ONLY
            ? ONLY.some((part) => nameOf(name).includes(part))
            : FULL || inSuite(kind, shape.name, name, length.ms),
        );
        if (pairs.length === 0) continue;
        await setTransition(win, id, { kind, durationMs: length.ms });
        for (const pair of pairs) {
          const name = `${kind}, ${nameOf(pair.name)}`;
          const pictures =
            OUT && length.ms === 1200 && shape.name !== '4:3'
              ? join(OUT, name.replace(/[^a-z0-9]+/giu, '-').toLowerCase())
              : undefined;
          const { frames, ms, drawn } = await framesOf(app, win, hall, id, pair, length.fps, pictures);
          // A Big moment is judged by its own light, never by that of a Fade in its place.
          if (isBigMoment30(kind)) expect(drawn, name).toBe(kind);
          const [whole = [], ...quarters] = quartersOf(frames);
          const count = (series: number[]) => swings(series, length.fps).worst;
          const most = { whole: count(whole), quarters: quarters.map(count), ...ninths(frames, length.fps) };
          // How the worst ninth went, frame by frame: why a count is what it is can then be read afterwards.
          if (OUT)
            writeFileSync(
              join(OUT, `${name.replace(/[^a-z0-9]+/giu, '-').toLowerCase()}.json`),
              JSON.stringify({ light: most.light, red: most.red }),
            );
          table.push(
            `${name} (drawn: ${drawn}, ${String(ms)} ms): swings a second: frame ${String(most.whole)}, quarters ${most.quarters.join(' ')}, worst ninth ${String(most.light.worst)} (at ${String(most.light.column)},${String(most.light.row)} of 48,36), red ${String(most.red.worst)}`,
          );
          // Said as it is measured: a run that is stopped has still said what it saw.
          console.log(`NINTHS ${table.at(-1) ?? ''}`);
          if (most.whole > 3 || most.quarters.some((q) => q > 3))
            failures.push(
              `${name}: more than 3 swings a second (frame ${String(most.whole)}, quarters ${most.quarters.join(' ')})`,
            );
          if (most.light.worst > 6)
            failures.push(
              `${name}: a ninth of the screen flashes ${String(most.light.worst / 2)} times a second`,
            );
          if (most.red.worst > 6)
            failures.push(
              `${name}: a ninth of the screen flashes red ${String(most.red.worst / 2)} times a second`,
            );
        }
      }
    }
    if (OUT) writeFileSync(join(OUT, `${kind}.txt`), `${table.join('\n')}\n`);
    expect(failures).toEqual([]);
    await holdClock(app, null);
    await app.close();
  });
