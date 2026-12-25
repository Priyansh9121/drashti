import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  type TimerShow,
} from '../../../src/shared/messages-and-timers/timer-look';
import { movedClockArgs, setClockBy } from '../helpers/hard-clock';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { engineState, holdClock } from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * Animated timers as hardly anyone looks at them (alpha.31, the hard clock tests): the volcano with no label, at every
 * size, whose sky ended above the far ridges; and an animated clock that has stood for 27 days, whose lava, gold and
 * light were torn in stripes or hopped. Run by hand, its pictures looked at:
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts a31-hard-days
 * A31_OUT=<folder> keeps them; A31_SHOWS=<names> takes those shows alone. Placeholder words only.
 */

const OUT = process.env['A31_OUT'] ?? mkdtempSync(join(tmpdir(), 'a31-hard-days-'));
mkdirSync(OUT, { recursive: true });
const DAY = 86_400_000;

let app: ElectronApplication;
let win: Page;
let hall: Page;
async function start(env: Record<string, string>, args: string[] = []): Promise<void> {
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', ...env }, undefined, {}, [
    ...args,
    ...PLAIN_COLOURS,
  ]));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
}
test.afterEach(async () => {
  await app.close();
});
const run = (command: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
  win.evaluate(async (command) => {
    const done = await (globalThis as PageGlobals).drashti.engine.dispatch(command);
    if (!done.ok) throw new Error(`${command.type}: ${done.message}`);
  }, command);
const makeTimer = (kind: 'countdown' | 'clock', look: Partial<AudienceTimerLook>) =>
  win.evaluate(
    async (timer) => {
      const made = await (globalThis as PageGlobals).drashti.timers.create(timer);
      if (!made.ok) throw new Error(made.message);
      return made.id;
    },
    {
      name: 'Placeholder timer',
      kind,
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
      look: { ...DEFAULT_TIMER_LOOK, atZero: 'stay' as const, ...look },
    },
  );
const canvas = () => hall.locator('[data-layer="timer"] canvas').first();

test('the volcano with no label: sky down to the far ridges at every size, full screen and in a corner, to its golden end', async () => {
  test.setTimeout(900_000);
  await start({ DRASHTI_TEST_CLOCK_HOLD: '1' });
  // A picture has more pixels than the page on a fine screen: two to one on a Mac's own.
  const page = await hall.evaluate(() => innerWidth);
  const wrong: string[] = [];
  const looked: Record<string, number> = {};
  for (const place of ['full', 'top-right', 'bottom-left'] as const)
    for (const size of place === 'full' ? [-3, -1, 0, 1, 2, 4] : [0]) {
      const timerId = await makeTimer('countdown', { digits: 'volcano', place, size });
      await run({ type: 'startTimer', timerId });
      await run({ type: 'showAudienceTimer', timerId });
      const started = (await engineState(win)).timers.find((t) => t.id === timerId)?.startedAt;
      if (started == null) throw new Error('the timer did not start');
      await expect(canvas()).toBeVisible();
      for (const at of [22_000, 297_600, 300_400, 301_200, 302_500, 306_000]) {
        await holdClock(app, started + at);
        const picture = await stillPicture();
        const name = `volcano ${place} ${String(size)} at ${String(at)}`;
        writeFileSync(join(OUT, `${name}.png`), picture);
        const box = await canvas().boundingBox();
        if (!box) throw new Error('the volcano is not there');
        // Where its crater stands (moment.ts, volcano.ts) and the far ridges' lowest gap, right of the mountain.
        const tall = place === 'full' ? 0.46 * 1.12 ** size : 0.52;
        const lip = Math.max(0.18, 0.5 - tall / 2) + 0.85 * Math.min(tall, 0.66);
        const [end, gap] = [1.25 * lip, lip + 0.54 * (1 - lip)];
        const { width, rgba } = decodePng(picture);
        const fine = width / page;
        const x = Math.round(fine * (box.x + 0.763 * box.width));
        const [from, to] = [fine * (box.y + end * box.height), fine * (box.y + gap * box.height)];
        const dark: number[] = [];
        for (let y = Math.ceil(from) + 1; y < to - 1; y++) {
          const i = 4 * (y * width + x);
          looked[`${place} ${String(size)}`] = (looked[`${place} ${String(size)}`] ?? 0) + 1;
          if ((rgba[i] ?? 0) + (rgba[i + 1] ?? 0) + (rgba[i + 2] ?? 0) < 25) dark.push(y);
        }
        if (dark.length > 0)
          wrong.push(`${name}: black at ${String(x)} x ${String(dark[0])} to ${String(dark.at(-1))}`);
        // No row of it darker than both beside it, as one was where the sky's own picture ended.
        const light = (y: number): number => {
          let sum = 0;
          for (let i = 4 * (y * width + x); i < 4 * (y * width + x + 24); i += 4)
            sum += (rgba[i] ?? 0) + (rgba[i + 1] ?? 0) + (rgba[i + 2] ?? 0);
          return sum;
        };
        for (let y = Math.floor(from) - 4 * fine; y < to - 2 * fine; y += fine)
          if (light(y) < 0.9 * Math.min(light(y - fine), light(y + fine)))
            wrong.push(`${name}: a dark row at ${String(y)}`);
      }
      await run({ type: 'hideAudienceTimer' });
      await holdClock(app, null);
    }
  // Larger, and in a corner, the ridges stand in front of that place.
  for (const size of ['full -3', 'full -1', 'full 0'])
    expect(looked[size], `${size}: the gap was never looked at`).toBeGreaterThan(30);
  expect(wrong).toEqual([]);
});

/** A picture of the hall that has stopped changing: two alike, one after the other, its clock held. */
async function stillPicture(): Promise<Buffer> {
  let was = await hall.screenshot();
  await expect
    .poll(
      async () => {
        const is = await hall.screenshot();
        const same = is.equals(was);
        was = is;
        return same;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return was;
}

/**
 * How much of the lava jumps from one row to the next, and from one column to the next, in percent. Whole, it is as
 * smooth down as across; torn in stripes, it jumped down 4.2 and across 1.8 (first 1.8 and 3.2).
 */
async function lavaJumps(picture: Buffer): Promise<{ down: number; across: number }> {
  const box = await canvas().boundingBox();
  if (!box) throw new Error('the volcano is not there');
  const { width, rgba } = decodePng(picture);
  const fine = width / (await hall.evaluate(() => innerWidth));
  const x = (part: number) => Math.round(fine * (box.x + part * box.width));
  const y = (part: number) => Math.round(fine * (box.y + part * box.height));
  const red = (i: number) => rgba[i] ?? 0;
  const light = (i: number) => red(i) + red(i + 1) + red(i + 2);
  let [seen, down, across] = [0, 0, 0];
  for (let row = y(0.886); row < y(0.993); row++)
    for (let column = x(0.456); column < x(0.544); column++) {
      const i = 4 * (row * width + column);
      const [right, below] = [i + 4, i + 4 * width];
      // The lava alone, not the rock beside it.
      if (Math.min(red(i), red(right), red(below)) < 235) continue;
      seen++;
      if (Math.abs(light(below) - light(i)) > 60) down++;
      if (Math.abs(light(right) - light(i)) > 60) across++;
    }
  expect(seen, 'the lava was not found').toBeGreaterThan(2000);
  return { down: (100 * down) / seen, across: (100 * across) / seen };
}

const SHOWS = (
  ['volcano', 'liquid', 'drums', 'cubes', 'sparks', 'ring', 'neon', 'flaps', 'elephant', 'rocket'] as const
).filter((s) => (process.env['A31_SHOWS'] ?? s).split(',').includes(s));
for (const show of SHOWS as readonly TimerShow[])
  test(`${show}: a clock that has stood for 27 days, the computer asleep most of them, moves as on its first`, async () => {
    test.setTimeout(300_000);
    await start({}, movedClockArgs());
    const timerId = await makeTimer('clock', { digits: show, place: 'full' });
    await run({ type: 'showAudienceTimer', timerId });
    await expect(canvas()).toBeVisible();
    /**
     * How much each frame differs from the one before it, per ms between them, for `ms`: the timer's canvas made small,
     * and left out for a while after its numbers change.
     */
    const changes = (ms: number) =>
      hall.evaluate(
        (ms) =>
          new Promise<{ at: number; by: number; most: number }[]>((done, no) => {
            const from = document.querySelector<HTMLCanvasElement>('[data-layer="timer"] canvas');
            const small = new OffscreenCanvas(192, 108).getContext('2d', { willReadFrequently: true });
            if (!from || !small) {
              no(new Error('no canvas'));
              return;
            }
            const seen: { at: number; by: number; most: number }[] = [];
            let was: Uint8ClampedArray | null = null;
            let words = '';
            let quiet = 0;
            const end = performance.now() + ms;
            const look = (now: number) => {
              const says =
                document.querySelector<HTMLElement>('[data-testid="audience-timer-time"]')?.dataset['time'] ??
                '';
              if (says !== words) {
                words = says;
                quiet = now + 2500;
              }
              small.clearRect(0, 0, 192, 108);
              small.drawImage(from, 0, 0, 192, 108);
              const { data } = small.getImageData(0, 0, 192, 108);
              if (was && now > quiet) {
                let by = 0;
                // The most any tile of 16 x 12 changed: a small part that hops is not lost in the whole.
                const tiles = new Float64Array(108);
                for (let i = 0; i < data.length; i += 4) {
                  const d =
                    Math.abs((data[i] ?? 0) - (was[i] ?? 0)) +
                    Math.abs((data[i + 1] ?? 0) - (was[i + 1] ?? 0)) +
                    Math.abs((data[i + 2] ?? 0) - (was[i + 2] ?? 0));
                  by += d;
                  const [x, y] = [(i / 4) % 192, Math.floor(i / 4 / 192)];
                  const tile = Math.floor(y / 12) * 12 + Math.floor(x / 16);
                  tiles[tile] = (tiles[tile] ?? 0) + d;
                }
                seen.push({ at: now, by: by / (192 * 108), most: Math.max(...tiles) / (16 * 12) });
              }
              was = data;
              if (now < end) requestAnimationFrame(look);
              else done(seen);
            };
            requestAnimationFrame(look);
          }),
        ms,
      );
    const first = await changes(12_000);
    writeFileSync(join(OUT, `${show} first.png`), await hall.screenshot());
    // Asleep for 27 days: what is up has been up as long (a clock that is only set would leave its time as it was).
    await app.evaluate(({ powerMonitor }) => {
      powerMonitor.emit('suspend');
    });
    await setClockBy(app, 27 * DAY);
    await app.evaluate(({ powerMonitor }) => {
      powerMonitor.emit('resume');
    });
    await expect.poll(() => hall.evaluate(() => Date.now())).toBeGreaterThan(Date.now() + 26 * DAY);
    await changes(3000);
    const pictures = [await hall.screenshot()];
    const later = await changes(36_000);
    pictures.push(await hall.screenshot());
    pictures.forEach((picture, i) => {
      writeFileSync(join(OUT, `${show} after 27 days ${String(i + 1)}.png`), picture);
    });
    writeFileSync(join(OUT, `${show}.json`), JSON.stringify({ first, later }));
    const most = (frames: typeof later, of: 'by' | 'most') => frames.map((f) => f[of]).sort((a, b) => b - a);
    const [f, l] = [most(first, 'most'), most(later, 'most')];
    const said = `first: ${f
      .slice(0, 4)
      .map((n) => n.toFixed(1))
      .join(' ')}, after 27 days: ${l
      .slice(0, 6)
      .map((n) => n.toFixed(1))
      .join(' ')}`;
    if (show === 'volcano')
      for (const picture of pictures) {
        const { down, across } = await lavaJumps(picture);
        expect
          .soft(down, `the lava is torn: ${down.toFixed(2)} % jump down, ${across.toFixed(2)} % across`)
          .toBeLessThan(0.5 + 1.3 * across);
      }
    expect(first.length, 'too few frames').toBeGreaterThan(60);
    expect(later.length, 'too few frames').toBeGreaterThan(200);
    // A hop is a frame that stands out, not a frame a little livelier than the first minute's.
    expect(l[0], said).toBeLessThan(Math.max(12, 2.5 * (f[0] ?? 0)));
  });
