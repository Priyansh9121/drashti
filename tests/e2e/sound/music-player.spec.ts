import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  type PageGlobals,
  importAndGetIds,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  relaunchApp,
} from '../helpers/helpers';
import { makeTestTone } from '../helpers/shows/test-media';

/*
 * The music's player in Audio (alpha.31): what plays stands on a cassette, or a record if the operator likes that better,
 * whose reels turn only while the song sounds by itself. Whatever comes up beside it stops them where they are, and the
 * song goes on: a sabha is calm. Made-up sounds and words only.
 */

type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
const LIVELY = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled', DRASHTI_TEST_MOTION_AT_START: 'lively' };

/** Two lists of one library's three songs, and the operator window 1440 wide, where the whole card has its room. */
async function setUp(): Promise<{ app: ElectronApplication; win: Page; userData: string; list: string }> {
  const { app, userData } = await launchApp(LIVELY);
  const win = await operatorPage(app);
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await win.setViewportSize({ width: 1440, height: 900 });
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-music-player-'));
  const songs = ['Placeholder first', 'Placeholder second', 'Placeholder third'].map((name, i) =>
    makeTestTone(join(dir, `${name}.wav`), { seconds: 90, hz: 220 + i * 60 }),
  );
  const ids = await importAndGetIds(win, songs);
  const list = await win.evaluate(async (ids) => {
    const { music } = (globalThis as PageGlobals).drashti;
    const made = await music.create('Before the sabha');
    const other = await music.create('After the sabha');
    if (!made.ok || !made.id || !other.ok || !other.id) throw new Error('no list');
    await music.addTracks(made.id, ids, null);
    await music.addTracks(other.id, ids.slice(0, 1), null);
    return made.id;
  }, ids);
  await openSection(win, 'audio');
  await win.getByTestId('music-playlist').filter({ hasText: 'Before the sabha' }).click();
  return { app, win, userData, list };
}

/** What moves by itself in the player and on the playing row. */
const turning = (win: Page) =>
  win.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map((a) => (a as CSSAnimation).animationName)
      .filter((name) => name === 'music-turn' || name === 'sound-bars')
      .sort(),
  );

test('a song stands on its cassette, whose reels turn for the music alone and never beside the show', async () => {
  const { app, win, userData, list } = await setUp();
  const player = win.getByTestId('music-player');
  await expect(player).toHaveAttribute('data-state', 'rest');
  await expect(player.getByTestId('music-rest')).toBeVisible();
  const box = await player.boundingBox();
  expect(await turning(win)).toEqual([]);

  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 1), list);
  await expect(player).toHaveAttribute('data-state', 'playing');
  await expect(player.getByTestId('music-now')).toContainText('Placeholder second');
  await expect(player.getByTestId('music-from')).toHaveText('Before the sabha · 2 of 3');
  await expect.poll(() => turning(win)).toEqual(['music-turn', 'music-turn', 'sound-bars']);
  // Nothing under it has moved because music started.
  expect(await player.boundingBox()).toEqual(box);
  await expectNoSeriousA11yIssues(win, 'the music’s player', '[data-testid="music-player"]');

  // The row under the pointer says what a press does, in its number's own place.
  const row = win
    .getByTestId('music-track')
    .first()
    .getByRole('button', { name: /^Play from/u });
  const name = await row.getByText('Placeholder first').boundingBox();
  await expect(row.locator('.music-place > svg')).toHaveCSS('opacity', '0');
  await row.hover();
  await expect(row.locator('.music-place > svg')).toHaveCSS('opacity', '1');
  expect((await row.getByText('Placeholder first').boundingBox())?.x).toBe(name?.x);

  // A black-out is up beside it: still, and the song goes on.
  await dispatch(win, { type: 'setBlackout', on: true });
  await expect.poll(() => turning(win)).toEqual([]);
  await expect(player).toHaveAttribute('data-state', 'playing');
  await dispatch(win, { type: 'setBlackout', on: false });
  await expect.poll(() => turning(win)).toHaveLength(3);

  // Paused: they stand where they were. The operator's own Pause.
  await player.getByTestId('music-pause').click();
  await expect(player).toHaveAttribute('data-state', 'paused');
  await expect.poll(() => turning(win)).toEqual([]);

  // Another list open while this one plays: its Play says which list it starts.
  await player.getByTestId('music-play').click();
  await win.getByTestId('music-playlist').filter({ hasText: 'After the sabha' }).click();
  await expect(player.getByTestId('music-play-starts')).toHaveText('Play starts “After the sabha”');
  await expect(player.getByTestId('music-from')).toHaveText('Before the sabha · 2 of 3');
  await win.getByTestId('music-playlist').filter({ hasText: 'Before the sabha' }).click();

  // Fade out is Clear audio: nothing plays, and Oops brings the song back.
  await player.getByTestId('music-fade-out').click();
  await expect(player).toHaveAttribute('data-state', 'rest');
  await expect(player.getByTestId('music-fade-out')).toBeDisabled();
  await dispatch(win, { type: 'oops' });
  await expect(player.getByTestId('music-now')).toContainText('Placeholder second');

  // The record, by one key, and still there after a restart.
  await player.getByTestId('music-deck').click();
  await expect(player).toHaveAttribute('data-deck', 'record');
  await expect.poll(() => turning(win)).toEqual(['music-turn', 'sound-bars']);
  await app.close();
  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  await openSection(win2, 'audio');
  await expect(win2.getByTestId('music-player')).toHaveAttribute('data-deck', 'record');
  await again.app.close();
});

test('with less motion asked for, the reels stand and the time counts', async () => {
  const { app, win, list } = await setUp();
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 0), list);
  const player = win.getByTestId('music-player');
  await expect(player).toHaveAttribute('data-state', 'playing');
  const at = () =>
    player.getByRole('slider').evaluate((el) => Number(el.getAttribute('aria-valuenow') ?? '0'));
  const from = await at();
  await expect.poll(at, { timeout: 8000 }).toBeGreaterThan(from);
  expect(await turning(win)).toEqual([]);
  await app.close();
});

test('in a short window the player is its name, its time and its keys, all on one line and none cut', async () => {
  const { app, win, list } = await setUp();
  await win.setViewportSize({ width: 1024, height: 645 });
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 0), list);
  const player = win.getByTestId('music-player');
  await expect(player).toHaveAttribute('data-state', 'playing');
  // The cassette is as small as the name's own line, and still turns.
  expect((await player.locator('.music-window').boundingBox())?.height).toBeLessThanOrEqual(22);
  await expect.poll(() => turning(win)).toHaveLength(3);
  const cut = await player.evaluate((el) => {
    const edge = el.getBoundingClientRect();
    return [...el.querySelectorAll('button, [role="slider"]')]
      .filter((key) => key.checkVisibility())
      .map((key) => key.getBoundingClientRect())
      .filter((r) => r.left < edge.left - 0.5 || r.right > edge.right + 0.5).length;
  });
  expect(cut).toBe(0);
  const rows = await player
    .getByRole('group', { name: 'Play the music', exact: true })
    .getByRole('button')
    .evaluateAll((keys) => {
      const middles = keys.map((key) => key.getBoundingClientRect()).map((r) => (r.top + r.bottom) / 2);
      return Math.max(...middles) - Math.min(...middles);
    });
  expect(rows).toBeLessThan(4);
  await app.close();
});
