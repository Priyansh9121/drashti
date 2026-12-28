import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { SHOW_END_MS } from '../../../src/shared/messages-and-timers/audience-timer';
import { contrastRatio, WORDS_CONTRAST_AIM } from '../../../src/shared/words/contrast';
import { type LightGrid, luminance, ninths, redWatch, swings } from '../../../src/shared/stream/flash';
import {
  type AudienceTimerLook,
  CHILDREN_SHOWS,
  DEFAULT_TIMER_LOOK,
  DIGITS_NAMES,
  TIMER_DIGITS,
  TIMER_SHOWS,
  type TimerShow,
} from '../../../src/shared/messages-and-timers/timer-look';
import { allocators } from '../../soak/meters';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { timeMomentHall } from '../transitions/big-moment-recording';
import {
  holdStill,
  importAndGetIds,
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { streamWatched } from '../helpers/seeing/hall-looks';
import { logLines } from '../helpers/log-lines';
import { gridOf, PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { engineState, goLive, holdClock, makeSlides } from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * The animated timers (alpha.31), on real windows: chosen in the timer's look from a gallery that plays the one pointed
 * at; drawn on the hall; their end whole whatever the timer does at zero, also when it goes by itself then; covered by
 * Black-out, taken away by Clear all, giving way to a new slide; their words readable at the shows' brightest moments;
 * no flash by WCAG 2.3.1; their pictures made before they go up; and smooth over a playing video. Placeholder words and
 * generated pictures only. A31_OUT=<folder> keeps stills and figures; A31_SHOWS=<names> takes those shows alone;
 * A31_SLOW=<times> measures over the video on a processor slowed so much as well, A31_ROUNDS=<n> so many times over.
 */

const SHOWS = TIMER_SHOWS.filter((s) => (process.env['A31_SHOWS'] ?? s).split(',').includes(s));
/** Those drawn from pictures rendered beforehand (render/timer-shows/art.ts). */
const SHOWS_AT = join('src', 'renderer', 'src', 'render', 'timer-shows');
const CODE = readdirSync(SHOWS_AT, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && file !== 'art.ts')
  .map((file) => readFileSync(join(SHOWS_AT, file), 'utf8'))
  .join('\n');
const RENDERED = SHOWS.filter((show) => new RegExp(`\\bart\\(\\s*'${show}'`, 'u').test(CODE));
// Without this the tests of the rendered pictures would leave themselves out, and nobody would hear of it.
if (RENDERED.length === 0 && SHOWS.length === TIMER_SHOWS.length)
  throw new Error(`No show drawn from rendered pictures is found in ${SHOWS_AT}`);
const webps = (code: string) => code.match(/from '\.\.?\/[^']+\.webp'/gu)?.length ?? 0;
/** The files of Journey through universes' worlds: only a page that has a graphics chip asks for them. */
const WORLDS = [join(SHOWS_AT, 'universes/universes-gl.ts'), join(SHOWS_AT, '..', 'earth', 'earth.ts')]
  .map((file) => webps(readFileSync(file, 'utf8')))
  .reduce((sum, n) => sum + n, 0);
/** Every other file a show is drawn from. */
const FILES = webps(CODE) - webps(readFileSync(join(SHOWS_AT, 'universes/universes-gl.ts'), 'utf8'));
/** As many shows keep theirs on a page. */
const KEPT = 2;
/** How many files of a show's the page itself keeps: those only its graphics chip draws from are let go at once (art.ts). */
const keptOf = (show: string, asked: number): number => {
  const drawn = new RegExp(`\\bart\\(\\s*'${show}'[^;]*?chip,\\s*\\[([^\\]]*)\\]`, 'u').exec(CODE)?.[1];
  return drawn === undefined ? asked : drawn.split(',').filter((name) => name.trim() !== '').length;
};
/** Where a picture or the figures go: A31_OUT keeps them when the tests pass too. */
function keptAt(name: string): string {
  const out = process.env['A31_OUT'];
  if (!out) return test.info().outputPath(name);
  mkdirSync(out, { recursive: true });
  return join(out, name);
}

let app: ElectronApplication;
let userData = '';
let win: Page;
let hall: Page;
let timerId = '';

/** The hall's screen's pixels to each of the page's. */
let sharpness = 1;
/** The hall's page in this size, whatever this computer's display is. */
async function hallSize(width: number, height: number): Promise<void> {
  const cdp = await hall.context().newCDPSession(hall);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    // The screen's own: another is gone with the first screenshot, and a show is drawn as sharp as its screen.
    deviceScaleFactor: sharpness,
    mobile: false,
  });
}

/** Every screen's picture in this shape, and the hall's page a share of it. */
async function hallShape(width: number, height: number, share = 1): Promise<void> {
  await hallSize(width * share, height * share);
  await win.evaluate(
    async (size) => {
      const { screens } = (globalThis as PageGlobals).drashti;
      for (const { id } of (await screens.get()).groups.flatMap((g) => g.screens)) {
        const set = await screens.updateScreen(id, size);
        if (!set.ok) throw new Error(set.message);
      }
    },
    { canvasWidth: width, canvasHeight: height },
  );
  await expect(hall.locator(`[data-canvas="${String(width)}x${String(height)}"]`).first()).toBeAttached();
}
/** A hall, one with an older projector, and a screen that stands on end. */
const SHAPES = [
  [1920, 1080],
  [1440, 1080],
  [1080, 1920],
] as const;

/**
 * A hall no larger than a show on a slow page is drawn (render/timer-shows/paint.ts): on a loaded computer one showing
 * would shrink and another not, and their pictures be no more alike. Half of 1280, for a screen with two pixels to each
 * of the page's.
 */
const ALIKE = [640, 360] as const;

test.beforeEach(async () => {
  test.setTimeout(240_000);
  ({ app, userData } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' },
    undefined,
    {},
    PLAIN_COLOURS,
  ));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  // Movement allowed, whatever this computer asks for: with less of it neither the hall nor the gallery plays a show.
  for (const page of [win, hall]) await page.emulateMedia({ reducedMotion: 'no-preference' });
  sharpness = await hall.evaluate(() => window.devicePixelRatio);
  await hallSize(1920, 1080);
  timerId = await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder timer',
      kind: 'countdown',
      durationMs: 120_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error(made.message);
    return made.id;
  });
});
test.afterEach(async () => {
  await holdClock(app, null);
  await app.close();
});

const run = (command: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
  win.evaluate(async (command) => {
    const done = await (globalThis as PageGlobals).drashti.engine.dispatch(command);
    if (!done.ok) throw new Error(done.message);
  }, command);

/** The timer in this look, and this long. */
async function dress(look: Partial<AudienceTimerLook>, durationMs = 120_000): Promise<void> {
  await win.evaluate(
    async ({ timerId, look, durationMs }) => {
      const saved = await (globalThis as PageGlobals).drashti.timers.update(timerId, {
        name: 'Placeholder timer',
        kind: 'countdown',
        durationMs,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!saved.ok) throw new Error(saved.message);
    },
    { timerId, look: { ...DEFAULT_TIMER_LOOK, ...look }, durationMs },
  );
}

/** Counted from its start again, and up; when it started (the engine's clock). */
async function startAndShow(): Promise<number> {
  await run({ type: 'resetTimer', timerId });
  await run({ type: 'startTimer', timerId });
  await run({ type: 'showAudienceTimer', timerId });
  const started = (await engineState(win)).timers.find((t) => t.id === timerId)?.startedAt;
  if (started == null) throw new Error('not started');
  return started;
}

const stage = () => hall.locator('[data-layer="timer"] canvas[data-timer-show]');
/** The hall's clock held at this moment, and the show drawn for it: looked at with every frame. */
async function heldAt(moment: number): Promise<void> {
  await holdClock(app, moment);
  await hall.waitForFunction(
    (moment) =>
      document.querySelector<HTMLElement>('[data-layer="timer"] canvas[data-timer-show]')?.dataset[
        'moment'
      ] === moment,
    String(moment),
  );
}
/** The same, and on the screen. */
async function at(moment: number): Promise<void> {
  await heldAt(moment);
  await hall.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}
/** What the show itself has drawn, in a word. */
const drawn = (page: Page, where = '[data-layer="timer"] canvas[data-timer-show]') =>
  page.evaluate((where) => {
    const canvas = document.querySelector<HTMLCanvasElement>(where);
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return 'nothing';
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let word = 5381;
    let seen = 0;
    for (let i = 0; i < data.length; i += 4) {
      word =
        (Math.imul(word, 33) + (((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0))) | 0;
      if ((data[i + 3] ?? 0) > 0) seen++;
    }
    return seen === 0 ? 'nothing' : `${String(canvas.width)}x${String(canvas.height)} ${String(word)}`;
  }, where);
async function still(name: string): Promise<Buffer> {
  const png = await hall.screenshot({ type: 'png' });
  writeFileSync(keptAt(`${name}.png`), png);
  return png;
}

test('An animation is found in two presses, plays while it is pointed at, and is on the hall once saved', async () => {
  await openSection(win, 'timers');
  const row = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
  // No choice is ever an empty black picture, from the first frame on: its time in plain numbers, then the picture.
  await win.evaluate(() => {
    const page = globalThis as { emptyPictures?: string[] };
    const empty: string[] = (page.emptyPictures = []);
    const until = performance.now() + 4000;
    const look = () => {
      for (const choice of document.querySelectorAll<HTMLElement>('[data-testid^="timer-digits-"]')) {
        const first = choice.querySelector('svg text');
        const picture = choice.querySelector('[data-show-picture]')?.parentElement;
        if (!first) continue;
        const strong =
          Number(getComputedStyle(first.parentElement as Element).opacity) +
          (picture ? Number(getComputedStyle(picture).opacity) : 0);
        if (strong < 0.9) empty.push(`${choice.dataset['testid'] ?? ''} ${strong.toFixed(2)}`);
      }
      if (performance.now() < until) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await row.getByRole('button', { name: 'How it looks for the audience…' }).click();
  const look = win.getByTestId('timer-look');
  await expect(look.locator('[data-testid^="timer-digits-"] svg text')).toHaveCount(TIMER_SHOWS.length);
  const choices = look.getByRole('radiogroup', { name: 'Digits' });
  await expect(choices.getByRole('radio')).toHaveCount(TIMER_DIGITS.length);
  for (const digits of TIMER_DIGITS)
    await expect(look.getByTestId(`timer-digits-${digits}`)).toHaveAccessibleName(DIGITS_NAMES[digits]);
  const picture = (show: TimerShow) => `[data-show-picture="${show}"]`;
  for (const show of TIMER_SHOWS)
    await expect
      .poll(() => drawn(win, picture(show)), { message: show, timeout: 30_000 })
      .not.toBe('nothing');

  await expect(look.locator('[data-first-look]')).toHaveCount(0);
  expect(await win.evaluate(() => (globalThis as { emptyPictures?: string[] }).emptyPictures)).toEqual([]);

  // Nothing cut off or out of reach in the smallest windows, and every one large enough to press.
  const size = win.viewportSize();
  for (const [width, height] of [
    [1024, 768],
    [1280, 720],
  ] as const) {
    await win.setViewportSize({ width, height });
    const cut = await look.evaluate((dialog) => {
      const own = dialog.getBoundingClientRect();
      const out: string[] = [];
      for (const el of dialog.querySelectorAll<HTMLElement>('button, select, input, p, h3, h4')) {
        el.scrollIntoView({ block: 'nearest' });
        const box = el.getBoundingClientRect();
        const name = `${el.tagName} ${el.dataset['testid'] ?? el.textContent.slice(0, 30)}`;
        if (box.left < own.left - 1 || box.right > own.right + 1) out.push(`${name}: sideways`);
        if (box.top < own.top - 1 || box.bottom > own.bottom + 1) out.push(`${name}: up or down`);
        if (el.getAttribute('role') === 'radio' && Math.min(box.width, box.height) < 32)
          out.push(`${name}: small`);
        if (el.scrollWidth > el.clientWidth + 1 && el.tagName === 'BUTTON') out.push(`${name}: its words`);
      }
      return { out, across: dialog.scrollWidth - dialog.clientWidth };
    });
    expect(cut, `${String(width)} x ${String(height)}`).toEqual({ out: [], across: 0 });
    await look.screenshot({ path: keptAt(`dialog-${String(width)}.png`) });
  }
  if (size) await win.setViewportSize(size);
  await expectNoSeriousA11yIssues(win, 'the gallery of timers', '[data-testid="timer-look"]');

  // Pointed at it plays, and the others stand.
  const all = () => Promise.all(TIMER_SHOWS.map((show) => drawn(win, picture(show))));
  // The mouse off the gallery, where the last size of the window may have put a picture under it; then all of them rest.
  await look.getByRole('heading', { name: 'How the numbers move' }).hover();
  await expect(look.locator('[data-playing="true"]')).toHaveCount(0);
  let before: string[] = [];
  await expect
    .poll(async () => {
      const [last, now] = [before, await all()];
      before = now;
      return now.join() === last.join();
    })
    .toBe(true);
  await look.getByTestId('timer-digits-liquid').hover();
  await expect(look.locator('[data-playing="true"]')).toHaveCount(1);
  const liquid = TIMER_SHOWS.indexOf('liquid');
  await expect.poll(async () => (await all())[liquid]).not.toBe(before[liquid]);
  const playing = await all();
  expect(TIMER_SHOWS.filter((_, i) => i !== liquid && playing[i] !== before[i])).toEqual([]);

  // Chosen by a press, then along with the keyboard.
  await look.getByTestId('timer-digits-liquid').click();
  await expect(look.getByTestId('timer-digits-liquid')).toHaveAttribute('aria-checked', 'true');
  await look.getByTestId('timer-digits-liquid').press('ArrowRight');
  await expect(look.getByTestId('timer-digits-cubes')).toHaveAttribute('aria-checked', 'true');
  await expect(look.getByTestId('timer-digits-cubes')).toBeFocused();
  await expect(look.locator('[data-playing="true"]')).toHaveAttribute('data-testid', 'timer-digits-cubes');
  // Up and down go by what is seen: out of the children's part, whose rows begin anew, and back into it.
  const focused = () =>
    look.locator('[role="radio"]:focus').evaluate((e) => ({
      left: Math.round(e.getBoundingClientRect().left),
      children: e.closest('[role="group"]') !== null,
    }));
  await look.getByTestId('timer-digits-chicks').click();
  const first = await focused();
  expect(first.children).toBe(true);
  await look.getByTestId('timer-digits-chicks').press('ArrowUp');
  expect(await focused()).toEqual({ left: first.left, children: false });
  await look.locator('[role="radio"]:focus').press('ArrowDown');
  await expect(look.getByTestId('timer-digits-chicks')).toBeFocused();
  await expect(look.getByRole('group', { name: 'For children' }).getByRole('radio')).toHaveCount(
    CHILDREN_SHOWS.length,
  );
  await look.getByTestId('timer-digits-cubes').click();
  await look.getByTestId('timer-digits-cubes').press('ArrowLeft');
  await look.getByTestId('timer-digits-liquid').press('ArrowRight');
  // What an animation has no use for is away, and back with letters.
  await expect(look.getByLabel('Time left')).toHaveCount(0);
  await expect(look.getByRole('switch', { name: 'Flash near the end' })).toHaveCount(0);

  // Its end once in the large picture, and back to the timer as it is.
  const preview = look.getByTestId('timer-look-preview');
  await expect(preview.locator('canvas[data-timer-show="cubes"]')).toHaveCount(1);
  await look.getByTestId('timer-look-end').click();
  await expect(preview).toHaveAttribute('data-ending', 'true');
  await expect(preview).not.toHaveAttribute('data-ending', { timeout: 30_000 });

  await look.getByRole('button', { name: 'Save' }).click();
  await expect(look).toHaveCount(0);
  expect((await engineState(win)).timers.find((t) => t.id === timerId)?.look).toMatchObject({
    digits: 'cubes',
  });
  const started = await startAndShow();
  await expect(stage()).toHaveAttribute('data-timer-show', 'cubes');
  await at(started + 60_500);
  // The smaller size where the computer has no graphics chip, or was slow (render/timer-shows/pace.ts).
  expect(await drawn(hall)).toMatch(/^(?:1920x1080|1280x720) /u);
});

test('Its end plays whole whatever the timer does at zero; Black-out covers it, Clear all takes it, a new slide comes through', async () => {
  await hallSize(...ALIKE);
  const slides = await makeSlides(
    win,
    'Placeholder slides',
    [{ background: '#fdfaf3', words: 'Placeholder words of a slide', wordsColor: '#2a2320' }],
    { kind: 'cut', durationMs: 0 },
  );
  const up = () => engineState(win).then((s) => s.layers.timer ?? null);
  /** Counted down to zero in the hall's own time, then held `past` ms after it. */
  const toZero = async (look: Partial<AudienceTimerLook>): Promise<number> => {
    await holdClock(app, null);
    await run({ type: 'clearAll' });
    await expect(stage()).toHaveCount(0);
    await dress({ digits: 'ring', over: 'wallpaper', ...look }, 2500);
    const zero = (await startAndShow()) + 2500;
    await expect(stage()).toHaveCount(1);
    if (look.atZero === 'gone') await expect.poll(up, { timeout: 15_000 }).toBeNull();
    else await expect.poll(() => hall.evaluate(() => Date.now())).toBeGreaterThan(zero);
    return zero;
  };
  /** How strongly the timer, and the show in it, stand on the hall. */
  const strength = () =>
    stage().evaluate((canvas) => {
      let all = 1;
      for (let e: Element | null = canvas; e; e = e.parentElement) {
        all *= Number(getComputedStyle(e).opacity);
        if (e.matches('[data-layer="timer"]')) break;
      }
      return all;
    });
  for (const atZero of ['stay', 'wallpaper', 'gone', 'message'] as const) {
    const zero = await toZero({ atZero, zeroText: 'Placeholder message' });
    const seen = new Set<string>();
    for (const past of [40, 900, 2000, 2790]) {
      await at(zero + past);
      seen.add(await drawn(hall));
      expect(await strength(), `${atZero}, ${String(past)} ms past zero`).toBe(1);
    }
    expect(seen.size, `${atZero}: it moves`).toBe(4);
    if (atZero === 'stay') {
      // 0:00 stands only where the timer stays: the same end, its look changed there and then, is the finished scene
      // alone. (Two runs are never the same to the pixel: what always moves counts from when a timer went up.)
      await at(zero + 2000);
      const stays = await drawn(hall);
      await dress({ digits: 'ring', over: 'wallpaper', atZero: 'wallpaper' }, 2500);
      await expect.poll(() => drawn(hall)).not.toBe(stays);
      await dress({ digits: 'ring', over: 'wallpaper', atZero }, 2500);
      await expect.poll(() => drawn(hall)).toBe(stays);
    }
    // Then it goes in its last 400 ms, where the timer goes or the wallpaper comes.
    await at(zero + 2860);
    if (atZero === 'wallpaper' || atZero === 'gone') {
      expect(await strength()).toBeGreaterThan(0.02);
      expect(await strength()).toBeLessThan(0.98);
    } else expect(await strength()).toBe(1);
    await at(zero + 1500);
    await still(`end-${atZero}`);
    if (atZero === 'message')
      await expect(hall.getByTestId('audience-timer-message')).toHaveText('Placeholder message');
    // Over: the numbers stand, or their message; the wallpaper alone; or nothing.
    await holdClock(app, zero + SHOW_END_MS + 700);
    if (atZero === 'stay' || atZero === 'message') await expect(stage()).toHaveCount(1);
    else await expect(stage()).toHaveCount(0);
    await expect(hall.locator('[data-wallpaper-backdrop]')).toHaveCount(atZero === 'gone' ? 0 : 1);
  }
  // The engine took it off at zero: a page that opens only then draws the same frame of its end as one up all along.
  let zero = await toZero({ atZero: 'gone' });
  await at(zero + 900);
  const early = await drawn(hall);
  await hall.reload();
  await outputReady(hall);
  await expect
    .poll(
      async () => {
        // A page that has just opened has its own time until it is held again.
        await holdClock(app, zero + 900);
        return drawn(hall);
      },
      { timeout: 30_000 },
    )
    .toBe(early);

  // Reset for the next time while its end plays: the hall still has the end, the same.
  zero = await toZero({ atZero: 'gone' });
  await at(zero + 2000);
  const late = await drawn(hall);
  await at(zero + 900);
  await run({ type: 'resetTimer', timerId });
  await expect
    .poll(async () => (await engineState(win)).timers.find((t) => t.id === timerId)?.startedAt)
    .toBeNull();
  await at(zero + 2000);
  expect(await drawn(hall)).toBe(late);

  // Black-out: black at once, and nothing is drawn under it.
  zero = await toZero({ atZero: 'gone' });
  await at(zero + 900);
  await run({ type: 'setBlackout', on: true });
  await expect(hall.locator('[data-layer="blackout"]')).toHaveCount(1);
  await holdClock(app, zero + 1800);
  await expect
    .poll(async () => {
      const { light } = await gridOf(hall);
      return Math.max(...light);
    })
    .toBe(0);
  await expect(stage()).toHaveAttribute('data-moment', String(zero + 900));
  await run({ type: 'setBlackout', on: false });
  await expect(stage()).toHaveAttribute('data-moment', String(zero + 1800));

  // Clear all: gone at once.
  await run({ type: 'clearAll' });
  await expect(stage()).toHaveCount(0);

  // A new slide put up in those seconds: the end goes in its usual 400 ms, and the slide is there.
  await holdClock(app, null);
  await dress({ digits: 'ring', over: 'wallpaper', atZero: 'gone' }, 2500);
  await startAndShow();
  await expect.poll(up, { timeout: 15_000 }).toBeNull();
  await goLive(win, slides, 0);
  const slideAt = (await engineState(win)).layers.slide?.shownAt ?? 0;
  await at(slideAt + 60);
  expect(await strength()).toBeGreaterThan(0.02);
  expect(await strength()).toBeLessThan(0.98);
  await holdClock(app, slideAt + 450);
  await expect(hall.locator('[data-layer="timer"]')).toHaveCount(0);
  await still('slide-after-end');
});

for (const [behind, over] of [
  ['the wallpaper', 'wallpaper'],
  ['a white slide', 'content'],
] as const)
  test(`Its words are read at 7 to 1 over every show, at its brightest moments, with ${behind} behind it`, async () => {
    test.setTimeout(900_000);
    if (over === 'content') {
      const white = { background: '#ffffff', words: 'Placeholder', wordsColor: '#ffffff' };
      await goLive(
        win,
        await makeSlides(win, 'Placeholder slides', [white], { kind: 'cut', durationMs: 0 }),
        0,
      );
    }
    const table: string[] = [];
    const poor: string[] = [];
    for (const show of SHOWS) {
      for (const said of ['stay', 'message', 'two-lines', 'three-lines'] as const) {
        const atZero = said === 'stay' ? 'stay' : 'message';
        await holdClock(app, null);
        await dress({
          digits: show,
          over,
          label: 'Placeholder begins in',
          atZero,
          zeroText: {
            stay: 'Placeholder message',
            message: 'Placeholder message',
            'two-lines': 'Placeholder words in two whole lines',
            'three-lines': 'Placeholder words that are long enough for three whole lines',
          }[said],
        });
        const zero = (await startAndShow()) + 120_000;
        // The words away, their calm there: what is behind each letter.
        const style = await hall.addStyleTag({
          content:
            '[data-testid="audience-timer-label"], [data-testid="audience-timer-message"] { color: transparent !important; text-shadow: none !important; }',
        });
        const lines = { stay: 1, message: 1, 'two-lines': 2, 'three-lines': 3 }[said];
        for (const past of atZero === 'stay'
          ? [-74_000, -7600, -1600, 200, 700, 1200, 1700, 2400, 3200]
          : [500, 1200, 2400, 3200]) {
          await at(zero + past);
          const words = hall.getByTestId(
            atZero === 'stay' ? 'audience-timer-label' : 'audience-timer-message',
          );
          const box = await words.locator('[data-calm] + span').evaluate((e) => {
            const r = e.getBoundingClientRect();
            const [x, y] = [Math.ceil(r.x), Math.ceil(r.y)];
            return {
              clip: { x, y, width: Math.ceil(r.right) - x, height: Math.ceil(r.bottom) - y },
              lines: e.getClientRects().length,
            };
          });
          expect(box.lines, said).toBe(lines);
          // One pixel for each of the page's, as its boxes are measured.
          const png = decodePng(await hall.screenshot({ scale: 'css', clip: box.clip }));
          expect([png.width, png.height]).toEqual([box.clip.width, box.clip.height]);
          let brightest = [0, 0, 0];
          let most = -1;
          for (let o = 0; o < png.rgba.length; o += 4) {
            const [r = 0, g = 0, b = 0] = png.rgba.subarray(o, o + 3);
            const light = luminance(r, g, b);
            if (light > most) [most, brightest] = [light, [r, g, b]];
          }
          const brightestOf = `#${brightest.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
          const { labelColor, color } = DEFAULT_TIMER_LOOK;
          const ratio = contrastRatio(atZero === 'stay' ? labelColor : color, brightestOf);
          const line = `${show}, ${said === 'stay' ? 'label' : said}, ${String(past)} ms past zero: ${ratio.toFixed(1)} to 1 over ${brightestOf}`;
          table.push(line);
          // A message comes in over its first moments, as strong as its calm: it is read once it is there.
          if (ratio < WORDS_CONTRAST_AIM) poor.push(line);
        }
        await style.evaluate((e) => {
          (e as HTMLElement).remove();
        });
        if (process.env['A31_OUT'] === undefined) continue;
        await at(zero + 1200);
        await still(`words-${over}-${show}-${said}`);
      }
    }
    writeFileSync(keptAt(`contrast-${over}.txt`), `${table.join('\n')}\n`);
    expect(poor).toEqual([]);
  });

for (const [width, height] of SHAPES)
  test(`A message of any length stands between the label and what is seen at zero, on a hall of ${String(width)} x ${String(height)}`, async () => {
    const wrong: string[] = [];
    await hallShape(width, height);
    for (const [name, zeroText] of Object.entries({
      short: 'Placeholder message',
      long: 'Placeholder words that are long enough for three whole lines',
      longest: `${'Placeholder words that go on and on '.repeat(4).slice(0, 119)}.`,
      capitals: 'PLACEHOLDER WORDS IN CAPITALS THAT ARE AS WIDE AS THEY COME',
    }))
      for (const label of [
        '',
        'Placeholder begins in',
        'Placeholder words of a label that is as long '.repeat(2).slice(0, 80),
      ]) {
        await holdClock(app, null);
        await dress({ digits: 'mandir', over: 'wallpaper', label, atZero: 'message', zeroText });
        await at((await startAndShow()) + 126_000);
        const { top, foot, under } = await hall.evaluate(() => {
          const box = (id: string) =>
            document.querySelector(`[data-testid="${id}"] [data-calm] + span`)?.getBoundingClientRect();
          const words = box('audience-timer-message');
          return {
            top: (words?.top ?? NaN) / innerHeight,
            foot: (words?.bottom ?? NaN) / innerHeight,
            under: (box('audience-timer-label')?.bottom ?? 0) / innerHeight,
          };
        });
        // A letter's own box is taller than its line, above and below.
        if (!(foot <= 0.65 && top >= under - 0.02))
          wrong.push(
            `${String(width)}, ${name}, a label of ${String(label.length)}: ${[under, top, foot].map((n) => n.toFixed(3)).join(' ')}`,
          );
        await still(`room-${String(width)}-${name}-${String(label.length)}`);
      }
    expect(wrong).toEqual([]);
  });

test('A label of any length ends above the digits of every show, whatever the hall’s shape', async () => {
  test.setTimeout(1_800_000);
  const table: string[] = [];
  const wrong: string[] = [];
  await hall.reload();
  await outputReady(hall);
  await watchFiles(hall);
  for (const [width, height] of SHAPES) {
    const shape = `${String(width)} x ${String(height)}`;
    // As many pixels on every computer: at one to each of the page's, the height of a letter is read to 3 px of 1920.
    await hallShape(width, height, 2 / (3 * sharpness));
    // How far down a label goes, in a font with wide letters too. It is the same over every show.
    await holdClock(app, null);
    await dress({ digits: 'sand', over: 'wallpaper', label: 'Placeholder' });
    await at((await startAndShow()) + 45_600);
    let lowest = 0;
    for (const font of ['Noto Sans', 'Libre Baskerville'] as const)
      for (const said of ['Placeholder words go on ', 'PLACEHOLDER WORDS GO ON ', 'Placeholderwords'])
        for (const letters of [10, 40, 80]) {
          const label = said.repeat(8).slice(0, letters).trim();
          await dress({ digits: 'sand', over: 'wallpaper', label, font });
          const box = hall.getByTestId('audience-timer-label');
          await expect(box).toHaveText(label);
          await hall.evaluate(async (font) => {
            await document.fonts.load(`600 48px "${font}"`);
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          }, font);
          const { foot, size, lines } = await box.evaluate((e) => ({
            foot: e.getBoundingClientRect().bottom / innerHeight,
            size: parseFloat(getComputedStyle(e).fontSize),
            lines: e.querySelector('[data-calm] + span')?.getClientRects().length ?? 0,
          }));
          lowest = Math.max(lowest, foot);
          const line = `${shape}, a label of ${String(label.length)} in ${font}${label === label.toUpperCase() ? ', capitals' : ''}: ${String(size)} px, lines ${String(lines)}, down to ${foot.toFixed(3)}`;
          table.push(line);
          if (foot > 0.245 || size < height * 0.025) wrong.push(line);
        }
    // How high the digits go. Two pictures of one moment that differ in the digits' font alone: what differs is them.
    // (Their colour is in a show's frames too.)
    for (const show of SHOWS) {
      let highest = { top: 1, left: 9900 };
      await holdClock(app, null);
      const look = { digits: show, over: 'wallpaper', label: 'Placeholder' } as const;
      await dress(look);
      const zero = (await startAndShow()) + 120_000;
      // Its rendered pictures are here before two drawings are compared: where they come between, they are the difference.
      if (RENDERED.includes(show))
        await expect
          .poll(async () => (await drawing(hall, ON_HALL)).pictures, { message: show })
          .toBeGreaterThan(0);
      for (const left of [74_400, 10_400, 9900, 9650, 9300, 4900, 4650, 4300, 900]) {
        let drawn = 0;
        /** Drawn at this moment in the one font, then the other, in turn: whether it is the drawing before the last again. */
        const next = async () => {
          await dress({ ...look, font: drawn++ % 2 === 0 ? 'Noto Sans' : 'Libre Baskerville' });
          // The look comes with the next frame drawn: another moment first, then this one.
          await at(zero - left - 1);
          await at(zero - left);
          return hall.evaluate((where) => {
            const page = globalThis as { drawings?: ImageData[] };
            const canvas = document.querySelector<HTMLCanvasElement>(where);
            const now = canvas?.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height);
            if (!now) return false;
            const [last, first] = page.drawings ?? [];
            page.drawings = last ? [now, last] : [now];
            return first?.data.length === now.data.length && first.data.every((v, i) => v === now.data[i]);
          }, ON_HALL);
        };
        await next();
        await next();
        // One of its pictures may come between two drawings, on a slow computer: the third is the first again once none did.
        if (RENDERED.includes(show))
          await expect
            .poll(next, { message: `${show}, ${String(left)} ms left`, timeout: 60_000 })
            .toBe(true);
        const top = await hall.evaluate(() => {
          const [now, before] = (globalThis as { drawings?: ImageData[] }).drawings ?? [];
          if (!now || before?.width !== now.width || before.height !== now.height) return NaN;
          // As much of a letter as no grain, spark or ring is: this wide and this high, all of it another.
          const [wide, high] = [now.width * 0.012, now.height * 0.015];
          const down = new Uint16Array(now.width);
          // A glow that hardly covers counts for as little as is seen of it.
          const seen = ({ data }: ImageData, i: number, c: number) =>
            ((data[i + c] ?? 0) * (data[i + 3] ?? 0)) / 255;
          for (let y = 0; y < now.height; y++) {
            let run = 0;
            for (let x = 0; x < now.width; x++) {
              const i = (y * now.width + x) * 4;
              const apart = [0, 1, 2].some((c) => Math.abs(seen(now, i, c) - seen(before, i, c)) > 70);
              down[x] = apart ? (down[x] ?? 0) + 1 : 0;
              run = (down[x] ?? 0) >= high ? run + 1 : 0;
              if (run >= wide) return (y + 1 - high) / now.height;
            }
          }
          return 1;
        });
        if (top < highest.top) highest = { top, left };
        if (!(top >= lowest))
          wrong.push(
            `${shape}, ${show}, ${String(left)} ms left: its digits begin at ${top.toFixed(3)}, a label ends at ${lowest.toFixed(3)}`,
          );
      }
      table.push(
        `${shape}, ${show}: ${highest.top === 1 ? 'its digits have letters of their own' : `its digits begin at ${highest.top.toFixed(3)} at the highest, ${String(highest.left)} ms left`}`,
      );
      writeFileSync(keptAt('labels.txt'), `${table.join('\n')}\n${wrong.join('\n')}\n`);
      for (const font of highest.top < lowest
        ? (['Noto Sans', 'Libre Baskerville'] as const)
        : (['Noto Sans'] as const)) {
        await dress({ ...look, font, label: 'Placeholder words go on '.repeat(4).slice(0, 80) });
        await at(zero - highest.left - 1);
        await at(zero - highest.left);
        await still(
          `label-${shape.replaceAll(' ', '')}-${show}-${String(highest.left)}-${font.slice(0, 5).trim()}`,
        );
      }
    }
  }
  expect(wrong).toEqual([]);
});

test('Where the time stands in dark glass, so does its label: a pill close round it, never cut, clear of the time', async () => {
  test.skip(!SHOWS.includes('universes'), 'the one show whose time stands in glass');
  const wrong: string[] = [];
  for (const [width, height] of SHAPES) {
    await hallShape(width, height, 1 / 3);
    for (const [name, label, rows] of [
      ['short', 'The sabha starts in', 1],
      ['gujarati', 'સભા શરૂ થવામાં બાકી સમય', 1],
      ['long', 'Placeholder words of a label that is as long '.repeat(2).slice(0, 80).trim(), 2],
      ['long-gujarati', 'નમૂનાના શબ્દો અહીં લાંબા છે '.repeat(3).slice(0, 80).trim(), 2],
      ['address', 'placeholder.example.org/a-long-address-with-no-space-in-it', 1],
    ] as const) {
      await holdClock(app, null);
      await dress({ digits: 'universes', over: 'wallpaper', label });
      await at((await startAndShow()) + 45_600);
      const box = hall.getByTestId('audience-timer-label');
      await expect(box).toHaveText(label);
      const { pill, words, letter, lines, page } = await box.evaluate(async (e) => {
        await document.fonts.ready;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const rect = (of: Element | null | undefined) => {
          const { left, right, top, bottom } = of?.getBoundingClientRect() ?? new DOMRect(NaN);
          return { left, right, top, bottom };
        };
        const its = e.querySelector('[data-calm] + span');
        return {
          pill: rect(its?.previousElementSibling),
          words: rect(its),
          // In the page's own pixels, as the boxes are: the hall's picture is drawn smaller here.
          letter:
            (parseFloat(getComputedStyle(e).fontSize) * e.getBoundingClientRect().width) /
            (e as HTMLElement).offsetWidth,
          lines: new Set([...(its?.getClientRects() ?? [])].map(({ top }) => Math.round(top))).size,
          page: { width: innerWidth, height: innerHeight },
        };
      });
      const beside = [words.left - pill.left, pill.right - words.right].map((n) => n / letter);
      const is = {
        // As much on either side, and no more than a letter: it is round these words and no others.
        close: beside.every((n) => n > 0.7 && n < 1.1),
        whole: pill.left >= 0 && pill.right <= page.width && pill.top >= 0,
        clear: pill.bottom / page.height < 0.26,
        round: pill.top < words.top + letter * 0.1 && pill.bottom > words.bottom - letter * 0.1,
        rows: rows === 1 || lines >= 2,
        read: letter >= page.height * 0.025,
      };
      if (!Object.values(is).every(Boolean))
        wrong.push(`${String(width)} x ${String(height)}, ${name}: ${JSON.stringify({ is, beside, lines })}`);
      await still(`pill-${String(width)}-${name}`);
    }
  }
  expect(wrong).toEqual([]);
});

test('No show flashes: its last second and its end on the hall, by WCAG 2.3.1 over any ninth of the screen', async () => {
  test.setTimeout(1_800_000);
  await hallSize(960, 540);
  const table: string[] = [];
  const failures: string[] = [];
  const FPS = 30;
  for (const show of SHOWS) {
    await holdClock(app, null);
    await dress({ digits: show, over: 'wallpaper', label: 'Placeholder begins in' });
    const zero = (await startAndShow()) + 120_000;
    const frames: LightGrid[] = [];
    const watch = redWatch();
    for (let i = -FPS; i <= ((SHOW_END_MS + 200) * FPS) / 1000; i++) {
      await heldAt(zero + Math.round((i * 1000) / FPS));
      frames.push(await gridOf(hall, undefined, watch));
    }
    const whole = swings(
      frames.map(({ light }) => light.reduce((sum, v) => sum + v, 0) / light.length),
      FPS,
    ).worst;
    const { light, red } = ninths(frames, FPS);
    table.push(
      `${show}: swings a second: frame ${String(whole)}, worst ninth ${String(light.worst)}, red ${String(red.worst)}`,
    );
    // A flash is there and back: two swings. At most three a second, over the frame or any ninth of it, red the same.
    if (whole > 3 || light.worst > 6 || red.worst > 6) failures.push(table.at(-1) ?? show);
    writeFileSync(keptAt('flashes.txt'), `${table.join('\n')}\n`);
  }
  expect(failures).toEqual([]);
});

/** Counts every canvas the hall's page makes from now on. */
async function countCanvases(): Promise<() => Promise<number>> {
  await hall.evaluate(() => {
    const g = globalThis as { a31Made?: number };
    g.a31Made = 0;
    /* eslint-disable @typescript-eslint/no-deprecated -- it counts the page's own calls: any other way to make an element would miss them */
    const make = document.createElement.bind(document) as (
      name: string,
      how?: ElementCreationOptions,
    ) => HTMLElement;
    document.createElement = ((name: string, how?: ElementCreationOptions) => {
      if (name.toLowerCase() === 'canvas') g.a31Made = (g.a31Made ?? 0) + 1;
      return make(name, how);
    }) as typeof document.createElement;
    /* eslint-enable @typescript-eslint/no-deprecated */
  });
  return () => hall.evaluate(() => (globalThis as { a31Made?: number }).a31Made ?? 0);
}

test('Its pictures are made before it goes up, never while a video plays, and nothing is drawn where nobody sees it', async () => {
  await hallSize(...ALIKE);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-shows-'));
  const video = await makeTestVideo(hall, join(dir, 'Placeholder background.mp4'), {
    seconds: 12,
    width: 640,
    height: 360,
    fps: 30,
    h264: true,
  });
  const [mediaId = ''] = await importAndGetIds(win, [video]);
  const made = await countCanvases();
  await run({
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  const plays = () =>
    hall.evaluate(() =>
      [...document.querySelectorAll('video')].some(
        (v) => !v.paused && v.readyState >= 2 && v.currentTime > 0,
      ),
    );
  await expect.poll(plays, { timeout: 30_000 }).toBe(true);
  const atFirst = await made();
  await dress({ digits: 'sand', over: 'wallpaper', label: 'Placeholder begins in' });
  await holdStill(
    async () => (await made()) === atFirst,
    // Longer than the three seconds a show stands still before any is made (render/timer-shows/ahead.ts).
    5000,
    'a video plays in the hall: no picture is made',
  );

  // The hall at rest: they are made, and then no more.
  await run({ type: 'clearAll' });
  await expect.poll(made, { timeout: 30_000 }).toBeGreaterThan(atFirst + 5);
  let last = -1;
  await expect
    .poll(
      async () => {
        const [before, now] = [last, await made()];
        last = now;
        return before === now;
      },
      {
        // Longer than the three seconds that all of them wait again as another warm-up comes (when-still.ts): at three
        // to the second, a pause was taken for the end.
        intervals: [5000],
        timeout: 60_000,
      },
    )
    .toBe(true);
  const ready = await made();
  await startAndShow();
  await expect(stage()).toHaveCount(1);
  await expect.poll(() => drawn(hall)).not.toBe('nothing');
  // Its own canvas is React's; its pictures are there already.
  expect((await made()) - ready, 'pictures made as it went up').toBeLessThanOrEqual(2);

  // Behind other windows nothing is drawn; back in front, the time as it is now.
  const shown = async () => drawn(hall);
  const word = await shown();
  await expect.poll(shown).not.toBe(word);
  const wasVisible = await hall.evaluate(() => {
    const root = document.documentElement;
    const was = root.dataset['windowVisible'] ?? null;
    root.dataset['windowVisible'] = 'no';
    return was;
  });
  const hiddenWord = await shown();
  await holdStill(
    async () => (await shown()) === hiddenWord,
    1500,
    'the window is behind others: no frame is drawn',
  );
  await hall.evaluate((was) => {
    const root = document.documentElement;
    if (was === null) delete root.dataset['windowVisible'];
    else root.dataset['windowVisible'] = was;
  }, wasVisible);
  await expect.poll(shown).not.toBe(hiddenWord);
  // Movement allowed, it is drawn anew far more often than its time changes.
  const free = new Set<string>();
  await expect
    .poll(async () => free.add(await shown()).size, { intervals: [50], timeout: 2000 })
    .toBeGreaterThan(4);
  // Reduced motion: each time once, standing.
  await hall.emulateMedia({ reducedMotion: 'reduce' });
  const words = new Set<string>();
  await holdStill(
    async () => {
      words.add(await shown());
      return words.size <= 4;
    },
    2000,
    'with reduced motion it changes with the time alone',
  );
});

test('A page opened on slow Wi-Fi with an animated timer up has the time in plain letters until its code comes', async () => {
  await dress({ digits: 'lotus', over: 'wallpaper', label: 'Placeholder begins in' });
  await startAndShow();
  await expect(stage()).toHaveCount(1);
  await hall.addInitScript(() => {
    const page = globalThis as { plainAfter?: number };
    let up: number | null = null;
    new MutationObserver(() => {
      const plain = document.querySelector('[data-layer="timer"] div[data-timer-show]');
      if (up === null && document.querySelector('[data-testid="audience-timer-label"]'))
        up = performance.now();
      if (plain && up !== null) page.plainAfter ??= performance.now() - up;
    }).observe(document, { childList: true, subtree: true });
  });
  let come: () => void = () => undefined;
  const coming = new Promise<void>((done) => (come = done));
  let held = 0;
  await hall.route(/TimerShowStage/u, async (route) => {
    held++;
    await coming;
    await route.continue();
  });
  await hall.reload();
  await outputReady(hall);
  const plain = hall.locator('[data-layer="timer"] div[data-timer-show]');
  try {
    await expect(hall.getByTestId('audience-timer-label')).toBeVisible();
    expect(held).toBeGreaterThan(0);
    await expect(plain).toHaveText(/^1:\d\d$/u);
    await still('plain-meanwhile');
    // It goes on, and only one that is late has it: it never shows for a moment in the hall's own windows.
    const first = await plain.textContent();
    await expect(plain).not.toHaveText(first ?? '');
    expect(await hall.evaluate(() => (globalThis as { plainAfter?: number }).plainAfter)).toBeGreaterThan(
      280,
    );
  } finally {
    come();
  }
  await expect(stage()).toHaveCount(1);
  await expect(plain).toHaveCount(0);
});

test('An animated timer goes up with its animation, never a frame without it, also the first time', async () => {
  const made = await countCanvases();
  await dress({ digits: 'lotus', over: 'wallpaper', label: 'Placeholder begins in' });
  // Its code is there, and its first pictures are made from it (render/timer-shows/ShowsAhead.tsx); then no more.
  await expect.poll(made, { timeout: 30_000 }).toBeGreaterThan(5);
  let last = -1;
  await expect
    .poll(
      async () => {
        const [before, now] = [last, await made()];
        last = now;
        return before === now;
      },
      { intervals: [3000], timeout: 60_000 },
    )
    .toBe(true);
  await hall.evaluate(() => {
    const page = globalThis as { a31Frames?: { at: number; has: string }[] };
    const frames: { at: number; has: string }[] = [];
    page.a31Frames = frames;
    const look = () => {
      const layer = document.querySelector('[data-layer="timer"]');
      if (layer?.querySelector('[data-testid="audience-timer-label"]'))
        frames.push({
          at: performance.now(),
          has: layer.querySelector('canvas[data-timer-show]')
            ? 'animation'
            : layer.querySelector('div[data-timer-show]')
              ? 'plain'
              : 'nothing',
        });
      if (frames.length < 40) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await startAndShow();
  await expect
    .poll(() => hall.evaluate(() => (globalThis as { a31Frames?: unknown[] }).a31Frames?.length))
    .toBe(40);
  const frames = await hall.evaluate(
    () => (globalThis as { a31Frames?: { at: number; has: string }[] }).a31Frames ?? [],
  );
  const first = frames.findIndex((f) => f.has === 'animation');
  console.log(
    `A31 FIRST-TIMER ${String(first)} frames without it, ${String(Math.round((frames[first]?.at ?? Infinity) - (frames[0]?.at ?? 0)))} ms`,
  );
  expect(frames.map((f) => f.has).filter((has) => has !== 'animation')).toEqual([]);
});

test('On a slow page a show is drawn smaller, over the very same place, and never grows again', async () => {
  await dress({ digits: 'sand', label: 'Placeholder begins in' });
  await startAndShow();
  await expect(stage()).toHaveCount(1);
  await expect.poll(() => drawn(hall)).not.toBe('nothing');
  const place = () =>
    stage().evaluate((canvas) => {
      const { x, y, width, height } = canvas.getBoundingClientRect();
      return { x, y, width, height };
    });
  const across = () => stage().evaluate((canvas) => (canvas as HTMLCanvasElement).width);
  const before = await place();
  expect(before).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  // Something else holds every frame of the page up, for good: about fifteen a second.
  await hall.evaluate(() => {
    const g = globalThis as { a31Slow?: boolean };
    g.a31Slow = true;
    const hold = () => {
      const from = performance.now();
      while (performance.now() - from < 65);
      if (g.a31Slow === true) requestAnimationFrame(hold);
    };
    requestAnimationFrame(hold);
  });
  await expect.poll(across, { timeout: 30_000 }).toBe(1280);
  expect(await place()).toEqual(before);
  expect(await drawn(hall)).not.toBe('nothing');
  await hall.evaluate(() => {
    (globalThis as { a31Slow?: boolean }).a31Slow = false;
  });
  await holdStill(async () => (await across()) === 1280, 2500, 'the page is quick again: it stays small');
});

/** What a page has done with rendered pictures, and how its files come from now on. */
interface Files {
  come: 'at once' | 'late' | 'never';
  asked: number;
  /** Decoded and not let go. */
  alive: number;
}
/** One canvas of a show: how often it was drawn, and how many pictures were in it the last time (the time alone has none). */
interface Drawing {
  times: number;
  pictures: number;
}
type WatchedCanvas = HTMLCanvasElement & { a31Drawing?: Drawing };
/** Watches the files and the drawings of a page, before it has any; its pixels need not be read. */
async function watchFiles(page: Page): Promise<void> {
  await page.evaluate(() => {
    const files: Files = { come: 'at once', asked: 0, alive: 0 };
    (globalThis as { a31Files?: Files }).a31Files = files;
    const rendered = 'webp';
    /* eslint-disable @typescript-eslint/unbound-method -- each is called on what it was called on */
    const comes = async () => {
      files.asked++;
      // eslint-disable-next-line no-restricted-syntax -- in the page: the picture itself is held back until it may come
      while (files.come === 'late') await new Promise((later) => setTimeout(later, 20));
      if (files.come === 'never') throw new Error('Placeholder: it does not come');
    };
    // A file is fetched and decoded beside the page; one so small that it is in the script itself is an <img> (art.ts).
    const get = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (...what) => {
      if (typeof what[0] === 'string' && what[0].includes(rendered)) await comes();
      return get(...what);
    };
    const { decode } = HTMLImageElement.prototype;
    HTMLImageElement.prototype.decode = async function (this: HTMLImageElement) {
      if (this.src.includes(rendered)) await comes();
      await decode.call(this);
    };
    const make = globalThis.createImageBitmap.bind(globalThis);
    globalThis.createImageBitmap = async (from: ImageBitmapSource) => {
      const made = await make(from);
      const file = from instanceof HTMLImageElement ? from.src : from instanceof Blob ? from.type : '';
      if (file.includes(rendered)) {
        files.alive++;
        const close = made.close.bind(made);
        made.close = () => {
          files.alive--;
          close();
        };
      }
      return made;
    };
    const { clearRect, drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.clearRect = function (...at) {
      const canvas = this.canvas as WatchedCanvas;
      if (canvas.isConnected) canvas.a31Drawing = { times: (canvas.a31Drawing?.times ?? 0) + 1, pictures: 0 };
      clearRect.apply(this, at);
    };
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...all: unknown[]
    ) {
      const { a31Drawing } = this.canvas as WatchedCanvas;
      if (a31Drawing) a31Drawing.pictures++;
      (drawImage as (...all: unknown[]) => void).apply(this, all);
    };
    /* eslint-enable @typescript-eslint/unbound-method */
  });
}
const files = (page: Page) =>
  page.evaluate(() => {
    const { asked, alive } = (globalThis as unknown as { a31Files: Files }).a31Files;
    return { asked, alive };
  });
const filesCome = (page: Page, come: Files['come']) =>
  page.evaluate((come) => {
    (globalThis as unknown as { a31Files: Files }).a31Files.come = come;
  }, come);
const drawing = (page: Page, where: string): Promise<Drawing> =>
  page.evaluate(
    (where) => document.querySelector<WatchedCanvas>(where)?.a31Drawing ?? { times: 0, pictures: 0 },
    where,
  );
const ON_HALL = '[data-layer="timer"] canvas[data-timer-show]';

test('A show whose rendered pictures come late has its time until then, on the same canvas; only the last two used keep theirs', async () => {
  test.skip(RENDERED.length === 0, 'no show is drawn from rendered pictures');
  await hall.reload();
  await outputReady(hall);
  await watchFiles(hall);
  const eachAsked: number[] = [];
  for (const show of RENDERED) {
    await run({ type: 'hideAudienceTimer' });
    await expect(stage()).toHaveCount(0);
    await filesCome(hall, 'late');
    const { asked } = await files(hall);
    await dress({ digits: show, over: 'wallpaper' });
    await startAndShow();
    await expect(stage()).toHaveAttribute('data-timer-show', show);
    // The hall does not wait: the time stands there, second after second, and the page goes on.
    await expect
      .poll(async () => (await drawing(hall, ON_HALL)).times, { message: show })
      .toBeGreaterThan(20);
    expect((await drawing(hall, ON_HALL)).pictures, show).toBe(0);
    expect(Math.max(...(await gridOf(hall)).light), `${show}: its time stands there`).toBeGreaterThan(0.05);
    eachAsked.push((await files(hall)).asked - asked);
    expect(eachAsked.at(-1), `${show}: its files, each once`).toBeGreaterThan(0);
    await stage().evaluate((canvas) => {
      canvas.dataset['first'] = 'true';
    });
    await filesCome(hall, 'at once');
    await expect
      .poll(async () => (await drawing(hall, ON_HALL)).pictures, { message: show })
      .toBeGreaterThan(0);
    await expect(stage()).toHaveAttribute('data-first', 'true');
    await still(`rendered-${show}`);
  }
  // Every file was asked for once, and what is not used any more is let go: at once past the last two, and those a
  // minute after they were drawn, but for the one that is up.
  const all = (list: readonly number[]) => list.reduce((sum, n) => sum + n, 0);
  const { asked, alive } = await files(hall);
  // Journey through universes asks for its worlds' files too, once its stills are here and where there is a chip.
  const first = all(eachAsked);
  expect(SHOWS.includes('universes') ? [first, first + WORLDS] : [first]).toContain(asked);
  const eachKept = eachAsked.map((asked, i) => keptOf(RENDERED[i] ?? '', asked));
  expect(alive).toBeLessThanOrEqual(all(eachKept.slice(-KEPT)));
  expect(alive).toBeGreaterThanOrEqual(eachKept.at(-1) ?? 0);
});

test('Rendered pictures that do not come leave the time, asked for now and then; once they come, a paused timer has them too', async () => {
  test.skip(RENDERED.length === 0, 'no show is drawn from rendered pictures');
  const [show = 'sand'] = RENDERED;
  await hall.reload();
  await outputReady(hall);
  await watchFiles(hall);
  await filesCome(hall, 'never');
  await dress({ digits: show, over: 'wallpaper' });
  await startAndShow();
  await expect.poll(async () => (await drawing(hall, ON_HALL)).times).toBeGreaterThan(5);
  const { asked } = await files(hall);
  await holdStill(
    async () => (await files(hall)).asked === asked,
    3000,
    'drawn in every frame, its files are not asked for in every frame',
  );
  await run({ type: 'pauseTimer', timerId });
  await hall.emulateMedia({ reducedMotion: 'reduce' });
  expect((await drawing(hall, ON_HALL)).pictures).toBe(0);
  await filesCome(hall, 'at once');
  // Nothing else on the page changes: it is drawn again because they are here.
  await expect
    .poll(async () => (await drawing(hall, ON_HALL)).pictures, { timeout: 15_000 })
    .toBeGreaterThan(0);
});

/** In a colour of its own a timer's gallery is drawn here, each show from its own files; else it has the stills. */
const OWN_COLOUR = { color: '#ffd166' };

test('The gallery of a timer in the shows’ own colours is its stills: no show loads its files or is drawn for it', async () => {
  await dress({});
  await openSection(win, 'timers');
  await watchFiles(win);
  const row = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
  await row.getByRole('button', { name: 'How it looks for the audience…' }).click();
  const look = win.getByTestId('timer-look');
  await expect(look.locator('[data-first-look]')).toHaveCount(0);
  const seen = new Set<string>();
  for (const show of TIMER_SHOWS) seen.add(await drawn(win, `[data-show-picture="${show}"]`));
  expect(seen).not.toContain('nothing');
  expect(seen.size, 'each its own').toBe(TIMER_SHOWS.length);
  expect(await files(win), 'the stills, and nothing else').toEqual({ asked: TIMER_SHOWS.length, alive: 0 });
  // Pointed at, it plays all the same.
  const [show = 'river'] = SHOWS;
  const picture = `[data-show-picture="${show}"]`;
  const still = await drawn(win, picture);
  await look.getByTestId(`timer-digits-${show}`).hover();
  await expect.poll(() => drawn(win, picture)).not.toBe(still);
});

test('The gallery has every rendered picture drawn, and lets go of what it does not need', async () => {
  test.skip(RENDERED.length === 0, 'no show is drawn from rendered pictures');
  await dress(OWN_COLOUR);
  await openSection(win, 'timers');
  await watchFiles(win);
  const row = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
  await row.getByRole('button', { name: 'How it looks for the audience…' }).click();
  const look = win.getByTestId('timer-look');
  await expect(look.locator('[data-first-look]')).toHaveCount(0, { timeout: 60_000 });
  for (const show of RENDERED)
    expect((await drawing(win, `[data-show-picture="${show}"]`)).pictures, show).toBeGreaterThan(0);
  const { asked, alive } = await files(win);
  if (RENDERED.length > KEPT) expect(alive).toBeLessThan(asked);
  // Loaded one show after another, none is let go before it is drawn: no file is loaded twice.
  if (SHOWS.length === TIMER_SHOWS.length) expect([FILES, FILES + WORLDS]).toContain(asked);
  await look.getByRole('button', { name: 'Cancel' }).click();
  await expect(look).toHaveCount(0);
  // Closed: a minute later none is kept for nothing.
  await expect.poll(async () => (await files(win)).alive, { timeout: 100_000 }).toBe(0);
  writeFileSync(
    keptAt('gallery-files.json'),
    JSON.stringify({ asked, alive, after: await files(win), shows: RENDERED }, null, 2),
  );
});

test('A gallery’s picture whose files do not come has the time until then, and is drawn by itself once they do', async () => {
  test.skip(RENDERED.length === 0, 'no show is drawn from rendered pictures');
  await dress(OWN_COLOUR);
  await openSection(win, 'timers');
  await watchFiles(win);
  await filesCome(win, 'never');
  const row = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
  await row.getByRole('button', { name: 'How it looks for the audience…' }).click();
  await expect(win.getByTestId('timer-look').locator('[data-first-look]')).toHaveCount(0, {
    timeout: 60_000,
  });
  const drawn = () =>
    Promise.all(
      RENDERED.map(async (show) => (await drawing(win, `[data-show-picture="${show}"]`)).pictures > 0),
    );
  expect(new Set(await drawn())).toEqual(new Set([false]));
  await still('gallery-files-never');
  await filesCome(win, 'at once');
  // Nothing is pointed at or pressed meanwhile.
  await expect.poll(async () => new Set(await drawn()), { timeout: 60_000 }).toEqual(new Set([true]));
  // One after another, as they were at first: no more kept than ever.
  if (RENDERED.length > KEPT) expect((await files(win)).alive).toBeLessThan(FILES);
});

test('The hall and the stream have the same rendered show at the same moment', async () => {
  test.skip(RENDERED.length === 0, 'no show is drawn from rendered pictures');
  const [show = 'sand'] = RENDERED;
  await dress({ digits: show, label: 'Placeholder begins in' });
  const stream = await streamWatched(app, win);
  await watchFiles(hall);
  await watchFiles(stream);
  const started = await startAndShow();
  for (const page of [hall, stream])
    await expect
      .poll(async () => (await drawing(page, 'canvas[data-timer-show]')).pictures, { timeout: 30_000 })
      .toBeGreaterThan(0);
  await holdClock(app, started + 3300);
  for (const page of [hall, stream])
    await expect(page.locator('canvas[data-timer-show]')).toHaveAttribute(
      'data-moment',
      String(started + 3300),
    );
  writeFileSync(keptAt('stream.png'), await stream.screenshot());
  await still('stream-hall');
});

test('A show that cannot be drawn: the hall has its time and is not loaded again, and the log says which one and why', async () => {
  const said = () =>
    logLines(userData)
      .filter((line) => line.includes('Render error in '))
      .map((line) => line.slice(line.indexOf('Render error in ')).trimEnd());
  // Every show has a soft round light or a round form in it; the time alone has neither.
  await hall.evaluate(() => {
    document.documentElement.dataset['a31Same'] = 'yes';
    const fails = () => {
      throw new Error('Placeholder: it cannot be drawn');
    };
    CanvasRenderingContext2D.prototype.createRadialGradient = fails;
    CanvasRenderingContext2D.prototype.drawImage = fails;
  });
  for (const digits of ['volcano', 'sand'] as const) {
    await dress({ digits, over: 'wallpaper' });
    await startAndShow();
    await expect(stage()).toHaveAttribute('data-timer-show', digits);
    await expect.poll(() => said().filter((line) => line.includes(`${digits}: `)).length).toBe(1);
    // The time stands there, and goes on.
    const word = await drawn(hall);
    expect(word).not.toBe('nothing');
    await expect.poll(() => drawn(hall)).not.toBe(word);
    await still(`cannot-${digits}`);
    await run({ type: 'hideAudienceTimer' });
    await expect(stage()).toHaveCount(0);
  }
  // Up a second time it is not said again; the operator's own picture of the hall could be drawn, and says nothing.
  await dress({ digits: 'volcano', over: 'wallpaper' });
  await startAndShow();
  await expect.poll(() => drawn(hall)).not.toBe('nothing');
  await letTimePass(hall, 1500, 'a second error would have been said by now');
  expect(said()).toEqual(
    ['volcano', 'sand'].map((show) =>
      expect.stringMatching(
        new RegExp(
          `^Render error in output "[^"]+" \\(animation\\): ${show}: Error: Placeholder: it cannot be drawn$`,
          'u',
        ),
      ),
    ),
  );
  await expect(hall.locator('html')).toHaveAttribute('data-a31-same', 'yes');
});

/** What this page's canvases take (MB), by Chromium's own account: nothing is collected for it. */
async function canvasMemory(page: Page): Promise<number> {
  const window = await app.browserWindow(page);
  const pid = await window.evaluate((w: BrowserWindow) => w.webContents.getOSProcessId());
  // On a busy computer an account may come without this page's part.
  for (let time = 0; time < 3; time++) {
    const { hall: own } = await allocators(app, test.info().outputDir, 'canvas', 0, { hall: pid });
    if (own && Object.keys(own.allocators).length > 0) return Math.round(own.allocators['canvas'] ?? 0);
  }
  throw new Error('Chromium gives no account of this page’s memory');
}

test('Many shows one after another: two minutes after the last, the hall has back the memory they took', async () => {
  test.setTimeout(1_500_000);
  const figures: Record<string, number> = {};
  /** Written as they come: a run that ends too soon has said what it found. */
  const measure = async (when: string): Promise<number> => {
    const mb = (figures[when] = await canvasMemory(hall));
    writeFileSync(keptAt('memory.json'), JSON.stringify(figures, null, 2));
    return mb;
  };
  await dress({ digits: 'letters', over: 'wallpaper' });
  await startAndShow();
  await letTimePass(hall, 3000, 'the time alone plays');
  await run({ type: 'hideAudienceTimer' });
  // A page loaded again would have nothing either: it is this one to the end.
  await hall.evaluate(() => {
    document.documentElement.dataset['a31Same'] = 'yes';
  });
  // What the page drew as it opened may not be collected yet, so this one is only written down.
  await measure('before');
  let most = 0;
  // The last ones are mostly light (31 to 100 MB): four with many layers go before them, so that there is a lot to give back.
  const heavy = SHOWS.filter((show) => ['universes', 'marble', 'dunes', 'space'].includes(show));
  for (const show of new Set([...heavy, ...SHOWS.slice(-7)])) {
    await dress({ digits: show, over: 'wallpaper', label: 'Placeholder begins in' });
    await startAndShow();
    await expect(stage()).toHaveAttribute('data-timer-show', show);
    await letTimePass(hall, 3000, 'the show plays');
    most = Math.max(most, await measure(show));
    await run({ type: 'hideAudienceTimer' });
    await expect(stage()).toHaveCount(0);
  }
  // The timer's look is the last show's: that one is made ready for when it goes up again.
  await letTimePass(hall, 120_000, 'the two minutes it may keep them');
  const ahead = await measure('two minutes later, the last one ready to go up again');
  const made = await countCanvases();
  /** The last show again: how many canvases the page makes for it. */
  const again = async (when: string): Promise<number> => {
    const already = await made();
    await dress({ digits: SHOWS.at(-1) ?? 'sand', over: 'wallpaper', label: 'Placeholder begins in' });
    await startAndShow();
    await expect.poll(() => drawn(hall)).not.toBe('nothing');
    // On a busy computer the time stands alone at first: counted once the show has made all it needs.
    await letTimePass(hall, 3000, 'the show plays');
    figures[when] = (await made()) - already;
    await run({ type: 'hideAudienceTimer' });
    await expect(stage()).toHaveCount(0);
    return figures[when];
  };
  const kept = await again('canvases made as it goes up again');
  await dress({ digits: 'letters', over: 'wallpaper' });
  await letTimePass(hall, 120_000, 'the two minutes it may keep them');
  const after = await measure('two minutes after that, none');
  const anew = await again('canvases made once it was let go');
  writeFileSync(keptAt('memory.json'), JSON.stringify(figures, null, 2));
  // One show's drawings on a full HD screen are up to some 100 MB; the page without any has a few screens' canvases.
  await expect(hall.locator('html')).toHaveAttribute('data-a31-same', 'yes');
  // More than may stay, or nothing was there to give back: the memory is read at all.
  // (A screen of one pixel to each of the page's takes less for the same shows.)
  if (SHOWS.length >= 7) expect(most, JSON.stringify(figures)).toBeGreaterThan(sharpness > 1 ? 150 : 120);
  expect(ahead, JSON.stringify(figures)).toBeLessThanOrEqual(120);
  expect(after, JSON.stringify(figures)).toBeLessThanOrEqual(48);
  // Its own canvas is React's: what was ready is not made again, what was let go is.
  expect(kept, JSON.stringify(figures)).toBeLessThanOrEqual(2);
  expect(anew, JSON.stringify(figures)).toBeGreaterThan(5);
});

test('Over a playing video the hall’s frames stay as smooth with the dearest two as with letters', async () => {
  test.setTimeout(1_200_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-shows-'));
  const video = await makeTestVideo(hall, join(dir, 'Placeholder background.mp4'), {
    seconds: 12,
    width: 1280,
    height: 720,
    fps: 30,
    h264: true,
  });
  const [mediaId = ''] = await importAndGetIds(win, [video]);
  await run({
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  const plays = () =>
    hall.evaluate(() =>
      [...document.querySelectorAll('video')].some(
        (v) => !v.paused && v.readyState >= 2 && v.currentTime > 0,
      ),
    );
  await expect.poll(plays, { timeout: 30_000 }).toBe(true);
  const cdp = await hall.context().newCDPSession(hall);
  const results: Record<
    string,
    {
      count: number;
      p50: number;
      p95: number;
      max: number;
      over50: number;
      dropped: number;
      /** Each frame over 40 ms: when, from zero, and how much of it the page itself was busy. */
      late: string[];
    }
  > = {};
  // And those asked for by name.
  const asked = process.env['A31_SHOWS'] === undefined ? [] : SHOWS;
  const dearest = [...new Set<TimerShow>(['lotus', 'volcano', ...asked])];
  const slow = Number(process.env['A31_SLOW'] ?? 1);
  const rounds = Number(process.env['A31_ROUNDS'] ?? 1);
  await hall.evaluate(() => {
    const page = globalThis as { tasks?: [number, number][] };
    const tasks: [number, number][] = (page.tasks = []);
    new PerformanceObserver((seen) => {
      for (const { startTime, duration } of seen.getEntries()) tasks.push([startTime, duration]);
    }).observe({ type: 'longtask' });
  });
  for (const [rate, round] of (slow > 1 ? [1, slow] : [1]).flatMap((rate) =>
    Array.from({ length: rounds }, (_, i) => [rate, i] as const),
  )) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    for (const digits of ['letters', ...dearest] as const) {
      await run({ type: 'hideAudienceTimer' });
      await expect(hall.locator('[data-layer="timer"]')).toHaveCount(0);
      await dress({ digits, label: 'Placeholder begins in' }, 12_000);
      const dropped = () =>
        hall.evaluate(() => {
          const v = document.querySelector('video');
          return v?.getVideoPlaybackQuality().droppedVideoFrames ?? 0;
        });
      const before = await dropped();
      const stop = await timeMomentHall(hall);
      const began = await hall.evaluate(() => performance.now());
      const zero = (await startAndShow()) + 12_000;
      await expect
        .poll(() => hall.evaluate(() => Date.now()), { timeout: 60_000 })
        .toBeGreaterThan(zero + SHOW_END_MS);
      const { count, p50, p95, max, over50, raw } = await stop();
      const late = await hall.evaluate(
        ({ raw, began, zero }) => {
          const { tasks = [] } = globalThis as { tasks?: [number, number][] };
          let end = began;
          return raw.flatMap((ms) => {
            end += ms;
            if (ms <= 40) return [];
            const busy = tasks.reduce(
              (sum, [at, long]) => sum + Math.max(0, Math.min(at + long, end) - Math.max(at, end - ms)),
              0,
            );
            const when = Math.round(performance.timeOrigin + end - zero);
            return [`${String(when)} ms: ${String(Math.round(ms))} ms, busy ${String(Math.round(busy))}`];
          });
        },
        { raw, began, zero },
      );
      results[`${digits} x${String(rate)}${round ? `, round ${String(round + 1)}` : ''}`] = {
        late,
        count,
        p50,
        p95,
        max,
        over50,
        dropped: (await dropped()) - before,
      };
      writeFileSync(keptAt('video-timing.json'), JSON.stringify(results, null, 2));
    }
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const p95 = (digits: string) => results[`${digits} x1`]?.p95 ?? Infinity;
  for (const digits of dearest)
    expect(p95(digits), JSON.stringify(results)).toBeLessThan(Math.max(50, p95('letters') + 9));
});
