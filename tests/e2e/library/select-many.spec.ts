import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { makeTestTone } from '../helpers/shows/test-media';

/*
 * Choosing many, deleting many (Session 44; the owner: "i should be able to select via arrow drag and scroll via
 * select drag arrow and delete multiple stuff at once"): a box dragged with the mouse from an empty place in a
 * list (scrolling it by itself at its edge), Shift-click and Cmd-click (Ctrl-click), Cmd-A (Ctrl-A); then
 * Delete, Backspace or the Delete button takes them all, and one Undo brings them all back. A box never starts
 * on a show control. The count is said to a screen reader. Placeholder names and generated tones only.
 */

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

/** Drag a box in `list` from one point to another (in the list's own pixels), holding it there a while. */
async function dragBox(
  win: Page,
  list: Locator,
  from: { x: number; y: number },
  to: { x: number; y: number },
  holdMs = 0,
): Promise<void> {
  const box = await list.boundingBox();
  if (!box) throw new Error('the list is not in view');
  await win.mouse.move(box.x + from.x, box.y + from.y);
  await win.mouse.down();
  await win.mouse.move(box.x + to.x, box.y + to.y, { steps: 10 });
  await expect(win.getByTestId('select-box')).toHaveCount(1);
  if (holdMs > 0)
    await letTimePass(win, holdMs, 'the list scrolls by itself while the box is held at its edge');
  await win.mouse.up();
  await expect(win.getByTestId('select-box')).toHaveCount(0);
}

const marked = (items: Locator) =>
  items.evaluateAll((els) => els.filter((e) => e.getAttribute('data-marked') === 'true').length);

test('a playlist’s items: a box that scrolls the list, Shift and Cmd clicks, Cmd-A, Delete for all, one Undo', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 720 });
  // Thirty headers: more than the open playlist shows at once.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.playlists.create('Placeholder long sabha', null, false);
    if (!made.ok) throw new Error(made.message);
    await d.playlists.addItems(
      made.ids[0] ?? '',
      null,
      Array.from({ length: 30 }, (_, i) => ({
        kind: 'header' as const,
        label: `Placeholder part ${String(i + 1)}`,
      })),
    );
  });
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder long sabha' }).click();
  const list = win.getByTestId('open-playlist').getByTestId('playlist-items');
  const items = list.getByTestId('playlist-item');
  await expect(items).toHaveCount(30);

  // A box from the list's left edge (an empty place), down past its bottom edge and held: the list scrolls
  // by itself and the box takes the rows it reaches. Its left edge past the playlists' divider's target, which reaches
  // 16 px past its line over the list's left room (option 2, the lead's ruling of 16 Dec: arrangement-grid.css).
  const size = await list.boundingBox();
  const height = size?.height ?? 0;
  const divider = await win
    .getByRole('separator', { name: 'Resize the playlists', exact: true })
    .boundingBox();
  const left = Math.max(0, (divider ? divider.x + divider.width : 0) - (size?.x ?? 0)) + 5;
  await dragBox(win, list, { x: left, y: 6 }, { x: Math.max(40, left + 23), y: height - 4 }, 1500);
  const chose = await marked(items);
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const shown = await list.evaluate((el) => Math.floor(el.clientHeight / 40));
  expect(chose, 'the box went on past the rows first in view').toBeGreaterThan(shown);
  await expect(win.getByTestId('open-playlist').getByTestId('chosen-said')).toHaveText(
    `${String(chose)} items chosen`,
  );
  await expectNoSeriousA11yIssues(win, 'a playlist with many items chosen');

  // Delete takes them all at once; one Undo brings them all back.
  await items.nth(1).focus();
  await win.keyboard.press('Delete');
  await expect(items).toHaveCount(30 - chose);
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await expect(items).toHaveCount(30);

  // Shift-click a range, Cmd-click one more.
  await items.nth(2).click();
  await items.nth(5).click({ modifiers: ['Shift'] });
  await items.nth(8).click({ modifiers: [mod] });
  await expect.poll(() => marked(items)).toBe(5);
  // Cmd-A: every one; the bar's Remove takes them all, and Undo brings them back.
  await items.nth(0).focus();
  await win.keyboard.press(`${mod}+A`);
  await expect.poll(() => marked(items)).toBe(30);
  await win.getByTestId('open-playlist').getByTestId('chosen-delete').click();
  await expect(items).toHaveCount(0);
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await expect(items).toHaveCount(30);

  // A press on a show control never starts a box: the slide grid's picture of a slide is one.
  await win.getByTestId('playlist-close').click();
  const sheet = await openLibrary(win);
  await sheet.getByTestId('presentation-row').first().click();
  const thumb = win.getByTestId('slide-thumb').first();
  const t = await thumb.boundingBox();
  if (!t) throw new Error('no slide shown');
  await win.mouse.move(t.x + 10, t.y + 10);
  await win.mouse.down();
  await win.mouse.move(t.x + 80, t.y + 60, { steps: 6 });
  await expect(win.getByTestId('select-box')).toHaveCount(0);
  await win.mouse.up();
  await app.close();
});

test('playlists, the library’s presentations and Audio’s lists and sounds: many chosen, deleted at once, one Undo', async () => {
  test.setTimeout(150_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-select-many-'));
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 800 });
  const tones = [440, 330, 550].map((hz, i) =>
    makeTestTone(join(dir, `Placeholder tone ${String(i + 1)}.wav`), { seconds: 1, hz }),
  );
  const toneIds = await importAndGetIds(win, tones);
  await win.evaluate(async (ids) => {
    const d = (globalThis as PageGlobals).drashti;
    for (const name of ['Placeholder one', 'Placeholder two', 'Placeholder three'])
      await d.playlists.create(name, null, false);
    for (const name of ['Placeholder music A', 'Placeholder music B']) {
      const made = await d.music.create(name);
      if (made.ok && made.id) await d.music.addTracks(made.id, ids, null);
    }
    const words = await Promise.all(
      ['Placeholder words one', 'Placeholder words two'].map((name) =>
        d.library.newFromWords(name, `${name} line\n`),
      ),
    );
    // In a playlist (Session 55, Part 14: Delete asks first only then, saying which).
    const two = (await d.playlists.tree()).find((n) => n.name === 'Placeholder two');
    await d.playlists.addItems(
      two?.id ?? '',
      null,
      words.flatMap((w) => (w.ok ? [{ kind: 'presentation' as const, presentationId: w.id }] : [])),
    );
  }, toneIds);

  // Playlists: Cmd-click two, Delete: one question, one Undo.
  const node = (name: string) => win.getByTestId('playlist-node').filter({ hasText: name });
  await node('Placeholder one').click();
  await node('Placeholder three').click({ modifiers: [mod] });
  await expect(win.getByTestId('chosen-bar').first()).toContainText('2 playlists and folders chosen');
  await node('Placeholder three').press('Delete');
  const confirm = win.getByTestId('remove-confirm');
  await expect(confirm).toContainText('Delete 2 playlists?');
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(node('Placeholder one')).toHaveCount(0);
  await expect(node('Placeholder three')).toHaveCount(0);
  await expect(node('Placeholder two')).toHaveCount(1);
  await expect(win.getByTestId('undo-removal')).toContainText('Deleted 2 playlists');
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await expect(node('Placeholder one')).toHaveCount(1);
  await expect(node('Placeholder three')).toHaveCount(1);

  // The library's presentations: Cmd-A, the bar's Delete: one question for all, one Undo.
  const sheet = await openLibrary(win);
  // Console now arrives18px from the side. Measure its rest geometry only after
  // that real finite arrival; every held-box stability and selection check stays.
  await settled(win);
  const rows = sheet.getByTestId('presentation-row');
  const before = await rows.count();
  // A box from the list's left edge over the first two rows (it draws only the rows in view; the box goes by
  // where they lie), to near the second one's foot, wherever it is: once two are chosen, the chosen bar shows above
  // the list and moves it down under the held pointer, by the bar's height, so the box must reach far enough into
  // the second row to stay in it then. A fixed 100 px down did so by 4 px until alpha.27 put the rows under 4 px of
  // room for the first one's focus ring; then the box went back off the second row and only one stayed chosen.
  const library = sheet.getByTestId('presentation-list');
  const [listBox, second] = await Promise.all([library.boundingBox(), rows.nth(1).boundingBox()]);
  if (!listBox || !second) throw new Error('the library list or its second row is not drawn');
  await dragBox(win, library, { x: 3, y: 4 }, { x: 60, y: second.y - listBox.y + second.height - 4 });
  await expect(sheet.getByTestId('chosen-bar')).toContainText('2 presentations chosen');
  await rows.first().click();
  await win.keyboard.press(`${mod}+A`);
  await expect(sheet.getByTestId('chosen-bar')).toContainText(`${String(before)} presentations chosen`);
  await expectNoSeriousA11yIssues(
    win,
    'the library with every presentation chosen',
    '[data-testid="library-sheet"]',
  );
  await sheet.getByTestId('chosen-delete').click();
  await expect(confirm).toContainText(`Delete ${String(before)} presentations?`);
  await expect(confirm.getByTestId('remove-in-playlists')).toHaveText('They are in “Placeholder two”.');
  // What becomes of their playlists' cards, for several (Session 51).
  await expect(confirm).toContainText(
    'Any playlist they are in keeps their cards, marked Removed from the library, and Next goes past them.',
  );
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(rows).toHaveCount(0);
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await expect(rows).toHaveCount(before);
  await win.getByTestId('library-close').click();

  // Audio: both lists by Cmd-A, then Backspace; one Undo. Then two sounds taken out at once.
  await openSection(win, 'audio');
  const panel = win.getByTestId('music-panel');
  const lists = panel.getByTestId('music-playlist');
  await lists.first().click();
  await win.keyboard.press(`${mod}+A`);
  await expect(panel.getByTestId('chosen-bar')).toContainText('2 audio playlists chosen');
  await lists.first().press('Backspace');
  await expect(win.getByRole('alertdialog')).toContainText('Delete 2 audio playlists?');
  await win.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(lists).toHaveCount(0);
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await expect(lists).toHaveCount(2);
  const tracks = panel.getByTestId('music-track');
  await expect(tracks).toHaveCount(3);
  await tracks
    .nth(0)
    .getByRole('button', { name: /^Play from/u })
    .click({ modifiers: [mod] });
  await tracks
    .nth(2)
    .getByRole('button', { name: /^Play from/u })
    .click({ modifiers: [mod] });
  await expect(panel.getByTestId('chosen-said').last()).toHaveText('2 sounds chosen');
  await panel.getByTestId('chosen-bar').last().getByTestId('chosen-delete').click();
  await expect(tracks).toHaveCount(1);
  await expect(tracks).toContainText('Placeholder tone 2');
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await expect(tracks).toHaveText([/Placeholder tone 1/u, /Placeholder tone 2/u, /Placeholder tone 3/u]);
  await expectNoSeriousA11yIssues(win, 'Audio with sounds chosen', '[data-testid="audio-group"]');
  await app.close();
});

test('a box held over the library’s second presentation keeps it chosen: the list never moves under the box as two are chosen, and the bar shows once it is let go', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 800 });
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (const name of ['Placeholder held one', 'Placeholder held two', 'Placeholder held three']) {
      const made = await d.library.newFromWords(name, `${name} line\n`);
      if (!made.ok) throw new Error(made.message);
    }
  });
  const sheet = await openLibrary(win);
  await settled(win);
  const library = sheet.getByTestId('presentation-list');
  const rows = sheet.getByTestId('presentation-row');
  await expect(rows.nth(2)).toBeVisible();
  const [listBox, second] = await Promise.all([library.boundingBox(), rows.nth(1).boundingBox()]);
  if (!listBox || !second) throw new Error('the library list or its second row is not drawn');
  const chosen = () => marked(rows);
  const frames = () =>
    win.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  // From the list's left edge to the second row's middle, held there, the pointer then stirring a pixel at a time,
  // each move drawn, as a hand's does. Rc6: the chosen bar showed above the list as the box reached the second row
  // and moved the list 36 px down under the pointer, so the box went back off that row, the bar went, and so on.
  const x = listBox.x + 60;
  const y = second.y + second.height / 2;
  await win.mouse.move(listBox.x + 3, listBox.y + 4);
  await win.mouse.down();
  await win.mouse.move(x, y, { steps: 10 });
  await expect(win.getByTestId('select-box')).toHaveCount(1);
  for (let i = 1; i <= 4; i++) {
    await frames();
    await win.mouse.move(x + i, y);
    await frames();
    const top = (await library.boundingBox())?.y ?? Number.NaN;
    expect(
      Math.abs(top - listBox.y),
      `the list where it was under the held box (move ${String(i)})`,
    ).toBeLessThanOrEqual(0.5);
    expect(await chosen(), `two chosen under the held box (move ${String(i)})`).toBe(2);
  }
  // What is chosen is said while the box is held; the bar itself waits for the box to be let go.
  await expect(sheet.getByTestId('chosen-said')).toHaveText('2 presentations chosen');
  await win.mouse.up();
  await expect(win.getByTestId('select-box')).toHaveCount(0);
  await expect(sheet.getByTestId('chosen-bar')).toContainText('2 presentations chosen');
  expect(await chosen()).toBe(2);
  await app.close();
});

test('a box held over one row while the chosen bar is shown keeps the bar’s room: the library’s presentations and media lists never move under it, and the bar goes once it is let go', async () => {
  test.setTimeout(90_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-select-many-'));
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.setViewportSize({ width: 1280, height: 800 });
  await importAndGetIds(
    win,
    [440, 330, 550].map((hz, i) =>
      makeTestTone(join(dir, `Placeholder shown tone ${String(i + 1)}.wav`), { seconds: 1, hz }),
    ),
  );
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (const name of ['Placeholder shown one', 'Placeholder shown two', 'Placeholder shown three']) {
      const made = await d.library.newFromWords(name, `${name} line\n`);
      if (!made.ok) throw new Error(made.message);
    }
  });
  const sheet = await openLibrary(win);
  await settled(win);
  const frames = () =>
    win.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  // The bar's other path (review12 on e95d72ec4): it is shown as the box begins, and the box then chooses one row,
  // so the bar goes. Its room stays the bar's height while the box is held; without that, the list came up by the
  // bar's height under the held pointer, and the box went by where the pointer then was in the list.
  for (const [tab, listId, rowId] of [
    ['Presentations', 'presentation-list', 'presentation-row'],
    ['Media', 'media-list', 'media-row'],
  ] as const) {
    if (tab === 'Media') await sheet.getByRole('tab', { name: 'Media', exact: true }).click();
    const list = sheet.getByTestId(listId);
    const rows = sheet.getByTestId(rowId);
    await expect(rows.nth(2)).toBeVisible();
    const chosen = () => list.locator('[data-marked="true"]').count();
    const bare = await list.boundingBox();
    if (!bare) throw new Error(`the ${tab} list is not drawn`);
    // Every row chosen (an empty place clicked, then Cmd-A): the bar shows above the list and takes its room.
    await win.mouse.click(bare.x + 3, bare.y + 4);
    await win.keyboard.press(`${mod}+A`);
    await expect(sheet.getByTestId('chosen-bar')).toBeVisible();
    await frames();
    const [listBox, first] = await Promise.all([list.boundingBox(), rows.first().boundingBox()]);
    if (!listBox || !first) throw new Error(`the ${tab} list or its first row is not drawn`);
    expect(listBox.y - bare.y, `${tab}: the bar takes its room above the list`).toBeGreaterThan(20);
    // A box from the list's left edge to the first row's middle, held there, the pointer then stirring a pixel at a
    // time, each move drawn: one row chosen, and the list stays where it was with the bar shown.
    const x = listBox.x + 60;
    const y = first.y + first.height / 2;
    await win.mouse.move(listBox.x + 3, listBox.y + 4);
    await win.mouse.down();
    await win.mouse.move(x, y, { steps: 10 });
    await expect(win.getByTestId('select-box')).toHaveCount(1);
    for (let i = 1; i <= 4; i++) {
      await frames();
      await win.mouse.move(x + i, y);
      await frames();
      const top = (await list.boundingBox())?.y ?? Number.NaN;
      expect(
        Math.abs(top - listBox.y),
        `${tab}: the list where it was under the held box (move ${String(i)})`,
      ).toBeLessThanOrEqual(0.5);
      expect(await chosen(), `${tab}: one chosen under the held box (move ${String(i)})`).toBe(1);
    }
    // Let go: one chosen, so no bar, and the list takes its room back.
    await win.mouse.up();
    await expect(win.getByTestId('select-box')).toHaveCount(0);
    await expect(sheet.getByTestId('chosen-bar')).toHaveCount(0);
    expect(await chosen()).toBe(1);
    await expect
      .poll(async () => Math.abs(((await list.boundingBox())?.y ?? Number.NaN) - bare.y), {
        message: `${tab}: the list back up where it was once the box is let go`,
      })
      .toBeLessThanOrEqual(0.5);
  }
  await app.close();
});
