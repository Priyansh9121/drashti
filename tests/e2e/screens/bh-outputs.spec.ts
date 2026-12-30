import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  before,
  domLook,
  installLooks,
  isBlack,
  makeClip,
  OUT,
  PROGRAM,
  recAll,
  shown,
  stopAll,
  streamWatched,
} from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type PageGlobals,
  setUpScreen,
  testDisplays,
} from '../helpers/helpers';
import { WARMING_STALE_MS } from '../../../src/main/outputs/watch/heartbeat';
import {
  onCiVirtualMac,
  readyWithin,
  STRICT,
  vmCapTimed,
  type Waits,
  waitsFor,
} from '../helpers/ci-virtual-mac';
import { logLines } from '../helpers/log-lines';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { backgroundTiming, type Copy, dispatch, inStep } from '../helpers/seeing/time-bar-helpers';

/*
 * OUTPUTS mid-show (bh-outputs, the alpha.29 bug hunt, 16 Dec 2026): hall screens turned off and on again and again,
 * one turned off while it still warms up, a second opened while the first still warms up with the stream's page
 * opened then too, a screen moved to another display and back, a screen that opened on the stage turned to the
 * audience, and a projector unplugged and back (within its grace, and after it: DRASHTI_TEST_DISPLAY_CHANGES' pretend
 * displays), each while a video plays. What the hall sees is judged: every screen that should show is one window,
 * ready, drawing the video in its pixels and in step with the clock (time-bar-helpers' inStep: near the clock, the
 * screens within two frames of each other), and every screen that should be gone is gone. Each step prints a
 * BH_OUTPUTS line (its timings, its warm-up's end, what it drew before the video) so a red on CI says what happened;
 * the operator window's own frames are printed too (BH_OUTPUTS_OPERATOR), measured only: freeze-probe.spec.ts
 * judges them (F1). A graphics chip as Chromium says (as warm-up.spec does), so the first audience screens of a start
 * warm up as they open, and those opened once one drew its warm-up whole draw the show at once (outputs-warm.ts).
 * Generated media only (the bundled FFmpeg), placeholder names, pretend displays in windows.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

const ENV = {
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '2',
};

/** One evidence line: a step's name and what it measured. */
function evidence(step: string, values: Record<string, unknown>): void {
  console.log(`BH_OUTPUTS ${JSON.stringify({ test: test.info().title.slice(0, 60), step, ...values })}`);
}

/** The open output pages, not closed. */
const openOutputs = (app: ElectronApplication): Page[] => outputPages(app).filter((p) => !p.isClosed());

/** What an output page says of itself: its screen, role, readiness and warm-up; null once it is gone. */
const said = (page: Page) =>
  page
    .evaluate(() => {
      const root = document.querySelector('[data-testid="output-root"]');
      return {
        screen: root?.getAttribute('data-screen') ?? '',
        role: root?.getAttribute('data-role') ?? '',
        fonts: root?.getAttribute('data-fonts') ?? '',
        warmUp: root?.getAttribute('data-warm-up') ?? '',
      };
    })
    .catch(() => null);

/** The open output page of a screen, waiting for it to open (Main makes a new window for a screen turned on or moved). */
async function pageOf(app: ElectronApplication, screenId: string, what: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(
      async () => {
        found = undefined;
        for (const page of openOutputs(app)) if ((await said(page))?.screen === screenId) found = page;
        return found !== undefined;
      },
      { timeout: 30_000, intervals: [50, 100], message: `${what}: its window opens` },
    )
    .toBe(true);
  if (!found) throw new Error(`${what}: no window`);
  return found;
}

/** The screens' ids in the order of the open output pages, for a failure's message. */
const openScreens = async (app: ElectronApplication) =>
  Promise.all(openOutputs(app).map(async (p) => (await said(p))?.screen ?? 'gone'));

/** Turn a screen on or off, as Screens' switch for it does. */
async function turn(win: Page, screenId: string, enabled: boolean): Promise<void> {
  const ok = await win.evaluate(
    async ({ screenId, enabled }) => {
      const r = await (globalThis as PageGlobals).drashti.screens.updateScreen(screenId, { enabled });
      return r.ok ? '' : r.message;
    },
    { screenId, enabled },
  );
  expect(ok, `turning ${screenId} ${enabled ? 'on' : 'off'}`).toBe('');
}

/** What Screens says of each screen now (showing, disabled, …), by its id. */
const states = (win: Page) =>
  win.evaluate(async () =>
    Object.fromEntries(
      (await (globalThis as PageGlobals).drashti.screens.get()).status.map((s) => [s.screenId, s.state]),
    ),
  );

/** The group a screen is in. */
const groupOf = (win: Page, screenId: string) =>
  win.evaluate(
    async (id) =>
      (await (globalThis as PageGlobals).drashti.screens.get()).groups.find((g) =>
        g.screens.some((s) => s.id === id),
      )?.id ?? '',
    screenId,
  );

/** A looping orange video with a tone, put up as the background: the show the hall sees. */
async function videoUp(win: Page): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-bh-outputs-'));
  const [mediaId = ''] = await importAndGetIds(win, [
    makeClip(join(dir, 'Placeholder outputs clip.mp4'), 'h264', 90),
  ]);
  expect(mediaId).not.toBe('');
  const put = await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  expect(put.ok).toBe(true);
  return mediaId;
}

const pictureOf = (mediaId: string) => `[data-layer="background"] video[data-media-id="${mediaId}"]`;

/** A wait timed: said in a BH-OUTPUTS-VM-CAP line when CI's virtual Mac's allowance carried it past the strict bound. */
const timed = vmCapTimed('BH-OUTPUTS-VM-CAP');

/**
 * A screen shows the show: ready (fonts in, warm-up over), the video drawn in its pixels and its scene's own markup,
 * and every screen named in step with the clock. Returns how long each took from `from` (ms), for the evidence.
 */
async function drawsTheVideo(
  win: Page,
  page: Page,
  what: string,
  copies: Copy[],
  from: number,
  waits: Waits = STRICT,
): Promise<{ readyMs: number; videoMs: number; warmUp: string }> {
  await timed(waits, `${what}: ready`, WARMING_STALE_MS, () => readyWithin(page, waits));
  const readyMs = Date.now() - from;
  // Its scene's own look each frame (hall-looks.ts), installed once a page: a recording under way is kept.
  const installed = await page.evaluate(
    () => typeof (globalThis as { hallLook?: unknown }).hallLook === 'function',
  );
  if (!installed) await installLooks(page, OUT);
  await timed(waits, `${what}: its scene draws the video`, STRICT.drawMs, () =>
    expect
      .poll(() => domLook(page), { timeout: waits.drawMs, message: `${what}: its scene draws the video` })
      .toBe('VIDEO'),
  );
  await timed(waits, `${what}: its pixels are the video's`, STRICT.drawMs, () =>
    expect
      .poll(() => shown(page, OUT), { timeout: waits.drawMs, message: `${what}: its pixels are the video's` })
      .toBe('VIDEO'),
  );
  const videoMs = Date.now() - from;
  await inStep(copies, () => backgroundTiming(win), what);
  return { readyMs, videoMs, warmUp: (await said(page))?.warmUp ?? 'gone' };
}

/** Each frame the operator page draws (wall-clock ms), measured only. */
const recordOperator = (win: Page) =>
  win.evaluate(() => {
    const g = globalThis as typeof globalThis & { __bhFrames?: number[] };
    if (g.__bhFrames) return;
    const frames: number[] = [];
    g.__bhFrames = frames;
    const frame = () => {
      frames.push(performance.timeOrigin + performance.now());
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
/** The operator page's longest time without a frame between from and to, and its gaps over 250 ms. */
async function operatorGaps(win: Page, from: number, to: number) {
  const frames = await win.evaluate(() => [
    ...((globalThis as typeof globalThis & { __bhFrames?: number[] }).__bhFrames ?? []),
  ]);
  const inside = frames.filter((t) => t >= from && t <= to);
  let longest = 0;
  const over: number[] = [];
  for (let i = 1; i < inside.length; i++) {
    const gap = (inside[i] ?? 0) - (inside[i - 1] ?? 0);
    longest = Math.max(longest, gap);
    if (gap > 250) over.push(Math.round(gap));
  }
  return { frames: inside.length, longestMs: Math.round(longest), over250: over };
}

/** Main's log lines on each screen's warm-up (how it ended, how long it took), for the evidence. */
function warmUpLines(userData: string): string[] {
  if (!existsSync(join(userData, 'logs'))) return [];
  return logLines(userData)
    .filter((line) => / Warm-up(?::| of )/u.test(line))
    .map((line) => line.slice(line.indexOf('Warm-up'), line.indexOf('Warm-up') + 160).trimEnd());
}

/**
 * Main's log says a hall screen here drew its warm-up whole at this start, or the rest of it at once at its cap
 * (main/outputs/warm-up/outputs-warm.ts): an output decided from then draws the show with no warm-up of its own. Read before
 * the step that opens or re-roles one. A computer that only pretends to have a chip (CI's Windows) may end its warm-ups
 * otherwise: its outputs then warm up as before, and that is what is judged there.
 */
function hallWarmedWhole(userData: string): boolean {
  if (!existsSync(join(userData, 'logs'))) return false;
  return logLines(userData).some(
    (line) =>
      /Warm-up of output ".+": drew everything in /u.test(line) ||
      line.includes(' drew the rest of its warm-up at once, then its frames, before the show'),
  );
}

/**
 * The black a screen's page showed before the show: from its page's start (its navigation) to its first frame of the
 * show (the paint log, output/main.tsx), on the page's own clock. With a warm-up of its own, 3-7 s on a Mac (bh-outputs).
 */
const showDrawnAfter = (page: Page) =>
  page.evaluate(() => {
    const first = (globalThis as { drashtiPaintLog?: { wallAt: number }[] }).drashtiPaintLog?.[0];
    return first ? Math.round(first.wallAt - performance.timeOrigin) : null;
  });
/** Whether the page began a warm-up of its own (its marks, render/warm-up/WarmUp.tsx). */
const warmUpBegun = (page: Page) =>
  page.evaluate(() =>
    performance.getEntriesByType('mark').some((m) => m.name.startsWith('drashti-warm-up:output')),
  );

/** A screen's page opened after a hall screen here warmed up draws the show this soon after its page began (ms). */
const AT_ONCE_MS = 2500;
/** A page with a warm-up of its own: over, or waiting while the film plays (alpha.33). */
const WARMS = /^(?:warming|done)$/u;
/** A Stage screen given the Audience job after a hall screen here warmed up: its scene undrawn this long at most (ms). */
const STAGE_TO_AUDIENCE_UNSEEN_MS = 1000;

/**
 * A screen's page opened (turned on again, moved) once a hall screen here has drawn its warm-up whole: no warm-up of
 * its own, the show drawn within AT_ONCE_MS of its page's start, never black while it warms up (bh-outputs: 3-7 s
 * before). Before then it warms up as before. Returns what was measured, for the evidence.
 */
async function drawnAtOnce(page: Page, warmedBefore: boolean, what: string) {
  const values = {
    warmedBefore,
    showAfterMs: await showDrawnAfter(page),
    warmUpBegun: await warmUpBegun(page),
    warmUp: (await said(page))?.warmUp ?? 'gone',
  };
  if (warmedBefore) {
    expect(values, `${what}: no warm-up of its own`).toMatchObject({
      warmUpBegun: false,
      warmUp: 'not-needed',
    });
  } else expect(values.warmUp, `${what}: its own warm-up, beside the show`).toMatch(WARMS);
  // Either way since alpha.33: a warm-up of its own comes beside the show, never before it.
  expect(values.showAfterMs, `${what}: ms from its page's start to the show`).not.toBeNull();
  expect(values.showAfterMs ?? Infinity, `${what}: ms from its page's start to the show`).toBeLessThanOrEqual(
    AT_ONCE_MS,
  );
  return values;
}

/**
 * A page's own warm-up on the wall clock (its marks, render/warm-up/WarmUp.tsx): from its scenes going in to its end, and how it
 * ended; and when it first drew the show (its paint log). No warm-up of its own: began null.
 */
const warmUpSpan = (page: Page) =>
  page.evaluate(() => {
    const base = 'drashti-warm-up:output';
    const at = (name: string) => {
      const m = performance.getEntriesByName(name, 'mark')[0];
      return m ? Math.round(performance.timeOrigin + m.startTime) : null;
    };
    const first = (globalThis as { drashtiPaintLog?: { wallAt: number }[] }).drashtiPaintLog?.[0];
    const ended = at(`${base}-end`) ?? at(`${base}-cut`);
    const how = ['cap', 'cut', 'unseen', 'error'].find((h) => at(`${base}-${h}`) !== null);
    return {
      began: at(base),
      ended,
      how: how ?? (ended === null ? null : 'drawn'),
      shown: first ? Math.round(first.wallAt) : null,
    };
  });

/**
 * Screens opened together, or one while another warms up: one warm-up at a time (O47). One page warms up ('done'); the
 * others wait for its end. Once it drew whole, every other draws at once ('not-needed', no warm-up of its own); cut or
 * stopped short, the next warms up only after its end. Never two warm-ups at once, and a page that waited draws the show
 * only after the first warm-up's end.
 */
async function oneAtATime(screens: { name: string; page: Page; warmUp: string }[], what: string) {
  const spans = await Promise.all(
    screens.map(async (s) => ({ name: s.name, warmUp: s.warmUp, ...(await warmUpSpan(s.page)) })),
  );
  const warmed = spans
    .filter((s) => s.warmUp === 'done')
    .sort((a, b) => (a.began ?? Infinity) - (b.began ?? Infinity));
  // Beside the show since alpha.33, and not at all while a film plays: each page is there with the show, none waiting.
  for (const s of spans) expect(s.shown, `${what}: ${s.name} drew the show`).not.toBeNull();
  if (warmed.length === 0) {
    expect(
      spans.map((s) => s.warmUp),
      `${what}: no page warms up over the film`,
    ).toEqual(spans.map(() => 'warming'));
    return spans;
  }
  for (const s of warmed) {
    expect(s.began, `${what}: ${s.name}'s warm-up began`).not.toBeNull();
    expect(s.ended, `${what}: ${s.name}'s warm-up ended`).not.toBeNull();
  }
  // Never two at once: each warm-up begins only after the one before it ended.
  warmed.forEach((s, i) => {
    const before = i > 0 ? warmed[i - 1] : undefined;
    if (before)
      expect(
        s.began ?? -Infinity,
        `${what}: ${s.name}'s warm-up begins after ${before.name}'s ended`,
      ).toBeGreaterThanOrEqual(before.ended ?? Infinity);
  });
  const [firstWarmed] = warmed;
  if (firstWarmed?.how === 'drawn')
    expect(
      spans.map((s) => s.warmUp).sort(),
      `${what}: the first drew whole, so exactly one page warmed up and every other drew at once`,
    ).toEqual(['done', ...spans.slice(1).map(() => 'not-needed')]);
  for (const s of spans.filter((x) => x.warmUp !== 'done')) {
    expect(s.warmUp, `${what}: ${s.name} drew at once`).toBe('not-needed');
    expect(s.began, `${what}: ${s.name}: no warm-up of its own`).toBeNull();
  }
  return spans;
}

async function start() {
  const launched = await launchApp(ENV);
  const win = await operatorPage(launched.app);
  await operatorReady(win);
  await recordOperator(win);
  return { ...launched, win };
}

test('a hall screen turned off and on again six times while a video plays, three of them while it still warms up: each time back it is one window, ready, drawing the video in step; the screen that stayed never stops', async () => {
  test.setTimeout(360_000);
  const { app, win, userData } = await start();
  try {
    const mediaId = await videoUp(win);
    const picture = pictureOf(mediaId);
    const openedAt = Date.now();
    const stayId = await setUpScreen(win, 'Main Hall', 1);
    const turnId = await setUpScreen(win, 'Side Hall', 2);
    const stay = await pageOf(app, stayId, 'Main Hall');
    let side = await pageOf(app, turnId, 'Side Hall');
    const stayCopy: Copy = { name: 'Main Hall', page: stay, selector: picture };
    const first = await drawsTheVideo(win, stay, 'Main Hall at first', [stayCopy], openedAt);
    evidence('Main Hall at first', first);
    const sideFirst = await drawsTheVideo(
      win,
      side,
      'Side Hall at first',
      [stayCopy, { name: 'Side Hall', page: side, selector: picture }],
      openedAt,
    );
    evidence('Side Hall at first', sideFirst);
    // The first screens of a start, opened together: one warm-up at a time (O47), one warms up, the other waits for it.
    evidence('the first screens, one warm-up at a time', {
      spans: await oneAtATime(
        [
          { name: 'Main Hall', page: stay, warmUp: first.warmUp },
          { name: 'Side Hall', page: side, warmUp: sideFirst.warmUp },
        ],
        'the first screens',
      ),
    });

    for (let round = 1; round <= 6; round++) {
      // Rounds 4 to 6 turn it off again while its warm-up (or its page) has not ended: Main closes a page mid-warm-up.
      const midWarmUp = round > 3;
      const offAt = Date.now();
      await turn(win, turnId, false);
      await expect
        .poll(() => openScreens(app), {
          timeout: 20_000,
          message: `round ${String(round)}: Side Hall closes`,
        })
        .toEqual([stayId]);
      // The screen that stayed plays on, in step, while the other is gone.
      await inStep(
        [stayCopy],
        () => backgroundTiming(win),
        `round ${String(round)}: Main Hall with Side Hall off`,
      );
      expect(await shown(stay, OUT), `round ${String(round)}: Main Hall's pixels with Side Hall off`).toBe(
        'VIDEO',
      );
      const warmedBefore = hallWarmedWhole(userData);
      const onAt = Date.now();
      let from = onAt;
      await turn(win, turnId, true);
      side = await pageOf(app, turnId, `round ${String(round)}: Side Hall`);
      if (midWarmUp) {
        const then = await said(side);
        await turn(win, turnId, false);
        await expect
          .poll(() => openScreens(app), {
            timeout: 20_000,
            message: `round ${String(round)}: Side Hall closes mid-warm-up`,
          })
          .toEqual([stayId]);
        evidence(`round ${String(round)} closed as it opened`, { as: then, openMs: Date.now() - onAt });
        from = Date.now();
        await turn(win, turnId, true);
        side = await pageOf(app, turnId, `round ${String(round)}: Side Hall again`);
      }
      const back = await drawsTheVideo(
        win,
        side,
        `round ${String(round)}: Side Hall back`,
        [stayCopy, { name: 'Side Hall', page: side, selector: picture }],
        from,
      );
      // Exactly the two screens' windows, both showing as Screens says.
      expect(await openScreens(app), `round ${String(round)}: the open windows`).toEqual(
        expect.arrayContaining([stayId, turnId]),
      );
      expect(openOutputs(app), `round ${String(round)}: one window a screen`).toHaveLength(2);
      expect(await states(win), `round ${String(round)}: Screens says`).toMatchObject({
        [stayId]: 'showing',
        [turnId]: 'showing',
      });
      // Turned on again once a hall screen here warmed up whole: no warm-up of its own, never black while it warms.
      const atOnce = await drawnAtOnce(side, warmedBefore, `round ${String(round)}: Side Hall back`);
      evidence(`round ${String(round)}`, {
        midWarmUp,
        offToOnMs: onAt - offAt,
        ...back,
        ...atOnce,
        operator: await operatorGaps(win, offAt, Date.now()),
      });
    }
    expect(await shown(stay, OUT), 'Main Hall at the end').toBe('VIDEO');
  } finally {
    evidence('warm-ups', { log: warmUpLines(userData) });
    await app.close();
  }
});

test('the allowance for three pages warming at once is CI’s virtual Mac’s alone: its graphics chip and its processor, never a real Mac’s', () => {
  const vm = 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)';
  expect(onCiVirtualMac(vm, 'Apple M1 (Virtual)'), 'CI’s virtual Mac').toBe(true);
  expect(onCiVirtualMac(vm, 'Apple M5'), 'a real Mac’s processor').toBe(false);
  const real = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)';
  expect(onCiVirtualMac(real, 'Apple M1 (Virtual)'), 'a real Mac’s graphics chip').toBe(false);
  expect(onCiVirtualMac(real, 'Apple M5'), 'a real Mac').toBe(false);
  const intel = 'ANGLE (Intel Inc., Intel(R) UHD Graphics 630, OpenGL 4.1)';
  expect(onCiVirtualMac(intel, 'Intel(R) Core(TM) i7-9750H CPU @ 2.60GHz'), 'an Intel Mac').toBe(false);
  const near = 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual devices, Unspecified Version)';
  expect(onCiVirtualMac(near, 'Apple M1 (Virtual)'), 'another name that begins the same').toBe(false);
  expect(onCiVirtualMac('', 'Apple M1 (Virtual)'), 'a chip that will not say').toBe(false);
  expect(STRICT, 'strict everywhere else: as before').toEqual({
    readyMs: WARMING_STALE_MS,
    drawMs: 20_000,
    vm: null,
  });
});

test('a second hall screen opened while the first still warms up, and the stream’s page then too: each draws the video, ready and in step; the second loaded again draws it again at once', async () => {
  test.setTimeout(300_000);
  const { app, win, userData } = await start();
  try {
    const mediaId = await videoUp(win);
    const picture = pictureOf(mediaId);
    // Strict, as everywhere; CI's virtual Mac alone waits longer for the three pages warming up at once (onCiVirtualMac).
    const waits = await waitsFor(win);
    const from = Date.now();
    const firstId = await setUpScreen(win, 'Main Hall', 1);
    const first = await pageOf(app, firstId, 'Main Hall');
    // Asked for while the first's warm-up is still to come: beside its show since alpha.33.
    const firstWhenAsked = await said(first);
    expect(firstWhenAsked?.warmUp, 'Main Hall still warming as Side Hall is asked for').not.toMatch(
      /^(?:done|not-needed|skipped)$/u,
    );
    const secondAt = Date.now();
    const secondId = await setUpScreen(win, 'Side Hall', 2);
    const second = await pageOf(app, secondId, 'Side Hall');
    const secondWhenAsked = await said(second);
    // And the stream's page opened while they warm up: it draws the show too (with or without a warm-up of its own).
    const streamAt = Date.now();
    const stream = await streamWatched(app, win);
    const streamReadyMs = Date.now() - streamAt;
    const copies: Copy[] = [
      { name: 'Main Hall', page: first, selector: picture },
      { name: 'Side Hall', page: second, selector: picture },
    ];
    const a = await drawsTheVideo(win, first, 'Main Hall', copies, from, waits);
    const b = await drawsTheVideo(win, second, 'Side Hall', copies, secondAt, waits);
    await timed(waits, 'the stream’s page draws the video', STRICT.drawMs, () =>
      expect
        .poll(() => shown(stream, PROGRAM), {
          timeout: waits.drawMs,
          message: 'the stream’s page draws the video',
        })
        .toBe('VIDEO'),
    );
    // Its video plays on (the stream's own timing is the stream specs'): two looks a second apart, moved on.
    const streamTime = () =>
      stream.evaluate((s) => document.querySelector<HTMLVideoElement>(s)?.currentTime ?? -1, picture);
    const t0 = await streamTime();
    await expect
      .poll(async () => (await streamTime()) - t0, { message: 'the stream’s page plays the video' })
      .toBeGreaterThan(0.5);
    expect(openOutputs(app), 'one window a screen').toHaveLength(2);
    expect(await states(win), 'Screens says').toMatchObject({ [firstId]: 'showing', [secondId]: 'showing' });
    // Both screens' warm-ups over, none left warming, one at a time (O47): Side Hall, asked for while Main Hall warms,
    // waits for its end.
    const together = await oneAtATime(
      [
        { name: 'Main Hall', page: first, warmUp: (await said(first))?.warmUp ?? 'gone' },
        { name: 'Side Hall', page: second, warmUp: (await said(second))?.warmUp ?? 'gone' },
      ],
      'opened while the first warms',
    );
    evidence('opened while the first warms', {
      firstWhenAsked,
      secondWhenAsked,
      first: a,
      second: b,
      streamReadyMs,
      together,
      operator: await operatorGaps(win, from, Date.now()),
    });
    // Side Hall's page loaded again mid-video, as Main's watchdog loads a failing screen: the video again, in step,
    // with no warm-up of its own (warm-reload.spec.ts), and Main Hall never stops.
    const reloadAt = Date.now();
    await second.reload();
    const again = await drawsTheVideo(win, second, 'Side Hall loaded again', copies, reloadAt, waits);
    expect(again.warmUp, 'Side Hall loaded again: no warm-up left').toBe('done');
    expect(await warmUpBegun(second), 'Side Hall loaded again: no warm-up of its own').toBe(false);
    expect(await shown(first, OUT), 'Main Hall while Side Hall loads again').toBe('VIDEO');
    expect(openOutputs(app), 'one window a screen, loaded again').toHaveLength(2);
    evidence('Side Hall loaded again', { ...again, operator: await operatorGaps(win, reloadAt, Date.now()) });
  } finally {
    evidence('warm-ups', { log: warmUpLines(userData) });
    await app.close();
  }
});

test('a hall screen moved to another display and back while a video plays, and a screen that opened on the stage turned to the audience: each time one window, ready, drawing the video in step', async () => {
  test.setTimeout(300_000);
  const { app, win, userData } = await start();
  try {
    const mediaId = await videoUp(win);
    const picture = pictureOf(mediaId);
    const displays = await testDisplays(win);
    const [, one, two] = displays;
    if (!one || !two) throw new Error(`two pretend displays wanted: ${JSON.stringify(displays)}`);
    const openedAt = Date.now();
    let hallId = await setUpScreen(win, 'Main Hall', 1);
    const hallGroup = await groupOf(win, hallId);
    let hall = await pageOf(app, hallId, 'Main Hall');
    evidence(
      'Main Hall at first',
      await drawsTheVideo(
        win,
        hall,
        'Main Hall at first',
        [{ name: 'Main Hall', page: hall, selector: picture }],
        openedAt,
      ),
    );

    // Moved to the other display and back, as Screens moves a group: the other display given to it (a screen of its own,
    // a new window there, drawing the show in step with the one still up), then the first display's screen removed (its
    // window closes; the new one plays on).
    for (const [round, to] of [
      [1, two],
      [2, one],
    ] as const) {
      const was = { id: hallId, page: hall };
      const warmedBefore = hallWarmedWhole(userData);
      const at = Date.now();
      const addedId = await win.evaluate(
        async ({ group, display, was }) => {
          const d = (globalThis as PageGlobals).drashti;
          const r = await d.screens.assignDisplay(group, display, { coverOperator: true });
          if (!r.ok) return `refused: ${r.message}`;
          if ((await d.screens.pending()) !== null) await d.screens.keep();
          return r.snapshot.groups.find((g) => g.id === group)?.screens.find((s) => s.id !== was)?.id ?? '';
        },
        { group: hallGroup, display: to.id, was: was.id },
      );
      // A screen's id (a UUID), not the refusal's words.
      expect(addedId, `move ${String(round)}: the group given the other display`).toMatch(/^[0-9a-f-]{36}$/u);
      hall = await pageOf(app, addedId, `move ${String(round)}: Main Hall on the other display`);
      const added = await drawsTheVideo(
        win,
        hall,
        `move ${String(round)}: Main Hall on the other display`,
        [
          { name: 'Main Hall where it was', page: was.page, selector: picture },
          { name: 'Main Hall on the other display', page: hall, selector: picture },
        ],
        at,
      );
      const removedAt = Date.now();
      const removed = await win.evaluate(async (id) => {
        const d = (globalThis as PageGlobals).drashti;
        const r = await d.screens.removeScreen(id);
        if ((await d.screens.pending()) !== null) await d.screens.keep();
        return r.ok ? '' : r.message;
      }, was.id);
      expect(removed, `move ${String(round)}: the first display's screen removed`).toBe('');
      await expect
        .poll(() => was.page.isClosed(), {
          timeout: 20_000,
          message: `move ${String(round)}: its window closes`,
        })
        .toBe(true);
      hallId = addedId;
      // The moved screen plays on through it, in step, in its pixels: one window, on the display it was moved to.
      await inStep(
        [{ name: 'Main Hall moved', page: hall, selector: picture }],
        () => backgroundTiming(win),
        `move ${String(round)}: Main Hall moved`,
      );
      expect(await shown(hall, OUT), `move ${String(round)}: Main Hall moved, its pixels`).toBe('VIDEO');
      expect(await domLook(hall), `move ${String(round)}: Main Hall moved, its scene`).toBe('VIDEO');
      expect(openOutputs(app), `move ${String(round)}: one window`).toHaveLength(1);
      await expect
        .poll(
          () =>
            win.evaluate(
              async (id) =>
                (await (globalThis as PageGlobals).drashti.screens.get()).status.find(
                  (s) => s.screenId === id,
                )?.displayId ?? null,
              hallId,
            ),
          { message: `move ${String(round)}: on the display it was moved to` },
        )
        .toBe(to.id);
      evidence(`move ${String(round)}`, {
        ...added,
        ...(await drawnAtOnce(hall, warmedBefore, `move ${String(round)}: Main Hall on the other display`)),
        closeMs: Date.now() - removedAt,
        operator: await operatorGaps(win, at, Date.now()),
      });
    }

    // A screen that opened on the stage (no warm-up there: a stage screen draws none), turned to the audience mid-show.
    const stageGroup = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const created = await d.screens.createGroup('Side Stage');
      if (!created.ok) throw new Error(created.message);
      const group = created.snapshot.groups.find((g) => g.name === 'Side Stage');
      const set = await d.screens.setGroupRole(group?.id ?? '', 'stage');
      if (!set.ok) throw new Error(set.message);
      return group?.id ?? '';
    });
    const stageAssigned = await win.evaluate(
      async ({ group, display }) => {
        const d = (globalThis as PageGlobals).drashti;
        const r = await d.screens.assignDisplay(group, display, { coverOperator: true });
        if ((await d.screens.pending()) !== null) await d.screens.keep();
        return r.ok ? (r.snapshot.groups.find((g) => g.id === group)?.screens[0]?.id ?? '') : '';
      },
      { group: stageGroup, display: two.id },
    );
    expect(stageAssigned).not.toBe('');
    const side = await pageOf(app, stageAssigned, 'Side Stage');
    await outputReady(side);
    await expect.poll(async () => (await said(side))?.role).toBe('stage');
    await installLooks(side, OUT);
    const warmedBefore = hallWarmedWhole(userData);
    await recAll([side]);
    const turnedAt = Date.now();
    const roled = await win.evaluate(async (group) => {
      const r = await (globalThis as PageGlobals).drashti.screens.setGroupRole(group, 'audience');
      return r.ok ? '' : r.message;
    }, stageGroup);
    expect(roled).toBe('');
    await expect
      .poll(async () => (await said(side))?.role, { message: 'Side Stage now shows the audience picture' })
      .toBe('audience');
    const turned = await drawsTheVideo(
      win,
      side,
      'Side Stage turned to the audience',
      [
        { name: 'Main Hall', page: hall, selector: picture },
        { name: 'Side Stage', page: side, selector: picture },
      ],
      turnedAt,
    );
    const looks = (await stopAll([side]))[0] ?? [];
    const black = before(looks, (l) => isBlack(l) || l === 'NOSCENE');
    // The scene not drawn at all (NOSCENE): the black of a warm-up of its own, 5.5-5.7 s on a Mac before (bh-outputs).
    const unseen = before(looks, (l) => l === 'NOSCENE');
    const values = {
      ...turned,
      warmedBefore,
      samePage: !side.isClosed(),
      warmUpBegun: await warmUpBegun(side),
      blackBeforeVideo: black,
      sceneUnseen: unseen,
      looks: looks.slice(0, 12),
      operator: await operatorGaps(win, turnedAt, Date.now()),
    };
    evidence('stage turned to the audience', values);
    expect(values.samePage, 'Side Stage: the same window').toBe(true);
    if (warmedBefore) {
      // A hall screen here warmed up whole before: no warm-up of its own, its scene drawn at once, never black for one.
      expect(values, 'Side Stage turned to the audience: no warm-up of its own').toMatchObject({
        warmUpBegun: false,
        warmUp: 'not-needed',
      });
      expect(unseen.ms, 'Side Stage turned to the audience: ms its scene was not drawn').toBeLessThanOrEqual(
        STAGE_TO_AUDIENCE_UNSEEN_MS,
      );
    } else
      expect(values.warmUp, 'Side Stage turned to the audience: its own warm-up, beside the show').toMatch(
        WARMS,
      );
    expect(openOutputs(app), 'two windows: Main Hall and Side Stage').toHaveLength(2);
  } finally {
    evidence('warm-ups', { log: warmUpLines(userData) });
    await app.close();
  }
});

/** The pretend displays there are now (DRASHTI_TEST_DISPLAY_CHANGES): fewer, as a projector unplugged or turned off. */
const pretendDisplays = (app: ElectronApplication, n: number) =>
  app.evaluate((_electron, count) => {
    (globalThis as { drashtiTestDisplays?: (n: number) => void }).drashtiTestDisplays?.(count);
  }, n);

/** Whether each output window is shown, by its page's screen (Main's windows). */
const shownWindows = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .filter((w) => !w.isDestroyed() && w.webContents.getURL().includes('output.html'))
      .map((w) => w.isVisible()),
  );

test('a projector unplugged mid-video: back within its grace, the same page plays on in step; gone past it and back, a new window draws the video at once, in step; the other screen never stops', async () => {
  test.setTimeout(300_000);
  const launched = await launchApp({ ...ENV, DRASHTI_TEST_DISPLAY_CHANGES: '1' });
  const { app, userData } = launched;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await recordOperator(win);
    const mediaId = await videoUp(win);
    const picture = pictureOf(mediaId);
    const openedAt = Date.now();
    const stayId = await setUpScreen(win, 'Main Hall', 1);
    const sideId = await setUpScreen(win, 'Side Hall', 2);
    const stay = await pageOf(app, stayId, 'Main Hall');
    let side = await pageOf(app, sideId, 'Side Hall');
    const stayCopy: Copy = { name: 'Main Hall', page: stay, selector: picture };
    const both = () => [stayCopy, { name: 'Side Hall', page: side, selector: picture }];
    evidence(
      'Main Hall at first',
      await drawsTheVideo(win, stay, 'Main Hall at first', [stayCopy], openedAt),
    );
    evidence('Side Hall at first', await drawsTheVideo(win, side, 'Side Hall at first', both(), openedAt));
    await expect.poll(() => shownWindows(app)).toEqual([true, true]);

    // Side Hall's projector drops for a moment (its second pretend display goes) and comes back within the grace
    // (DISPLAY_DROP_MS, output-manager.ts): hidden, then shown again as the same page, never loaded again, in step.
    const loadedAt = await side.evaluate(() => performance.timeOrigin);
    const dropAt = Date.now();
    await pretendDisplays(app, 1);
    await expect
      .poll(() => shownWindows(app), { timeout: 5000, intervals: [50], message: 'Side Hall hidden' })
      .toEqual(expect.arrayContaining([false]));
    await inStep([stayCopy], () => backgroundTiming(win), 'Main Hall while Side Hall’s projector is gone');
    await pretendDisplays(app, 2);
    await expect
      .poll(() => shownWindows(app), { timeout: 5000, intervals: [50], message: 'Side Hall shown again' })
      .toEqual([true, true]);
    expect(side.isClosed(), 'Side Hall: the same window').toBe(false);
    expect(await side.evaluate(() => performance.timeOrigin), 'Side Hall: never loaded again').toBe(loadedAt);
    await inStep(both(), () => backgroundTiming(win), 'Side Hall back within its grace');
    expect(await shown(side, OUT), 'Side Hall back within its grace: its pixels').toBe('VIDEO');
    evidence('back within its grace', {
      backMs: Date.now() - dropAt,
      operator: await operatorGaps(win, dropAt, Date.now()),
    });

    // Gone past its grace (a projector turned off and on again): its window closes; back, a new window on it draws the
    // video at once (no warm-up of its own once a hall screen here warmed up whole) and in step. Main Hall plays on.
    const gone = side;
    const longAt = Date.now();
    await pretendDisplays(app, 1);
    await expect
      .poll(() => gone.isClosed(), { timeout: 30_000, message: 'Side Hall’s window closes past its grace' })
      .toBe(true);
    await inStep([stayCopy], () => backgroundTiming(win), 'Main Hall with Side Hall’s window closed');
    expect(await shown(stay, OUT), 'Main Hall with Side Hall’s window closed').toBe('VIDEO');
    const warmedBefore = hallWarmedWhole(userData);
    const backAt = Date.now();
    await pretendDisplays(app, 2);
    side = await pageOf(app, sideId, 'Side Hall back after its grace');
    const back = await drawsTheVideo(win, side, 'Side Hall back after its grace', both(), backAt);
    const atOnce = await drawnAtOnce(side, warmedBefore, 'Side Hall back after its grace');
    expect(openOutputs(app), 'one window a screen').toHaveLength(2);
    expect(await states(win), 'Screens says').toMatchObject({ [stayId]: 'showing', [sideId]: 'showing' });
    evidence('back after its grace', {
      goneMs: backAt - longAt,
      ...back,
      ...atOnce,
      operator: await operatorGaps(win, longAt, Date.now()),
    });
  } finally {
    evidence('warm-ups', { log: warmUpLines(userData) });
    await app.close();
  }
});
