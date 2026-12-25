import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import { DEFAULT_TIMER_LOOK } from '../../../src/shared/messages-and-timers/timer-look';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';
import { drawPicture, goLive, makeSlides, plain } from '../helpers/shows/placeholder-slides';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * The hall's screens wait for a slide's pictures, as the stream's page does (Session 59, X19; the owner's decision
 * Q58-52): a slide never shows there before its pictures can be drawn: not the slide it first draws, nor a jump to one
 * it has not loaded ahead. Every picture here comes 1.5 s late, as from a slow disk (DRASHTI_TEST_MEDIA_DELAY_MS). A
 * picture loaded ahead (Next's, by the screen's Preloader) adds no wait.
 */

const DELAY_MS = 1500;

interface HallFrame {
  /** When the screen drew it (its performance.now()). */
  t: number;
  /** The pictures shown on a slide while they could not be drawn yet (their addresses' last part), if any. */
  bad: string;
  /** A slide cut in that still waits for its pictures (what was up before stays). */
  waiting: boolean;
  /** The words of every slide on screen in it. */
  shown: string;
}

/** The hall screen keeps a line for every frame it draws, from when this runs in its page. */
function frameWatcher(): void {
  const frames: { t: number; bad: string; waiting: boolean; shown: string }[] = [];
  (globalThis as unknown as { drashtiTestHallFrames?: typeof frames }).drashtiTestHallFrames = frames;
  const tick = () => {
    const bad: string[] = [];
    for (const img of document.querySelectorAll<HTMLImageElement>(
      '[data-layer="slide"] [data-slide-in] img, [data-layer="slide"] [data-slide-out] img',
    )) {
      if (img.complete) continue;
      const slide = img.closest<HTMLElement>('[data-slide-in], [data-slide-out]');
      if (slide && getComputedStyle(slide).opacity !== '0') bad.push(img.src.split('/').pop() ?? '?');
    }
    // The words of every slide on screen now (one whose opacity is 0 shows nothing).
    const shown = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-layer="slide"] [data-slide-in], [data-layer="slide"] [data-slide-out]',
      ),
    ]
      .filter((slide) => getComputedStyle(slide).opacity !== '0')
      .map((slide) => slide.textContent)
      .join(' | ');
    frames.push({
      t: performance.now(),
      bad: bad.join(','),
      waiting:
        document.querySelector('[data-layer="slide"][data-fading="true"]:not([data-fade-start])') !== null,
      shown,
    });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** From now on, the hall screen keeps a line for every frame it draws. */
async function watchFrames(hall: Page): Promise<void> {
  await hall.evaluate(frameWatcher);
}

const hallNow = (hall: Page) => hall.evaluate(() => performance.now());
const framesSince = (hall: Page, from: number) =>
  hall.evaluate(
    (from) =>
      ((globalThis as unknown as { drashtiTestHallFrames?: HallFrame[] }).drashtiTestHallFrames ?? []).filter(
        (f) => f.t >= from,
      ),
    from,
  );

/** The hall screen shows slide n's words with its picture, whole. */
async function whole(hall: Page, words: string): Promise<void> {
  await expect(hall.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0, { timeout: 20_000 });
  await expect(hall.locator('[data-layer="slide"] [data-slide-in]')).toContainText(words);
  await expect
    .poll(() =>
      hall.evaluate(() =>
        Array.from(
          document.querySelectorAll<HTMLImageElement>('[data-layer="slide"] [data-slide-in] img'),
        ).every((img) => img.complete),
      ),
    )
    .toBe(true);
}

test('a hall screen never shows a slide before its pictures can be drawn: the first, and a jump to one not loaded ahead (X19)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MEDIA_DELAY_MS: String(DELAY_MS),
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hall-pictures-'));
  const colours = ['32,64,96', '96,32,64', '64,96,32', '96,96,32', '32,96,96'];
  const files: string[] = [];
  for (const [n, rgb] of colours.entries())
    files.push(await drawPicture(win, join(dir, `Placeholder hall picture ${String(n)}.png`), plain(rgb)));
  const ids = await importAndGetIds(win, files);
  const words = ids.map((_, n) => `Placeholder hall words ${String(n)}`);
  const id = await makeSlides(
    win,
    'Placeholder hall pictures',
    ids.map((picture, n) => ({ picture, words: words[n] ?? '' })),
    { kind: 'cut', durationMs: 0 },
  );
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await watchFrames(hall);
  const lines: string[] = [];
  let shownBad = 0;
  const step = async (n: number, what: string) => {
    const from = await hallNow(hall);
    await goLive(win, id, n);
    await whole(hall, words[n] ?? '');
    const frames = await framesSince(hall, from);
    const bad = frames.filter((f) => f.bad !== '');
    shownBad += bad.length;
    lines.push(
      `${what}: ${String(frames.length)} frames, ${String(frames.filter((f) => f.waiting).length)} waiting, ` +
        `${String(bad.length)} with a picture not drawn${bad[0] ? ` (from ${String(Math.round(bad[0].t - from))} ms: ${bad[0].bad})` : ''}`,
    );
    return frames;
  };
  // The first slide, from nothing: its picture 1.5 s late.
  await step(0, 'the first slide');
  // A jump to a slide not loaded ahead (Next's is slide 1): its picture 1.5 s late too. Meanwhile the slide before
  // stays up whole (h-review L8: never a blank wait).
  const jump = await step(3, 'a jump to slide 3');
  const waits = jump.filter((f) => f.waiting);
  expect(waits.length, `the jump waited for its picture: ${lines.join('; ')}`).toBeGreaterThan(0);
  expect(
    waits.filter((f) => !f.shown.includes(words[0] ?? '?')).map((f) => f.shown),
    'frames of the wait not showing the slide before',
  ).toEqual([]);
  expect(shownBad, `a slide shown before its pictures could be drawn: ${lines.join('; ')}`).toBe(0);

  // Next's picture loaded ahead (slide 4's): the cut to it waits for nothing.
  await expect(hall.locator(`[data-preload="${ids[4] ?? ''}"][data-state="ready"]`)).toHaveCount(1, {
    timeout: 20_000,
  });
  const ahead = await step(4, 'Next to slide 4, loaded ahead');
  expect(
    ahead.filter((f) => f.waiting).length,
    `a slide loaded ahead waited for its pictures: ${lines.join('; ')}`,
  ).toBe(0);
  expect(shownBad, lines.join('; ')).toBe(0);

  // The screen opened again onto the slide up (a reload, as after a crash): its first draw waits for the picture,
  // 1.5 s late again, never showing the slide without it (h-review L8: firstShowing on a hall screen).
  await hall.addInitScript(frameWatcher);
  await hall.reload();
  await outputReady(hall);
  await whole(hall, words[4] ?? '');
  const again = await framesSince(hall, 0);
  expect(again.length, 'the reloaded screen drew frames').toBeGreaterThan(0);
  expect(
    again.filter((f) => f.bad !== '').map((f) => f.bad),
    'the reloaded screen showed the slide before its picture could be drawn',
  ).toEqual([]);
  await app.close();
});

interface SeenFrame {
  t: number;
  /** What could be seen in it: the chosen wallpaper, a background, a slide with its picture; '' for black. */
  seen: string;
  /** A slide up that still waits for its picture. */
  waiting: boolean;
  /** Black-out, the Wallpaper button's or a timer's own wallpaper over it all; '' for none. */
  cover: string;
  /** The words of every slide that could be seen but for a cover. */
  words: string;
}

/** Frames told in a line: each stretch of the same, what was seen in it and for how long. */
function told(frames: readonly SeenFrame[]): string {
  const stretches: { is: string; from: number; to: number }[] = [];
  for (const f of frames) {
    const is = `${f.seen || 'black'}${f.waiting ? ' (a slide waits)' : ''}`;
    const last = stretches.at(-1);
    if (last?.is === is) last.to = f.t;
    else stretches.push({ is, from: f.t, to: f.t });
  }
  return stretches.map((s) => `${s.is} ${String(Math.round(s.to - s.from))} ms`).join(', then ');
}

/** From when this runs in the hall's page: what could be seen in every frame it draws. */
function seenWatcher(): void {
  const frames: { t: number; seen: string; waiting: boolean; cover: string; words: string }[] = [];
  (globalThis as unknown as { drashtiTestSeen?: typeof frames }).drashtiTestSeen = frames;
  const visible = (el: Element): boolean => {
    for (let at: Element | null = el; at; at = at.parentElement) {
      const s = getComputedStyle(at);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const drawn = (where: string) =>
    [...document.querySelectorAll(where)].some(
      (el) =>
        (el instanceof HTMLImageElement
          ? el.complete && el.naturalWidth > 0
          : el instanceof HTMLVideoElement && el.readyState >= 2) && visible(el),
    );
  const tick = () => {
    frames.push({
      t: performance.now(),
      seen: [
        drawn('[data-testid="wallpaper-picture"] img') ? 'wallpaper' : '',
        drawn('[data-bg-slot], [data-bg-slot] video, [data-bg-slot] img') ? 'background' : '',
        drawn('[data-layer="slide"] img') ? 'slide' : '',
      ]
        .filter(Boolean)
        .join('+'),
      waiting:
        document.querySelector('[data-layer="slide"][data-fading="true"]:not([data-fade-start])') !== null,
      cover: document.querySelector('[data-testid="blackout"]')
        ? 'blackout'
        : document.querySelector('[data-testid="wallpaper"]')
          ? 'wallpaper'
          : document.querySelector('[data-wallpaper-backdrop]')
            ? 'timer'
            : '',
      words: [...document.querySelectorAll('[data-slide-in], [data-slide-out]')]
        .filter(visible)
        .map((slide) => slide.textContent)
        .join(' | '),
    });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

test('what the hall shows stays until a slide put up can draw its picture, never black between: over the wallpaper, under the Wallpaper button, over a video, by a cut and by a dissolve, and with the slide taken off again meanwhile (alpha.31)', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MEDIA_DELAY_MS: String(DELAY_MS),
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hall-stays-'));
  const files: string[] = [];
  for (let n = 0; n < 17; n++)
    files.push(
      await drawPicture(
        win,
        join(dir, `Placeholder picture ${String(n)}.png`),
        plain(`${String(60 + n * 8)},${String(200 - n * 8)},90`),
      ),
    );
  const film = await makeTestVideo(win, join(dir, 'Placeholder film.webm'), { seconds: 4 });
  const [video = '', wall = '', ...ids] = await importAndGetIds(win, [film, ...files]);
  await win.evaluate(async (wall) => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.wallpapers.add([wall], null);
    if (!added.ok) throw new Error(added.message);
    const chosen = await d.wallpapers.choose(added.ids[0] ?? null);
    if (!chosen.ok) throw new Error(chosen.message);
  }, wall);
  const slides = (name: string, from: number, transition: Parameters<typeof makeSlides>[3]) =>
    makeSlides(
      win,
      name,
      ids.slice(from, from + 8).map((picture, n) => ({ picture, words: `${name} ${String(n)}` })),
      transition,
    );
  const cut = await slides('Placeholder cut', 0, { kind: 'cut', durationMs: 0 });
  const dissolve = await slides('Placeholder dissolve', 8, { kind: 'dissolve', durationMs: 400 });
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await hall.evaluate(seenWatcher);
  const frames = (from: number) =>
    hall.evaluate(
      (from) =>
        (globalThis as unknown as { drashtiTestSeen: SeenFrame[] }).drashtiTestSeen.filter(
          (f) => f.t >= from,
        ),
      from,
    );
  const now = () =>
    hall.evaluate(() => (globalThis as unknown as { drashtiTestSeen: SeenFrame[] }).drashtiTestSeen.at(-1));
  const until = (seen: string) =>
    expect.poll(now, { timeout: 20_000, message: seen }).toMatchObject({ seen, waiting: false });
  const send = (command: EngineCommand) =>
    win.evaluate(async (c) => {
      const said = await (globalThis as PageGlobals).drashti.engine.dispatch(c);
      if (!said.ok) throw new Error(said.message);
    }, command);
  const clear = async () => {
    await send({ type: 'clearAll' });
    await until('wallpaper');
  };
  /**
   * The slide `run` puts up, until the hall shows it: it waited, and no frame was black; by a dissolve, which comes in
   * from black, no frame of the wait.
   */
  const stays = async (what: string, run: () => Promise<unknown>, by: 'cut' | 'dissolve' = 'cut') => {
    const from = await hallNow(hall);
    await run();
    await until('slide');
    const all = await frames(from);
    const waited = all.filter((f) => f.waiting);
    expect(waited.length, `${what}: its picture came late`).toBeGreaterThan(5);
    const black = all.filter((f) => f.seen === '' && (by === 'cut' || f.waiting));
    expect
      .soft(
        `${String(black.length)} black frames of ${String(waited.length)} waited`,
        `${what}: over ${String(Math.round((black.at(-1)?.t ?? 0) - (black[0]?.t ?? 0)))} ms`,
      )
      .toBe(`0 black frames of ${String(waited.length)} waited`);
    return waited;
  };

  await until('wallpaper');
  // Not one of these pictures is Next's as it goes up, so none is loaded ahead.
  await stays('a cut over the wallpaper', () => goLive(win, cut, 2));
  await clear();
  await stays('a dissolve over the wallpaper', () => goLive(win, dissolve, 2), 'dissolve');
  await clear();

  // The Wallpaper button's own: it goes as the slide goes up, and never shows the slide it hid.
  await stays('a slide first', () => goLive(win, cut, 5));
  await send({ type: 'toggleWallpaper' });
  await expect.poll(async () => (await now())?.seen).toContain('wallpaper');
  /** Every frame since `from`, the change itself too, until it is over: none shows the slide a cover hid. */
  const neverBack = async (what: string, from: number, hid: string, comes: string) => {
    await expect(hall.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
    const open = (await frames(from)).filter((f) => f.cover === '');
    expect(open.filter((f) => f.words.includes(comes)).length, `${what}: frames of it`).toBeGreaterThan(5);
    expect
      .soft(open.filter((f) => f.words.includes(hid)).length, `${what}: frames showing what was hidden`)
      .toBe(0);
  };
  const pressed = await hallNow(hall);
  const covered = await stays(
    'a dissolve under the Wallpaper button',
    () => goLive(win, dissolve, 5),
    'dissolve',
  );
  expect(
    covered.filter((f) => !f.seen.includes('wallpaper')).length,
    'frames of the wait showing the slide the Wallpaper hid',
  ).toBe(0);
  await neverBack('under the Wallpaper button', pressed, 'Placeholder cut 5', 'Placeholder dissolve 5');
  // The same under Black-out, to a slide whose picture is loaded and to one whose picture comes late.
  for (const [hid, comes] of [
    [5, 2],
    [2, 4],
  ] as const) {
    await send({ type: 'setBlackout', on: true });
    await expect.poll(async () => (await now())?.cover).toBe('blackout');
    const from = await hallNow(hall);
    await goLive(win, dissolve, comes);
    const words = `Placeholder dissolve ${String(comes)}`;
    await expect
      .poll(now, { timeout: 20_000 })
      .toMatchObject({ waiting: false, cover: '', words: expect.stringContaining(words) });
    await neverBack(`under Black-out, to slide ${String(comes)}`, from, `dissolve ${String(hid)}`, words);
  }
  await clear();

  // Another slide sent before that one could be drawn: the cover stays for it too.
  await goLive(win, cut, 2);
  await until('slide');
  await send({ type: 'toggleWallpaper' });
  await expect.poll(async () => (await now())?.seen).toContain('wallpaper');
  const hurried = await hallNow(hall);
  await goLive(win, dissolve, 0);
  await expect.poll(async () => (await now())?.waiting).toBe(true);
  await goLive(win, cut, 0);
  await until('slide');
  const waitedTwice = (await frames(hurried)).filter((f) => f.waiting);
  expect(waitedTwice.length, 'both pictures came late').toBeGreaterThan(5);
  expect(
    waitedTwice.filter((f) => !f.seen.includes('wallpaper')).length,
    `frames showing the slide the Wallpaper hid, of ${String(waitedTwice.length)}, as two slides were sent one after the other`,
  ).toBe(0);
  await clear();

  // Oops, from a video that took the slide's place: the video goes and the slide comes back in one change.
  await goLive(win, cut, 2);
  await until('slide');
  await send({
    type: 'setBackground',
    background: { kind: 'media', mediaId: video, media: 'video', fit: 'fill', loop: true },
    slideOff: true,
  });
  await until('background');
  const oops = await hallNow(hall);
  await send({ type: 'oops' });
  await until('slide');
  expect(
    (await frames(oops)).filter((f) => f.seen === '').length,
    'black frames as Oops brought it back',
  ).toBe(0);
  await clear();

  // A video up, then a slide: whatever the show does with the video, the hall is never black for the wait.
  await send({
    type: 'setBackground',
    background: { kind: 'media', mediaId: video, media: 'video', fit: 'fill', loop: true },
  });
  await expect.poll(async () => (await now())?.seen, { timeout: 20_000 }).toContain('background');
  const overVideo = await hallNow(hall);
  await goLive(win, cut, 7);
  await expect.poll(async () => (await now())?.seen, { timeout: 20_000 }).toContain('slide');
  expect(
    (await frames(overVideo)).filter((f) => f.seen === '').length,
    'black frames as a slide went up over a video',
  ).toBe(0);
  await clear();

  // Taken off again while its picture is still on its way: the wallpaper never left.
  const from = await hallNow(hall);
  await goLive(win, dissolve, 7);
  await expect.poll(async () => (await now())?.waiting).toBe(true);
  await send({ type: 'clearLayer', layer: 'slide' });
  await expect.poll(async () => (await now())?.waiting).toBe(false);
  await until('wallpaper');
  expect(
    (await frames(from)).filter((f) => f.seen !== 'wallpaper').length,
    'frames without the wallpaper as a waiting slide was taken off',
  ).toBe(0);

  await app.close();
});

test('the hall and the stream never show black, nor what a cover hid, while a slide waits for its picture: by Oops and by Back with a video taken off in the same change, under Black-out, with Next pressed again, and with a picture-in-picture box up (alpha.31)', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MEDIA_DELAY_MS: String(DELAY_MS),
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hall-keeps-'));
  const files: string[] = [];
  for (let n = 0; n < 16; n++)
    files.push(
      await drawPicture(
        win,
        join(dir, `Placeholder picture ${String(n)}.png`),
        plain(`${String(60 + n * 8)},${String(200 - n * 8)},90`),
      ),
    );
  // Long: it plays once in the playlist below, and is still up when both pages have been opened again.
  const film = await makeTestVideo(win, join(dir, 'Placeholder film.webm'), { seconds: 60 });
  const [video = '', wall = '', boxed = '', ...ids] = await importAndGetIds(win, [film, ...files]);
  await win.evaluate(async (wall) => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.wallpapers.add([wall], null);
    if (!added.ok) throw new Error(added.message);
    const chosen = await d.wallpapers.choose(added.ids[0] ?? null);
    if (!chosen.ok) throw new Error(chosen.message);
  }, wall);
  const word = (n: number) => `Placeholder keeps ${String(n)}.`;
  const deck = await makeSlides(
    win,
    'Placeholder keeps',
    ids.map((picture, n) => ({ picture, words: word(n) })),
    { kind: 'cut', durationMs: 0 },
  );
  // A playlist of one slide and then the video: Next puts the video up in the slide's place, Back the slide in its.
  const one = await makeSlides(win, 'Placeholder keeps one', [{ picture: ids[12] ?? '', words: word(12) }], {
    kind: 'cut',
    durationMs: 0,
  });
  const playlist = await win.evaluate(
    async ({ one, video }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create('Placeholder keeps playlist', null, false);
      if (!made.ok) throw new Error(made.message);
      const id = made.ids[0] ?? '';
      const added = await d.playlists.addItems(id, null, [
        { kind: 'presentation', presentationId: one },
        { kind: 'media', mediaId: video },
      ]);
      if (!added.ok) throw new Error(added.message);
      return { id, first: added.ids[0] ?? '' };
    },
    { one, video },
  );
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  // The stream's page in its Slides layout, which draws the hall's picture (the Camera layout draws no wallpaper).
  await win.getByTestId('open-stream').click();
  const stream = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
  const streamReady = () =>
    expect(stream.getByTestId('program-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 60_000 });
  await streamReady();
  await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
  await expect(stream.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
  const pages = { hall, stream };
  for (const page of Object.values(pages)) {
    await page.addInitScript(seenWatcher);
    await page.evaluate(seenWatcher);
  }

  const send = (command: EngineCommand) =>
    win.evaluate(async (c) => {
      const said = await (globalThis as PageGlobals).drashti.engine.dispatch(c);
      if (!said.ok) throw new Error(said.message);
    }, command);
  const last = (page: Page) =>
    page.evaluate(() => (globalThis as unknown as { drashtiTestSeen: SeenFrame[] }).drashtiTestSeen.at(-1));
  /** Both show this, and no slide waits. */
  const both = async (what: Partial<SeenFrame>, words = '') => {
    for (const [name, page] of Object.entries(pages))
      await expect
        .poll(() => last(page), { timeout: 20_000, message: `${name}: ${JSON.stringify(what)} ${words}` })
        .toMatchObject({ waiting: false, cover: '', words: expect.stringContaining(words), ...what });
  };
  /** The frames each page drew from just before `run` until it shows slide `n`; each waited for the picture. */
  const until = async (what: string, n: number, run: () => Promise<unknown>) => {
    const from = { hall: await hallNow(hall), stream: await hallNow(stream) };
    await run();
    await both({ seen: 'slide' }, word(n));
    const got: { name: string; all: SeenFrame[]; waited: SeenFrame[] }[] = [];
    for (const [name, page] of Object.entries(pages)) {
      const all = await page.evaluate(
        (from) =>
          (globalThis as unknown as { drashtiTestSeen: SeenFrame[] }).drashtiTestSeen.filter(
            (f) => f.t >= from,
          ),
        from[name as keyof typeof from],
      );
      const waited = all.filter((f) => f.waiting);
      expect(waited.length, `${what}, ${name}: its picture came late: ${told(all)}`).toBeGreaterThan(5);
      got.push({ name: `${what}, ${name}`, all, waited });
    }
    return got;
  };
  const noBlack = (got: { name: string; all: SeenFrame[] }[]) => {
    for (const { name, all } of got)
      expect
        .soft(all.filter((f) => f.seen === '').length, `${name}: black frames of ${String(all.length)}`)
        .toBe(0);
  };
  const clear = async () => {
    await send({ type: 'clearAll' });
    await both({ seen: 'wallpaper' });
  };
  /** Each page opened again onto the video, nothing it drew before kept: the slide's picture comes late again. */
  const openedAgain = async () => {
    for (const page of Object.values(pages)) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await page.reload();
    }
    await outputReady(hall);
    await streamReady();
    await both({ seen: 'background' });
  };
  await both({ seen: 'wallpaper' });

  // A video in a slide's place, then Oops: the slide back and the video off in one change.
  await until('a slide', 2, () => goLive(win, deck, 2));
  await send({
    type: 'setBackground',
    background: { kind: 'media', mediaId: video, media: 'video', fit: 'fill', loop: true },
    slideOff: true,
  });
  await both({ seen: 'background' });
  await openedAgain();
  noBlack(await until('Oops', 2, () => send({ type: 'oops' })));
  await clear();

  // Next to a video in the playlist, then Back: the same by the show's own keys.
  await until('a playlist slide', 12, () =>
    send({ type: 'playItem', playlistId: playlist.id, itemId: playlist.first }),
  );
  await send({ type: 'next' });
  await both({ seen: 'background' });
  await openedAgain();
  noBlack(await until('Back', 12, () => send({ type: 'back' })));
  await clear();

  // Black-out over a slide, taken off by another, and by a third pressed while that one waits: black until the last is
  // drawn, never the slide it hid.
  await until('a slide to hide', 4, () => goLive(win, deck, 4));
  await send({ type: 'setBlackout', on: true });
  await both({ cover: 'blackout' });
  for (const { name, all } of await until('under Black-out', 9, async () => {
    await goLive(win, deck, 7);
    for (const page of Object.values(pages))
      await expect.poll(async () => (await last(page))?.waiting, { timeout: 20_000 }).toBe(true);
    await goLive(win, deck, 9);
  }))
    expect
      .soft(
        all
          .filter((f) => f.cover === '' && (!f.words.includes(word(9)) || f.words.includes(word(4))))
          .map((f) => f.words),
        `${name}: frames showing what Black-out hid`,
      )
      .toEqual([]);
  await clear();

  // A picture in the box over the wallpaper: the wallpaper stays behind it until the slide is drawn.
  await send({ type: 'showPip', source: { kind: 'media', mediaId: boxed } });
  for (const page of Object.values(pages))
    await expect(page.getByTestId('scene')).toHaveAttribute('data-pip', 'up', { timeout: 20_000 });
  noBlack(await until('with a box up', 11, () => goLive(win, deck, 11)));
  await app.close();
});

test('the chosen wallpaper is there at once, never black before it: as a slide or a background is taken off, at Clear all, under the Wallpaper button, behind a timer and at its end, and as another is chosen (alpha.31)', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MEDIA_DELAY_MS: String(DELAY_MS),
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hall-wallpaper-'));
  const files: string[] = [];
  for (const [n, rgb] of ['120,80,40', '32,64,96', '96,32,64', '64,96,32', '96,96,32'].entries())
    files.push(await drawPicture(win, join(dir, `Placeholder picture ${String(n)}.png`), plain(rgb)));
  const [first = '', second = '', ...ids] = await importAndGetIds(win, files);
  const papers = await win.evaluate(
    async (ids) => {
      const { wallpapers } = (globalThis as PageGlobals).drashti;
      const added = await wallpapers.add(ids, null);
      if (!added.ok) throw new Error(added.message);
      return added.ids;
    },
    [first, second],
  );
  const choose = (at: number) =>
    win.evaluate(async (id) => {
      const chosen = await (globalThis as PageGlobals).drashti.wallpapers.choose(id);
      if (!chosen.ok) throw new Error(chosen.message);
    }, papers[at] ?? null);
  await choose(0);
  const cut = await makeSlides(
    win,
    'Placeholder over it',
    ids.map((picture, n) => ({ picture, words: `Placeholder over it ${String(n)}` })),
    { kind: 'cut', durationMs: 0 },
  );
  const timers = await win.evaluate(async (usual) => {
    const d = (globalThis as PageGlobals).drashti;
    const make = async (name: string, look: Partial<typeof usual>) => {
      const made = await d.timers.create({
        name,
        kind: 'countdown',
        durationMs: 3000,
        targetTime: null,
        allowsOverrun: false,
        look: { ...usual, place: 'full', ...look },
      });
      if (!made.ok) throw new Error(made.message);
      return made.id;
    };
    return {
      over: await make('Placeholder over the wallpaper', { over: 'wallpaper' }),
      ends: await make('Placeholder ends in the wallpaper', { over: 'content', atZero: 'wallpaper' }),
    };
  }, DEFAULT_TIMER_LOOK);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await hall.evaluate(seenWatcher);
  const now = () =>
    hall.evaluate(() => (globalThis as unknown as { drashtiTestSeen: SeenFrame[] }).drashtiTestSeen.at(-1));
  const send = (command: EngineCommand) =>
    win.evaluate(async (c) => {
      const said = await (globalThis as PageGlobals).drashti.engine.dispatch(c);
      if (!said.ok) throw new Error(said.message);
    }, command);
  const cdp = await hall.context().newCDPSession(hall);
  /** `run`, until the wallpaper's picture is what the hall shows: none of its frames black, nor a cover with nothing on it. */
  const atOnce = async (what: string, run: () => Promise<unknown>, cover = '') => {
    // What nothing on this page holds any more goes from its memory.
    await cdp.send('HeapProfiler.collectGarbage');
    const from = await hallNow(hall);
    await run();
    await expect
      .poll(now, { timeout: 20_000, message: what })
      .toMatchObject({ seen: expect.stringContaining('wallpaper'), cover });
    const all = await hall.evaluate(
      (from) =>
        (globalThis as unknown as { drashtiTestSeen: SeenFrame[] }).drashtiTestSeen.filter(
          (f) => f.t >= from,
        ),
      from,
    );
    const black = all.filter((f) => f.seen === '' || (f.cover !== '' && !f.seen.includes('wallpaper')));
    expect
      .soft(
        `${String(black.length)} black frames over ${String(Math.round((black.at(-1)?.t ?? 0) - (black[0]?.t ?? 0)))} ms`,
        what,
      )
      .toBe('0 black frames over 0 ms');
  };
  const slide = async (n: number) => {
    await goLive(win, cut, n);
    await expect.poll(now, { timeout: 20_000 }).toMatchObject({ seen: 'slide', waiting: false, cover: '' });
  };
  const timer = async (timerId: string) => {
    await send({ type: 'startTimer', timerId });
    await send({ type: 'showAudienceTimer', timerId });
  };

  await expect.poll(now, { timeout: 20_000 }).toMatchObject({ seen: 'wallpaper' });
  await slide(0);
  await atOnce('a slide taken off', () => send({ type: 'clearLayer', layer: 'slide' }));
  await slide(1);
  await atOnce('Clear all', () => send({ type: 'clearAll' }));
  await send({
    type: 'setBackground',
    background: { kind: 'media', mediaId: ids[0] ?? '', media: 'image', fit: 'fill', loop: true },
  });
  await expect.poll(now, { timeout: 20_000 }).toMatchObject({ seen: 'background' });
  await atOnce('a background taken off', () => send({ type: 'clearLayer', layer: 'background' }));
  await slide(2);
  await atOnce('the Wallpaper button', () => send({ type: 'toggleWallpaper' }), 'wallpaper');
  await send({ type: 'clearAll' });
  await slide(0);
  await atOnce('a timer over the wallpaper, with a slide up', () => timer(timers.over), 'timer');
  await send({ type: 'clearAll' });
  await slide(1);
  await atOnce('a timer that ends in the wallpaper, over a slide', () => timer(timers.ends), 'timer');
  await send({ type: 'clearAll' });
  await expect.poll(now, { timeout: 20_000 }).toMatchObject({ seen: 'wallpaper', cover: '' });
  await atOnce('another wallpaper chosen', async () => {
    await choose(1);
    await expect(hall.locator(`[data-wallpaper="${papers[1] ?? ''}"]`)).toBeVisible({ timeout: 20_000 });
    await expect(hall.locator(`[data-wallpaper="${papers[0] ?? ''}"]`)).toHaveCount(0);
  });
  await app.close();
});
