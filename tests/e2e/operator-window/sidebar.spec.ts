import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHAT_API } from '../../../src/shared/phones/chat';
import { settled } from '../helpers/a11y';
import { cardsShow, catchAt, letGo } from '../every-colour/cards';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from '../helpers/shows/devices';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  letTimePass,
  openLibrary,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { PLAYLIST } from '../helpers/shows/placeholder-show';
import { makeTestImage } from '../helpers/shows/test-media';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The left column as the owner's film of 25 Dec has it (alpha.31): the light that goes with the mouse from row to row.
 * Each movement is caught half-way in the real app and then left to end: nothing of it may stay in the page.
 * Placeholder content only.
 */
const PANE = "[data-answer-layer='follow']";

async function start() {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  await cardsShow(win);
  // Such a movement waits until the show has been quiet for 800 ms (ui/movement/motion.ts QUIET_MS).
  await letTimePass(win, 1000, 'the show is quiet');
  return { app, win };
}
const rows = (win: Page) => win.getByTestId('playlist-tree').getByTestId('playlist-node');
async function pointAt(win: Page, nth: number) {
  const box = await rows(win).nth(nth).boundingBox();
  if (!box) throw new Error(`no row ${String(nth)}`);
  await win.mouse.move(box.x + 60, box.y + box.height / 2);
  return box;
}
/** What goes as a copy of itself: a page of the panel that another has come in place of. */
const LEAVING = '[data-leaving-host]';
/** Whether a pane, or `what`, was in the page at any moment while `act` was done and a little after. */
async function paneDuring(win: Page, act: () => Promise<unknown>, what = PANE): Promise<boolean> {
  await win.evaluate((pane) => {
    const at = globalThis as { a31Pane?: boolean; a31PaneWatch?: MutationObserver };
    at.a31Pane = false;
    at.a31PaneWatch = new MutationObserver(() => {
      if (document.querySelector(pane)) at.a31Pane = true;
    });
    at.a31PaneWatch.observe(document.body, { childList: true });
  }, what);
  await act();
  await letTimePass(win, 250, 'longer than the light takes');
  return win.evaluate(() => {
    const at = globalThis as { a31Pane?: boolean; a31PaneWatch?: MutationObserver };
    at.a31PaneWatch?.disconnect();
    return at.a31Pane ?? false;
  });
}

test('the light goes with the mouse from row to row, and lies over nothing once it is there', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start();
  try {
    const list = win.getByTestId('playlist-tree');
    const first = await pointAt(win, 1);
    await expect(win.locator(PANE)).toHaveCount(0);
    const caught = catchAt(win, 40, PANE);
    const second = await pointAt(win, 2);
    expect(await caught).toBe(1);
    await expect(list).toHaveAttribute('data-following', '');
    const pane = await win.locator(PANE).boundingBox();
    if (!pane) throw new Error('the pane is not there');
    // Between the two rows, as wide as they are, and it takes no press.
    expect(pane.y).toBeGreaterThan(first.y);
    expect(pane.y).toBeLessThan(second.y);
    expect(Math.abs(pane.width - second.width)).toBeLessThan(1);
    expect(await win.locator(PANE).evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
    const paint = await win.locator(PANE).evaluate((node) => getComputedStyle(node).backgroundImage);
    expect(paint).toContain('linear-gradient');
    await letGo(win);
    await expect(win.locator(PANE)).toHaveCount(0);
    await expect(list).not.toHaveAttribute('data-following');
    // The row has the pane's own ground now.
    expect(
      await rows(win)
        .nth(2)
        .evaluate((node) => getComputedStyle(node).backgroundImage),
    ).toBe(paint);
  } finally {
    await app.close();
  }
});

const goLive = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const show = (await d.library.listPresentations())[0];
    if (show) await d.engine.dispatch({ type: 'goLive', presentationId: show.id, slideIndex: 0 });
  });

test('the light stays where it is for a list that moves under a still mouse, and while anything is live', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start();
  try {
    await pointAt(win, 1);
    expect(await paneDuring(win, () => pointAt(win, 2)), 'with the mouse').toBe(true);
    await pointAt(win, 1);
    await letTimePass(win, 250, 'longer than the light takes');
    const moved = await paneDuring(win, () =>
      win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        await d.playlists.create('AA placeholder first', null, false);
      }),
    );
    expect(moved, 'a new row above it').toBe(false);
    await goLive(win);
    await letTimePass(win, 1000, 'the show is quiet, and live');
    await pointAt(win, 1);
    expect(await paneDuring(win, () => pointAt(win, 2)), 'live').toBe(false);
    // Pointed at, the row still says so, at once.
    expect(
      await rows(win)
        .nth(2)
        .evaluate((node) => getComputedStyle(node).backgroundImage),
    ).toContain('linear-gradient');
  } finally {
    await app.close();
  }
});

// ---- the column folded to its rail ---------------------------------------------------------------------------

/** What an operator's hand knows the place of: none of it may move by a pixel. */
const KEPT = ['show-next', 'show-back', 'show-oops', 'blackout-button'] as const;
const box = async (win: Page, id: string) => {
  const at = await win.getByTestId(id).first().boundingBox();
  if (!at) throw new Error(`no ${id}`);
  return at;
};
const keptPlaces = async (win: Page) => ({
  ...Object.fromEntries(await Promise.all(KEPT.map(async (id) => [id, await box(win, id)] as const))),
  'Clear all': await win
    .getByTestId('layer-bar')
    // For ten seconds after a Clear all the same key says Put it back.
    .getByRole('button', { name: /^(?:Clear all|Put it back)/u })
    .boundingBox(),
});
const width = async (win: Page, id: string) => Math.round((await box(win, id)).width);
const RAIL = 60;

test('at every size of window no key of the show moves by a pixel as the playlists fold and open', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    for (const [width, height] of [
      [1024, 645],
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      const kept = await keptPlaces(win);
      for (const says of ['folded', 'open']) {
        await win.getByTestId('left-fold').click();
        await settled(win);
        expect(await keptPlaces(win), `${says} at ${String(width)}`).toEqual(kept);
      }
    }
  } finally {
    await app.close();
  }
});

test('the playlists fold to a rail and open again as one pane, the slides have the room at once, and no key of the show moves', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    const kept = await keptPlaces(win);
    const open = await width(win, 'column-left');
    const middle = await box(win, 'column-middle');
    let caught = catchAt(win, 60, '.arrangement-list-column');
    await win.getByTestId('left-fold').click();
    await caught;
    // Half-way: the window is laid out as it will be, and the pane alone is on its way out from under the key.
    expect(await width(win, 'column-left')).toBe(RAIL);
    const now = await box(win, 'column-middle');
    expect(Math.round(now.x)).toBe(RAIL);
    expect(Math.round(now.width - middle.width)).toBe(open - RAIL);
    const pane = await win.locator('.arrangement-list-column').boundingBox();
    expect(pane?.width, 'the list is not laid out anew').toBe(open);
    expect(pane?.x).toBeLessThan(0);
    expect(pane?.x).toBeGreaterThan(RAIL - open);
    await letGo(win);
    await expect(win.locator('.arrangement-list-column')).toBeHidden();
    await expect(win.getByTestId('left-rail')).toBeVisible();
    expect(await keptPlaces(win)).toEqual(kept);

    // A playlist opens from the rail, which stays as it is.
    await win.getByTestId('left-rail-playlist').nth(1).click();
    await expect(win.getByTestId('left-rail-playlist').nth(1)).toHaveAttribute('aria-current', 'true');
    const name = await win.getByTestId('left-rail-playlist').nth(1).getAttribute('data-tip');
    await expect(win.getByTestId('open-playlist').getByRole('heading').first()).toContainText(name ?? '?');
    expect(await width(win, 'column-left')).toBe(RAIL);
    // Its pencil and its bin are not drawn over the slides, and Tab finds none of the list's keys.
    await expect(win.locator('.arrangement-list-column').getByRole('button')).toHaveCount(0);

    caught = catchAt(win, 60, '.arrangement-list-column');
    await win.getByTestId('left-fold').click();
    await caught;
    expect(await width(win, 'column-left')).toBe(open);
    expect(await box(win, 'column-middle')).toEqual(middle);
    await letGo(win);
    await expect(rows(win).first()).toBeVisible();
    expect(await keptPlaces(win)).toEqual(kept);
  } finally {
    await app.close();
  }
});

test('folded, it opens for the Library and gives the room back with the keyboard; it is remembered, and is there at once by key', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    const open = await width(win, 'column-left');
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
    await win.keyboard.press(`${mod}+Shift+L`);
    expect(await width(win, 'column-left')).toBe(RAIL);
    expect(
      await win.evaluate(
        () =>
          document.getAnimations().filter((a) => {
            const on = (a.effect as KeyframeEffect | null)?.target;
            return (
              on?.closest('.arrangement-list-column, [data-testid="left-rail"], [data-left-edge]') != null
            );
          }).length,
      ),
      'nothing moves for a key',
    ).toBe(0);
    await win.reload();
    await operatorReady(win);
    expect(await width(win, 'column-left'), 'remembered').toBe(RAIL);

    await win.getByTestId('left-rail-library').click();
    await expect(win.getByTestId('library-sheet')).toBeVisible();
    expect(await width(win, 'column-left')).toBe(open);
    await win.keyboard.press('Escape');
    await expect(win.getByTestId('left-rail')).toBeVisible();
    expect(await width(win, 'column-left')).toBe(RAIL);
    await expect(win.getByTestId('left-rail-library')).toBeFocused();

    // A new playlist is named in the list, and what ends the name never moves the slides under the hand.
    await win.getByTestId('left-rail').getByRole('button', { name: 'New playlist or folder' }).click();
    await win.getByRole('menuitem', { name: 'New playlist', exact: true }).click();
    const field = win.getByRole('textbox', { name: 'Playlist name' });
    await expect(field).toBeVisible();
    await field.fill('Placeholder new one');
    await field.press('Enter');
    await expect(rows(win).filter({ hasText: 'Placeholder new one' })).toBeVisible();
    expect(await width(win, 'column-left')).toBe(open);
  } finally {
    await app.close();
  }
});

test('while something is live the column folds at once, and nothing of the show moves', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start();
  try {
    await goLive(win);
    await letTimePass(win, 1000, 'the show is quiet, and live');
    const kept = await keptPlaces(win);
    const live = await box(win, 'live-preview');
    await win.evaluate(() => {
      const at = globalThis as { a31Moved?: number };
      at.a31Moved = 0;
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the part it was asked of, with apply()
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.closest('[data-arrangement-slot="left"], [data-left-edge]'))
          at.a31Moved = (at.a31Moved ?? 0) + 1;
        return animate.apply(this, args);
      };
    });
    await win.getByTestId('left-fold').click();
    await expect(win.getByTestId('left-rail')).toBeVisible();
    expect(await width(win, 'column-left')).toBe(RAIL);
    expect(
      await win.evaluate(() => (globalThis as { a31Moved?: number }).a31Moved),
      'nothing slides or fades',
    ).toBe(0);
    expect(await keptPlaces(win)).toEqual(kept);
    expect(await box(win, 'live-preview')).toEqual(live);
  } finally {
    await app.close();
  }
});

test('folded, the wallpaper’s picture opens the same chooser beside the rail, over nothing of the show; it chooses, switches the Wallpaper, and goes with Escape, a press outside and the fold', async () => {
  test.setTimeout(150_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-rail-wall-'));
  const { app, win } = await start();
  const key = win.getByTestId('wallpaper-choose');
  const chooser = win.getByTestId('wallpaper-picker');
  const fold = () => win.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+Shift+L`);
  try {
    const media = await importAndGetIds(win, [
      await makeTestImage(win, join(work, 'Placeholder lake.png'), { color: '#1e3a8a' }),
      await makeTestImage(win, join(work, 'Placeholder hill.png'), { color: '#7c2d12' }),
    ]);
    await win.evaluate(async (ids) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const id of ids) {
        const made = await d.wallpapers.add([id], null);
        if (!made.ok) throw new Error(made.message);
      }
    }, media);
    await goLive(win);
    await win.getByTestId('left-fold').click();
    await win.getByTestId('left-rail-playlist').nth(1).click();
    for (const [width, height] of [
      [1024, 645],
      [1440, 830],
    ] as const) {
      const at = `at ${String(width)}`;
      await sizeOperatorWindow(app, win, { width, height });
      await settled(win);
      const kept = await keptPlaces(win);
      const own = await key.boundingBox();
      expect(Math.min(own?.width ?? 0, own?.height ?? 0), at).toBeGreaterThanOrEqual(36);
      await key.hover();
      await expect(win.locator('.glide-tip')).toHaveText('Wallpaper');
      await key.click();
      await expect(chooser).toBeVisible();
      await expect(win.locator('.glide-tip')).toHaveCount(0);
      await settled(win);
      const over = await chooser.evaluate((node) => {
        const a = node.getBoundingClientRect();
        const parts = ['top', 'left', 'wallpaper', 'live', 'rail', 'bar'].map(
          (slot) => `[data-arrangement-slot="${slot}"]`,
        );
        return [...parts, '[data-left-edge]'].filter((part) => {
          const b = document.querySelector(part)?.getBoundingClientRect();
          if (!b) throw new Error(`no ${part}`);
          return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        });
      });
      expect(over, `${at} it lies over nothing of the show`).toEqual([]);
      const tile = chooser
        .getByTestId('wallpaper-tile')
        .filter({ hasText: width === 1024 ? 'lake' : 'hill' });
      await tile.click();
      await expect(chooser).toHaveCount(0);
      await expect(key).toBeFocused();
      await expect(key.locator('[data-wallpaper-thumbnail]')).toHaveAttribute(
        'data-wallpaper-thumbnail',
        media[width === 1024 ? 0 : 1] ?? '',
      );

      // On and off at its foot, as the wide key has it; the rail says it is on.
      await key.click();
      const wide = chooser.getByTestId('wallpaper-button');
      await wide.click();
      await expect(wide).toContainText('Wallpaper is on');
      await expect(key).toHaveAttribute('data-lit', 'true');
      await wide.click();
      await expect(key).not.toHaveAttribute('data-lit');
      await win.keyboard.press('Escape');
      await expect(chooser).toHaveCount(0);
      await expect(key).toBeFocused();

      await key.click();
      await expect(chooser).toBeVisible();
      await win.getByTestId('open-playlist').getByRole('heading').first().click();
      await expect(chooser).toHaveCount(0);
      await expect(key).toBeFocused();
      expect(await keptPlaces(win), at).toEqual(kept);
    }

    // The column opens, and folds, over an open chooser: it goes, and the keyboard is on the key that opens it.
    for (const says of ['open', 'folded']) {
      await key.click();
      await expect(chooser).toBeVisible();
      await fold();
      await expect(chooser, says).toHaveCount(0);
      await expect(key, says).toBeFocused();
    }
    await expect(win.getByTestId('left-rail')).toBeVisible();
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test('a menu begins as the key that opens it, in its colour, and its three dots stand upright while it is open', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start();
  try {
    const sheet = await openLibrary(win);
    await letTimePass(win, 1000, 'the Library is there');
    const importer = sheet.getByRole('button', { name: 'Import…', exact: true });
    await importer.hover();
    await letTimePass(win, 400, 'the key is itself');
    const round = await importer.evaluate((node) => getComputedStyle(node).borderTopLeftRadius);
    const caught = catchAt(win, 0, '[role="menu"]');
    await importer.click();
    await caught;
    const face = win.locator('[role="menu"] [data-console-choice-surface]');
    const worn = await face
      .locator(':scope > span')
      .last()
      .evaluate((node) => {
        const { backgroundImage, backgroundColor, opacity } = getComputedStyle(node);
        return { made: `${backgroundImage} ${backgroundColor}`, opacity };
      });
    expect(worn.opacity).toBe('1');
    expect(worn.made).not.toBe('none rgba(0, 0, 0, 0)');
    // Its corners too: the cut's own, back from shares of the face to px.
    const corner = await face.evaluate((node) => {
      const [, share = 'NaN'] = /round ([\d.]+)%/u.exec(getComputedStyle(node).clipPath) ?? [];
      return (Number(share) / 100) * node.getBoundingClientRect().width;
    });
    expect(corner).toBeCloseTo(parseFloat(round), 0);
    await letGo(win);
    await expect(face).toBeHidden();
    await win.keyboard.press('Escape');
    await closeLibrary(win);

    await rows(win).nth(1).click();
    const more = win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' });
    const turned = () => more.locator('svg').evaluate((node) => getComputedStyle(node).rotate);
    expect(await turned()).toBe('none');
    await more.click();
    await expect(win.getByRole('menu')).toBeVisible();
    await expect.poll(turned).toBe('90deg');
    await win.keyboard.press('Escape');
    await expect.poll(turned).toMatch(/^(?:none|0deg)$/u);
  } finally {
    await app.close();
  }
});

test('a folder opens as a page of its own in the panel and goes back the other way, with the keyboard; nothing of it stays', async () => {
  test.setTimeout(180_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-inner-'));
  const top = join(work, 'Placeholder Sabha');
  mkdirSync(join(top, 'Week 1', 'Pictures'), { recursive: true });
  const { app, win } = await launchMotionApp({
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_SMART_SCAN_MS: '1000',
    DRASHTI_TEST_SMART_SETTLE_MS: '500',
  });
  try {
    for (const name of ['Opening.png', join('Week 1', 'First.png'), join('Week 1', 'Pictures', 'Deep.png')])
      await makeTestImage(win, join(top, name), { color: '#14532d' });
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    }, top);
    await win.getByRole('button', { name: 'New playlist or folder', exact: true }).click();
    await win.getByRole('menuitem', { name: 'Smart Playlist from a Folder…', exact: true }).click();
    const panel = win.getByTestId('playlist-folders');
    const folder = panel.getByTestId('playlist-folder');
    await expect(folder).toHaveText(/Week 1/u, { timeout: 120_000 });
    await letTimePass(win, 1000, 'the show is quiet');

    const caught = catchAt(win, 60, '[data-testid="playlist-folders"]');
    expect(await paneDuring(win, () => folder.click(), LEAVING), 'the list it was in goes').toBe(true);
    expect(await caught).toBeGreaterThan(1);
    // There and pressable from its first frame: only what is drawn on it is on its way, from the right.
    const back = win.getByTestId('folder-up');
    await expect(back).toHaveText('Back to Placeholder Sabha');
    const inner = folder.filter({ hasText: 'Pictures' });
    const place = await inner.boundingBox();
    const drawn = await inner.locator(':scope > *').first().boundingBox();
    await letGo(win);
    expect(await inner.boundingBox()).toEqual(place);
    expect((await inner.locator(':scope > *').first().boundingBox())?.x).toBeLessThan(drawn?.x ?? 0);
    await expect(win.locator(LEAVING)).toHaveCount(0);

    // The keyboard goes with the pages, and nothing moves for it.
    await back.focus();
    const byKey = await paneDuring(win, () => win.keyboard.press('Enter'), LEAVING);
    expect(byKey, 'by key it stands there at once').toBe(false);
    await expect(folder).toHaveText(/Week 1/u);
    await expect(folder).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(back).toBeFocused();
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test('what lies behind a dialog steps back and comes forward again; LIVE and the show controls never do, and in a live sabha nothing does', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  const behind = () =>
    win
      .locator('[data-arrangement-slot="left"], [data-arrangement-slot="middle"]')
      .evaluateAll((parts) => parts.map((part) => getComputedStyle(part).scale));
  const live = win.locator('[data-arrangement-slot="live"]');
  const openAndShut = async (says: string, back: string) => {
    const kept = [await keptPlaces(win), await live.boundingBox()];
    // By the mouse: opened by a key, a dialog is there at once and nothing moves for it.
    await rows(win).nth(1).click();
    await chooseMenuItem(app, 'keyboard-shortcuts');
    const dialog = win.getByTestId('keys-sheet');
    await expect(dialog).toBeVisible();
    await settled(win);
    expect(await behind(), says).toEqual([back, back]);
    expect([await keptPlaces(win), await live.boundingBox()], says).toEqual(kept);
    await dialog
      .getByRole('button', { name: /^Close/u })
      .first()
      .click();
    await expect(dialog).toHaveCount(0);
    await settled(win);
    expect(await behind(), `${says}, shut again`).toEqual(['none', 'none']);
  };
  try {
    await openAndShut('nothing on the screens', '0.985');
    await goLive(win);
    await openAndShut('a slide on the screens', 'none');
  } finally {
    await app.close();
  }
});

test('a chat’s popup waits while it is pointed at and goes once it is left; a mouse that lies still where it comes up never keeps it', async () => {
  test.setTimeout(150_000);
  const { app, win } = await launchMotionApp({ ...NETWORK_ENV, DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await cardsShow(win);
    const { port } = await networkOn(win);
    const token = await pairToken(win, port, 'remote', 'Placeholder phone');
    const post = async (path: string, body: object) => {
      expect((await apiCall(port, path, { method: 'POST', token, body })).status).toBe(200);
    };
    await post(CHAT_API.name, { name: 'Placeholder Sender' });
    await win.mouse.move(700, 20);
    await post(CHAT_API.send, { text: 'Placeholder first' });
    const pop = win.getByTestId('chat-pop');
    await expect(pop).toBeVisible();
    await settled(win);
    const at = await pop.boundingBox();
    if (!at) throw new Error('no popup');
    const [x, y] = [at.x + at.width / 3, at.y + at.height / 2];
    await win.mouse.move(x, y, { steps: 4 });
    await letTimePass(win, 11_000, 'longer than its ten seconds');
    await expect(pop, 'pointed at').toBeVisible();
    await win.mouse.move(700, 20);
    await expect(pop, 'left').toHaveCount(0, { timeout: 15_000 });

    await win.mouse.move(x, y);
    await post(CHAT_API.send, { text: 'Placeholder second' });
    await expect(pop).toBeVisible();
    await expect(pop, 'the mouse lies still under it').toHaveCount(0, { timeout: 15_000 });
  } finally {
    await app.close();
  }
});

test('a long playlist’s end can be scrolled clear of a chat’s popup, so Add a video… takes its press; nothing moves as the popup comes and goes, and a short playlist has no scroll bar for it', async () => {
  test.setTimeout(150_000);
  const { app, win } = await launchMotionApp({ ...NETWORK_ENV, DRASHTI_TEST_MOTION_AT_START: '' });
  try {
    await cardsShow(win);
    const { port } = await networkOn(win);
    const token = await pairToken(win, port, 'remote', 'Placeholder phone');
    const post = async (path: string, body: object) => {
      expect((await apiCall(port, path, { method: 'POST', token, body })).status).toBe(200);
    };
    await post(CHAT_API.name, { name: 'Placeholder Sender' });
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    const key = win.getByTestId('playlist-add-video');
    const list = win.getByTestId('playlist-items');
    const pop = win.getByTestId('chat-pop');
    /** The room past the list's end, how far it is scrolled, where the key stands, and whether a press on it is its own. */
    const read = () =>
      list.evaluate((el) => {
        const video = el.querySelector('[data-testid="playlist-add-video"]');
        const at = video?.getBoundingClientRect();
        const hit = at && document.elementFromPoint(at.x + at.width / 2, at.bottom - 2);
        return {
          over: el.scrollHeight - el.clientHeight,
          top: el.scrollTop,
          y: at?.y,
          own: Boolean(hit && video?.contains(hit)),
        };
      });
    const zoomTo = (factor: number) =>
      app.evaluate(({ BrowserWindow }, f) => {
        for (const w of BrowserWindow.getAllWindows())
          if (w.webContents.getURL().includes('index.html')) w.webContents.setZoomFactor(f);
      }, factor);

    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    for (const zoom of [1, 2]) {
      await zoomTo(zoom);
      await expect.poll(() => win.evaluate(() => innerWidth)).toBeLessThanOrEqual(1024 / zoom + 8);
      await settled(win);
      // To its end, and at 200 % the window's page too, which is taller than the window then.
      await list.evaluate((el) => {
        el.scrollTo({ top: el.scrollHeight, behavior: 'instant' });
        el.scrollIntoView({ block: 'end', behavior: 'instant' });
      });
      const before = await read();
      expect(before.over, `at ${String(zoom * 100)} %: a list longer than its place`).toBeGreaterThan(8);
      // The tallest it can be: a name, two lines, and that there are more.
      for (const n of [1, 2])
        await post(CHAT_API.send, { text: `Placeholder ${String(n)}\nsecond line\nthird` });
      await expect(pop).toBeVisible();
      await settled(win);
      expect(await read(), `at ${String(zoom * 100)} %, the popup up`).toEqual({ ...before, own: true });
      await key.click();
      const dialog = win.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await win.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(pop).toHaveCount(0, { timeout: 20_000 });
      expect(await read(), `at ${String(zoom * 100)} %, the popup gone`).toEqual({ ...before, own: true });
    }

    await zoomTo(1);
    await win.evaluate(async (name) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create(name, null, false);
      if (!made.ok) throw new Error(made.message);
    }, 'Placeholder short');
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder short' }).click();
    await expect(key).toBeVisible();
    await settled(win);
    expect((await read()).over, 'a short list').toBe(0);
  } finally {
    await app.close();
  }
});
