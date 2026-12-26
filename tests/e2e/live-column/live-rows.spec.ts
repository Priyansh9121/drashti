import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openToday } from '../every-colour/cards';
import { neverMoves, standsStill } from '../helpers/seeing/every-frame';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady, slidesOf } from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31, Pro Mode's LIVE in a small window with a video and a sound both playing: each of its lower rows has room for
 * one key, and shows it whole. The 15 s keys lost their foot there, and a fade lay over half of Pause. A tool opened
 * and closed there moves nothing anyone presses but those rows.
 */
test('Pause and Back 15 s are whole, with no fade over them, while a video and a sound play in a small window', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    const dir = mkdtempSync(join(tmpdir(), 'drashti-live-rows-'));
    const [videoId = '', soundId = ''] = await importAndGetIds(win, [
      await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), { seconds: 12, hue: 30 }),
      makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 60 }),
    ]);
    await win.evaluate(
      async ([videoId, soundId]) => {
        const { engine } = (globalThis as PageGlobals).drashti;
        await engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
        });
        await engine.dispatch({
          type: 'playAudio',
          audio: {
            id: 'placeholder-tone',
            title: 'Placeholder tone',
            mediaId: soundId,
            volume: 0,
            loop: true,
          },
        });
      },
      [videoId, soundId] as const,
    );
    const rows = win.locator('.arrangement-live [data-live-lower]');
    await expect(rows.nth(1).getByRole('button').first()).toBeVisible();
    for (const [width, height] of [
      [1024, 700],
      [1280, 720],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      const still = ['live-preview', 'show-back', 'show-next', 'show-oops', 'sound-levels'].map(
        (id) => `[data-testid="${id}"]`,
      );
      const tool = win.getByTestId('tool-rail-timers');
      for (const open of [true, false])
        await neverMoves(
          win,
          still,
          `Timers ${open ? 'open' : 'shut'} at ${String(width)} × ${String(height)}`,
          async () => {
            await tool.click();
            await expect(win.getByTestId('on-screen-list')).toHaveCount(open ? 0 : 1);
          },
        );
      const found = await rows.evaluateAll((all) =>
        all.map((row) => {
          const key = row.querySelector('button')?.getBoundingClientRect();
          const room = row.getBoundingClientRect();
          const style = getComputedStyle(row);
          const fade =
            style.maskImage === 'none' ? 0 : parseFloat(style.getPropertyValue('--edge-bottom')) || 0;
          return (
            key && {
              above: Math.max(0, room.top - key.top),
              under: Math.max(0, key.bottom - (room.bottom - fade)),
            }
          );
        }),
      );
      expect(
        found,
        `what is cut off or faded of each row’s first key at ${String(width)} × ${String(height)}`,
      ).toEqual([
        { above: 0, under: 0 },
        { above: 0, under: 0 },
      ]);
      // A notice takes its room from the list alone, whose six rows then stand closer: none is out of sight.
      await neverMoves(win, still, `a notice at ${String(width)} × ${String(height)}`, async () => {
        await app.evaluate(({ BrowserWindow }) => {
          for (const w of BrowserWindow.getAllWindows())
            if (w.webContents.getURL().includes('index.html'))
              w.webContents.send('app:notice', { text: 'Placeholder notice' });
        });
        await expect(win.getByTestId('operator-notice')).toBeVisible();
      });
      expect(
        await win.getByTestId('on-screen-list').evaluate((list) => {
          const room = list.closest('[data-testid="tool-drawer-scroll"]')?.getBoundingClientRect();
          return [...list.querySelectorAll('li')]
            .map((row) => ({ name: row.textContent, at: row.getBoundingClientRect() }))
            .filter(({ at }) => !room || at.top < room.top - 0.5 || at.bottom > room.bottom + 0.5)
            .map(({ name }) => name);
        }),
        `rows of what is on the screens out of sight under a notice at ${String(width)} × ${String(height)}`,
      ).toEqual([]);
      await win.getByTestId('operator-notice').getByRole('button', { name: 'Dismiss' }).click();
      await expect(win.getByTestId('operator-notice')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});

test('with a camera set up as well, a playing video’s Pause, its time bar and Back 15 s are all whole in a small window', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    const dir = mkdtempSync(join(tmpdir(), 'drashti-live-bar-'));
    const [videoId = ''] = await importAndGetIds(win, [
      await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), { seconds: 12, hue: 30 }),
    ]);
    await win.evaluate(async (videoId) => {
      const { engine, videoInputs } = (globalThis as PageGlobals).drashti;
      await videoInputs.add({ name: 'Placeholder input', device: 'fake_device_0', fit: 'fit' });
      await engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
      });
    }, videoId);
    const room = win.getByTestId('time-bar-room');
    await expect(win.getByTestId('input-on-audience')).toBeVisible();
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1440, 900],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      const cut = () =>
        room.evaluate((el) => {
          const lower = document.querySelector('[data-testid="live-lower-rows"]');
          const past = (what: Element | null | undefined, box: Element | null) => {
            if (!what || !box) return 'not there';
            const [a, b] = [what.getBoundingClientRect(), box.getBoundingClientRect()];
            return a.height > 0 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5 ? 'whole' : 'cut';
          };
          return {
            pause: past(el.querySelector('[data-testid="time-bar-pause"]'), el),
            bar: past(el.querySelector('[role="slider"]'), el),
            back: past(lower?.querySelector('button'), lower),
          };
        });
      await expect
        .poll(cut, { message: `at ${String(width)} × ${String(height)}` })
        .toEqual({ pause: 'whole', bar: 'whole', back: 'whole' });
      // A hand takes hold of it there: the video waits under it, and plays on as it is let go.
      const bar = await room.getByRole('slider').boundingBox();
      if (!bar) throw new Error('no time bar');
      await win.mouse.move(bar.x + bar.width * 0.5, bar.y + bar.height / 2);
      await win.mouse.down();
      await win.mouse.move(bar.x + bar.width * 0.3, bar.y + bar.height / 2, { steps: 4 });
      const waits = () =>
        win.evaluate(async () => {
          const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
          const bg = state.layers.background;
          return bg?.kind === 'media' && bg.seek?.paused === true;
        });
      await expect.poll(waits, { message: 'it waits under the hand' }).toBe(true);
      await win.mouse.up();
      await expect.poll(waits, { message: 'and plays on' }).toBe(false);
    }
  } finally {
    await app.close();
  }
});

test('Messages opens with its field and Show in sight and clear, and nothing pressed moves as a sound starts', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-tool-room-'));
    const [soundId = ''] = await importAndGetIds(win, [
      makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 60 }),
    ]);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    const row = win.getByTestId('message-row').first();
    const parts = ['live-preview', 'show-back', 'show-next', 'show-oops', 'sound-levels'].map(
      (id) => `[data-testid="${id}"]`,
    );
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1440, 831],
      [1024, 645],
    ] as const) {
      const at = `${String(width)} × ${String(height)}`;
      await sizeOperatorWindow(app, win, { width, height });
      await neverMoves(win, parts, `Messages opened at ${at}`, async () => {
        await win.getByTestId('tool-rail-messages').click();
        await expect(row).toBeVisible();
      });
      const seen = () =>
        row.evaluate((node) => {
          const box = node.closest('[data-testid="tool-drawer-scroll"]');
          const field = node.querySelector('input')?.getBoundingClientRect();
          const show = node.querySelector('[data-tool-use] button')?.getBoundingClientRect();
          if (!box || !field || !show) throw new Error('no field or Show');
          const room = box.getBoundingClientRect();
          return {
            room: box.clientHeight,
            scrolled: box.scrollTop,
            over: Math.round(field.top - room.top),
            under: Math.round(room.top + box.clientHeight - show.bottom),
          };
        });
      // Its list is read as it opens, and the tool settles.
      await expect
        .poll(async () => (await seen()).under, `${at}: Show is in sight`)
        .toBeGreaterThanOrEqual(0);
      const opened = await seen();
      console.log('TOOL_ROOM', at, JSON.stringify(opened));
      expect(opened.over, `${at}: so is its field`).toBeGreaterThanOrEqual(0);
      const name = `messages-${String(width)}x${String(height)}`;
      await win.screenshot({ path: test.info().outputPath(`${name}.png`) });
      await neverMoves(
        win,
        [
          ...parts,
          '[data-testid="notice-place"]',
          '[data-testid="message-row"] input',
          '[data-testid="message-row"] [data-tool-use] button',
        ],
        `a sound started at ${at}`,
        async () => {
          await win.evaluate(
            (mediaId) =>
              (globalThis as PageGlobals).drashti.engine.dispatch({
                type: 'playAudio',
                audio: { id: 'placeholder-tone', title: 'Placeholder tone', mediaId, volume: 0, loop: true },
              }),
            soundId,
          );
          await expect(win.locator('.sound-desk [data-testid="time-bar-row"]')).toHaveCount(1);
        },
      );
      const sounding = await seen();
      console.log('TOOL_ROOM', at, 'a sound plays', JSON.stringify(sounding));
      expect(sounding.over, `${at}: its field is in sight as a sound plays`).toBeGreaterThanOrEqual(0);
      expect(sounding.under, `${at}: so is Show`).toBeGreaterThanOrEqual(0);
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearLayer', layer: 'audio' }),
      );
      await win.getByTestId('tool-rail-messages').click();
      await expect(win.getByTestId('on-screen-list')).toBeVisible();
    }
  } finally {
    await app.close();
  }
});

/**
 * Where the frames draw a message's field and its Show, from now until `act` is done and 20 frames after it: each place
 * once. An intersection is worked out after a frame's size changes are heard, so it is what that frame draws; read in
 * the frame's own callback, a box about to be put right is still where the change left it.
 */
async function drawnAt(win: Page, act: () => Promise<void>): Promise<string[]> {
  await win.evaluate(() => {
    const row = document.querySelector('[data-testid="message-row"]');
    const parts = [row?.querySelector('input'), row?.querySelector('[data-tool-use] button')];
    const w = globalThis as { drawn31?: { places: string[]; frames: number; over: boolean } };
    const watch = { places: [] as string[], frames: 0, over: false };
    w.drawn31 = watch;
    const look = () => {
      if (watch.over) return;
      const seen = new IntersectionObserver((all) => {
        seen.disconnect();
        const at = all.map((one) => Math.round(one.boundingClientRect.top)).join('/');
        if (!watch.places.includes(at)) watch.places.push(at);
        watch.frames++;
      });
      for (const part of parts) if (part) seen.observe(part);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const frames = () =>
    win.evaluate(() => (globalThis as { drawn31?: { frames: number } }).drawn31?.frames ?? 0);
  await expect.poll(frames).toBeGreaterThan(3);
  await act();
  const done = await frames();
  await expect.poll(frames).toBeGreaterThan(done + 20);
  return win.evaluate(() => {
    const watch = (globalThis as { drawn31?: { places: string[]; over: boolean } }).drawn31;
    if (!watch) throw new Error('nothing is watched');
    watch.over = true;
    return watch.places;
  });
}

test('a message’s field and Show are drawn in one place as a sound starts and ends, typed in or not', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-tool-room-'));
    const [soundId = ''] = await importAndGetIds(win, [
      makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 60 }),
    ]);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    const bar = win.locator('.sound-desk [data-testid="time-bar-row"]');
    const starts = async () => {
      await win.evaluate(
        (mediaId) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({
            type: 'playAudio',
            audio: { id: 'placeholder-tone', title: 'Placeholder tone', mediaId, volume: 0, loop: true },
          }),
        soundId,
      );
      await expect(bar).toHaveCount(1);
      await expect(win.getByTestId('playing-sound')).toBeVisible();
    };
    const ends = async () => {
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearLayer', layer: 'audio' }),
      );
      await expect(bar).toHaveCount(0);
      await expect(win.getByTestId('playing-sound')).toHaveCount(0);
    };
    const messages = win.getByTestId('tool-rail-messages');
    const row = win.getByTestId('message-row').first();
    const settled = () => standsStill(win, ['[data-testid="message-row"] input'], 'Messages is open');
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1440, 831],
      [1024, 645],
    ] as const) {
      const at = `${String(width)} × ${String(height)}`;
      await sizeOperatorWindow(app, win, { width, height });
      for (const typed of [false, true]) {
        await messages.click();
        await expect(row).toBeVisible();
        if (typed) {
          await row.locator('input').first().fill('AB 12');
          // A key of theirs: from it the scroll is theirs too, and the tool's opening no longer brings it into view.
          await win.keyboard.press('End');
        }
        await settled();
        for (const [what, act] of [
          ['starts', starts],
          ['ends', ends],
        ] as const) {
          const places = await drawnAt(win, act);
          console.log('DRAWN', at, typed ? 'typed in' : 'untouched', what, JSON.stringify(places));
          expect.soft(places, `${at}, ${typed ? 'typed in' : 'untouched'}: a sound ${what}`).toHaveLength(1);
        }
        if (typed) await row.locator('input').first().fill('');
        await messages.click();
        await expect(win.getByTestId('on-screen-list')).toBeVisible();
      }
      // A card stands under the tool as a sound starts, and goes by itself while it plays: here, and as it opened. What
      // cannot be heard says so there, and goes as the sound is back, from a phone too: no hand on this window.
      const card = win.getByTestId('sound-muted-status');
      const mute = (muted: boolean) =>
        win.evaluate((m) => (globalThis as PageGlobals).drashti.sound.setMuted('video', m), muted);
      for (const typed of [false, true]) {
        await mute(true);
        await expect(card).not.toHaveText('');
        await messages.click();
        await expect(row).toBeVisible();
        if (typed) await row.locator('input').first().press('End');
        await settled();
        await starts();
        await settled();
        const places = await drawnAt(win, async () => {
          await mute(false);
          await expect(card).toHaveText('');
        });
        console.log('DRAWN', at, typed ? 'typed in' : 'untouched', 'a card goes', JSON.stringify(places));
        expect
          .soft(places, `${at}, ${typed ? 'typed in' : 'untouched'}: a card goes as a sound plays`)
          .toHaveLength(1);
        await ends();
        await messages.click();
        await expect(win.getByTestId('on-screen-list')).toBeVisible();
      }
      // Opened while a sound plays: it stays as the sound ends, and the next opening is at its top again.
      await starts();
      await messages.click();
      await expect(row).toBeVisible();
      await settled();
      const places = await drawnAt(win, ends);
      console.log('DRAWN', at, 'opened over a sound', JSON.stringify(places));
      expect.soft(places, `${at}, opened over a sound: it ends`).toHaveLength(1);
      await messages.click();
      await expect(win.getByTestId('on-screen-list')).toBeVisible();
      expect(
        await win.getByTestId('tool-drawer').evaluate((drawer) => drawer.style.paddingBlock),
        'no room is left behind',
      ).toBe('');
    }
  } finally {
    await app.close();
  }
});

test('Today’s Import… has its words as far in as its neighbours have theirs, in a small window too', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await openToday(win);
    await expect(win.locator('.today-quick > li')).toHaveCount(4);
    for (const width of [1024, 1440]) {
      await sizeOperatorWindow(app, win, { width, height: 831 });
      const starts = await win.locator('.today-quick > li > button').evaluateAll((all) =>
        all.map((tile) => {
          const walk = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
          const words = document.createRange();
          while (walk.nextNode())
            if (walk.currentNode.textContent?.trim() && walk.currentNode.parentElement?.checkVisibility())
              break;
          words.selectNodeContents(walk.currentNode);
          return Math.round(words.getBoundingClientRect().left - tile.getBoundingClientRect().left);
        }),
      );
      expect(starts.length).toBe(4);
      expect(new Set(starts).size, `the words of ${String(starts)} at ${String(width)}`).toBe(1);
    }
  } finally {
    await app.close();
  }
});
