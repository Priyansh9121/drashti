import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WARMING_STALE_MS } from '../../../src/main/outputs/watch/heartbeat';
import { type LightGrid, ninths, swings } from '../../../src/shared/stream/flash';
import type { Movement } from '../../../src/shared/controls/looks';
import { TRANSITION_KINDS, type TransitionKind } from '../../../src/shared/slides/model';
import {
  CATALOGUE_TRANSITIONS,
  drawnLength,
  fadesPressedAgain,
  WORD_MOVES31,
} from '../../../src/shared/slides/transition-registry';
import { allowTestTime, vmCapTimed, waitsFor } from '../helpers/ci-virtual-mac';
import { chosen } from './flash';
import { dispatch } from '../helpers/seeing/hall-looks';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';
import { gridOf, PLAIN_COLOURS } from '../helpers/seeing/pixels';
import {
  drawPicture,
  engineState,
  goLive,
  holdClock,
  makeSlides,
  plain,
  setMovement,
  setTransition,
} from '../helpers/shows/placeholder-slides';

/*
 * Next pressed four times, a quarter of a second apart, in the middle of a chosen change (alpha.31), for the kinds that
 * flash-chosen.spec.ts could not judge: its recorder keeps the real clock, and on a busy Mac it went 0.5 to 1.5 s
 * with no frame of them.
 *
 * The first test sets the time itself: the hall's clock and the stream's are held, and one picture of each is taken for
 * every sixtieth of a second, however long the taking lasts, so nothing can be missed. The control is the Fade with a
 * white pulse of the test's own laid over both screens, as strong as Impact cut's was until 25 Dec: it must be seen to
 * flash, or the test could not see a flash at all.
 *
 * PRESSES31_ALL=1 takes every change that plays because it was chosen, about a minute and a half each.
 *
 * The second presses Next and Back in turn, for the changes that are the Fade where Next is pressed again: Back puts the
 * slide before up as it stood, so there every Next begins its change anew.
 *
 * The third (only with PRESSES31_FRAMES=<file>: it times a real computer) asks whether the hall itself stood still: the
 * hall page's own requestAnimationFrame times while the four presses come, with nothing recording it.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
test.describe.configure({ retries: 0 });

const FPS = 60;
const STEP = 1000 / FPS;
/** Next, this long after the last. */
const EVERY_MS = 250;
/** Three flashes, as WCAG 2.3.1 counts them: each a swing up and a swing down. */
const THREE_FLASHES = 6;
/** The shortest any of them runs, where its light moves fastest; and each one's usual pace. */
const SHORTEST = 300;
const usual = (kind: TransitionKind): number =>
  CATALOGUE_TRANSITIONS.find((t) => t.kind === kind)?.durationMs ?? SHORTEST;

/** What flash-chosen31's recorder went half a second or more without a frame of. */
const WITH_GAPS = [
  'refrain-hold',
  'push-in',
  'parallax-truck',
  'whip-pan',
  'speed-line-wipe',
  'dip-white',
  'soft-cut',
  'slide-settle',
  'diagonal-wipe',
  'circle-corner',
] as const satisfies readonly TransitionKind[];
/** Held to the Fade in the hall for their light until 25 Dec, and softened since. */
const SOFTENED = ['crash-zoom', 'impact-cut', 'soft-flare'] as const satisfies readonly TransitionKind[];
/** The control's white: 36 % at once, gone in 160 ms, as Impact cut's was. */
const pulse = (ms: number): number => (ms >= 160 ? 0 : 0.36 * (1 - Math.max(0, ms - 1) / 159) ** 2);
/** The slides are no kirtan's, so no refrain is held. */
const drawnAs = (kind: TransitionKind): TransitionKind => (kind === 'refrain-hold' ? 'focus-pull' : kind);

interface Up {
  app: ElectronApplication;
  win: Page;
  hall: Page;
  stream: Page;
  /** Two slides on the same middling picture with different words: only what the change itself does can flash. */
  id: string;
}

const VM_CAP = 'PRESSES31-VM-CAP';
const readyTimed = vmCapTimed(VM_CAP);

async function up(env: Record<string, string>): Promise<Up> {
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: 'enabled', ...env },
    undefined,
    {},
    PLAIN_COLOURS,
  );
  const win = await operatorPage(app);
  await operatorReady(win);
  const waits = await waitsFor(win);
  allowTestTime(VM_CAP, waits, 2);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-presses31-'));
  const [middle = ''] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder middle.png'), plain('115,115,115')),
  ]);
  const id = await makeSlides(
    win,
    'Placeholder quick presses',
    [
      { picture: middle, words: 'Placeholder words five\nPlaceholder line six' },
      { picture: middle, words: 'Placeholder words seven\nPlaceholder line eight' },
    ],
    { kind: 'cut', durationMs: 0 },
  );
  await setUpScreen(win);
  const hall = await outputPage(app);
  const ready = (page: Page, what: string, root: string) =>
    readyTimed(waits, what, WARMING_STALE_MS, () =>
      expect(page.getByTestId(root)).toHaveAttribute('data-fonts', 'ready', { timeout: waits.readyMs }),
    );
  await ready(hall, 'the hall’s fonts', 'output-root');
  await win.getByTestId('open-stream').click();
  const stream = await windowShowing(app, (page) => page.url().includes('stream.html'), 'stream');
  await ready(stream, 'the stream’s fonts', 'program-root');
  await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
  await expect(stream.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
  for (const page of [hall, stream]) await page.emulateMedia({ reducedMotion: 'no-preference' });
  return { app, win, hall, stream, id };
}

async function move({ app, hall, stream }: Up, movement: Movement): Promise<void> {
  await setMovement(app, movement);
  await expect(hall.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
  await expect(stream.getByTestId('program-root')).toHaveAttribute('data-movement', movement);
}

/** The first slide, up and still. */
async function rest({ win, hall, stream, id }: Up): Promise<void> {
  await setTransition(win, id, { kind: 'cut', durationMs: 0 });
  await goLive(win, id, 0);
  for (const page of [hall, stream]) {
    await expect(page.locator('[data-layer="slide"] [data-slide]')).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
  }
}

interface Flashes {
  frames: number;
  /** The most swings ending within any second: over the frame, each quarter, the worst ninth, saturated red anywhere. */
  whole: number;
  quarters: number[];
  ninth: number;
  red: number;
  low: number;
  high: number;
}

/** A part of each frame, as a series of its light or its red. */
const part = (
  frames: readonly LightGrid[],
  what: 'light' | 'red',
  [left, right]: readonly [number, number],
  [top, bottom]: readonly [number, number],
): number[] =>
  frames.map((f) => {
    let sum = 0;
    let n = 0;
    for (let y = f.rows * top; y < f.rows * bottom; y++)
      for (let x = f.columns * left; x < f.columns * right; x++) {
        sum += f[what][y * f.columns + x] ?? 0;
        n++;
      }
    return sum / Math.max(1, n);
  });

function measured(frames: readonly LightGrid[]): Flashes {
  const all = [0, 1] as const;
  const halves = [
    [0, 0.5],
    [0.5, 1],
  ] as const;
  const whole = part(frames, 'light', all, all);
  const ninth = ninths(frames, FPS);
  return {
    frames: frames.length,
    whole: swings(whole, FPS).worst,
    quarters: halves.flatMap((rows) =>
      halves.map((columns) => swings(part(frames, 'light', columns, rows), FPS).worst),
    ),
    ninth: ninth.light.worst,
    // Every swing of red counts, however bright its ends.
    red: Math.max(ninth.red.worst, swings(part(frames, 'red', all, all), FPS, 0.1, 2).worst),
    low: Math.min(...whole),
    high: Math.max(...whole),
  };
}
const worst = (m: Flashes): number => Math.max(m.whole, m.ninth, m.red, ...m.quarters);

/** One picture of both screens for each sixtieth of a second, from just before the first press to past the last's end. */
async function pressed(
  u: Up,
  kind: TransitionKind,
  ms: number,
  /** The control: this much white over both screens, so long after each press. */
  white?: (ms: number) => number,
  /** Next and Back in turn, in place of Next alone. */
  andBack = false,
): Promise<{ hall: Flashes; stream: Flashes }> {
  const { app, win, hall, stream, id } = u;
  const pages = [hall, stream] as const;
  await holdClock(app, null);
  await rest(u);
  await setTransition(win, id, { kind, durationMs: ms });
  const taken: [LightGrid[], LightGrid[]] = [[], []];
  const take = async (sincePress = Infinity) => {
    if (white)
      for (const page of pages)
        await page.evaluate((opacity) => {
          const over = document.getElementById('presses31-white') ?? document.createElement('div');
          over.id = 'presses31-white';
          Object.assign(over.style, {
            position: 'fixed',
            inset: '0',
            zIndex: '2147483647',
            background: '#fff',
            opacity: String(opacity),
          });
          document.body.append(over);
        }, white(sincePress));
    const [a, b] = await Promise.all([gridOf(hall), gridOf(stream)]);
    taken[0].push(a);
    taken[1].push(b);
  };
  await take();
  // Held before the first press: each change waits at its very start until the test moves the time on.
  await holdClock(app, Date.now() - 60_000);
  const presses = andBack ? [1, 0, 1, 0, 1, 0] : [1, 0, 1, 0];
  let from = 0;
  for (const [press, slide] of presses.entries()) {
    const back = andBack && slide === 0;
    if (andBack) await dispatch(win, { type: back ? 'back' : 'next' });
    else await goLive(win, id, slide);
    // Main gives a press its real time; the held time goes on from there, a quarter of a second of it to each press.
    const up = (await engineState(win)).layers.slide;
    expect(up?.slideIndex).toBe(slide);
    const shownAt = up?.shownAt ?? 0;
    from = back ? from + EVERY_MS : shownAt;
    // One the graphics chip draws, pressed again while it still runs, is the Fade by the engine's word (asPressed); the
    // first press is always the change itself.
    const faded = press > 0 && fadesPressedAgain(kind) && up?.transition?.kind === 'dissolve';
    const lasts = back ? 0 : faded ? 500 : drawnLength({ kind, durationMs: ms });
    for (const page of back ? [] : pages) {
      const layer = page.locator('[data-layer="slide"][data-fading="true"]');
      await expect(layer).toHaveAttribute('data-fade-start', String(shownAt));
      await expect(layer).toHaveAttribute('data-transition', faded ? 'dissolve' : drawnAs(kind));
      await expect(layer).toHaveAttribute('data-transition-ms', String(lasts));
    }
    const last = press === presses.length - 1;
    // Three frames past the last one's end: from there on nothing moves.
    const frames = last ? Math.ceil(lasts / STEP) + 4 : Math.round(EVERY_MS / STEP);
    for (let i = 0; i < frames; i++) {
      const at = Math.round(i * STEP);
      await holdClock(app, from + at);
      for (const page of pages)
        if (at >= lasts)
          await expect(page.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
        else
          await expect(page.locator('[data-layer="slide"]')).toHaveAttribute(
            'data-fade',
            (at / lasts).toFixed(3),
          );
      // One the chip draws is judged by its own drawing, never by the fade that stands in until that is ready.
      if (i === 1 && !back && !faded && fadesPressedAgain(kind))
        for (const page of pages) await expect(page.locator('canvas[data-transition-shader]')).toBeVisible();
      await take(at);
    }
  }
  await holdClock(app, null);
  if (white)
    for (const page of pages) await page.evaluate(() => document.getElementById('presses31-white')?.remove());
  return { hall: measured(taken[0]), stream: measured(taken[1]) };
}

test('Next pressed four times in a second, frame by frame: no chosen change flashes more than three times, and a white pulse over the Fade does', async () => {
  const calm: readonly TransitionKind[] = chosen(
    process.env['PRESSES31_ALL'] === '1' ? WORD_MOVES31 : [...WITH_GAPS, ...SOFTENED],
    (k) => k,
  );
  test.setTimeout(180_000 + (calm.length + 1) * 240_000);
  const u = await up({ DRASHTI_TEST_CLOCK_HOLD: '1' });
  const results: Record<string, { hall: Flashes; stream: Flashes }> = {};
  const over: string[] = [];
  try {
    await move(u, 'calm');
    // First the control: the Fade, whose own light never flashes, with the pulse over it.
    results['control'] = await pressed(u, 'dissolve', SHORTEST, pulse);
    for (const kind of calm)
      for (const ms of new Set([SHORTEST, usual(kind)])) {
        const by = await pressed(u, kind, ms);
        const label = `${kind}, ${String(ms)} ms`;
        results[label] = by;
        for (const [name, m] of Object.entries(by)) {
          const line = `${label} on the ${name}: frame ${String(m.whole)}, quarters ${m.quarters.join(' ')}, worst ninth ${String(m.ninth)}, red ${String(m.red)}; light ${m.low.toFixed(3)} to ${m.high.toFixed(3)}; ${String(m.frames)} frames`;
          console.log(`PRESSES31 ${line}`);
          if (worst(m) > THREE_FLASHES) over.push(line);
        }
      }
  } finally {
    const file = process.env['PRESSES31_OUT'];
    if (file) writeFileSync(file, JSON.stringify(results, null, 1));
    await u.app.close();
  }
  for (const [name, m] of Object.entries(results['control'] ?? {}))
    expect(worst(m), `the white pulse over the Fade, on the ${name}`).toBeGreaterThan(THREE_FLASHES);
  expect(over).toEqual([]);
});

test('Next, Back, Next, Back, four presses a second: each Next begins its change anew, and none that the chip draws flashes more than three times', async () => {
  const kinds: readonly TransitionKind[] = chosen(TRANSITION_KINDS.filter(fadesPressedAgain), (k) => k);
  test.setTimeout(180_000 + kinds.length * 240_000);
  const u = await up({ DRASHTI_TEST_CLOCK_HOLD: '1' });
  const over: string[] = [];
  try {
    await move(u, 'calm');
    for (const kind of kinds)
      for (const ms of new Set([SHORTEST, usual(kind)]))
        for (const [name, m] of Object.entries(await pressed(u, kind, ms, undefined, true))) {
          const line = `${kind}, ${String(ms)} ms on the ${name}: frame ${String(m.whole)}, quarters ${m.quarters.join(' ')}, worst ninth ${String(m.ninth)}, red ${String(m.red)}; light ${m.low.toFixed(3)} to ${m.high.toFixed(3)}; ${String(m.frames)} frames`;
          console.log(`PRESSES31-BACK ${line}`);
          if (worst(m) > THREE_FLASHES) over.push(line);
        }
  } finally {
    await u.app.close();
  }
  expect(over).toEqual([]);
});

interface Stood {
  /** Frames the hall's page ran from the first press to the last change's end, and over how long (ms). */
  frames: number;
  overMs: number;
  /** The longest between two of them (ms), and how many were longer than 50 and 100 ms. */
  longestMs: number;
  over50: number;
  over100: number;
  /** When each press was sent, after the first (ms). */
  presses: number[];
}

/** Four presses sent by the operator's page on its own clock, and the hall page's own frames meanwhile. */
async function framesWhilePressed(u: Up, kind: TransitionKind, ms: number): Promise<Stood> {
  const { win, hall, id } = u;
  await rest(u);
  await setTransition(win, id, { kind, durationMs: ms });
  await letTimePass(win, 400, 'the screens rest on the slide before');
  await hall.evaluate(() => {
    const g = globalThis as { presses31?: { times: number[]; drawn: Set<string>; on: boolean } };
    const kept = { times: [] as number[], drawn: new Set<string>(), on: true };
    g.presses31 = kept;
    const frame = () => {
      kept.times.push(performance.timeOrigin + performance.now());
      const layer = document.querySelector('[data-layer="slide"][data-fading="true"]');
      if (layer)
        kept.drawn.add(
          `${layer.getAttribute('data-transition') ?? ''} ${layer.getAttribute('data-transition-ms') ?? ''}`,
        );
      if (kept.on) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const sent = await win.evaluate(
    async ({ id, everyMs }) => {
      const d = (globalThis as PageGlobals).drashti;
      const from = performance.now();
      const at: number[] = [];
      const answers: Promise<unknown>[] = [];
      for (const [i, slideIndex] of [1, 0, 1, 0].entries()) {
        const left = from + i * everyMs - performance.now();
        // eslint-disable-next-line no-restricted-syntax -- the presses' own pace, four in a second, is what is tried
        if (left > 0) await new Promise((done) => setTimeout(done, left));
        at.push(performance.timeOrigin + performance.now());
        answers.push(d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex }));
      }
      await Promise.all(answers);
      return at;
    },
    { id, everyMs: EVERY_MS },
  );
  await letTimePass(win, ms + 300, 'the last change ends');
  await expect(hall.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
  const { times, drawn } = await hall.evaluate(() => {
    const kept = (globalThis as { presses31?: { times: number[]; drawn: Set<string>; on: boolean } })
      .presses31;
    if (!kept) throw new Error('the hall kept no frames');
    kept.on = false;
    return { times: kept.times, drawn: [...kept.drawn] };
  });
  expect(drawn, `${kind}: what the hall drew`).toEqual([`${drawnAs(kind)} ${String(ms)}`]);
  const first = sent[0] ?? 0;
  const end = (sent.at(-1) ?? 0) + ms;
  // From the frame before the first press to the one after the last change's end, so no wait at either edge is lost.
  const from = Math.max(
    0,
    times.findLastIndex((t) => t <= first),
  );
  const past = times.findIndex((t) => t >= end);
  const seen = times.slice(from, past < 0 ? times.length : past + 1);
  const between = seen.slice(1).map((t, i) => t - (seen[i] ?? t));
  return {
    frames: seen.length,
    overMs: Math.round((seen.at(-1) ?? 0) - (seen[0] ?? 0)),
    longestMs: Math.round(Math.max(...between)),
    over50: between.filter((b) => b > 50).length,
    over100: between.filter((b) => b > 100).length,
    presses: sent.map((t) => Math.round(t - first)),
  };
}

test('the hall’s own frames while Next is pressed four times in a second, with nothing recording it', async () => {
  const file = process.env['PRESSES31_FRAMES'] ?? '';
  test.skip(file === '', 'PRESSES31_FRAMES=<file> times this computer; the suite does not');
  const ROUNDS = 6;
  // Beside the ten: the Fade, which every screen has always drawn, and Card flip, which the recorder saw whole.
  const kinds: readonly TransitionKind[] = ['dissolve', 'card-flip', ...chosen(WITH_GAPS, (k) => k)];
  test.setTimeout(180_000 + ROUNDS * kinds.length * 15_000);
  const u = await up({});
  const results: Record<string, Stood[]> = {};
  try {
    await move(u, 'calm');
    await letTimePass(u.win, 3_000, 'the app settles');
    for (let round = 0; round < ROUNDS; round++)
      // Each round begins with another kind, so a busy moment of the computer never falls on the same one.
      for (const i of kinds.keys()) {
        const kind = kinds[(i + round * 5) % kinds.length] ?? 'dissolve';
        const ms = round % 2 === 0 ? SHORTEST : kind === 'dissolve' ? 500 : usual(kind);
        (results[`${kind} ${String(ms)}`] ??= []).push(await framesWhilePressed(u, kind, ms));
      }
  } finally {
    writeFileSync(file, JSON.stringify(results, null, 1));
    await u.app.close();
  }
  for (const [label, runs] of Object.entries(results))
    console.log(
      `FRAMES31 ${label}: longest ${runs.map((r) => String(r.longestMs)).join(' ')} ms; over 50 ms ${runs.map((r) => String(r.over50)).join(' ')}; over 100 ms ${runs.map((r) => String(r.over100)).join(' ')}; frames a second ${runs.map((r) => ((r.frames - 1) / (r.overMs / 1000)).toFixed(0)).join(' ')}; presses at ${runs.map((r) => r.presses.join('/')).join(' ')}`,
    );
  // Half a second is the shortest the recorder went without a frame of these.
  expect(
    Object.entries(results).flatMap(([label, runs]) =>
      runs.filter((r) => r.longestMs >= 500).map((r) => `${label}: ${String(r.longestMs)} ms with no frame`),
    ),
  ).toEqual([]);
});
