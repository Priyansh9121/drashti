import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LowerThirdInput } from '../../../src/shared/lower-thirds/lower-thirds';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';
import { makeTestTone } from '../helpers/shows/test-media';

/*
 * A box held over two rows of a list with a chosen bar above it never moves the list under the held pointer
 * (alpha.27, ui-centre11's steady2, from review12's §8ao follow-up on e95d72ec4). Each of these lists has the bar
 * ("2 … chosen", Delete, Clear) straight above it, shown once more than one row is chosen: shown while the box was
 * held, it moved the list down by its room under the pointer, and the box, which goes by where the pointer is in
 * the list, went back off the row it had just reached. As the library's lists (select-many :245), the bar's room
 * now stays as it was when the box began while the box is held, and the bar shows once it is let go.
 * An open playlist's items have the same bar above them. Its first test's box (from the list's left and top room to
 * its second item) chose one item on CI's Windows (48262494881, 48262543128), so the bar never showed; its test now
 * draws the box across the list's whole width and below its last item, and says where the items and the box were
 * if it chooses fewer than all four.
 * Placeholder names and generated tones only.
 */

const frames = (win: Page) =>
  win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

/**
 * A box from the gap between a list's first two rows (an empty place) to its third row's middle, held there, the
 * pointer then stirring a pixel at a time with each move drawn: the list where it was, and the same rows chosen, at
 * each move. Let go, the bar above the list shows how many. `said` is the list's own "… chosen" status line.
 */
async function heldBoxKeepsTheList(win: Page, list: Locator, said: Locator, noun: string, where: string) {
  const rows = list.locator('[data-select-id]');
  await expect(rows.nth(2)).toBeVisible();
  await list.scrollIntoViewIfNeeded();
  // Its rows still before the box (a list just opened may still be arriving): the third where it was a frame before.
  await expect
    .poll(
      async () => {
        const was = await rows.nth(2).boundingBox();
        await frames(win);
        const now = await rows.nth(2).boundingBox();
        return was && now ? Math.abs(now.x - was.x) + Math.abs(now.y - was.y) : Number.NaN;
      },
      { message: `${where}: its rows still before the box` },
    )
    .toBe(0);
  const [listBox, first, second, third] = await Promise.all([
    list.boundingBox(),
    rows.nth(0).boundingBox(),
    rows.nth(1).boundingBox(),
    rows.nth(2).boundingBox(),
  ]);
  if (!listBox || !first || !second || !third) throw new Error(`${where}: the list or its first three rows`);
  const chosen = async () => Number.parseInt((await said.textContent()) ?? '', 10) || 0;
  expect(await chosen(), `${where}: none chosen as it starts`).toBe(0);
  const x = first.x + 30;
  const y = third.y + third.height / 2;
  await win.mouse.move(x, (first.y + first.height + second.y) / 2);
  await win.mouse.down();
  await win.mouse.move(x + 20, y, { steps: 10 });
  await expect(win.getByTestId('select-box')).toHaveCount(1);
  let held = 0;
  for (let i = 1; i <= 4; i++) {
    await frames(win);
    await win.mouse.move(x + 20 + i, y);
    await frames(win);
    const top = (await list.boundingBox())?.y ?? Number.NaN;
    expect(
      Math.abs(top - listBox.y),
      `${where}: the list where it was under the held box (move ${String(i)})`,
    ).toBeLessThanOrEqual(0.5);
    const now = await chosen();
    if (i === 1) held = now;
    expect(now, `${where}: the same rows chosen under the held box (move ${String(i)})`).toBe(held);
  }
  const marked = await list.locator('[data-marked="true"]').count();
  expect(
    held,
    `${where}: the box chose the rows it reached (rows marked: ${String(marked)})`,
  ).toBeGreaterThanOrEqual(2);
  await win.mouse.up();
  await expect(win.getByTestId('select-box')).toHaveCount(0);
  await expect(said).toHaveText(`${String(held)} ${noun} chosen`);
}

async function start() {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 800 });
  return { app, win };
}

test('the playlists and folders: a box held over two never moves the list under it', async () => {
  const { app, win } = await start();
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (const name of ['Placeholder steady one', 'Placeholder steady two', 'Placeholder steady three']) {
      const made = await d.playlists.create(name, null, false);
      if (!made.ok) throw new Error(made.message);
    }
  });
  const list = win.getByTestId('playlist-tree');
  const said = list.locator('xpath=..').getByTestId('chosen-said');
  await heldBoxKeepsTheList(win, list, said, 'playlists and folders', 'the playlists');
  await expect(list.locator('xpath=..').getByTestId('chosen-bar')).toBeVisible();
  await app.close();
});

test('an open playlist’s items: a box held over them never moves the list under it', async () => {
  const { app, win } = await start();
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.playlists.create('Placeholder steady sabha', null, false);
    if (!made.ok) throw new Error(made.message);
    await d.playlists.addItems(
      made.ids[0] ?? '',
      null,
      ['one', 'two', 'three', 'four'].map((n) => ({
        kind: 'header' as const,
        label: `Placeholder part ${n}`,
      })),
    );
  });
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder steady sabha' }).click();
  const section = win.getByTestId('open-playlist');
  const list = section.getByTestId('playlist-items');
  const said = section.getByTestId('chosen-said');
  const rows = list.locator('[data-select-id]');
  await expect(rows).toHaveCount(4);
  // Its items still before the box: the last where it was a frame before.
  await expect
    .poll(async () => {
      const was = await rows.nth(3).boundingBox();
      await frames(win);
      const now = await rows.nth(3).boundingBox();
      return was && now ? Math.abs(now.x - was.x) + Math.abs(now.y - was.y) : Number.NaN;
    })
    .toBe(0);
  const [listBox, last] = await Promise.all([list.boundingBox(), rows.nth(3).boundingBox()]);
  if (!listBox || !last) throw new Error('the open playlist or its last item is not drawn');
  const chosen = async () => Number.parseInt((await said.textContent()) ?? '', 10) || 0;
  expect(await chosen(), 'none chosen as it starts').toBe(0);
  // All four in view with nothing to scroll: a box held near the list's edge cannot scroll it.
  expect(
    await list.evaluate((el) => el.scrollHeight - el.clientHeight),
    'the open playlist: nothing to scroll',
  ).toBeLessThanOrEqual(0);
  // Where the items and the box are in the list, for a box that chooses fewer than all four.
  const where = () =>
    list.evaluate((el) => {
      const l = el.getBoundingClientRect();
      const at = (r: DOMRect) =>
        `${String(Math.round(r.left - l.left))},${String(Math.round(r.top - l.top))} ${String(Math.round(r.width))}x${String(Math.round(r.height))}`;
      const items = [...el.querySelectorAll('[data-select-id]')].map((r) => at(r.getBoundingClientRect()));
      const drawn = el.querySelector('[data-testid="select-box"]');
      return `items ${items.join('; ')}; box ${drawn ? at(drawn.getBoundingClientRect()) : 'none'}`;
    });
  // From the list's own top room (as select-many :52's box) across its whole width to below its last item. Its left
  // room is the playlists' divider's, whose target reaches 16 px past its line (option 2, the lead's ruling of 16 Dec:
  // arrangement-grid.css), so the box starts 5 px past that target.
  const x = listBox.x + listBox.width - 24;
  const y = last.y + last.height + 12;
  const [divider, first] = await Promise.all([
    win.getByRole('separator', { name: 'Resize the playlists', exact: true }).boundingBox(),
    rows.first().boundingBox(),
  ]);
  if (!divider || !first) throw new Error('the playlists’ divider or the first item is not drawn');
  // The trade, pinned: the divider's target takes only the list's empty left room, never an item.
  expect(
    divider.x + divider.width,
    'the playlists’ divider’s target ends at or before the first item',
  ).toBeLessThanOrEqual(first.x + 0.5);
  await win.mouse.move(Math.max(listBox.x, divider.x + divider.width) + 5, listBox.y + 6);
  await win.mouse.down();
  await win.mouse.move(x, y, { steps: 10 });
  await expect(win.getByTestId('select-box')).toHaveCount(1);
  for (let i = 1; i <= 4; i++) {
    await frames(win);
    await win.mouse.move(x - i, y);
    await frames(win);
    const top = (await list.boundingBox())?.y ?? Number.NaN;
    expect(
      Math.abs(top - listBox.y),
      `the open playlist: the list where it was under the held box (move ${String(i)})`,
    ).toBeLessThanOrEqual(0.5);
    const marked = await list.locator('[data-marked="true"]').count();
    expect(
      await chosen(),
      `the open playlist: all four chosen under the held box (move ${String(i)}; marked ${String(marked)}; ${await where()})`,
    ).toBe(4);
  }
  await win.mouse.up();
  await expect(win.getByTestId('select-box')).toHaveCount(0);
  await expect(said).toHaveText('4 items chosen');
  await expect(section.getByTestId('chosen-bar')).toBeVisible();
  await app.close();
});

/** Three audio playlists, the first with three generated tones; Audio open. */
async function audioWithThree() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-steady-lists-'));
  const { app, win } = await start();
  const ids = await importAndGetIds(
    win,
    [440, 330, 550].map((hz, i) =>
      makeTestTone(join(dir, `Placeholder steady tone ${String(i + 1)}.wav`), { seconds: 1, hz }),
    ),
  );
  await win.evaluate(async (tones) => {
    const d = (globalThis as PageGlobals).drashti;
    for (const name of [
      'Placeholder steady music A',
      'Placeholder steady music B',
      'Placeholder steady music C',
    ]) {
      const made = await d.music.create(name);
      if (!made.ok || !made.id) throw new Error(`no audio playlist ${name}`);
      if (name.endsWith('A')) await d.music.addTracks(made.id, tones, null);
    }
  }, ids);
  await openSection(win, 'audio');
  return { app, win, panel: win.getByTestId('music-panel') };
}

test('Audio’s playlists: a box held over two never moves the list under it', async () => {
  const { app, win, panel } = await audioWithThree();
  const lists = panel.getByRole('list', { name: 'Audio playlists', exact: true });
  // The lists' status line is the panel's first (the sounds' comes after their list).
  await heldBoxKeepsTheList(
    win,
    lists,
    panel.getByTestId('chosen-said').first(),
    'audio playlists',
    'Audio’s playlists',
  );
  await expect(panel.getByTestId('chosen-bar').first()).toContainText('audio playlists chosen');
  await app.close();
});

test('an audio playlist’s sounds: a box held over two never moves the list under it', async () => {
  const { app, win, panel } = await audioWithThree();
  // Its sounds shown with it (and only it chosen, so no bar over the lists).
  await panel.getByTestId('music-playlist').filter({ hasText: 'Placeholder steady music A' }).click();
  await expect(panel.getByTestId('chosen-bar')).toHaveCount(0);
  const tracks = panel.getByRole('list', { name: 'Tracks of Placeholder steady music A', exact: true });
  await heldBoxKeepsTheList(
    win,
    tracks,
    tracks.locator('xpath=..').getByTestId('chosen-said'),
    'sounds',
    'an audio playlist’s sounds',
  );
  await expect(tracks.locator('xpath=..').getByTestId('chosen-bar')).toBeVisible();
  await app.close();
});

test('the Lower Thirds: a box held over two never moves the list under it', async () => {
  const { app, win } = await start();
  await win.evaluate(
    async (inputs) => {
      for (const i of inputs) {
        const made = await (globalThis as PageGlobals).drashti.lowerThirds.save(null, i);
        if (!made.ok) throw new Error(made.message);
      }
    },
    ['one', 'two', 'three'].map((n): LowerThirdInput => ({
      lines: [`Placeholder steady ${n}`, 'Placeholder title', ''],
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'hall',
      animation: 'fade-quick',
    })),
  );
  await openSection(win, 'lower-thirds');
  const panel = win.getByTestId('lower-thirds-panel');
  const list = panel.getByTestId('lower-thirds');
  await heldBoxKeepsTheList(win, list, panel.getByTestId('chosen-said'), 'lower thirds', 'the Lower Thirds');
  await expect(panel.getByTestId('chosen-bar')).toBeVisible();
  await app.close();
});
