import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  chooseMenuItem,
  holdStill,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { openMore, openWhenEnds } from '../helpers/menu-more';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';

/*
 * The short right-click menus (alpha.33; the owner, 30 Dec 2026: "why are there so many options?"; "left click should
 * allow me to minimise"): by the mouse, the keys and a held finger; nothing lost behind More; and one click outside an
 * open menu shuts it and does what it pressed, but never puts another thing before the hall.
 */
const VIDEO = 'Placeholder clip';
const PICTURE = 'Placeholder backdrop';
const SOUND = 'Placeholder tone';
const REVEAL = process.platform === 'win32' ? 'Show in Explorer' : 'Show in Finder';
const OUT = process.env['A31_OUT'];

let app: ElectronApplication;
let win: Page;

test.beforeEach(async () => {
  ({ app } = await launchApp());
  win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-menus-'));
  const ids = await importAndGetIds(win, [
    await makeTestVideo(win, join(dir, `${VIDEO}.webm`), { seconds: 4 }),
    await makeTestImage(win, join(dir, `${PICTURE}.png`), { color: '#7c2d12' }),
    makeTestTone(join(dir, `${SOUND}.wav`), { seconds: 4 }),
  ]);
  await win.evaluate(async (ids) => {
    const d = (globalThis as PageGlobals).drashti;
    const list = await d.playlists.create('Placeholder menus', null, false);
    if (!list.ok) throw new Error(list.message);
    const added = await d.playlists.addItems(
      list.ids[0] ?? '',
      null,
      // The video last too, where a menu has the least room under it.
      [...ids, ...ids.slice(1), ...ids].map((mediaId) => ({ kind: 'media' as const, mediaId })),
    );
    if (!added.ok) throw new Error(added.message);
  }, ids);
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder menus' }).click();
  await expect(row(VIDEO)).toHaveCount(2);
});
test.afterEach(() => app.close());

const row = (name: string) =>
  win.getByTestId('open-playlist').getByTestId('playlist-item').filter({ hasText: name });
const menu = () => win.getByRole('menu');
const up = () =>
  win.evaluate(async () => {
    const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return { item: state.live.playlist?.itemId ?? null, black: state.blackout };
  });
const entries = (): Promise<(string | null)[]> =>
  menu()
    .locator('button')
    .evaluateAll((all) =>
      all.map((b) => b.getAttribute('aria-label') ?? b.children.item(1)?.textContent ?? null),
    );
const inWindow = async (of: Locator) => {
  const box = await of.boundingBox();
  const size = await win.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(box).not.toBeNull();
  if (!box) return;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(size.width);
  expect(box.y + box.height).toBeLessThanOrEqual(size.height);
};
const picture = async (name: string) => {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  await win.screenshot({ path: join(OUT, `${name}.png`) });
};

const FIRST = ['Edit video…', 'When it ends', 'Rename…', REVEAL, 'More', 'Remove from playlist and Library'];
const RARE = [
  'Back from More',
  'Trim (start, end and markers)…',
  'Captions…',
  'Timers when it goes up…',
  'Cue',
  'Media information…',
  'Sound and picture…',
  'Cut the silent start and end',
  'Same volume as the others',
  'Pin to the quick bar',
];

test('a video’s row by the mouse: six entries, everything else one step behind them, whole in the window', async () => {
  test.setTimeout(180_000);
  // The last row: its menu has the least room.
  await row(VIDEO).last().click({ button: 'right' });
  await expect.poll(entries).toEqual(FIRST);
  await expect(menu().getByRole('menuitem', { name: /^When it ends/u })).toContainText('Wallpaper');
  await inWindow(menu());
  await picture('video-row');
  await expectNoSeriousA11yIssues(win, 'a video row’s menu', '[role="menu"]');

  await openMore(win);
  await expect.poll(async () => (await entries()).toSorted()).toEqual(RARE.toSorted());
  await inWindow(menu());
  await picture('video-row-more');
  await expectNoSeriousA11yIssues(win, 'a video row’s More', '[role="menu"]');
  await menu().getByTestId('menu-back').click();
  await expect.poll(entries).toEqual(FIRST);

  await openWhenEnds(win);
  await expect(menu().getByRole('menuitemradio')).toHaveText(['Wallpaper', 'Next item', 'Loop', 'Freeze']);
  await expect(menu().getByRole('menuitemradio', { name: 'Wallpaper' })).toBeFocused();
  await picture('video-row-when-it-ends');
  await menu().getByRole('menuitemradio', { name: 'Loop' }).click();
  await expect(menu()).toHaveCount(0);
  await row(VIDEO).last().click({ button: 'right' });
  await expect(menu().getByRole('menuitem', { name: /^When it ends/u })).toContainText('Loop');

  // A double-click on More opens it and chooses nothing behind it.
  await menu().getByRole('menuitem', { name: 'More', exact: true }).dblclick();
  await expect(menu().getByTestId('menu-back')).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(menu()).toHaveCount(0);
  await expect(win.getByRole('dialog')).toHaveCount(0);
  expect((await up()).item).toBeNull();
});

test('a picture’s and a sound’s row, and the same in Media', async () => {
  test.setTimeout(180_000);
  await row(PICTURE).first().click({ button: 'right' });
  await expect.poll(entries).toEqual(['Picture editor…', 'Rename…', REVEAL, 'More', 'Remove from playlist']);
  await openMore(win);
  await expect
    .poll(async () => (await entries()).toSorted())
    .toEqual(
      ['Back from More', 'Timers when it goes up…', 'Save picture…', 'Pin to the quick bar'].toSorted(),
    );
  await win.keyboard.press('Escape');

  await row(SOUND).first().click({ button: 'right' });
  await expect
    .poll(entries)
    .toEqual(['Trim (start, end and markers)…', 'Rename…', REVEAL, 'More', 'Remove from playlist']);
  await win.keyboard.press('Escape');

  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  await win.getByTestId('media-item').filter({ hasText: VIDEO }).click({ button: 'right' });
  await expect
    .poll(entries)
    .toEqual(['Add to “Placeholder menus”', 'Edit video…', 'Rename…', REVEAL, 'More', 'Delete…']);
  await picture('video-in-media');
});

test('by the keys: into More and back with the arrows, Esc shuts all of it, and the show never moves', async () => {
  const video = row(VIDEO).first();
  await video.focus();
  await win.keyboard.press('Shift+F10');
  await expect(menu().getByRole('menuitem', { name: 'Edit video…' })).toBeFocused();
  const more = menu().getByRole('menuitem', { name: 'More', exact: true });
  for (let i = 0; i < 4; i++) await win.keyboard.press('ArrowDown');
  await expect(more).toBeFocused();
  // An arrow to the side on an entry with nothing behind it does nothing.
  await win.keyboard.press('ArrowRight');
  await expect(menu().getByRole('menuitem', { name: 'Trim (start, end and markers)…' })).toBeFocused();
  await win.keyboard.press('ArrowRight');
  await expect(menu().getByTestId('menu-back')).toBeVisible();
  await win.keyboard.press('ArrowLeft');
  await expect(more).toBeFocused();
  await win.keyboard.press('Enter');
  await expect(menu().getByTestId('menu-back')).toBeVisible();
  await win.keyboard.press('Home');
  await win.keyboard.press('Space');
  await expect(more).toBeFocused();
  await win.keyboard.press('Space');
  await expect(menu().getByTestId('menu-back')).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(menu()).toHaveCount(0);
  await expect(video).toBeFocused();
  expect((await up()).item).toBeNull();
});

test('by a held finger: the menu, More and a choice, by touch alone', async () => {
  const cdp = await win.context().newCDPSession(win);
  await win.evaluate(() => {
    for (const type of [
      'touchstart',
      'touchend',
      'pointerup',
      'pointercancel',
      'contextmenu',
      'mousedown',
      'click',
    ])
      window.addEventListener(type, (e) => console.log(`touch: ${type} ${String(e.cancelable)}`), true);
  });
  win.on('console', (m) => {
    if (m.text().startsWith('touch: ')) console.log(m.text());
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touch = async (on: Locator, heldMs: number) => {
    const box = await on.boundingBox();
    if (!box) throw new Error('nothing to touch');
    const at = { x: Math.round(box.x + 40), y: Math.round(box.y + box.height / 2) };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    if (heldMs > 0) await expect(menu()).toBeVisible({ timeout: heldMs });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await touch(row(VIDEO).first(), 5000);
  await expect.poll(entries).toEqual(FIRST);
  // The finger that opened it lifts: it stays, and nothing went up.
  expect((await up()).item).toBeNull();
  await touch(menu().getByRole('menuitem', { name: 'More', exact: true }), 0);
  await expect(menu().getByTestId('menu-back')).toBeVisible();
  await touch(menu().getByRole('menuitem', { name: 'Media information…' }), 0);
  await expect(win.getByTestId('media-info')).toBeVisible();
  expect((await up()).item).toBeNull();
});

test('one click outside shuts the menu and does what it pressed; on a row it only shuts, so the hall never changes by it', async () => {
  test.setTimeout(180_000);
  // A row whose one click puts it up: the first only shuts the menu, the next is the row's.
  await row(VIDEO).first().click({ button: 'right' });
  await expect(menu()).toBeVisible();
  await row(PICTURE).last().click();
  await expect(menu()).toHaveCount(0);
  await holdStill(async () => (await up()).item === null, 800, 'the click that shut the menu put nothing up');
  await row(PICTURE).last().click();
  await expect.poll(async () => (await up()).item).not.toBeNull();

  // Let go of somewhere else, that press shuts only; the next click on the row is its own again.
  await row(VIDEO).first().click({ button: 'right' });
  const to = await row(PICTURE).first().boundingBox();
  if (!to) throw new Error('no row');
  await win.mouse.move(to.x + 30, to.y + 10);
  await win.mouse.down();
  await expect(menu()).toHaveCount(0);
  await win.mouse.move(to.x + 34, to.y + 12);
  await win.mouse.up();
  const was = (await up()).item;
  await row(PICTURE).first().click();
  await expect.poll(async () => (await up()).item).not.toBe(was);

  // Black-out and its undoing act at once, as with no menu.
  await row(VIDEO).first().click({ button: 'right' });
  await win.getByTestId('blackout-button').click();
  await expect(menu()).toHaveCount(0);
  await expect.poll(async () => (await up()).black).toBe(true);
  await win.getByTestId('blackout-button').click();

  // The Library, in the top bar: one click.
  await row(VIDEO).first().click({ button: 'right' });
  await expect(menu()).toBeVisible();
  await openLibrary(win);
  await expect(menu()).toHaveCount(0);
  await win.keyboard.press('Escape');

  // A tool on the right, a tab of the Library, and another row's bin: one click each.
  await row(VIDEO).first().click({ button: 'right' });
  const tool = win.locator('button[data-testid^="tool-rail-"]').first();
  const pressed = await tool.getAttribute('aria-pressed');
  const open = await tool.getAttribute('aria-expanded');
  await tool.click();
  await expect(menu()).toHaveCount(0);
  await expect
    .poll(async () => [await tool.getAttribute('aria-pressed'), await tool.getAttribute('aria-expanded')])
    .not.toEqual([pressed, open]);
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  await win.getByTestId('media-item').first().click({ button: 'right' });
  await expect(menu()).toBeVisible();
  await win.getByTestId('library-tab-presentations').click();
  await expect(menu()).toHaveCount(0);
  await expect(win.getByTestId('library-tab-presentations')).toHaveAttribute('aria-selected', 'true');
  await win.getByTestId('library-tab-media').click();
  const files = win.getByTestId('media-item');
  const many = await files.count();
  // The sound chosen, so that its bin is there; the menu is another row's.
  await files.filter({ hasText: SOUND }).click();
  await files.filter({ hasText: PICTURE }).click({ button: 'right' });
  await win.getByRole('button', { name: /^Delete “Placeholder tone/u }).click();
  await expect(menu()).toHaveCount(0);
  // Its bin answers at once: it asks, as the sound is in the playlist.
  await expect(win.getByRole('alertdialog').or(win.getByRole('dialog', { name: /^Delete/u }))).toBeVisible();
  expect(await files.count()).toBe(many);
  await win.keyboard.press('Escape');
  await win.keyboard.press('Escape');
});

test('the window’s own buttons and the menu bar, with a menu open: they act, and no menu is left standing', async () => {
  const opened = async () => {
    await row(VIDEO).first().click({ button: 'right' });
    await expect(menu()).toBeVisible();
  };
  // Zoom.
  await opened();
  await sizeOperatorWindow(app, win, { width: CI_WINDOW.width + 160, height: CI_WINDOW.height + 80 });
  await expect(menu()).toHaveCount(0);
  // Minimised, and back.
  await opened();
  const minimised = await app.evaluate(async ({ BrowserWindow }) => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    w?.minimize();
    return w?.isMinimized();
  });
  expect(minimised, 'a menu does not hold the window').toBe(true);
  // A window under test never has the keyboard, so it cannot lose it: said to the page as the system says it.
  await win.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(menu()).toHaveCount(0);
  await app.evaluate(async ({ BrowserWindow }) => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    BrowserWindow.getAllWindows()
      .find((b) => b.webContents.getURL().includes('index.html'))
      ?.restore();
  });
  // The menu bar: Help › Keyboard Shortcuts….
  await opened();
  await chooseMenuItem(app, 'keyboard-shortcuts');
  await expect(win.getByTestId('keys-sheet')).toBeVisible();
  await expect(menu()).toHaveCount(0);
});
