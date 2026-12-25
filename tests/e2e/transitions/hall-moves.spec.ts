import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { HALL_DEPTHS, HALL_MOVES, type HallMove } from '../../../src/shared/slides/hall-moves';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { PROGRAM, streamWatched } from '../helpers/seeing/hall-looks';
import {
  type PageGlobals,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import {
  drawPicture,
  engineState,
  goLive,
  halves,
  holdClock,
  makeSlides,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * "Water, glass and light" (25 Dec) in the built app, on a held clock: a real audience screen and the stream's page draw
 * each of the six on the graphics chip, with the slides' pictures, and so the doors and the passage under Depth; LIVE in
 * the operator window shows its plain Fade and makes no graphics canvas; at 600 ms the part a hall reads is the next
 * slide's; and it ends exactly on that slide, to its last pixel. Slides with no ground of their own never darken what
 * lies behind them in the six (the doors' lacquer and the passage's glass are dark). Next pressed again while one still
 * runs, and reduced motion, are the Fade. Drawn pictures and placeholder words only.
 *
 * HALL_MOVE=<kind> plays that one alone.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

/** When the next slide's words must be readable. */
const READ_MS = 600;
const asked = process.env['HALL_MOVE'];
const moves = [...HALL_MOVES, ...HALL_DEPTHS].filter((item) => !asked || item.kind === asked);
if (moves.length === 0) throw new Error('Unknown slide change');

const slideOf = (page: Page) => page.locator('[data-layer="slide"]').first();
const drawing = (page: Page, kind: HallMove) => page.locator(`canvas[data-transition-shader="${kind}"]`);

/**
 * How far a screen is from another picture of it, 0 to 255, over the middle a hall reads (an eighth left out all
 * round, or `edge` of it): on average, in its worst hundredth, and at its worst pixel.
 */
function apart(one: Buffer, other: Buffer, edge = 1 / 8): { mean: number; worst: number; most: number } {
  const a = decodePng(one),
    b = decodePng(other);
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  const far: number[] = [];
  const [x0, y0] = [Math.round(a.width * edge), Math.round(a.height * edge)];
  for (let y = y0; y < a.height - y0; y++)
    for (let x = x0; x < a.width - x0; x++) {
      const at = (y * a.width + x) * 4;
      far.push(Math.max(...[0, 1, 2].map((c) => Math.abs((a.rgba[at + c] ?? 0) - (b.rgba[at + c] ?? 0)))));
    }
  far.sort((p, q) => p - q);
  return {
    mean: far.reduce((sum, value) => sum + value, 0) / far.length,
    worst: far[Math.floor(far.length * 0.99)] ?? 255,
    most: far.at(-1) ?? 255,
  };
}

interface Up {
  app: ElectronApplication;
  win: Page;
  screens: readonly (readonly [name: string, page: Page])[];
  id: string;
}
async function up(): Promise<Up> {
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: 'enabled', DRASHTI_TEST_CLOCK_HOLD: '1' },
    undefined,
    {},
    PLAIN_COLOURS,
  );
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  const stream = await streamWatched(app, win);
  await expect(stream.locator(PROGRAM)).toHaveAttribute('data-warm-up', /^(done|skipped|not-needed)$/u);
  for (const page of [win, hall, stream]) await page.emulateMedia({ reducedMotion: 'no-preference' });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hall-moves-'));
  /** A white block on nothing: what lies behind the slide is seen all round it. */
  const block = (x: number) => [{ x, y: 0.2, width: 0.3, height: 0.6, rgb: '255,255,255' }];
  const [dusk, noon, left, right] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder dusk.png'), halves('38,46,84', '120,64,72')),
    await drawPicture(win, join(dir, 'Placeholder noon.png'), halves('70,128,190', '96,140,62')),
    await drawPicture(win, join(dir, 'Placeholder left.png'), block(0.1)),
    await drawPicture(win, join(dir, 'Placeholder right.png'), block(0.6)),
  ]);
  if (!dusk || !noon || !left || !right) throw new Error('The drawn pictures were not imported');
  const id = await makeSlides(
    win,
    'Placeholder calm changes',
    [
      { picture: dusk, words: 'Placeholder first slide\nપહેલી સ્લાઇડ', wordsColor: '#ffffff' },
      { picture: noon, words: 'Placeholder second slide\nબીજી સ્લાઇડ', wordsColor: '#ffffff' },
      { picture: left, words: 'Placeholder first slide', wordsColor: '#ffffff' },
      { picture: right, words: 'Placeholder second slide', wordsColor: '#ffffff' },
    ],
    { kind: 'cut', durationMs: 0 },
  );
  return { app, win, screens: [['hall', hall] as const, ['stream', stream] as const], id };
}

/** The slide at `index`, up and still. */
async function still({ app, win, screens, id }: Up, index: number): Promise<void> {
  await holdClock(app, null);
  await setTransition(win, id, { kind: 'cut', durationMs: 0 });
  expect(await goLive(win, id, index)).toMatchObject({ ok: true });
  for (const [, page] of screens) {
    await expect(slideOf(page)).toContainText(index % 2 ? 'second' : 'first');
    await expect(page.locator('[data-fading="true"]')).toHaveCount(0);
  }
}
/** The other slide by `kind`, its clock held at its first moment: when that is. */
async function press({ app, win, screens, id }: Up, index: number, kind: TransitionKind, ms: number) {
  await setTransition(win, id, { kind, durationMs: ms });
  await holdClock(app, 0);
  expect(await goLive(win, id, index)).toMatchObject({ ok: true });
  const at = (await engineState(win)).layers.slide?.shownAt;
  if (at === undefined) throw new Error('No time of its own');
  for (const [, page] of screens) await expect(slideOf(page)).toHaveAttribute('data-fade-start', String(at));
  return at;
}

/** What LIVE in the operator window has shown its slides come on by since it was asked. Its clock is the real one. */
interface LiveSeen {
  liveSeen?: Set<string>;
}
const watchLive = (win: Page) =>
  win.evaluate(() => {
    const seen = new Set<string>();
    (globalThis as LiveSeen).liveSeen = seen;
    new MutationObserver(() => {
      for (const layer of document.querySelectorAll('[data-testid="live-preview"] [data-transition]'))
        seen.add(layer.getAttribute('data-transition') ?? '');
      if (document.querySelector('canvas[data-transition-shader]')) seen.add('a graphics canvas');
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-transition'],
    });
  });
const liveShowed = (win: Page) => win.evaluate(() => [...((globalThis as LiveSeen).liveSeen ?? [])]);

for (const move of moves)
  test(`${move.name}: the hall and the stream play it, LIVE fades, its words stand at 600 ms and it ends on the slide`, async () => {
    const all = await up();
    const { app, win, screens } = all;
    try {
      await still(all, 1);
      const settled = new Map<string, Buffer>();
      for (const [name, page] of screens)
        settled.set(name, await page.screenshot({ animations: 'disabled' }));
      await still(all, 0);
      await watchLive(win);
      const at = await press(all, 1, move.kind, move.durationMs);
      await holdClock(app, at + READ_MS * 0.6);
      for (const [name, page] of screens) {
        await expect(slideOf(page), name).toHaveAttribute('data-transition', move.kind);
        await expect(drawing(page, move.kind), `${name}: drawn by its graphics chip`).toBeVisible();
        // Half-way it is neither slide.
        const between = apart(
          await page.screenshot({ path: test.info().outputPath(`${move.kind}-${name}-between.png`) }),
          settled.get(name) ?? Buffer.alloc(0),
        );
        expect(between.mean, `${name}: still on its way`).toBeGreaterThan(8);
      }
      // LIVE never holds the hall up: the same slide, by its Fade, and nothing for the graphics chip.
      await expect.poll(() => liveShowed(win), 'what LIVE showed').toEqual(['dissolve']);

      await holdClock(app, at + READ_MS);
      for (const [name, page] of screens) {
        await expect(drawing(page, move.kind), name).toBeVisible();
        const read = apart(
          await page.screenshot({ path: test.info().outputPath(`${move.kind}-${name}-600.png`) }),
          settled.get(name) ?? Buffer.alloc(0),
        );
        expect.soft(read.mean, `${name}: the next slide stands at 600 ms`).toBeLessThan(8);
        expect.soft(read.worst, `${name}: its words too`).toBeLessThan(32);
      }
      await holdClock(app, at + move.durationMs + 1);
      for (const [name, page] of screens) {
        await expect(page.locator('[data-fading="true"]'), name).toHaveCount(0);
        await expect(page.locator('canvas[data-transition-shader]'), name).toHaveCount(0);
        const end = apart(
          await page.screenshot({ animations: 'disabled' }),
          settled.get(name) ?? Buffer.alloc(0),
          0,
        );
        expect(end.most, `${name}: it ends on the slide itself, to its last pixel`).toBeLessThanOrEqual(1);
      }
    } finally {
      await app.close();
    }
  });

/** The darkest pixel of a screen's picture (a window of another shape has black bars beside it), by its brightest colour. */
async function darkest(page: Page): Promise<number> {
  const box = await slideOf(page).boundingBox();
  if (!box) throw new Error('No slide');
  const clip = { x: box.x + 2, y: box.y + 2, width: box.width - 4, height: box.height - 4 };
  const { rgba } = decodePng(await page.screenshot({ animations: 'disabled', clip }));
  let least = 255;
  for (let at = 0; at < rgba.length; at += 4)
    least = Math.min(least, Math.max(rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0));
  return least;
}

test('slides with no ground of their own: nothing is drawn darker than what lies behind, a camera say', async () => {
  const all = await up();
  const { app, win, screens } = all;
  try {
    expect(
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'setBackground',
          background: { kind: 'color', color: '#505050' },
        }),
      ),
    ).toMatchObject({ ok: true });
    for (const move of HALL_MOVES.filter((item) => moves.some(({ kind }) => kind === item.kind))) {
      await still(all, 2);
      for (const [name, page] of screens)
        expect(await darkest(page), `the ${name} before ${move.kind}`).toBe(0x50);
      const at = await press(all, 3, move.kind, move.durationMs);
      for (const ms of [240, 330, 420, 510]) {
        await holdClock(app, at + ms);
        for (const [name, page] of screens) {
          await expect(drawing(page, move.kind), `${move.kind} on the ${name}`).toBeVisible();
          expect(
            await darkest(page),
            `${move.kind} on the ${name} at ${String(ms)} ms`,
          ).toBeGreaterThanOrEqual(0x50 - 3);
        }
      }
    }
  } finally {
    await app.close();
  }
});

test('pressed again while one still runs, and with reduced motion, it is the plain Fade', async () => {
  const all = await up();
  const { app, win, screens, id } = all;
  const move = moves[0];
  if (!move) throw new Error('No slide change');
  try {
    await still(all, 0);
    // On the real clock: two presses, the second long before the first has ended.
    await setTransition(win, id, { kind: move.kind, durationMs: 1500 });
    expect(await goLive(win, id, 1)).toMatchObject({ ok: true });
    expect((await engineState(win)).layers.slide?.transition?.kind).toBe(move.kind);
    expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
    expect((await engineState(win)).layers.slide?.transition).toEqual({ kind: 'dissolve', durationMs: 500 });
    for (const [name, page] of screens) {
      await expect(slideOf(page), name).toContainText('first');
      await expect(page.locator('canvas[data-transition-shader]'), name).toHaveCount(0);
    }
    for (const [, page] of screens) await page.emulateMedia({ reducedMotion: 'reduce' });
    await still(all, 0);
    const at = await press(all, 1, move.kind, move.durationMs);
    await holdClock(app, at + 200);
    for (const [name, page] of screens) {
      await expect(slideOf(page), name).toHaveAttribute('data-transition', 'dissolve');
      await expect(page.locator('canvas[data-transition-shader]'), name).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});
