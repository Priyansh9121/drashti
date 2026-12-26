import { expect, type Page, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { neverMoves } from '../helpers/seeing/every-frame';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady, slidesOf } from '../helpers/helpers';
import {
  KIRTAN,
  PLAYLIST,
  type PlaceholderShow,
  setUpPlaceholderShow,
} from '../helpers/shows/placeholder-show';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Five faults of alpha.31's new look, found by an independent reading of it (23 Dec 2026), each seen in the real window
 * in a colour with moving light: what comes over the window or goes under LIVE never moves a show control, and nothing
 * said in the narrowest places is cut.
 */
type App = Awaited<ReturnType<typeof launchApp>>['app'];
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);

async function inMovingLight(
  run: (app: App, win: Page, dir: string, show: PlaceholderShow) => Promise<void>,
) {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s75'));
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's75');
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await run(app, win, mkdtempSync(join(tmpdir(), 'drashti-nothing-moves-')), show);
  } finally {
    await app.close();
  }
}

test('a row’s number typed to jump floats over the window: LIVE, Next and the bar stay where they are', async () => {
  await inMovingLight(async (app, win) => {
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    for (const mode of ['pro', 'simple'] as const) {
      if (mode === 'simple')
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      const bar = mode === 'pro' ? '[data-testid="layer-bar"]' : '[data-testid="simple-buttons"]';
      const still = ['[data-testid="live-preview"]', '[data-testid="show-next"]', bar];
      await expect(win.locator(bar)).toBeVisible();
      const box = win.getByTestId('jump-box');
      await neverMoves(win, still, `${mode}: a number typed, no such row, and its box gone`, async () => {
        await win.keyboard.press('9');
        await expect(box).toBeInViewport({ ratio: 1 });
        await win.keyboard.press('Enter');
        await expect(win.getByTestId('jump-missed')).toBeInViewport({ ratio: 1 });
        await expect(box).toHaveCount(0);
      });
    }
  });
});

test('Put it back is amber beside the bar’s other keys', async () => {
  await inMovingLight(async (_app, win) => {
    await slidesOf(win, KIRTAN).first().click();
    const clear = win.locator('[data-bar-room="clear-all"] button');
    await expect(clear).toBeEnabled();
    const paint = () =>
      clear.evaluate((el) => {
        const s = getComputedStyle(el);
        return { words: s.color, face: s.backgroundColor };
      });
    const plain = await paint();
    await clear.click();
    await expect(win.getByTestId('put-back')).toBeVisible();
    const amber = await win.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.cssText = 'color: var(--color-warning-fg); background-color: var(--color-warning-bg)';
      const s = getComputedStyle(probe);
      const out = { words: s.color, face: s.backgroundColor };
      probe.remove();
      return out;
    });
    expect(await paint()).toEqual(amber);
    expect(amber).not.toEqual(plain);
  });
});

test('a sound starting never moves a cued video’s Go and Cancel', async () => {
  test.setTimeout(90_000);
  await inMovingLight(async (app, win, dir) => {
    const video = await makeTestVideo(win, join(dir, 'Placeholder cue.webm'), { seconds: 4, hue: 0 });
    const tone = makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 60 });
    const [cued = '', sound = ''] = await importAndGetIds(win, [video, tone]);
    for (const [width, height] of [
      [1024, 645],
      [1280, 720],
      [1366, 700],
      [1440, 831],
    ] as const) {
      const at = `${String(width)} × ${String(height)}`;
      await sizeOperatorWindow(app, win, { width, height });
      expect((await dispatch(win, { type: 'cueVideo', mediaId: cued })).ok).toBe(true);
      // Go takes a press once the video's first frame is there, and the cue's line is whole then.
      await expect(win.getByRole('button', { name: 'Go cued video' })).toBeEnabled();
      const still = [
        '[data-testid="video-cue"]',
        '[data-testid="video-cue"] [aria-label="Go cued video"]',
        '[data-testid="video-cue"] [aria-label="Cancel video cue"]',
        '[data-testid="show-next"]',
      ];
      await neverMoves(win, still, `${at}: a sound up`, async () => {
        await dispatch(win, {
          type: 'playAudio',
          audio: { id: 'placeholder-tone', title: 'Placeholder tone', mediaId: sound, volume: 0, loop: true },
        });
        await expect(win.locator('.sound-desk [data-testid="time-bar-row"]')).toHaveCount(1);
      });
      // Nor is any of it past LIVE's foot: Windows' scroll bar would come, and take its width from Go and Cancel.
      expect(
        await win
          .getByTestId('arrangement-live-details')
          .evaluate((el) => Math.max(0, el.scrollHeight - el.clientHeight)),
        `${at}: past LIVE's foot`,
      ).toBe(0);
      // Clear sound leaves the video waiting for Go (alpha.31): Cancel takes it away.
      await dispatch(win, { type: 'clearLayer', layer: 'audio' });
      await expect(win.locator('.sound-desk [data-testid="time-bar-row"]')).toHaveCount(0);
      await expect(win.getByRole('button', { name: 'Go cued video' })).toBeEnabled();
      await dispatch(win, { type: 'cancelVideoCue' });
      await expect(win.getByTestId('video-cue')).toHaveCount(0);
    }
  });
});

test('Simple Mode’s Up next shows a long name whole beside its picture', async () => {
  await inMovingLight(async (app, win, dir, show) => {
    const name = 'Placeholder evening prayer at the riverside, second part.png';
    const picture = await makeTestImage(win, join(dir, name), { width: 640, height: 360, color: '#1d4e89' });
    const [id = ''] = await importAndGetIds(win, [picture]);
    const added = await win.evaluate(
      ({ to, mediaId }) =>
        (globalThis as PageGlobals).drashti.playlists.addItems(to, null, [{ kind: 'media', mediaId }]),
      { to: show.playlistId, mediaId: id },
    );
    expect(added.ok).toBe(true);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    for (const height of [820, 900]) {
      await sizeOperatorWindow(app, win, { width: 1280, height });
      const words = win.getByTestId('next-caption');
      for (let i = 0; i < 12 && !(await words.textContent())?.includes('riverside'); i++) {
        const was = (await words.textContent()) ?? '';
        await win.getByTestId('show-next').click();
        await expect(words, 'Up next names the one after').not.toHaveText(was);
      }
      await expect(words).toContainText('riverside');
      const cut = await words.evaluate((el) => {
        const line = el.closest('[data-testid="next-line"]');
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        const box = line?.getBoundingClientRect();
        return { over: (box?.top ?? 0) - text.top, under: text.bottom - (box?.bottom ?? 0) };
      });
      expect(cut.over, `${String(height)}: over the line`).toBeLessThanOrEqual(0.5);
      expect(cut.under, `${String(height)}: under the line`).toBeLessThanOrEqual(0.5);
    }
  });
});

test('LIVE’s line holds Black-out and the zoom’s buttons in the smallest window', async () => {
  await inMovingLight(async (app, win, dir) => {
    const picture = await makeTestImage(win, join(dir, 'Placeholder picture.png'), {
      width: 640,
      height: 360,
      color: '#1d4e89',
    });
    const [id = ''] = await importAndGetIds(win, [picture]);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId: id, media: 'image', fit: 'fit', loop: false },
    });
    await win.getByTestId('live-zoom-in').click();
    await expect(win.getByTestId('live-zoom-reset')).toBeEnabled();
    await win.getByTestId('blackout-button').click();
    const line = win.locator('[data-live-give="gap"]').filter({ has: win.locator('#live-preview-title') });
    await expect(line).toContainText('Black-out');
    const past = await line.evaluate((el) => {
      const edge = el.getBoundingClientRect().right;
      return [...el.querySelectorAll('button, [data-badge]')]
        .filter((part) => part.getBoundingClientRect().right > edge + 0.5)
        .map((part) => part.getAttribute('data-testid') ?? part.textContent);
    });
    expect(past).toEqual([]);
  });
});
