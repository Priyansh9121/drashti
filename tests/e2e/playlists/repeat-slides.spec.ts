import { expectLiveWords } from '../helpers/seeing/live-words';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPEAT_REFUSES } from '../../../src/shared/playlists/repeat';
import { SIMPLE_MODE_REFUSAL } from '../../../src/shared/controls/mode';
import { itemPlayOrder } from '../../../src/shared/playlists/order';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  holdStill,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  slidesOf,
} from '../helpers/helpers';
import { makeTestImage, makeTestVideo } from '../helpers/shows/test-media';

/*
 * Repeat Slides (Session 26d): a playlist whose pictures and slides go
 * round by themselves. + New › Repeat Slides, its settings, Start, Esc,
 * Stop, another slide going up, black-out over it while it goes on, a
 * slide of its own put up, and Simple Mode starting and stopping it.
 * Generated pictures and placeholder words only; the shortest time each
 * (3 s), so a turn is quick.
 */

const snapshot = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** The step on the screens: its slide's id ("<item>/<slide>", alpha.27 F3c; a picture's "<item>/picture"). */
const stepUp = async (win: Page) => (await snapshot(win)).layers.slide?.slide.id ?? null;

/** The step on the screens' slide: its name after the item's. */
const stepSlide = async (win: Page) => {
  const id = await stepUp(win);
  return id === null ? null : id.slice(id.indexOf('/') + 1);
};

/**
 * The step the screens show next after `after`: the first one up that is neither `after` nor none, within 10 s. A step
 * is up 3 s, so a round read this way, step by step, misses none and sees them in the order they play (T26: a poll for
 * each step on its own saw every step of a 4-step round within 10 s, whatever their order).
 */
async function nextStep(win: Page, after: string): Promise<string> {
  const seen: { step: string | null } = { step: null };
  await expect
    .poll(
      async () => {
        const up = await stepUp(win);
        seen.step = up === after ? null : up;
        return seen.step;
      },
      { timeout: 10_000, message: `the step after ${after}` },
    )
    .not.toBeNull();
  return seen.step ?? '';
}

/** A Repeat Slides playlist of two pictures and a presentation of two slides, made in the window. */
async function makeRepeat(win: Page) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-repeat-'));
  const one = await makeTestImage(win, join(dir, 'Placeholder one.png'), { color: '#1d4e89' });
  const two = await makeTestImage(win, join(dir, 'Placeholder two.png'), { color: '#7c2d12' });
  const words = join(dir, 'Placeholder Repeat Words.txt');
  writeFileSync(words, 'Placeholder first words\n\nPlaceholder second words\n');
  const clip = await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), { seconds: 1, hue: 120 });
  const [oneId = '', twoId = '', wordsId = '', clipId = ''] = await importAndGetIds(win, [
    one,
    two,
    words,
    clip,
  ]);
  return { oneId, twoId, wordsId, clipId };
}

test('Repeat Slides goes round by itself; Esc and Stop leave its slide up; black-out covers it as it goes on; anything else stops it', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 720 });
  const { oneId, twoId, wordsId, clipId } = await makeRepeat(win);

  // + New › Repeat Slides: made, named at once, opened.
  await win.getByRole('button', { name: 'New playlist or folder' }).click();
  await win.getByRole('menuitem', { name: 'Repeat Slides' }).click();
  await win.getByRole('textbox', { name: 'Playlist name' }).fill('Placeholder Lobby');
  await win.keyboard.press('Enter');
  const node = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Lobby' });
  await expect(node).toHaveAttribute('data-playlist-kind', 'repeat');
  const playlistId = (await node.getAttribute('data-node-id')) ?? '';
  await node.click();
  await expect(win.getByTestId('repeat-bar')).toBeVisible();
  await expect(win.getByTestId('repeat-seconds')).toHaveValue('15');
  await expect(win.getByTestId('repeat-transition')).toHaveValue('dissolve');
  await expect(win.getByTestId('repeat-transition-seconds')).toHaveValue('1');

  // Pictures and a presentation go in; a video is refused, saying why.
  const add = (items: unknown[]) =>
    win.evaluate(
      ({ id, items }) => (globalThis as PageGlobals).drashti.playlists.addItems(id, null, items as never),
      { id: playlistId, items },
    );
  expect(await add([{ kind: 'media', mediaId: clipId }])).toEqual({ ok: false, message: REPEAT_REFUSES });
  expect(
    await add([
      { kind: 'media', mediaId: oneId },
      { kind: 'presentation', presentationId: wordsId },
      { kind: 'media', mediaId: twoId },
    ]),
  ).toMatchObject({ ok: true });
  await expect(win.getByTestId('open-playlist').getByTestId('playlist-item')).toHaveCount(3);
  // The presentation's steps are named by its slides: their ids, from the library, in the order its item plays them
  // (shared/playlists/order.ts itemPlayOrder), not taken to be its groups' order (repeatkeys review, e2e note). Each plays once
  // here, so no step is told apart by a #1.
  const { doc, item, twoItemId } = await win.evaluate(
    async ({ pid, id, two }) => {
      const d = (globalThis as PageGlobals).drashti;
      const items = await d.playlists.items(id);
      return {
        doc: await d.library.getPresentation(pid),
        item: items.find((i) => i.kind === 'presentation'),
        twoItemId: items.find((i) => i.kind === 'media' && i.mediaId === two)?.id ?? '',
      };
    },
    { pid: wordsId, id: playlistId, two: twoId },
  );
  const played =
    doc && item?.kind === 'presentation'
      ? itemPlayOrder(doc, item.order, item.id).slides.map((o) => o.slide.id)
      : [];
  expect(played, 'the slides the presentation’s item plays').toHaveLength(2);
  expect(new Set(played).size, 'each slide once').toBe(2);
  const [wordsOne = '', wordsTwo = ''] = played;
  expect(wordsOne).not.toBe('');
  expect(wordsTwo).not.toBe('');

  // Its settings: 3 s each, a fade through black of half a second. Session 27's kinds are offered too.
  const offered = await win
    .getByTestId('repeat-transition')
    .locator('option')
    .evaluateAll((options) => options.map((o) => o.textContent.trim()));
  for (const name of ['Wipe', 'Push', 'Zoom', 'Line by line', 'Word by word'])
    expect(offered).toContain(name);
  await win.getByTestId('repeat-seconds').fill('3');
  await win.getByTestId('repeat-transition').selectOption('fade-black');
  await win.getByTestId('repeat-transition-seconds').fill('0.5');
  await expect
    .poll(async () => {
      const tree = await win.evaluate(() => (globalThis as PageGlobals).drashti.playlists.tree());
      return tree.find((n) => n.id === playlistId)?.repeat;
    })
    .toEqual({ secondsEach: 3, transition: { kind: 'fade-black', durationMs: 500 } });
  await expectNoSeriousA11yIssues(win, 'a Repeat Slides playlist', '[data-testid="open-playlist"]');

  // Start: the first picture, then on by itself, the last back to the first.
  await win.getByTestId('repeat-start').click();
  await expect.poll(() => stepUp(win)).toMatch(/\/picture$/u);
  const first = await stepUp(win);
  await expect(win.getByTestId('live-repeating')).toContainText('Repeating · Placeholder Lobby');
  // The top bar names it too (Session 55: it said "Live: presentation").
  await expectLiveWords(win, 'Placeholder Lobby · slide ', true);
  await expect(win.getByTestId('repeat-row-stop')).toBeVisible();
  const state = await snapshot(win);
  expect(state.repeat).toEqual({ playlistId, name: 'Placeholder Lobby' });
  // Each slide comes on by its transition, the first too.
  expect(state.layers.slide?.transition).toEqual({ kind: 'fade-black', durationMs: 500 });
  // One round, read step by step in the order it plays (T26): the presentation's two slides in its item's order, the
  // second picture, and round to the first again.
  const second = await nextStep(win, first ?? '');
  expect((await snapshot(win)).layers.slide?.transition).toEqual({ kind: 'fade-black', durationMs: 500 });
  const third = await nextStep(win, second);
  const fourth = await nextStep(win, third);
  const fifth = await nextStep(win, fourth);
  expect(twoItemId).not.toBe('');
  expect([first, second, third, fourth, fifth], 'one round, in the order it plays').toEqual([
    first,
    `${item?.id ?? ''}/${wordsOne}`,
    `${item?.id ?? ''}/${wordsTwo}`,
    `${twoItemId}/picture`,
    first,
  ]);

  // Esc stops it: the slide stays on the screens, and nothing moves on.
  await win.locator('body').focus();
  await win.keyboard.press('Escape');
  await expect.poll(async () => (await snapshot(win)).repeat).toBeNull();
  const kept = await stepUp(win);
  expect(kept).not.toBeNull();
  await expect(win.getByTestId('live-repeating')).toHaveCount(0);
  // Its slide still up, still named.
  await expectLiveWords(win, 'Placeholder Lobby · slide ', true);
  await holdStill(
    async () => (await stepUp(win)) === kept,
    4000,
    'stopped, the slide stays: nothing moves on',
  );
  expect((await snapshot(win)).autoAdvance).toBeNull();

  // Black-out covers it while it goes round underneath.
  await win.getByTestId('repeat-start').click();
  await expect.poll(async () => (await snapshot(win)).repeat?.playlistId).toBe(playlistId);
  const before = await stepUp(win);
  await win.keyboard.press('b');
  await expect.poll(async () => (await snapshot(win)).blackout).toBe(true);
  await expect.poll(() => stepUp(win), { timeout: 10_000 }).not.toBe(before);
  expect((await snapshot(win)).repeat).not.toBeNull();
  await win.keyboard.press('b');

  // LIVE's Stop does what Esc does.
  await win.getByTestId('live-repeat-stop').click();
  await expect.poll(async () => (await snapshot(win)).repeat).toBeNull();

  // A slide of its own put up starts it from there (Session 55: a presentation's steps are rows under its name in the
  // playlist, a picture a row of its own): a click on one goes.
  await expect(win.getByTestId('open-playlist').getByTestId('slide-thumb')).toHaveCount(2);
  await slidesOf(win, 'Placeholder Repeat Words').nth(1).click();
  await expect.poll(() => stepSlide(win)).toBe(wordsTwo);
  expect((await snapshot(win)).repeat?.playlistId).toBe(playlistId);

  // Anything else going up stops it.
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    wordsId,
  );
  await expect.poll(async () => (await snapshot(win)).repeat).toBeNull();
  await expect(win.getByTestId('repeat-row-start')).toBeVisible();
  await app.close();
});

test('Simple Mode starts and stops Repeat Slides, and changes none of its settings', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const { oneId, twoId } = await makeRepeat(win);
  const playlistId = await win.evaluate(
    async ({ oneId, twoId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.createRepeat(null);
      const id = made.ok ? (made.ids[0] ?? '') : '';
      await d.playlists.rename(id, 'Placeholder Hall Pictures');
      await d.playlists.addItems(id, null, [
        { kind: 'media', mediaId: oneId },
        { kind: 'media', mediaId: twoId },
      ]);
      await d.playlists.setRepeat(id, { secondsEach: 3, transition: { kind: 'dissolve', durationMs: 500 } });
      return id;
    },
    { oneId, twoId },
  );
  // Open in Pro Mode, it is Simple Mode's one playlist (Session 55, Part 18).
  // The row's Start is a separate control: open its visible name, not that control at the row's centre.
  const repeatRow = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Hall Pictures' });
  await repeatRow.getByText('Placeholder Hall Pictures', { exact: true }).click();
  await expect(win.getByTestId('playlist-title')).toHaveText('Placeholder Hall Pictures');
  expect((await snapshot(win)).repeat).toBeNull();
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.getByTestId('simple-repeat-start')).toBeVisible();
  // Start and Stop alone: its settings are Pro Mode's.
  await expect(win.getByTestId('repeat-seconds')).toHaveCount(0);
  // Next with nothing up starts it going round, as its Start does.
  await win.locator('body').focus();
  await win.keyboard.press('Space');
  await expect.poll(async () => (await snapshot(win)).repeat?.playlistId).toBe(playlistId);
  const first = await stepUp(win);
  await expect.poll(() => stepUp(win), { timeout: 10_000 }).not.toBe(first);
  await expect(win.getByTestId('playlist-items').locator('[data-live="true"]')).toHaveCount(1);
  await win.keyboard.press('Escape');
  await expect.poll(async () => (await snapshot(win)).repeat).toBeNull();
  await win.getByTestId('simple-repeat-start').click();
  await expect.poll(async () => (await snapshot(win)).repeat?.playlistId).toBe(playlistId);
  await win.getByTestId('simple-repeat-stop').click();
  await expect.poll(async () => (await snapshot(win)).repeat).toBeNull();
  // Its settings stay as they are.
  const changed = await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.playlists.setRepeat(id, {
        secondsEach: 10,
        transition: { kind: 'cut', durationMs: 0 },
      }),
    playlistId,
  );
  expect(changed).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
  await app.close();
});
