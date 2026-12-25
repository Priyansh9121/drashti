import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { VideoEditResult } from '../../../../src/shared/video-and-sound/video-edit';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../../helpers/helpers';
import { testFfmpeg } from '../../helpers/shows/stream-helpers';

/*
 * Films in Media with the keyboard alone (alpha.31, the hard tests: every person): no press of the mouse, and no
 * control given the keyboard by the test. The first and the third joined into one, and one cut.
 */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
let app: ElectronApplication;
let win: Page;

/** The operator window, Media open in the Library with these films in it, and the keyboard on the first. */
async function media(...names: string[]): Promise<string[]> {
  ({ app } = await launchApp());
  win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
  const folder = mkdtempSync(join(tmpdir(), 'drashti-films-'));
  const files = names.map((name, i) => {
    const file = join(folder, `${name}.mp4`);
    // A sound of its own each: the same film twice is one in the library.
    const tone = `sine=d=3:f=${String(300 + 100 * i)}`;
    const from = ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=3', '-f', 'lavfi', '-i', tone];
    const as = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'];
    const made = spawnSync(testFfmpeg() ?? '', ['-nostdin', '-y', ...from, ...as, file], {
      windowsHide: true,
    });
    expect(made.status, String(made.stderr)).toBe(0);
    return file;
  });
  const ids = await importAndGetIds(win, files);
  await tabTo('Library', win.getByTestId('library-button'));
  await win.keyboard.press('Enter');
  await tabTo('its tabs', win.locator('[data-testid^="library-tab-"][aria-selected="true"]'));
  const tab = win.getByTestId('library-tab-media');
  for (let i = 0; i < 6 && !(await has(tab)); i++) await win.keyboard.press('ArrowRight');
  await expect(tab).toBeFocused();
  await tabTo('the first film', film(names[0] ?? ''));
  return ids;
}
test.afterEach(() => app.close());

/** By its whole name: the new film's has both of theirs in it. */
const film = (name: string) =>
  win.getByTestId('media-item').filter({ has: win.getByText(`${name}.mp4`, { exact: true }) });
const has = (what: Locator) => what.evaluate((el) => el === document.activeElement);
async function tabTo(name: string, what: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab'): Promise<void> {
  await expect(what, name).toBeVisible();
  for (let i = 0; i < 60 && !(await has(what)); i++) await win.keyboard.press(key);
  await expect(what, `${name}: come to with ${key}`).toBeFocused();
}
/** The right-click menu of what has the keyboard, and this choice of it. */
async function choose(name: string): Promise<void> {
  await win.keyboard.press('Shift+F10');
  const item = win.getByRole('menuitem', { name, exact: true });
  await expect(item).toBeVisible();
  for (let i = 0; i < 40 && !(await has(item)); i++) await win.keyboard.press('ArrowDown');
  await win.keyboard.press('Enter');
}

test('the first film and the third, the third before it, joined into one', async () => {
  test.setTimeout(150_000);
  await media('Placeholder A', 'Placeholder B', 'Placeholder C');
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.playlists.create('Placeholder films', null, false),
  );
  await win.keyboard.press('Enter');
  await expect(film('Placeholder A')).toHaveAttribute('aria-pressed', 'true');
  await tabTo('the third film', film('Placeholder C'));
  await win.keyboard.press('Shift+Enter');
  await expect(win.locator('[data-testid="media-item"][aria-pressed="true"]')).toHaveCount(3);
  await choose('Combine videos…');
  const dialog = win.getByTestId('combine-videos');
  const rows = dialog.getByTestId('combine-videos-row');
  await expect(rows).toHaveText([/Placeholder A/u, /Placeholder B/u, /Placeholder C/u]);
  await tabTo('Remove B', dialog.getByRole('button', { name: 'Remove “Placeholder B.mp4”', exact: true }));
  await win.keyboard.press('Enter');
  await expect(rows).toHaveText([/Placeholder A/u, /Placeholder C/u]);
  // The keyboard is on the row that came in its place, on what can be pressed there.
  await expect(rows.nth(1).getByRole('button', { name: 'Move “Placeholder C.mp4” up' })).toBeFocused();
  const last = dialog.getByRole('button', { name: /^Remove “Placeholder C/u });
  await expect(last).toBeDisabled();
  await expect(last).toHaveAccessibleName(/two videos are the fewest to combine$/u);
  await win.keyboard.press('Enter');
  await expect(rows).toHaveText([/Placeholder C/u, /Placeholder A/u]);
  await expect(
    dialog.locator(':focus').or(dialog.and(win.locator(':focus'))),
    'the keyboard stays',
  ).toHaveCount(1);
  const into = dialog.getByLabel('Save combined video in playlist');
  await tabTo('the playlist', into);
  await win.keyboard.type('Placeholder films');
  await expect(into).not.toHaveValue('');
  const go = dialog.getByRole('button', { name: 'Combine', exact: true });
  await tabTo('Combine', go);
  await win.keyboard.press('Enter');
  await expect(dialog.getByTestId('combine-videos-job')).toHaveAttribute('data-state', 'done', {
    timeout: 90_000,
  });
  // The mouse is told why too, in words a screen reader already has from the button's name.
  await last.hover({ force: true });
  const tip = win.getByRole('tooltip', { includeHidden: true });
  await expect(tip).toContainText('two videos are the fewest to combine');
  await win.mouse.move(2, 2);
  await expect(tip).toHaveCount(0);
  await win.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(film('Placeholder C'), 'back where it came from').toBeFocused();
});

test('a film’s start and end, by its timeline and typed', async () => {
  const [id = ''] = await media('Placeholder A');
  await choose('Edit Video…');
  const dialog = win.getByTestId('edit-video');
  const line = dialog.getByRole('slider').first();
  await expect(line).toBeEnabled();
  await tabTo('the timeline', line);
  await win.keyboard.press('PageUp');
  await expect.poll(() => line.inputValue().then(Number)).toBeGreaterThan(0);
  await tabTo('Start here', dialog.getByRole('button', { name: 'Start here', exact: true }));
  await win.keyboard.press('Enter');
  const end = dialog.getByLabel('End (seconds)', { exact: true });
  await tabTo('the end', end);
  await win.keyboard.press(`${MOD}+a`);
  await win.keyboard.type('2.5');
  await tabTo('Save', dialog.getByRole('button', { name: 'Save', exact: true }));
  await win.keyboard.press('Enter');
  const trim = () =>
    win.evaluate(async (id) => {
      const read: VideoEditResult = await (globalThis as PageGlobals).drashti.media.videoEdit(id);
      return read.ok ? read.edit.recipe.trim : null;
    }, id);
  await expect.poll(async () => (await trim())?.endMs).toBe(2500);
  expect((await trim())?.startMs).toBeGreaterThan(0);
  await expect(dialog.getByText('Nothing changed yet.', { exact: true })).toBeVisible();
  await expect(
    dialog.locator(':focus').or(dialog.and(win.locator(':focus'))),
    'the keyboard stays',
  ).toHaveCount(1);
  await win.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(film('Placeholder A'), 'back where it came from').toBeFocused();
});
