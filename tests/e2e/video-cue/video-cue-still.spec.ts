import { consoleColumn } from '../helpers/seeing/console-columns';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueReady, setupVideoCue } from '../helpers/shows/video-cue-helpers';
import { CI_WINDOW, liveColumnToTop, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from '../helpers/seeing/live-tools';

/*
 * The cued video's card and the live zoom's buttons never move LIVE's picture or Next, Back and Oops (alpha.24, lead 2's
 * cuestill; the joined-tree hands-on's row 7, a25 list item 27). Until alpha.24, in Pro Mode, Cue brought the card in
 * above the LIVE picture, so the picture, Next, Back and Oops jumped some 66 px down until Go, right where the
 * operator's hand is; and in Pro and Simple Mode a picture going up brought + / − / Reset in between the picture and
 * Next and Back, pushing them 36 px. Now both sit under Next and Back (under Oops in Pro Mode) and the time bars, so
 * nothing above them moves at any frame as either comes or goes, at CI's 1024 × 645 and at 1410 × 900, the bars' Pause
 * neither; the card's Go and Cancel are the keyboard's next stops after Oops (the bars' own first while something
 * plays); and Go stays in sight at 1024 × 645 with a video's bar up and every section open. Placeholder words and
 * generated media only.
 *
 * alpha.28 UI P5 (the owner's "B, picture below"): Oops is beside the LIVE word, above the picture, and Up next's line
 * under Next and Back, so the card's Go and Cancel are the keyboard's next stops after Next (Up next's line has no stop
 * of its own with Help off and no picture up; the bars' own first while something plays).
 *
 * alpha.29, Pro Mode (the arranged LIVE in its own grid slot, 2d2aa5976 "Build live monitor and canonical arranged tool
 * host", d10581c36): LIVE is the program, Up next, LIVE's warning lines, then Back · Next · Oops in one row
 * (BUILD-SPEC.md §1); the time bars and the cued video's card under them; the open tool in its own slot under LIVE, and
 * the Sound desk with the levels fixed at the column's foot (CHANGES-29 Layout §6, BUILD-SPEC.md §5). So the card's Go
 * and Cancel are the keyboard's next stops after Next and Oops, and the levels come after the time bars at every height.
 * Simple Mode keeps alpha.28's LIVE column (CHANGES-29 Layout §9).
 */

interface StillWatch {
  cueStillWatch?: (stop?: boolean) => { looks: number; moved: string[] };
}

const OWNERS_WINDOW = { width: 1410, height: 900 } as const;
const SIZES = [CI_WINDOW, OWNERS_WINDOW] as const;

/** What must never move: the LIVE picture, Back, Next and (Pro Mode's) Oops. */
const stillOf = (mode: 'pro' | 'simple') =>
  [
    '[data-testid="live-preview"]',
    '[data-testid="show-back"]',
    '[data-testid="show-next"]',
    ...(mode === 'pro' ? ['[data-testid="show-oops"]'] : []),
  ].join(', ');

const sizeName = (size: { width: number; height: number }) =>
  `${String(size.width)} × ${String(size.height)}`;

/** The placeholder presentation's first slide up, then its second, as in a show: Back and Oops can act. */
const slidesUp = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    if (!p) throw new Error('no placeholder presentation');
    await d.engine.dispatch({ type: 'goLive', presentationId: p.id, slideIndex: 0 });
    await d.engine.dispatch({ type: 'goLive', presentationId: p.id, slideIndex: 1 });
  });

/** Where each still part is now, to the hundredth of a pixel, named by its test id and its place in the page. */
const stillParts = (win: Page, selector: string) =>
  win.evaluate((selector) => {
    const out: string[] = [];
    document.querySelectorAll(selector).forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const id = el.getAttribute('data-testid') ?? el.tagName.toLowerCase();
      out.push(
        `${String(i)} ${id}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`,
      );
    });
    return out;
  }, selector);

/** The still parts once the window has settled at its size and mode: the same at two looks a second apart. */
async function settledStill(win: Page, selector: string, where: string): Promise<string[]> {
  let last: string[] = [];
  await expect
    .poll(
      async () => {
        const now = await stillParts(win, selector);
        const same = now.length > 0 && JSON.stringify(now) === JSON.stringify(last);
        last = now;
        return same;
      },
      { message: `${where}: the window settles`, intervals: [1000] },
    )
    .toBe(true);
  return last;
}

/**
 * Watch the still parts at every frame (and every 16 ms between) from now until `stopWatching`: each part not exactly
 * where it was, or gone, with where it went and whether the LIVE block stood then (the first 20).
 */
const startWatching = (win: Page, selector: string) =>
  win.evaluate((selector) => {
    const parts = [...document.querySelectorAll(selector)].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const at = (el: Element) => {
      if (!el.isConnected) return 'gone';
      const r = el.getBoundingClientRect();
      return `${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`;
    };
    const first = parts.map(at);
    const moved: string[] = [];
    let looks = 0;
    const look = () => {
      looks += 1;
      const stands = document.querySelector('[data-testid="live-column"]')?.getAttribute('data-still') ?? '?';
      parts.forEach((el, i) => {
        const now = at(el);
        const was = first[i] ?? '';
        const line = `${el.getAttribute('data-testid') ?? el.tagName.toLowerCase()} #${String(i)}: ${was} -> ${now} (still ${stands})`;
        if (now !== was && moved.length < 20 && !moved.includes(line)) moved.push(line);
      });
    };
    let going = true;
    const frame = () => {
      if (!going) return;
      look();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const timer = setInterval(look, 16);
    (globalThis as StillWatch).cueStillWatch = (stop = true) => {
      if (stop) {
        going = false;
        clearInterval(timer);
        look();
      }
      return { looks, moved };
    };
    return parts.length;
  }, selector);

const stopWatching = (win: Page) =>
  win.evaluate(() => {
    const stop = (globalThis as StillWatch).cueStillWatch;
    if (!stop) throw new Error('not watching');
    return stop();
  });

/** Keep watching until this DOM state has supplied more than ten fresh samples, within the normal expect bound. */
async function sampleFrames(win: Page, where: string): Promise<void> {
  const samples = () =>
    win.evaluate(() => {
      const read = (globalThis as StillWatch).cueStillWatch;
      if (!read) throw new Error('not watching');
      return read(false).looks;
    });
  const before = await samples();
  await expect
    .poll(samples, { message: `${where}: more than ten fresh samples` })
    .toBeGreaterThan(before + 10);
}

/**
 * Diagnostics only (no check reads them): the LIVE column's parts at a step, attached at the end. Whether the LIVE
 * block stands, its scroller's room, and the boxes of the block, the picture, Next and Back, Oops, the card, its Go,
 * the zoom buttons and the time bars; and the lines LIVE has (its section's and live-lines' children), so a move
 * from one is named.
 */
const geometry = (win: Page, step: string) =>
  win.evaluate((step) => {
    const box = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return {
        x: Number(r.x.toFixed(2)),
        y: Number(r.y.toFixed(2)),
        w: Number(r.width.toFixed(2)),
        h: Number(r.height.toFixed(2)),
      };
    };
    const scroll = document.querySelector<HTMLElement>('[data-testid="live-scroll"]');
    const rest = document.querySelector<HTMLElement>('[data-testid="live-rest"]');
    const sections = document.querySelectorAll(
      'section[aria-labelledby="live-preview-title"], [data-testid="live-lines"]',
    );
    return {
      step,
      window: [innerWidth, innerHeight],
      still: document.querySelector('[data-testid="live-column"]')?.getAttribute('data-still') ?? null,
      scroll: scroll
        ? {
            client: scroll.clientHeight,
            height: scroll.scrollHeight,
            top: scroll.scrollTop,
            bar: scroll.offsetWidth - scroll.clientWidth,
          }
        : null,
      rest: rest ? { client: rest.clientHeight, top: rest.scrollTop } : null,
      block: box('[data-testid="live-still"]'),
      // Pro Mode since alpha.29: the grid's live slot, the open tool's slot and the Sound desk's.
      liveSlot: box('[data-arrangement-slot="live"]'),
      toolSlot: box('[data-arrangement-slot="tool"]'),
      desk: box('[data-arrangement-slot="desk"]'),
      preview: box('[data-testid="live-preview"]'),
      nextBack: box('[role="group"][aria-label="Next and Back"]'),
      oops: box('[data-testid="show-oops"]'),
      cue: box('[data-testid="video-cue"]'),
      go: box('button[aria-label="Go cued video"]'),
      zoom: box('[data-testid="live-zoom"]'),
      bars: box('[data-testid="time-bars"]'),
      lines: [...sections].flatMap((section) =>
        [...section.children].map((el) => el.getAttribute('data-testid') ?? el.tagName.toLowerCase()),
      ),
    };
  }, step);

type Geometry = Awaited<ReturnType<typeof geometry>>;

async function attachGeometry(rows: Geometry[]): Promise<void> {
  await test.info().attach('cuestill-geometry.json', {
    body: Buffer.from(JSON.stringify(rows, null, 1)),
    contentType: 'application/json',
  });
}

const goButton = (win: Page) => win.getByRole('button', { name: 'Go cued video', exact: true });
const cancelButton = (win: Page) => win.getByRole('button', { name: 'Cancel video cue', exact: true });
const liveColumn = (win: Page) => win.getByRole('complementary', { name: 'Live', exact: true });

/** Pro Mode's LIVE since alpha.29: the grid's live slot (ArrangementGrid.tsx), the arranged LIVE in it. */
const liveSlot = (win: Page) => win.locator('[data-arrangement-slot="live"]');

/**
 * Pro Mode's LIVE from its top (alpha.29), as liveColumnToTop (window-size.ts) brings alpha.28's live column and the
 * scrollers in it back up: the live slot and the arranged LIVE in it (2d2aa5976, d10581c36).
 */
async function liveSlotToTop(win: Page): Promise<void> {
  await liveSlot(win).evaluate((slot) => {
    for (const part of [slot, ...slot.querySelectorAll('[data-testid="arrangement-live"]')])
      part.scrollTop = 0;
  });
}

/**
 * Pro Mode's "LIVE stands" since alpha.29, where alpha.28's LiveColumn said `data-still` (lead-approved, 16 Dec: the
 * strict proposals of SC-SPECS2B-REPORT.md; Pro Mode mounts no LiveColumn, d10581c36): the live slot whole, nothing in
 * it past its room (it hides what overflows it, arrangement-grid.css), and unscrolled, and the arranged LIVE in it
 * unscrolled (2d2aa5976).
 */
const liveSlotStands = (win: Page) =>
  liveSlot(win).evaluate((slot) => {
    const live = slot.querySelector('[data-testid="arrangement-live"]');
    if (!live) throw new Error('no arranged LIVE in the live slot');
    return { whole: slot.scrollHeight <= slot.clientHeight, slot: slot.scrollTop, live: live.scrollTop };
  });

/**
 * What stands in Pro Mode since alpha.29 (the same ruling): the arranged LIVE, its picture, Back and Next, each in the
 * live slot, and the Sound desk's slot, fixed at the foot of LIVE's column, never scrolling and never moving
 * (BUILD-SPEC.md §5).
 */
const STANDING = [
  '[data-arrangement-slot="live"] [data-testid="arrangement-live"]',
  '[data-arrangement-slot="live"] [data-testid="live-preview"]',
  '[data-arrangement-slot="live"] [data-testid="show-back"]',
  '[data-arrangement-slot="live"] [data-testid="show-next"]',
  '[data-arrangement-slot="desk"]',
] as const;

/** Where each of STANDING is now, to the hundredth of a pixel, named by its selector. */
const standingBoxes = (win: Page) =>
  win.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const el = document.querySelector(selector);
        if (!el) throw new Error(`no ${selector}`);
        const r = el.getBoundingClientRect();
        return `${selector}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`;
      }),
    [...STANDING],
  );

/** The background's file as the engine has it. */
const backgroundId = async (win: Page) => {
  const bg = (await snapshot(win)).layers.background;
  return bg?.kind === 'media' ? bg.mediaId : null;
};

test('Pro Mode at 1024 × 645 and 1410 × 900: a video cued, waiting, gone with Go, and cued and cancelled: LIVE’s picture, Back, Next and Oops never move, at any frame', async () => {
  test.setTimeout(180_000);
  const { app, win, ids } = await setupVideoCue();
  const rows: Geometry[] = [];
  try {
    await slidesUp(win);
    await expect(win.getByTestId('show-oops')).toBeEnabled();
    const selector = stillOf('pro');
    for (const [i, size] of SIZES.entries()) {
      const where = `Pro Mode at ${sizeName(size)}`;
      const id = ids[i % 2] ?? '';
      const other = ids[(i + 1) % 2] ?? '';
      await sizeOperatorWindow(app, win, size);
      await liveColumnToTop(liveColumn(win));
      const before = await settledStill(win, selector, where);
      for (const part of ['live-preview', 'show-back', 'show-next', 'show-oops'])
        expect(
          before.some((p) => p.includes(` ${part}: `)),
          `${where}: ${part} is there`,
        ).toBe(true);
      rows.push(await geometry(win, `${where}: before the cue`));

      // Cued: the card comes; it waits for every page's first frame; Go: it goes, the video on the screens.
      expect(await startWatching(win, selector)).toBe(before.length);
      expect((await dispatch(win, { type: 'cueVideo', mediaId: id })).ok).toBe(true);
      await expect(win.getByTestId('video-cue')).toBeVisible();
      rows.push(await geometry(win, `${where}: cued`));
      await cueReady(win);
      await expect(goButton(win)).toBeEnabled();
      await letTimePass(win, 500, 'the cue waits for its Go');
      rows.push(await geometry(win, `${where}: cue ready`));
      await goButton(win).click();
      await expect(win.getByTestId('video-cue')).toHaveCount(0);
      await expect.poll(() => backgroundId(win)).toBe(id);
      await letTimePass(win, 1000, 'a second of frames after Go');
      rows.push(await geometry(win, `${where}: after Go`));
      const cued = await stopWatching(win);
      expect(cued.looks, `${where}: looked at every frame`).toBeGreaterThan(10);
      expect(cued.moved, `${where}: what moved as the card came, waited and went with Go`).toEqual([]);
      expect(await stillParts(win, selector), `${where}: after Go`).toEqual(before);

      // Cued again while the video plays, then Cancel: nothing moves either, the time bar's Pause too (the card comes
      // under the time bars). The video put up again going round, so its end (8 s) never swaps Pause for Play here.
      const looping = await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: true },
      });
      expect(looping.ok).toBe(true);
      await expect(win.getByTestId('time-bar-pause')).toBeVisible();
      const playing = `${selector}, [data-testid="time-bar-pause"]`;
      const withBar = await settledStill(win, playing, `${where}, the video playing`);
      expect(
        withBar.some((p) => p.includes(' time-bar-pause: ')),
        `${where}: the time bar's Pause is there`,
      ).toBe(true);
      expect(await startWatching(win, playing)).toBe(withBar.length);
      expect((await dispatch(win, { type: 'cueVideo', mediaId: other })).ok).toBe(true);
      await expect(win.getByTestId('video-cue')).toBeVisible();
      await letTimePass(win, 300, 'the card up');
      rows.push(await geometry(win, `${where}: cued again, a video playing`));
      await cancelButton(win).click();
      await expect(win.getByTestId('video-cue')).toHaveCount(0);
      await expect.poll(async () => (await snapshot(win)).videoCue ?? null).toBeNull();
      await letTimePass(win, 500, 'frames after Cancel');
      const cancelled = await stopWatching(win);
      expect(cancelled.moved, `${where}: what moved as the card came and went with Cancel`).toEqual([]);
      expect(await stillParts(win, playing), `${where}: after Cancel`).toEqual(withBar);
      expect(await stillParts(win, selector), `${where}: after Cancel, as before the cue`).toEqual(before);
      expect(await backgroundId(win), `${where}: Cancel leaves the screens as they were`).toBe(id);
    }
  } finally {
    await attachGeometry(rows);
    await app.close();
  }
});

for (const mode of ['pro', 'simple'] as const)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1024 × 645 and 1410 × 900: a picture up (the zoom buttons come), then a video (they go): LIVE’s picture, Back, Next${mode === 'pro' ? ' and Oops' : ''} never move, at any frame`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp();
    const rows: Geometry[] = [];
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const dir = mkdtempSync(join(tmpdir(), 'drashti-cue-still-'));
      const picture = await makeTestImage(win, join(dir, 'Placeholder still picture.png'), {
        width: 640,
        height: 360,
        color: '#1d4e89',
      });
      const video = await makeTestVideo(win, join(dir, 'Placeholder still clip.webm'), {
        seconds: 4,
        hue: 120,
      });
      const [pictureId = '', videoId = ''] = await importAndGetIds(win, [picture, video]);
      await slidesUp(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const selector = stillOf(mode);
      for (const size of SIZES) {
        const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${sizeName(size)}`;
        expect((await dispatch(win, { type: 'clearLayer', layer: 'background' })).ok).toBe(true);
        await expect(win.getByTestId('live-zoom')).toHaveCount(0);
        await expect(win.getByTestId('time-bars')).toHaveCount(0);
        await sizeOperatorWindow(app, win, size);
        await liveColumnToTop(liveColumn(win));
        const before = await settledStill(win, selector, where);
        expect(before.length, `${where}: every still part is there`).toBe(mode === 'pro' ? 4 : 3);
        rows.push(await geometry(win, `${where}: before the picture`));
        expect(await startWatching(win, selector)).toBe(before.length);
        expect(
          (
            await dispatch(win, {
              type: 'setBackground',
              background: { kind: 'media', mediaId: pictureId, media: 'image', fit: 'fit', loop: false },
            })
          ).ok,
        ).toBe(true);
        await expect(win.getByTestId('live-zoom')).toBeVisible();
        await letTimePass(win, 500, 'the zoom buttons up');
        rows.push(await geometry(win, `${where}: the picture up`));
        expect(
          (
            await dispatch(win, {
              type: 'setBackground',
              background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
            })
          ).ok,
        ).toBe(true);
        await expect(win.getByTestId('live-zoom')).toHaveCount(0);
        await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
        await letTimePass(win, 1000, 'a second of frames with the video');
        rows.push(await geometry(win, `${where}: the video up`));
        const watched = await stopWatching(win);
        expect(watched.looks, `${where}: looked at every frame`).toBeGreaterThan(10);
        expect(watched.moved, `${where}: what moved as the zoom buttons came and went`).toEqual([]);
        expect(await stillParts(win, selector), `${where}: the video up`).toEqual(before);
      }
    } finally {
      await attachGeometry(rows);
      await app.close();
    }
  });

/**
 * The focused control's name, as a screen reader says it; one of the sound's levels by its test id (its slider's name
 * is the level's, by aria-labelledby, not its own).
 */
const focusedName = (win: Page) =>
  win.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return 'nothing';
    if (el.closest('[data-testid="sound-levels"]')) return el.getAttribute('data-testid') ?? 'a level';
    return el.getAttribute('aria-label') ?? el.textContent.trim();
  });

/**
 * The keyboard's stops between Next and the time bars or the cued video's card in Pro Mode since alpha.29: Oops, the
 * last of the arranged LIVE's Back · Next · Oops row (BUILD-SPEC.md §1; ArrangementTransport.tsx, 2d2aa5976), named by
 * its words and its key, F9 (keymap.ts; the key's text is hidden in the arranged row, arrangement-live.css, but is still
 * the button's text). Until alpha.29 the sound's levels were these stops in a window 700 px tall or more
 * (a28-live-steady, the LIVE column audit's L1); they are the Sound desk's now, at the column's foot after the open tool
 * (CHANGES-29 Layout §6; BUILD-SPEC.md §1, §5), so at every height they come after Go and Cancel, and the tool's slot.
 */
const STOPS_AFTER_NEXT = ['OopsF9'] as const;

/** Whether the focused control is one of the time bars' (their Play or Pause, bar, captions or More). */
const focusInBars = (win: Page) =>
  win.evaluate(() => document.activeElement?.closest('[data-testid="time-bars"]') !== null);

/**
 * Tab from Next until Cancel (at most 13 presses: 12 until alpha.28.1, when the Sound mark became one more of the
 * levels' stops): each stop's name, and whether every stop before Go after the first
 * `skip` (STOPS_AFTER_NEXT's) was one of the time bars' (the card comes under them, so while something plays
 * they are the stops between Next, or Oops, and Go). From Oops until alpha.28 (UI P5: Oops is beside the LIVE word
 * there, above the picture); the levels between Next and the bars from 700 px tall in a28-live-steady; Oops again, the
 * row's last, since alpha.29.
 */
async function tabFromNext(win: Page, skip: number): Promise<{ stops: string[]; onlyBarsBeforeGo: boolean }> {
  await win.getByTestId('show-next').focus();
  await expect(win.getByTestId('show-next')).toBeFocused();
  const stops: string[] = [];
  let onlyBarsBeforeGo = true;
  for (let i = 0; i < 13; i++) {
    await win.keyboard.press('Tab');
    const name = await focusedName(win);
    stops.push(name);
    if (name === 'Cancel video cue') break;
    if (stops.length > skip && !stops.includes('Go cued video') && !(await focusInBars(win)))
      onlyBarsBeforeGo = false;
  }
  return { stops, onlyBarsBeforeGo };
}

test('Pro Mode: the cued video’s Go and Cancel are the keyboard’s next stops after Next and Oops, and Enter on each does what it says', async () => {
  test.setTimeout(180_000);
  const { app, win, ids } = await setupVideoCue();
  try {
    const first = ids[1] ?? '';
    const second = ids[0] ?? '';
    await slidesUp(win);
    const oops = win.getByTestId('show-oops');
    await expect(oops).toBeEnabled();
    // Go: nothing playing, so Next, Oops (the row's last since alpha.29), then Go and Cancel; the levels are the Sound
    // desk's, after them.
    const afterNext = STOPS_AFTER_NEXT;
    expect((await dispatch(win, { type: 'cueVideo', mediaId: first })).ok).toBe(true);
    await cueReady(win);
    await expect(goButton(win)).toBeEnabled();
    const next = win.getByTestId('show-next');
    await next.focus();
    await expect(next).toBeFocused();
    const order: string[] = [];
    for (let i = 0; i < afterNext.length + 2; i++) {
      await win.keyboard.press('Tab');
      order.push(await focusedName(win));
    }
    await test.info().attach('cuestill-tab-order.json', {
      body: Buffer.from(JSON.stringify(order)),
      contentType: 'application/json',
    });
    expect(order, 'the stops after Next').toEqual([...afterNext, 'Go cued video', 'Cancel video cue']);
    await win.keyboard.press('Shift+Tab');
    await expect(goButton(win)).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('video-cue')).toHaveCount(0);
    await expect.poll(() => backgroundId(win)).toBe(first);
    // Cancel: cued again while that video plays: from Next, Oops, the time bar's own stops, then Go, then Cancel; Enter
    // on it: the cue gone, the screens as they were. The video put up again going round, so its end never changes the
    // bar.
    const looping = await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId: first, media: 'video', fit: 'fill', loop: true },
    });
    expect(looping.ok).toBe(true);
    await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
    // Cued once Go's start is over: the engine takes no cue while a video is starting or crossfading (show-engine.ts
    // prepareVideoCue), and the same video put up again keeps Go's start until its moment (video-cue.test.ts, a25 item
    // 52). Cued at once, a busy computer had it refused (a28-fix-vcs432).
    await expect
      .poll(
        async () => {
          const state = await snapshot(win);
          return { starting: state.videoStart ?? null, crossfading: state.videoCrossfade ?? null };
        },
        { message: 'nothing starting or crossfading before the next cue' },
      )
      .toEqual({ starting: null, crossfading: null });
    expect((await dispatch(win, { type: 'cueVideo', mediaId: second })).ok).toBe(true);
    await cueReady(win);
    await expect(oops).toBeEnabled();
    const walk = await tabFromNext(win, afterNext.length);
    await test.info().attach('cuestill-tab-order-playing.json', {
      body: Buffer.from(JSON.stringify(walk)),
      contentType: 'application/json',
    });
    expect(walk.stops.slice(-2), 'the last stops of the walk from Next').toEqual([
      'Go cued video',
      'Cancel video cue',
    ]);
    expect(walk.stops.slice(0, afterNext.length), 'the first stops of the walk from Next').toEqual([
      ...afterNext,
    ]);
    expect(
      walk.onlyBarsBeforeGo,
      `nothing but Oops, then the time bars, between Next and Go: ${walk.stops.join(' | ')}`,
    ).toBe(true);
    await expect(cancelButton(win)).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('video-cue')).toHaveCount(0);
    await expect.poll(async () => (await snapshot(win)).videoCue ?? null).toBeNull();
    expect(await backgroundId(win)).toBe(first);
  } finally {
    await app.close();
  }
});

for (const tool of EXPECTED_LIVE_TOOLS)
  test(`Pro Mode at 1024 × 645 with ${tool.name} selected and a video playing: the cued video’s Go is in sight, whole, without scrolling`, async () => {
    test.setTimeout(180_000);
    const { app, win, ids } = await setupVideoCue();
    const rows: Geometry[] = [];
    try {
      await slidesUp(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      expect(
        (
          await dispatch(win, {
            type: 'setBackground',
            background: { kind: 'media', mediaId: ids[0] ?? '', media: 'video', fit: 'fill', loop: true },
          })
        ).ok,
      ).toBe(true);
      await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
      await selectLiveTool(win, tool.id);
      // alpha.29: LIVE is the arranged LIVE in the grid's live slot (overflow hidden, arrangement-grid.css), the open
      // tool in its own slot under it (2d2aa5976, d10581c36; BUILD-SPEC.md §1), so the live slot and the arranged LIVE in
      // it are what alpha.28's live column and its live-scroll were.
      await liveSlotToTop(win);
      rows.push(await geometry(win, `Pro Mode at 1024 × 645, ${tool.name} selected, a video playing`));
      expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[1] ?? '' })).ok).toBe(true);
      await cueReady(win);
      await expect(goButton(win)).toBeEnabled();
      rows.push(await geometry(win, 'the same, a video cued'));
      await expect(goButton(win)).toBeInViewport({ ratio: 1 });
      const seen = await liveSlot(win).evaluate((slot) => {
        const live = slot.querySelector('[data-testid="arrangement-live"]');
        const go = live?.querySelector('button[aria-label="Go cued video"]');
        if (!live || !go) return 'no arranged LIVE or no Go in the live slot';
        const s = slot.getBoundingClientRect();
        const g = go.getBoundingClientRect();
        const out: string[] = [];
        if (g.top < s.top - 0.5 || g.bottom > s.bottom + 0.5)
          out.push(
            `Go ${g.top.toFixed(1)}-${g.bottom.toFixed(1)} outside the live slot ${s.top.toFixed(1)}-${s.bottom.toFixed(1)}`,
          );
        if (slot.scrollTop !== 0) out.push(`the live slot scrolled ${String(slot.scrollTop)}`);
        if (live.scrollTop !== 0) out.push(`the arranged LIVE scrolled ${String(live.scrollTop)}`);
        return out.join('; ');
      });
      expect(seen, 'Go in sight without scrolling').toBe('');
    } finally {
      await attachGeometry(rows);
      await app.close();
    }
  });

/*
 * LIVE's own rows and lines (alpha.24, lead 2's liverows; a25 list items 27, 42, 43, 46). Until then a timer for the
 * audience, a timer alone and Repeat Slides came in ABOVE LIVE's picture, and the picture-in-picture strip and LIVE's
 * lines (a file missing, "Starting on …", the languages, …) UNDER it, between the picture and Next and Back: each pushed
 * the picture, Back, Next and Oops (or Back, Next and Oops) down as it came and lifted them as it went, and the card's
 * Go with them. Now they sit under the show controls (the time bars, the card, the zoom buttons); the time bars keep
 * their room while the card or the zoom buttons are up under them, so a bar going never lifts Go, Cancel or + and −;
 * the card goes to one row in a narrow column; and the practice show draws no card (its Go acted on the hall).
 */

/** A timer for the audience, made as a show makes one (placeholder-show.ts's), and its id. */
async function makeTimer(win: Page): Promise<string> {
  await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder starts in',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error(made.message);
  });
  let id = '';
  await expect
    .poll(async () => {
      id = (await snapshot(win)).timers.find((t) => t.name === 'Placeholder starts in')?.id ?? '';
      return id;
    })
    .not.toBe('');
  return id;
}

/** LIVE's rows up: the timer for the audience (above the picture until alpha.24) and the picture-in-picture strip. */
async function rowsUp(win: Page, timerId: string): Promise<void> {
  expect((await dispatch(win, { type: 'showAudienceTimer', timerId })).ok).toBe(true);
  await expect(win.getByTestId('live-audience-timer')).toBeVisible();
  expect((await dispatch(win, { type: 'showPip', source: { kind: 'slides' } })).ok).toBe(true);
  await expect(win.getByTestId('live-pip')).toBeVisible();
}

/** The keys of LIVE's rows whose foot (drawn under their box: styles/buttons.css) goes past the row they are in. */
const rowKeysOver = (win: Page): Promise<string[]> =>
  win.evaluate(() =>
    ['live-audience-timer', 'live-pip'].flatMap((id) => {
      const row = document.querySelector(`[data-testid="${id}"]`);
      const foot = row?.getBoundingClientRect().bottom ?? 0;
      return [...(row?.querySelectorAll('button') ?? [])]
        .map((key) => {
          const down = parseFloat(getComputedStyle(key).getPropertyValue('--k3-down')) || 0;
          return {
            name: key.textContent,
            over: key.getBoundingClientRect().bottom + (down && down + 3) - foot,
          };
        })
        .filter((key) => key.over > 0)
        .map((key) => `${id}: ${key.name} by ${key.over.toFixed(1)} px`);
    }),
  );

async function rowsDown(win: Page): Promise<void> {
  expect((await dispatch(win, { type: 'hidePip' })).ok).toBe(true);
  await expect(win.getByTestId('live-pip')).toHaveCount(0);
  expect((await dispatch(win, { type: 'hideAudienceTimer' })).ok).toBe(true);
  await expect(win.getByTestId('live-audience-timer')).toHaveCount(0);
}

for (const mode of ['pro', 'simple'] as const)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1024 × 645 and 1410 × 900: LIVE’s own rows come and go (a timer for the audience, the picture-in-picture strip): LIVE’s picture, Back, Next${mode === 'pro' ? ' and Oops' : ''} never move, at any frame`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp();
    const rows: Geometry[] = [];
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const timerId = await makeTimer(win);
      await slidesUp(win);
      if (mode === 'simple') {
        // Simple Mode may show or hide PiP only while it is chosen for it (it is to begin with: simple-features.spec.ts).
        const enabled = await win.evaluate(() =>
          (globalThis as PageGlobals).drashti.app.setSimpleFeature('picture-in-picture', true),
        );
        expect(enabled.ok).toBe(true);
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const selector = stillOf(mode);
      for (const size of SIZES) {
        const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${sizeName(size)}`;
        await sizeOperatorWindow(app, win, size);
        await liveColumnToTop(liveColumn(win));
        const before = await settledStill(win, selector, where);
        expect(before.length, `${where}: every still part is there`).toBe(mode === 'pro' ? 4 : 3);
        rows.push(await geometry(win, `${where}: before LIVE's rows`));
        expect(await startWatching(win, selector)).toBe(before.length);
        await rowsUp(win, timerId);
        await sampleFrames(win, 'LIVE’s rows up');
        rows.push(await geometry(win, `${where}: LIVE's rows up`));
        expect(await rowKeysOver(win), `${where}: a key of LIVE's rows hangs over its row's edge`).toEqual(
          [],
        );
        await rowsDown(win);
        await sampleFrames(win, 'frames after LIVE’s rows went');
        const watched = await stopWatching(win);
        expect(watched.looks, `${where}: looked at every frame`).toBeGreaterThan(10);
        expect(watched.moved, `${where}: what moved as LIVE’s rows came and went`).toEqual([]);
        expect(await stillParts(win, selector), `${where}: LIVE's rows gone`).toEqual(before);
      }
    } finally {
      await attachGeometry(rows);
      await app.close();
    }
  });

test('Pro Mode at 1024 × 645 and 1410 × 900: a cued video waiting while a video plays, the playing video taken off (its time bar goes): the card’s Go and Cancel never move, at any frame', async () => {
  test.setTimeout(180_000);
  const { app, win, ids } = await setupVideoCue();
  const rows: Geometry[] = [];
  try {
    await slidesUp(win);
    await expect(win.getByTestId('show-oops')).toBeEnabled();
    const selector = `${stillOf('pro')}, button[aria-label="Go cued video"], button[aria-label="Cancel video cue"]`;
    for (const [i, size] of SIZES.entries()) {
      const where = `Pro Mode at ${sizeName(size)}`;
      const playing = ids[i % 2] ?? '';
      const cued = ids[(i + 1) % 2] ?? '';
      await sizeOperatorWindow(app, win, size);
      await liveColumnToTop(liveColumn(win));
      // A video going round, then a cue while it plays.
      expect(
        (
          await dispatch(win, {
            type: 'setBackground',
            background: { kind: 'media', mediaId: playing, media: 'video', fit: 'fill', loop: true },
          })
        ).ok,
      ).toBe(true);
      await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
      expect((await dispatch(win, { type: 'cueVideo', mediaId: cued })).ok).toBe(true);
      await cueReady(win);
      await expect(goButton(win)).toBeEnabled();
      const before = await settledStill(win, selector, `${where}, a cue waiting`);
      expect(before.length, `${where}: the picture, Back, Next, Oops, Go and Cancel are there`).toBe(6);
      rows.push(await geometry(win, `${where}: a cue waiting, a video playing`));
      const waiting = (await snapshot(win)).videoCue?.id;
      expect(waiting, 'the manual cue is waiting').toBeTruthy();
      expect(await startWatching(win, selector)).toBe(before.length);
      // Replacing the playing background with a colour removes its bar and keeps the manual cue. Clear all and Clear
      // background deliberately cancel every video cue (show-engine.ts), so they cannot exercise a waiting cue's
      // position; Clear messages, audio and slide keep it (alpha.31).
      expect(
        (await dispatch(win, { type: 'setBackground', background: { kind: 'color', color: '#205020' } })).ok,
      ).toBe(true);
      expect((await snapshot(win)).videoCue?.id, 'the same manual cue is still waiting').toBe(waiting);
      await expect(win.getByTestId('time-bars')).toHaveCount(0);
      await sampleFrames(win, 'frames after the time bar went');
      rows.push(await geometry(win, `${where}: the video taken off`));
      const watched = await stopWatching(win);
      expect(watched.looks, `${where}: looked at every frame`).toBeGreaterThan(10);
      expect(watched.moved, `${where}: what moved as the time bar went`).toEqual([]);
      expect(await stillParts(win, selector), `${where}: the video taken off`).toEqual(before);
      await cancelButton(win).click();
      await expect(win.getByTestId('video-cue')).toHaveCount(0);
      await expect.poll(async () => (await snapshot(win)).videoCue ?? null).toBeNull();
    }
  } finally {
    await attachGeometry(rows);
    await app.close();
  }
});

for (const size of [CI_WINDOW, { width: 1024, height: 700 }, { width: 1440, height: 860 }])
  for (const tool of EXPECTED_LIVE_TOOLS)
    test(`Pro Mode at ${sizeName(size)} with ${tool.name} selected, a video playing, LIVE’s rows up and a notice: the cued video’s card is one row and its Go is in sight, whole, without scrolling`, async () => {
      test.setTimeout(180_000);
      const { app, win, ids } = await setupVideoCue();
      const rows: Geometry[] = [];
      try {
        const timerId = await makeTimer(win);
        await slidesUp(win);
        await sizeOperatorWindow(app, win, size);
        expect(
          (
            await dispatch(win, {
              type: 'setBackground',
              background: { kind: 'media', mediaId: ids[0] ?? '', media: 'video', fit: 'fill', loop: true },
            })
          ).ok,
        ).toBe(true);
        await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
        await selectLiveTool(win, tool.id);
        await rowsUp(win, timerId);
        await app.evaluate(({ BrowserWindow }) => {
          for (const w of BrowserWindow.getAllWindows())
            if (w.webContents.getURL().includes('index.html'))
              w.webContents.send('app:notice', { text: 'Placeholder notice' });
        });
        await expect(win.getByTestId('operator-notice')).toBeVisible();
        // alpha.29 (lead-approved, 16 Dec): LIVE is the arranged LIVE in the grid's live slot (overflow hidden,
        // arrangement-grid.css), the open tool and the notices' place in their own slot under it (2d2aa5976, d10581c36;
        // BUILD-SPEC.md §1), so the live slot and the arranged LIVE in it are what alpha.28's live column and its
        // live-scroll were, as in the Go-in-sight test above.
        await liveSlotToTop(win);
        expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[1] ?? '' })).ok).toBe(true);
        await cueReady(win);
        await expect(goButton(win)).toBeEnabled();
        rows.push(
          await geometry(
            win,
            `Pro Mode at 1024 × 645: ${tool.name} selected, a video, LIVE’s rows, a notice, a cue`,
          ),
        );
        // One row at CI's width: no taller than its Go and Cancel with the card's own room around them. Unchanged in
        // alpha.29, where LIVE's column is 300 px at 1024 (arrangement-grid.ts `console`): 53cb15f95 "the cued video card
        // stays one row at LIVE's 300 px (CUE-CARD-ROWS)" keeps the first frame, the name, the state, Go and Cancel in one
        // row there (VideoCueStrip.tsx).
        const card = await win.getByTestId('video-cue').boundingBox();
        const go = await goButton(win).boundingBox();
        if (!card || !go) throw new Error('no card or no Go');
        expect(
          card.height,
          `the card (${String(card.height)} px) is one row, about its Go (${String(go.height)} px)`,
        ).toBeLessThanOrEqual(go.height + 18.5);
        await expect(goButton(win)).toBeInViewport({ ratio: 1 });
        // Go inside the arranged LIVE and within its slot (±0.5), both unscrolled (alpha.28: inside live-scroll, it and
        // the column unscrolled), and nothing over Go's middle.
        const seen = await liveSlot(win).evaluate((slot) => {
          const live = slot.querySelector('[data-testid="arrangement-live"]');
          const go = live?.querySelector('button[aria-label="Go cued video"]');
          if (!live || !go) return 'no arranged LIVE or no Go in the live slot';
          const s = slot.getBoundingClientRect();
          const g = go.getBoundingClientRect();
          const out: string[] = [];
          if (g.top < s.top - 0.5 || g.bottom > s.bottom + 0.5)
            out.push(
              `Go ${g.top.toFixed(1)}-${g.bottom.toFixed(1)} outside the live slot ${s.top.toFixed(1)}-${s.bottom.toFixed(1)}`,
            );
          if (slot.scrollTop !== 0) out.push(`the live slot scrolled ${String(slot.scrollTop)}`);
          if (live.scrollTop !== 0) out.push(`the arranged LIVE scrolled ${String(live.scrollTop)}`);
          const hit = document.elementFromPoint(g.left + g.width / 2, g.top + g.height / 2);
          if (!hit || !go.contains(hit))
            out.push(
              `Go's middle is under ${hit?.closest('[data-testid]')?.getAttribute('data-testid') ?? 'nothing'}`,
            );
          return out.join('; ');
        });
        expect(seen, 'Go in sight without scrolling').toBe('');
      } finally {
        await attachGeometry(rows);
        await app.close();
      }
    });

/*
 * An opened tool is followed into view as its panel settles, until the operator acts (tool-accordion.ts
 * followOpenTool). Where LIVE gives way and the whole column scrolls (1024 × 645 with a video's bar and LIVE's rows up),
 * that brought the column down again at any later change of the panel's size, with no hand on the window: LIVE's
 * picture, Next and Back and a cued video's Go scrolled away while the show changed (a28-fix-vcs696: the Messages tests
 * above, "live-scroll scrolled 234 / 368", as Messages' list arrived late on a busy, cold app). The follow keeps to the
 * tools' own box now; it never scrolls LIVE's column.
 *
 * alpha.29, Pro Mode (lead-approved, 16 Dec: SC-SPECS2B-REPORT.md's proposal for this test): Pro Mode mounts no
 * LiveColumn (d10581c36), so LIVE never gives way: it is the arranged LIVE in its own grid slot, the open tool scrolls
 * in its own slot's tool-drawer-scroll under it, and the Sound desk is fixed at the column's foot (2d2aa5976;
 * BUILD-SPEC.md §1, §5). So "the whole column scrolls" is Messages overflowing its drawer, and as its panel grows the
 * live slot and the arranged LIVE in it never scroll; LIVE and the desk stand.
 */
test('Pro Mode at 1024 × 645 with Messages open, a video playing and LIVE’s rows up (Messages overflows its drawer): its panel growing as a message comes from elsewhere never scrolls LIVE', async () => {
  test.setTimeout(180_000);
  const { app, win, ids } = await setupVideoCue();
  try {
    const timerId = await makeTimer(win);
    await slidesUp(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    expect(
      (
        await dispatch(win, {
          type: 'setBackground',
          background: { kind: 'media', mediaId: ids[0] ?? '', media: 'video', fit: 'fill', loop: true },
        })
      ).ok,
    ).toBe(true);
    await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
    await selectLiveTool(win, 'messages');
    await rowsUp(win, timerId);
    // alpha.29: where alpha.28's LIVE gave way (`data-still` false), Messages overflows its drawer in the tool slot.
    const drawer = win.locator('[data-arrangement-slot="tool"] [data-testid="tool-drawer-scroll"]');
    await expect
      .poll(() => drawer.evaluate((el) => el.scrollHeight - el.clientHeight), {
        message: 'Messages overflows its drawer',
      })
      .toBeGreaterThan(0);
    const live = liveSlot(win);
    await liveSlotToTop(win);
    // liveSlotToTop's own scroll is heard a frame later (a scroll event is sent in the next frame's scroll steps): two
    // frames with the live slot at its top first, so only what the message does is heard below, not that scroll.
    await live.evaluate(
      (slot) =>
        new Promise<void>((done, failed) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const arranged = slot.querySelector('[data-testid="arrangement-live"]');
              if (slot.scrollTop !== 0 || (arranged?.scrollTop ?? 0) !== 0)
                failed(new Error('the live slot is not at its top'));
              else done();
            });
          });
        }),
    );
    // Added in alpha.29: where LIVE, its picture, Back and Next, and the Sound desk are before the message.
    const standing = await standingBoxes(win);
    // Every scroll of the live slot and the arranged LIVE in it from here on, heard as it happens.
    await live.evaluate((slot) => {
      const seen: number[] = [];
      (globalThis as unknown as { vcs696Scrolls?: number[] }).vcs696Scrolls = seen;
      for (const box of [slot, slot.querySelector('[data-testid="arrangement-live"]')])
        box?.addEventListener('scroll', () => {
          seen.push(box.scrollTop);
        });
    });
    // A message made elsewhere (a phone, another operator): Messages' list grows by its row.
    await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.messages.create({
        name: 'Placeholder arriving',
        template: 'Placeholder arriving words',
        fields: {},
      });
      if (!made.ok) throw new Error(made.message);
    });
    await expect(win.getByTestId('message-row').filter({ hasText: 'Placeholder arriving' })).toHaveCount(1);
    // Two frames more: a size change is heard before the frame that draws it.
    await win.evaluate(
      () =>
        new Promise<void>((done) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              done();
            });
          });
        }),
    );
    const after = await live.evaluate((slot) => ({
      scrolls: (globalThis as unknown as { vcs696Scrolls?: number[] }).vcs696Scrolls ?? null,
      slot: slot.scrollTop,
      live: slot.querySelector('[data-testid="arrangement-live"]')?.scrollTop ?? null,
    }));
    expect(after, 'LIVE’s slot as the message came').toEqual({ scrolls: [], slot: 0, live: 0 });
    // Added in alpha.29 (Pro Mode's "LIVE stands", the same ruling; BUILD-SPEC.md §5: the Sound desk never moves): LIVE,
    // its picture, Back and Next, and the desk exactly where they were.
    expect(await standingBoxes(win), 'LIVE and the Sound desk as the message came').toEqual(standing);
  } finally {
    await app.close();
  }
});

test('Pro Mode, practising: the show’s cued video’s card is not drawn (its Go would act on the hall’s screens); the cue waits, and its card is back when practice ends', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-cue-practice-'));
    const video = await makeTestVideo(win, join(dir, 'Placeholder practice clip.webm'), {
      seconds: 4,
      hue: 60,
    });
    const [videoId = ''] = await importAndGetIds(win, [video]);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const [p] = await d.library.listPresentations();
      if (!p) throw new Error('no placeholder presentation');
      const list = await d.playlists.create('Placeholder practice', null, false);
      if (!list.ok) throw new Error(list.message);
      const added = await d.playlists.addItems(list.ids[0] ?? '', null, [
        { kind: 'presentation', presentationId: p.id },
      ]);
      if (!added.ok) throw new Error(added.message);
    });
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder practice' }).click();
    await expect(win.getByTestId('open-playlist').getByTestId('playlist-item')).toHaveCount(1);
    expect((await dispatch(win, { type: 'cueVideo', mediaId: videoId })).ok).toBe(true);
    await expect(win.getByTestId('video-cue')).toBeVisible();
    await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
    await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
    await expect(win.getByTestId('practice-banner')).toContainText('Practising “Placeholder practice”');
    const first = win.getByTestId('practice-thumb').first();
    const slide = await first.locator('[data-slide]').getAttribute('data-slide');
    if (!slide) throw new Error('no first practice slide');
    await first.click();
    await expect(first).toHaveAttribute('aria-current', 'true');
    await expect(win.getByTestId('live-preview').locator('[data-slide]').first()).toHaveAttribute(
      'data-slide',
      slide,
    );
    await expect(win.getByTestId('video-cue'), 'no show cue in practice').toHaveCount(0);
    await expect(goButton(win)).toHaveCount(0);
    expect((await snapshot(win)).videoCue?.background.mediaId, 'the show’s cue waits').toBe(videoId);
    await win.getByTestId('practice-leave').click();
    await expect(win.getByTestId('practice-banner')).toHaveCount(0);
    await expect(win.getByTestId('video-cue'), 'the cue’s card back after practice').toBeVisible();
    await expect(cancelButton(win)).toBeVisible();
  } finally {
    await app.close();
  }
});

/** State words and each button's contents must stay inside their own room and clear of one another. */
const cueFit = (win: Page) =>
  win.getByTestId('video-cue').evaluate((card) => {
    const faults: string[] = [];
    const status = card.querySelector('[role="status"]');
    const state = status?.lastElementChild;
    const buttons = [...card.querySelectorAll('button')];
    if (!status || !state || buttons.length !== 2) throw new Error('no cue state or controls');
    const inside = (r: DOMRect, box: DOMRect) =>
      r.left >= box.left - 0.5 &&
      r.right <= box.right + 0.5 &&
      r.top >= box.top - 0.5 &&
      r.bottom <= box.bottom + 0.5;
    const cardBox = card.getBoundingClientRect();
    const information = status.getBoundingClientRect();
    const edges = (r: DOMRect) => [r.left, r.top, r.right, r.bottom].map((v) => v.toFixed(2)).join(',');
    const words = document.createRange();
    words.selectNodeContents(state);
    for (const r of words.getClientRects()) {
      if (!inside(r, information))
        faults.push(
          `state words overflow their information box: text ${edges(r)}, box ${edges(information)}, line ${getComputedStyle(state).lineHeight}`,
        );
      if (!inside(r, cardBox)) faults.push('state words overflow the card');
      for (const button of buttons) {
        const b = button.getBoundingClientRect();
        if (
          Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
          Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
        )
          faults.push(`state words overlap ${button.textContent}`);
      }
    }
    for (const button of buttons) {
      const b = button.getBoundingClientRect();
      if (!inside(b, cardBox)) faults.push(`${button.textContent} overflows the card`);
      // Console's inert shine spans occupy the whole border box, not the label's padding box.
      // Measure actual text and visible icons, retaining every glyph's original containment/padding guard.
      const ink: DOMRect[] = [];
      const text = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      while (text.nextNode()) {
        if (!text.currentNode.textContent?.trim()) continue;
        const content = document.createRange();
        content.selectNodeContents(text.currentNode);
        ink.push(...content.getClientRects());
      }
      for (const icon of button.querySelectorAll('svg')) {
        const r = icon.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && getComputedStyle(icon).visibility !== 'hidden') ink.push(r);
      }
      if (ink.length === 0) throw new Error('Cue button has no measurable words or icon');
      const style = getComputedStyle(button);
      for (const r of ink) {
        if (
          !inside(r, b) ||
          r.left < b.left + parseFloat(style.paddingLeft) - 0.5 ||
          r.right > b.right - parseFloat(style.paddingRight) + 0.5
        )
          faults.push(
            `${button.textContent} is not whole inside its button: ink ${edges(r)}, button ${edges(b)}, padding ${style.paddingLeft}/${style.paddingRight}, border ${style.borderLeftWidth}/${style.borderRightWidth}`,
          );
      }
    }
    return faults;
  });

interface CueHold {
  cueStillPending?: { loads: number; release: () => void };
}

test('Pro Mode, LIVE at its 300 px minimum: pending, ready and error words and buttons fit whole, and Go and Cancel never move', async () => {
  test.setTimeout(180_000);
  const { app, win, hall, ids } = await setupVideoCue();
  const rows: Geometry[] = [];
  try {
    await slidesUp(win);
    for (const size of [CI_WINDOW, { width: 1280, height: 720 }, OWNERS_WINDOW]) {
      const where = `300 px LIVE at ${sizeName(size)}`;
      await sizeOperatorWindow(app, win, size);
      const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
      await splitter.focus();
      await splitter.press('Home');
      await expect(splitter).toHaveAttribute('aria-valuenow', String(consoleColumn(1024, 'live').min));
      await expect
        .poll(async () => (await win.getByTestId('column-right').boundingBox())?.width)
        .toBe(consoleColumn(1024, 'live').min);
      await liveColumnToTop(liveColumn(win));
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      // Hold the hall's actual source load, so this required page cannot prepare a frame until released.
      await hall.evaluate((id) => {
        const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
        if (!source?.set) throw new Error('no native media source setter');
        const queued = new Map<HTMLVideoElement, string>();
        let held = true;
        const pending = {
          loads: 0,
          release: () => {
            held = false;
            for (const [video, value] of queued) source.set?.call(video, value);
          },
        };
        (globalThis as CueHold).cueStillPending = pending;
        Object.defineProperty(HTMLMediaElement.prototype, 'src', {
          ...source,
          set(this: HTMLMediaElement, value: string) {
            if (held && this instanceof HTMLVideoElement && this.dataset['mediaId'] === id) {
              queued.set(this, value);
              pending.loads += 1;
              return;
            }
            source.set?.call(this, value);
          },
        });
      }, ids[1] ?? '');
      expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[1] ?? '' })).ok).toBe(true);
      await expect
        .poll(() => hall.evaluate(() => (globalThis as CueHold).cueStillPending?.loads ?? 0))
        .toBeGreaterThan(0);
      const cue = (await snapshot(win)).videoCue;
      if (!cue) throw new Error('no pending cue');
      expect(
        cue.required.some((id) => !cue.ready.includes(id)),
        'a required page is still pending',
      ).toBe(true);
      const status = win.getByTestId('video-cue').getByRole('status');
      await expect(status).toContainText('Preparing first frame…');
      await expect(goButton(win)).toBeDisabled();
      const selector = 'button[aria-label="Go cued video"], button[aria-label="Cancel video cue"]';
      const before = await settledStill(win, selector, `${where}: pending`);
      expect(before).toHaveLength(2);
      const faults = [{ state: 'pending', faults: await cueFit(win) }];
      rows.push(await geometry(win, `${where}: pending`));
      expect(await startWatching(win, selector)).toBe(2);
      await hall.evaluate(() => {
        const pending = (globalThis as CueHold).cueStillPending;
        if (!pending) throw new Error('no held hall page');
        pending.release();
      });
      await cueReady(win);
      await expect(status).toContainText('Cue ready');
      await expect(goButton(win)).toBeEnabled();
      await sampleFrames(win, `${where}: ready`);
      faults.push({ state: 'ready', faults: await cueFit(win) });
      rows.push(await geometry(win, `${where}: ready`));
      await hall.evaluate(
        (id) => (globalThis as PageGlobals).drashti.engine.videoCueReady(id, 'picture', false),
        cue.id,
      );
      await expect(status).toContainText(
        'The cued video could not load its first frame: Cancel and cue it again.',
      );
      await expect(goButton(win)).toBeDisabled();
      await sampleFrames(win, `${where}: error`);
      faults.push({ state: 'error', faults: await cueFit(win) });
      rows.push(await geometry(win, `${where}: error`));
      const watched = await stopWatching(win);
      await test.info().attach(`cue-fit-${String(size.width)}.json`, {
        body: Buffer.from(JSON.stringify({ faults, before, watched }, null, 1)),
        contentType: 'application/json',
      });
      expect(
        faults.flatMap(({ state, faults }) => faults.map((f) => `${state}: ${f}`)),
        where,
      ).toEqual([]);
      expect(watched.looks, `${where}: looked at every frame`).toBeGreaterThan(10);
      expect(watched.moved, `${where}: Go and Cancel through all three states`).toEqual([]);
      expect(await stillParts(win, selector), `${where}: error controls stay put`).toEqual(before);
      await cancelButton(win).click();
      await expect(win.getByTestId('video-cue')).toHaveCount(0);
    }
  } finally {
    await attachGeometry(rows);
    await app.close();
  }
});

/** A real sound bar, kept playing until the test asks it to finish through the ordinary player commands. */
const soundBar = (win: Page) => win.locator('[data-testid="time-bar-row"][data-playing="audio"]');
async function playStillSound(win: Page, mediaId: string, loop: boolean): Promise<void> {
  expect(
    (
      await dispatch(win, {
        type: 'playAudio',
        audio: { id: 'placeholder-still-sound', title: 'Placeholder sound', mediaId, volume: 1, loop },
      })
    ).ok,
  ).toBe(true);
  await expect(soundBar(win).getByRole('slider')).toBeVisible();
}
async function finishStillSound(win: Page, mediaId: string): Promise<void> {
  // Standalone sounds keep a replayable bar after ending. A one-track, non-looping audio playlist clears its
  // last track normally, by itself; the manual video cue goes on waiting.
  expect(
    (
      await dispatch(win, {
        type: 'playMusic',
        music: {
          playlistId: 'placeholder-waiting-playlist',
          name: 'Placeholder waiting playlist',
          tracks: [{ mediaId, title: 'Placeholder sound' }],
          loop: false,
          shuffle: false,
        },
        index: 0,
      })
    ).ok,
  ).toBe(true);
  await expect(soundBar(win).getByRole('slider')).toBeVisible();
  const duration = (await snapshot(win)).layers.audio?.durationMs;
  if (duration === undefined || duration < 1000) throw new Error('no known sound duration');
  expect(
    (
      await dispatch(win, {
        type: 'moveTo',
        playing: { layer: 'audio' },
        toMs: Math.round(duration) - 500,
      })
    ).ok,
  ).toBe(true);
  await expect(soundBar(win)).toHaveCount(0);
}
async function stillBarMedia(win: Page, dir: string): Promise<{ picture: string; sound: string }> {
  const picture = await makeTestImage(win, join(dir, 'Placeholder waiting picture.png'), {
    width: 640,
    height: 360,
    color: '#1d4e89',
  });
  const sound = makeTestTone(join(dir, 'Placeholder waiting sound.wav'), { seconds: 30, hz: 440 });
  const [pictureId = '', soundId = ''] = await importAndGetIds(win, [picture, sound]);
  return { picture: pictureId, sound: soundId };
}
const waitingCueParts = `${stillOf('pro')}, button[aria-label="Go cued video"], button[aria-label="Cancel video cue"]`;
const waitingZoomParts = (mode: 'pro' | 'simple') =>
  `${stillOf(mode)}, [data-testid="live-zoom"] button[data-show-control]`;

/** Fit the old single-line sound bar closely before any cue/zoom control is up, so a new A-B badge must wrap it.
 * Read intrinsic minimums and real insets; the repaired layout may already reserve two lines. */
async function soundBarJustFits(win: Page): Promise<void> {
  const minLive = consoleColumn(1024, 'live').min;
  const target = await soundBar(win).evaluate((row, minLive) => {
    const pause = row.querySelector('[data-testid="time-bar-pause"]');
    const name = row.querySelector(':scope > span[title]');
    const slider = row.querySelector('[role="slider"]');
    const more = row.querySelector('[data-testid="time-bar-more"]');
    const column = document.querySelector('[data-testid="column-right"]');
    if (!pause || !name || !slider?.parentElement || !more || !column) throw new Error('no sound bar parts');
    const minimum =
      pause.getBoundingClientRect().width +
      name.getBoundingClientRect().width +
      parseFloat(getComputedStyle(slider.parentElement).minWidth) +
      more.getBoundingClientRect().width +
      3 * parseFloat(getComputedStyle(row).columnGap);
    const insets = column.getBoundingClientRect().width - row.getBoundingClientRect().width;
    return Math.max(minLive, Math.ceil(minimum + insets + 1));
  }, minLive);
  expect(target, 'the fitted sound bar remains inside the supported LIVE widths').toBeLessThanOrEqual(620);
  const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
  await splitter.focus();
  await splitter.press('Home');
  await expect(splitter).toHaveAttribute('aria-valuenow', String(consoleColumn(1024, 'live').min));
  const box = await splitter.boundingBox();
  if (!box) throw new Error('no LIVE splitter');
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await win.mouse.move(x, y);
  await win.mouse.down();
  await win.mouse.move(x - (target - consoleColumn(1024, 'live').min), y);
  await win.mouse.up();
  await expect(splitter).toHaveAttribute('aria-valuenow', String(target));
}

test('Pro Mode: a retained manual cue stays still as its first sound bar appears, a second video bar arrives, and both finish', async () => {
  test.setTimeout(180_000);
  const { app, win, ids, dir } = await setupVideoCue();
  const rows: Geometry[] = [];
  try {
    const media = await stillBarMedia(win, dir);
    await slidesUp(win);
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      await liveColumnToTop(liveColumn(win));
      expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[1] ?? '' })).ok).toBe(true);
      await cueReady(win);
      const waiting = (await snapshot(win)).videoCue?.id;
      expect(waiting, 'the manual cue is waiting').toBeTruthy();
      const before = await settledStill(win, waitingCueParts, `cue before new bars at ${sizeName(size)}`);
      expect(before).toHaveLength(6);
      expect(await startWatching(win, waitingCueParts)).toBe(6);
      await playStillSound(win, media.sound, true);
      await expect(win.getByTestId('time-bar-row')).toHaveCount(1);
      expect((await snapshot(win)).videoCue?.id, 'sound keeps the manual cue').toBe(waiting);
      await sampleFrames(win, 'first sound bar under the waiting cue');
      rows.push(await geometry(win, 'cue with its first sound bar'));
      expect(
        (
          await dispatch(win, {
            type: 'setBackground',
            background: { kind: 'media', mediaId: ids[0] ?? '', media: 'video', fit: 'fill', loop: true },
          })
        ).ok,
      ).toBe(true);
      await expect(win.getByTestId('time-bar-row')).toHaveCount(2);
      expect((await snapshot(win)).videoCue?.id, 'second bar keeps the manual cue').toBe(waiting);
      await sampleFrames(win, 'second bar under the waiting cue');
      rows.push(await geometry(win, 'cue with two bars'));
      await finishStillSound(win, media.sound);
      expect((await snapshot(win)).videoCue?.id, 'sound ended with the same cue waiting').toBe(waiting);
      await expect(win.getByTestId('time-bar-row')).toHaveCount(1);
      await sampleFrames(win, 'sound ended under the cue');
      expect(
        (await dispatch(win, { type: 'setBackground', background: { kind: 'color', color: '#205020' } })).ok,
      ).toBe(true);
      await expect(win.getByTestId('time-bars')).toHaveCount(0);
      expect((await snapshot(win)).videoCue?.id, 'both bars gone, same cue').toBe(waiting);
      await sampleFrames(win, 'both bars gone under the cue');
      rows.push(await geometry(win, 'cue after both bars'));
      const watched = await stopWatching(win);
      expect(watched.looks, 'more than ten observed samples').toBeGreaterThan(10);
      expect(watched.moved, `Go/Cancel as bars arrive and finish at ${sizeName(size)}`).toEqual([]);
      expect(await stillParts(win, waitingCueParts)).toEqual(before);
      await cancelButton(win).click();
      await expect(win.getByTestId('video-cue')).toHaveCount(0);
    }
  } finally {
    await attachGeometry(rows);
    await app.close();
  }
});

for (const mode of ['pro', 'simple'] as const)
  test(`${mode} Mode: a sound starting and ending under a kept picture never moves its zoom buttons`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp();
    const rows: Geometry[] = [];
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const media = await stillBarMedia(win, mkdtempSync(join(tmpdir(), 'drashti-waiting-zoom-')));
      await slidesUp(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const selector = waitingZoomParts(mode);
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        await liveColumnToTop(liveColumn(win));
        expect(
          (
            await dispatch(win, {
              type: 'setBackground',
              background: { kind: 'media', mediaId: media.picture, media: 'image', fit: 'fit', loop: false },
            })
          ).ok,
        ).toBe(true);
        await expect(win.getByTestId('live-zoom')).toBeVisible();
        await expect(win.getByTestId('live-zoom').locator('button[data-show-control]')).toHaveCount(3);
        const before = await settledStill(win, selector, `${mode} zoom before a sound at ${sizeName(size)}`);
        expect(before).toHaveLength(mode === 'pro' ? 7 : 6);
        expect(await startWatching(win, selector)).toBe(before.length);
        await playStillSound(win, media.sound, true);
        await expect(win.getByTestId('time-bar-row')).toHaveCount(1);
        await sampleFrames(win, `${mode} sound bar under zoom`);
        rows.push(await geometry(win, `${mode} zoom with sound`));
        await finishStillSound(win, media.sound);
        await expect(win.getByTestId('time-bars')).toHaveCount(0);
        await sampleFrames(win, `${mode} sound ended under zoom`);
        rows.push(await geometry(win, `${mode} zoom after sound`));
        const watched = await stopWatching(win);
        expect(watched.looks, 'more than ten observed samples').toBeGreaterThan(10);
        expect(watched.moved, `${mode} zoom as sound starts/ends at ${sizeName(size)}`).toEqual([]);
        expect(await stillParts(win, selector)).toEqual(before);
      }
    } finally {
      await attachGeometry(rows);
      await app.close();
    }
  });

for (const control of ['cue', 'zoom'] as const)
  test(`Pro Mode: an A-B badge growing an existing sound bar never moves the waiting ${control} controls`, async () => {
    test.setTimeout(180_000);
    const { app, win, ids, dir } = await setupVideoCue();
    const rows: Geometry[] = [];
    try {
      const media = await stillBarMedia(win, dir);
      await slidesUp(win);
      await sizeOperatorWindow(app, win, OWNERS_WINDOW);
      await playStillSound(win, media.sound, true);
      await soundBarJustFits(win);
      await liveColumnToTop(liveColumn(win));
      if (control === 'cue') {
        expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[1] ?? '' })).ok).toBe(true);
        await cueReady(win);
      } else {
        expect(
          (
            await dispatch(win, {
              type: 'setBackground',
              background: { kind: 'media', mediaId: media.picture, media: 'image', fit: 'fit', loop: false },
            })
          ).ok,
        ).toBe(true);
        await expect(win.getByTestId('live-zoom')).toBeVisible();
      }
      const waiting = (await snapshot(win)).videoCue?.id;
      const selector = control === 'cue' ? waitingCueParts : waitingZoomParts('pro');
      const before = await settledStill(win, selector, `${control} before A-B growth`);
      expect(before).toHaveLength(control === 'cue' ? 6 : 7);
      const short = (await soundBar(win).boundingBox())?.height;
      rows.push(await geometry(win, `${control} before A-B`));
      expect(await startWatching(win, selector)).toBe(before.length);
      expect(
        (await dispatch(win, { type: 'repeatAb', playing: { layer: 'audio' }, fromMs: 0, toMs: 5000 })).ok,
      ).toBe(true);
      await expect(soundBar(win).getByTestId('time-bar-ab')).toBeVisible();
      if (control === 'cue')
        expect((await snapshot(win)).videoCue?.id, 'A-B keeps the manual cue').toBe(waiting);
      await sampleFrames(win, `${control} after A-B growth`);
      const grown = (await soundBar(win).boundingBox())?.height;
      rows.push(await geometry(win, `${control} after A-B`));
      const watched = await stopWatching(win);
      expect(watched.looks, 'more than ten observed samples').toBeGreaterThan(10);
      expect(watched.moved, `${control}: A-B bar height ${String(short)} -> ${String(grown)}`).toEqual([]);
      expect(await stillParts(win, selector)).toEqual(before);
    } finally {
      await attachGeometry(rows);
      await app.close();
    }
  });

for (const mode of ['pro', 'simple'] as const)
  test(`${mode} Mode at 1008 × 681: the sections have room to scroll while every LIVE show control stands still`, async () => {
    const { app } = await launchApp();
    const rows: Geometry[] = [];
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await slidesUp(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      await sizeOperatorWindow(app, win, { width: 1008, height: 681 });
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        for (let i = 1; i <= 12; i++) {
          const made = await d.music.create(`Placeholder room list ${String(i)}`);
          if (!made.ok) throw new Error('could not make an audio playlist');
        }
      });
      await openSection(win, 'audio');
      const live = liveColumn(win);
      if (mode === 'pro') {
        // alpha.29 (lead-approved, 16 Dec: SC-SPECS2B-REPORT.md's proposal for this test): Pro Mode's LIVE is the
        // arranged LIVE in the grid's live slot, the open tool in its own slot under it, the Sound desk at the column's
        // foot (2d2aa5976, d10581c36; BUILD-SPEC.md §1, §5). From their tops, as liveColumnToTop brought alpha.28's live
        // column and the tools' drawer in it back up.
        await liveSlotToTop(win);
        await win
          .locator('[data-arrangement-slot="tool"] [data-testid="tool-drawer-scroll"]')
          .evaluate((el) => {
            el.scrollTop = 0;
          });
      } else await liveColumnToTop(live);
      // Pro Mode since alpha.29: LIVE's show controls in the live slot (the picture, and Back · Next · Oops in one row,
      // ArrangementTransport.tsx), and the levels, their mutes and the Sound mark the Sound desk's (CHANGES-29 Layout
      // §6; SoundDesk.tsx: SoundLevels without its output, the Sound mark at the music row's end): alpha.28's same nine.
      const selector =
        mode === 'pro'
          ? '[data-arrangement-slot="live"] [data-show-control], [data-arrangement-slot="desk"] [data-testid="sound-levels"] input, [data-arrangement-slot="desk"] [data-testid="sound-levels"] button, [data-arrangement-slot="desk"] [data-testid="sound-status"]'
          : '[data-testid="live-still"] [data-show-control], [data-testid="sound-levels"] input, [data-testid="sound-levels"] button';
      const before = await settledStill(win, selector, `${mode} short-window LIVE controls`);
      // The Sound mark on the Audio row one more since alpha.28.1 (the status bar's until then): a button in both modes,
      // pressable in Pro Mode only. Four more in Pro Mode since alpha.31: − and + at each level's ends.
      expect(before).toHaveLength(mode === 'pro' ? 13 : 8);
      rows.push(await geometry(win, `${mode} sections at 1008 × 681`));
      let standing: string[] | null = null;
      if (mode === 'pro') {
        // LiveColumn's room under LIVE (live-rest) is the open tool's slot's in Pro Mode since alpha.29 (the same
        // ruling): at 1008 × 681 the column under the 56 px top bar and over the 54 px bar is 571 px; LIVE's slot is 265
        // (40 over its 123 px picture, 44 for Up next, 58 for Back · Next · Oops: LivePreview.tsx, arrangement-live.css)
        // and the desk's 116 (arrangement-grid.css), so 190 px and not one to spare.
        expect(
          await win.locator('[data-arrangement-slot="tool"]').evaluate((el) => el.clientHeight),
          'at least 190 px for the open tool beneath LIVE',
        ).toBeGreaterThanOrEqual(190);
        // LIVE stands (alpha.28's `data-still` true): the live slot whole and unscrolled, the arranged LIVE in it
        // unscrolled, its picture whole in the window; where LIVE and the desk stand, kept for after the scroll.
        await expect
          .poll(() => liveSlotStands(win), { message: 'LIVE stands' })
          .toEqual({ whole: true, slot: 0, live: 0 });
        const picture = win.locator('[data-arrangement-slot="live"] [data-testid="live-preview"]');
        await expect(picture).toBeInViewport({ ratio: 1 });
        standing = await standingBoxes(win);
      } else {
        const rest = win.getByTestId('live-rest');
        expect(
          await rest.evaluate((el) => el.clientHeight),
          'at least 190 px for sections beneath LIVE',
        ).toBeGreaterThanOrEqual(190);
        await expect(live).toHaveAttribute('data-still', 'true');
      }
      expect(await startWatching(win, selector)).toBe(before.length);
      const drawer = win.getByTestId('tool-drawer-scroll');
      expect(
        await drawer.evaluate((el) => el.scrollHeight - el.clientHeight),
        'Audio genuinely overflows its drawer',
      ).toBeGreaterThan(0);
      await drawer.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await expect.poll(() => drawer.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await sampleFrames(win, `${mode} sections scrolled beneath LIVE`);
      const watched = await stopWatching(win);
      expect(watched.looks, 'more than ten observed samples').toBeGreaterThan(10);
      expect(watched.moved, 'scrolling the sections never moves a LIVE show control').toEqual([]);
      expect(await stillParts(win, selector)).toEqual(before);
      // Pro Mode since alpha.29 (LIVE stands, the same ruling): LIVE, its picture, Back and Next, and the desk exactly
      // where they were before the scroll.
      if (mode === 'pro')
        expect(await standingBoxes(win), 'LIVE and the desk as the sections scrolled').toEqual(standing);
      await expect(win.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
      await expect(win.getByTestId('sound-levels')).toBeInViewport({ ratio: 1 });
    } finally {
      await attachGeometry(rows);
      await app.close();
    }
  });

for (const mode of ['pro', 'simple'] as const)
  test(`${mode} Mode: short LIVE keeps its frame at the controls' edges and its minimum-width buttons hold their words`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await slidesUp(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
      await settledStill(win, stillOf(mode), `${mode} short preview frame`);
      const faults = await win.evaluate((mode) => {
        const box = (id: string) => {
          const el = document.querySelector(`[data-testid="${id}"]`);
          if (!el) throw new Error(`no ${id}`);
          return el.getBoundingClientRect();
        };
        const picture = box('live-preview');
        const out: string[] = [];
        if (picture.width < 280) out.push(`preview width ${String(picture.width)} < 280`);
        if (Math.abs(picture.left - box('show-back').left) > 0.5) out.push('preview left misses Back');
        if (mode === 'pro') {
          // alpha.29, Pro Mode's arranged LIVE (2d2aa5976, ArrangementTransport.tsx; BUILD-SPEC.md §1): "program, Up
          // next, LIVE's warning lines, Back · Next · Oops", Back, Next and Oops in one `1fr 1.6fr auto` row, so the
          // row's last control, Oops, ends at the frame's right edge (the row's 12 px sides, arrangement-live.css, as
          // the picture's px-3); Up next's line, its picture first at the preview's left edge, between the picture and
          // that row.
          if (Math.abs(picture.right - box('show-oops').right) > 0.5) out.push('preview right misses Oops');
          const up = box('next-up');
          // Owner's Console room gives Up next its own painted card. alpha.31's card has a larger picture of what comes
          // next, with 6 px of the card round it (look.css), where the small one had 12.
          // Align that visible card with the preview/controls, retaining the thumbnail's exact inset and containment.
          const upCard = box('up-next');
          if (Math.abs(upCard.left - picture.left) > 0.5) out.push('Up next card misses the preview left');
          if (Math.abs(up.left - upCard.left - 6) > 0.5)
            out.push('Next up misses its approved 6 px card inset');
          if (up.right > upCard.right + 0.5 || up.top < upCard.top - 0.5 || up.bottom > upCard.bottom + 0.5)
            out.push('Next up thumbnail overflows its card');
          if (up.top < picture.bottom - 0.5) out.push('Next up is not under the preview');
          if (up.bottom > box('show-back').top + 0.5) out.push('Next up is not above Back, Next and Oops');
          return out;
        }
        if (Math.abs(picture.right - box('show-next').right) > 0.5) out.push('preview right misses Next');
        // Next up first on the line under Back and Next, at the preview's left edge (alpha.28 UI P5, the owner's "B,
        // picture below"; in the row's middle, between Back and Next, from alpha.27, the owner's review of 8 Dec, item 2).
        const up = box('next-up');
        if (Math.abs(up.left - picture.left) > 0.5)
          out.push(
            `Next up misses the preview left: ${String(up.left - picture.left)}px, rowLeft ${String(box('up-next').left)}, previewLeft ${String(picture.left)}, nextLeft ${String(up.left)}`,
          );
        if (up.top < box('show-back').bottom - 0.5) out.push('Next up is not under Back and Next');
        return out;
      }, mode);
      const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
      await splitter.focus();
      await splitter.press('Home');
      await expect(splitter).toHaveAttribute(
        'aria-valuenow',
        String(mode === 'pro' ? consoleColumn(1024, 'live').min : 300),
      );
      await settledStill(win, stillOf(mode), `${mode} minimum-width control padding`);
      faults.push(
        ...(await win.evaluate(() => {
          const out: string[] = [];
          for (const id of ['show-back', 'show-next']) {
            const button = document.querySelector(`[data-testid="${id}"]`);
            if (!button) throw new Error(`no ${id}`);
            const box = button.getBoundingClientRect();
            const style = getComputedStyle(button);
            const left = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
            const right = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
            for (const part of button.childNodes) {
              let rect: DOMRect | null = null;
              if (part instanceof Element) {
                const position = getComputedStyle(part).position;
                if (!part.getClientRects().length || position === 'absolute' || position === 'fixed')
                  continue;
                rect = part.getBoundingClientRect();
              } else if (part.nodeType === Node.TEXT_NODE && (part.nodeValue ?? '').trim()) {
                const range = document.createRange();
                range.selectNodeContents(part);
                rect = range.getBoundingClientRect();
              }
              if (rect && rect.width > 0 && (rect.left < left - 0.5 || rect.right > right + 0.5))
                out.push(`${id}: content runs past its padding`);
            }
          }
          return out;
        })),
      );
      expect(faults, 'full-width frame and minimum-width button contents').toEqual([]);
    } finally {
      await app.close();
    }
  });

/**
 * What the hand rests on under Next and Back (a28-live-steady, the LIVE column audit's L1): the sound's levels, their
 * sliders and mutes, and the chosen video input's button for the audience (a show control). Until alpha.28's L1 the
 * time bars' room, the cued video's card and LIVE's own rows came above them, so a video going live dropped them 76 px,
 * and a pointer left on the Audio slider was then over the video's time bar. From 700 px tall (the lead's option 1, 12
 * Dec): below it they stay under the bars, as before, or the cued video's Go would be under a notice at CI's 1024 × 645
 * (the Go-in-sight tests above); their jump there is left to the UI pass's live column (P4).
 *
 * alpha.29, Pro Mode: the levels and their mutes are the Sound desk's (CHANGES-29 Layout §6; 9c3ed8796 "Restore native
 * audio controls in the Sound desk"), fixed at the foot of LIVE's column under the open tool, never scrolling and never
 * moving (BUILD-SPEC.md §1, §5), so under the time bars at every height; the input's button is the arranged LIVE's,
 * above the time bars (ArrangementLiveTools.tsx, its liveAccessory before PlayingBars; 2d2aa5976).
 */
const LEVELS = [
  '[data-testid="sound-levels"]',
  '[data-testid="sound-level-audio-slider"]',
  '[data-testid="sound-level-video-slider"]',
  '[data-testid="sound-mute-audio"]',
  '[data-testid="sound-mute-video"]',
  '[data-testid="input-on-audience"]',
].join(', ');

/**
 * A window where LIVE's block, with nothing playing, leaves the rest just over LiveColumn's LIVE_REST_MIN_PX, so a video's
 * bar and LIVE's rows coming under the levels leave it short by less than its empty spacing gives (GIVE_SLOTS): until
 * P4's fix of 13 Dec the block then gave that spacing, all of it over the levels, which went up 20 px and came back as the
 * rows went (rehearsal 2's CI met it at 1410 × 900, both tries on the Mac and Windows; this Mac from 820 to 880). Kept in
 * alpha.29, where Pro Mode's LIVE is its own grid slot over the open tool's and the Sound desk's.
 */
const GIVING_WINDOW = { width: 1410, height: 860 } as const;

/** Whether the sound's levels come after the time bars in the page (the bars up). */
const levelsUnderBars = (win: Page) =>
  win.evaluate(() => {
    const bars = document.querySelector('[data-testid="time-bars"]');
    const levels = document.querySelector('[data-testid="sound-levels"]');
    if (!bars || !levels) throw new Error('no time bars or no levels');
    return (bars.compareDocumentPosition(levels) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });

/** The grid slots the time bars and the sound's levels are in (Pro Mode since alpha.29; the bars up). */
const barsAndLevelsSlots = (win: Page) =>
  win.evaluate(() => {
    const bars = document.querySelector('[data-testid="time-bars"]');
    const levels = document.querySelector('[data-testid="sound-levels"]');
    if (!bars || !levels) throw new Error('no time bars or no levels');
    const slot = (el: Element) =>
      el.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null;
    return { bars: slot(bars), levels: slot(levels) };
  });

test('Pro Mode at 1410 × 900 and 1410 × 860: a video goes live (its time bar comes), LIVE’s rows come, and all go: the levels, their mutes and the video input’s button never move, at any frame; the levels are the Sound desk’s, under the time bars, there and at 1024 × 645', async () => {
  test.setTimeout(180_000);
  const { app, win, ids } = await setupVideoCue();
  const rows: Geometry[] = [];
  try {
    await win.evaluate(async () => {
      const all = await navigator.mediaDevices.enumerateDevices();
      const device = all.find((d) => d.kind === 'videoinput' && d.label !== '')?.label ?? 'fake_device_0';
      const made = await (globalThis as PageGlobals).drashti.videoInputs.add({
        name: 'Placeholder camera',
        device,
        fit: 'fit',
      });
      if (!made.ok) throw new Error(made.message);
    });
    await expect(win.getByTestId('input-on-audience')).toBeVisible();
    const timerId = await makeTimer(win);
    await slidesUp(win);
    for (const size of [OWNERS_WINDOW, GIVING_WINDOW]) {
      const where = `Pro Mode at ${sizeName(size)}`;
      await sizeOperatorWindow(app, win, size);
      await liveSlotToTop(win);
      const before = await settledStill(win, LEVELS, where);
      expect(before.length, `${where}: the levels, their sliders and mutes, and the input's button`).toBe(6);
      rows.push(await geometry(win, `${where}: before the video`));
      expect(await startWatching(win, LEVELS)).toBe(before.length);
      expect(
        (
          await dispatch(win, {
            type: 'setBackground',
            background: { kind: 'media', mediaId: ids[0] ?? '', media: 'video', fit: 'fill', loop: true },
          })
        ).ok,
      ).toBe(true);
      await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
      await sampleFrames(win, `${where}: the video live`);
      rows.push(await geometry(win, `${where}: the video live`));
      // alpha.29: the levels under the time bars, in the Sound desk, the bars in LIVE's slot (until then above them
      // from 700 px tall, a28-live-steady).
      expect(await levelsUnderBars(win), `${where}: the levels under the time bars`).toBe(true);
      expect(
        await barsAndLevelsSlots(win),
        `${where}: the time bars in LIVE's slot, the levels in the desk's`,
      ).toEqual({ bars: 'live', levels: 'desk' });
      await rowsUp(win, timerId);
      await sampleFrames(win, `${where}: LIVE’s rows up`);
      rows.push(await geometry(win, `${where}: LIVE's rows up`));
      await rowsDown(win);
      expect((await dispatch(win, { type: 'clearLayer', layer: 'background' })).ok).toBe(true);
      await expect(win.getByTestId('time-bar-row')).toHaveCount(0);
      await sampleFrames(win, `${where}: the video and the rows gone`);
      const watched = await stopWatching(win);
      expect(watched.looks, `${where}: looked at every frame`).toBeGreaterThan(10);
      expect(watched.moved, `${where}: what moved as the video and LIVE’s rows came and went`).toEqual([]);
      expect(await stillParts(win, LEVELS), `${where}: all gone`).toEqual(before);
    }
    // Below 700 px tall, the same order since alpha.29 (alpha.28's there too): the levels under the time bars (and the
    // cued video's card), in the Sound desk at the column's foot.
    await sizeOperatorWindow(app, win, CI_WINDOW);
    expect(
      (
        await dispatch(win, {
          type: 'setBackground',
          background: { kind: 'media', mediaId: ids[0] ?? '', media: 'video', fit: 'fill', loop: true },
        })
      ).ok,
    ).toBe(true);
    await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
    rows.push(await geometry(win, `Pro Mode at ${sizeName(CI_WINDOW)}: the video live`));
    expect(
      await levelsUnderBars(win),
      `Pro Mode at ${sizeName(CI_WINDOW)}: the levels under the time bars`,
    ).toBe(true);
    expect(
      await barsAndLevelsSlots(win),
      `Pro Mode at ${sizeName(CI_WINDOW)}: the time bars in LIVE's slot, the levels in the desk's`,
    ).toEqual({ bars: 'live', levels: 'desk' });
  } finally {
    await attachGeometry(rows);
    await app.close();
  }
});

// A warning must never move the operator's next press, including a cue already waiting. Generated missing-file
// input makes the CI warning deterministic; no rendering speed or absent computer font is needed to trigger it.
for (const mode of ['pro', 'simple'] as const)
  for (const size of [CI_WINDOW, { width: 1440, height: 860 }])
    test(`${mode} Mode at ${sizeName(size)}: a missing-background warning appears and leaves without moving a show control or waiting cue`, async () => {
      const { app, win, ids, dir } = await setupVideoCue();
      try {
        const path = join(dir, 'Placeholder warning geometry.pro6');
        const text = { text: [{ rtf: cocoaRtf([['Placeholder warning proof', 80, [255, 255, 255]]]) }] };
        writeFileSync(
          path,
          pp6Presentation({
            uuid: 'E2E-WARNING-GEOMETRY',
            groups: [
              {
                name: 'Verse',
                slides: [
                  text,
                  {
                    ...text,
                    background: { path: '/Volumes/Placeholder missing/Backdrop.png', kind: 'image' },
                  },
                ],
              },
            ],
          }),
        );
        const [presentationId = ''] = await importAndGetIds(win, [path]);
        expect((await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 })).ok).toBe(true);
        await sizeOperatorWindow(app, win, size);
        expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[1] ?? '' })).ok).toBe(true);
        await cueReady(win);
        const cue = (await snapshot(win)).videoCue?.id;
        expect(cue).toBeTruthy();
        if (mode === 'simple') {
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
          await expect(win.getByTestId('simple-mode')).toBeVisible();
          await expect(goButton(win)).toHaveCount(0);
        }
        const selector = mode === 'pro' ? waitingCueParts : stillOf(mode);
        const before = await settledStill(win, selector, 'before the deterministic warning');
        expect(before).toHaveLength(mode === 'pro' ? 6 : 3);
        expect(await startWatching(win, selector)).toBe(before.length);
        expect((await dispatch(win, { type: 'goLive', presentationId, slideIndex: 1 })).ok).toBe(true);
        const warning = win.getByTestId('live-file-missing');
        await expect(warning).toContainText('Backdrop.png');
        await expect(warning).toBeInViewport({ ratio: 1 });
        expect((await snapshot(win)).videoCue?.id).toBe(cue);
        await sampleFrames(win, 'warning visible');
        expect(await stillParts(win, selector)).toEqual(before);
        if (mode === 'pro') {
          await expect(goButton(win)).toBeInViewport({ ratio: 1 });
          await expect(cancelButton(win)).toBeInViewport({ ratio: 1 });
        }
        expect((await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 })).ok).toBe(true);
        await expect(warning).toHaveCount(0);
        expect((await snapshot(win)).videoCue?.id).toBe(cue);
        await sampleFrames(win, 'warning gone');
        const watched = await stopWatching(win);
        expect(watched.looks).toBeGreaterThan(10);
        expect(watched.moved).toEqual([]);
        expect(await stillParts(win, selector)).toEqual(before);
      } finally {
        await app.close();
      }
    });
