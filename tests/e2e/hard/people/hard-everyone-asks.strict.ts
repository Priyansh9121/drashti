import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRole } from '../../../../src/main/app/role';
import type { VideoEditResult } from '../../../../src/shared/video-and-sound/video-edit';
import { nodeScreenReady, waitsFor } from '../../helpers/ci-virtual-mac';
import {
  chooseMenuItem,
  closeLibrary,
  holdTo,
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  type PageGlobals,
  relaunchApp,
  setUpScreen,
  slideEditorClosed,
  slideEditorWindow,
} from '../../helpers/helpers';
import { showUp } from '../../helpers/walk';
import {
  launchMain,
  launchNode,
  nodeCode,
  nodesStatus,
  nodeView,
  pairNode,
  typePairing,
} from '../../helpers/shows/nodes';
import { openGeneratedPdf, usePdfTools } from '../../pdf/pdf-tools-fixtures';
import { KIRTAN, PLAYLIST } from '../../helpers/shows/placeholder-show';
import { makeTestVideo } from '../../helpers/shows/test-media';

/*
 * The questions no other test asked (alpha.31, the hard tests: every person): each answer to its end, and what each side
 * had made is looked for afterwards. Escape and a window's own X are answers too, and may lose nothing.
 */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const drashti = (page: Page) =>
  ({
    /** The notes of a presentation's slides, as the library has them. */
    notes: (id: string) =>
      page.evaluate(async (id) => {
        const read = await (globalThis as PageGlobals).drashti.library.slidesForEdit(id);
        if (!read.ok) throw new Error(read.message);
        return read.doc.groups.flatMap((g) => g.slides.map((s) => s.notes));
      }, id),
    /** Someone else's change to the same presentation: the second slide's note. */
    changeElsewhere: (id: string, notes: string) =>
      page.evaluate(
        async ({ id, notes }) => {
          const d = (globalThis as PageGlobals).drashti;
          const read = await d.library.slidesForEdit(id);
          if (!read.ok) throw new Error(read.message);
          const second = read.doc.groups.flatMap((g) => g.slides)[1];
          if (!second) throw new Error('No second slide.');
          second.notes = notes;
          const saved = await d.library.saveSlides(id, read.doc, read.stamp);
          if (!saved.ok) throw new Error(saved.message);
        },
        { id, notes },
      ),
  }) as const;
/** The X of a window, or ⌘W. */
const closeWindow = (app: ElectronApplication, page: string) =>
  app.evaluate(({ BrowserWindow }, page) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes(page))
      ?.close();
  }, page);

/**
 * A presentation open in the slide editor with a note of mine on its first slide, and someone else's on its second
 * since: the question “Save over the other change?” waits for the next save.
 */
async function bothChanged() {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-asks-'));
  const { notes, changeElsewhere } = drashti(win);
  const file = join(dir, 'Placeholder both.txt');
  writeFileSync(file, '[Verse]\nPlaceholder one\n\nPlaceholder two\n');
  const [id = ''] = await importAndGetIds(win, [file]);
  const opened = await win.evaluate(
    (id) => (globalThis as PageGlobals).drashti.slideEditor.open(id, null),
    id,
  );
  if (!opened.ok) throw new Error(opened.message);
  const { ed, editor } = await slideEditorWindow(app);
  const mine = editor.getByTestId('slide-notes');
  await mine.fill('Mine');
  await changeElsewhere(id, 'Theirs');
  return {
    app,
    win,
    ed,
    mine,
    notes: () => notes(id),
    ask: ed.getByTestId('conflict-confirm'),
    keep: ed.getByTestId('keep-changes'),
  };
}
const button = (where: ReturnType<Page['getByTestId']>, name: string) =>
  where.getByRole('button', { name, exact: true });

test('“Save over the other change?” Escape, Keep editing and the window’s X: mine stays in the editor, theirs in the library', async () => {
  const { app, notes, ed, mine, ask, keep } = await bothChanged();
  await ed.keyboard.press(`${MOD}+s`);
  await expect(ask).toBeVisible();
  await expect(button(ask, 'Keep editing'), 'Enter by accident changes nothing').toBeFocused();
  await ed.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(mine).toHaveValue('Mine');
  expect(await notes()).toEqual(['', 'Theirs']);
  // Asked again each time, not only the first.
  await ed.keyboard.press(`${MOD}+s`);
  await button(ask, 'Keep editing').click();
  await expect(ask).toHaveCount(0);
  await expect(mine).toHaveValue('Mine');
  expect(await notes()).toEqual(['', 'Theirs']);
  // The window's X while the question stands.
  await ed.keyboard.press(`${MOD}+s`);
  await expect(ask).toBeVisible();
  await closeWindow(app, 'slide-editor.html');
  await expect(keep.or(ask).first()).toBeVisible();
  await ed.keyboard.press('Escape');
  if ((await ask.count()) + (await keep.count()) > 0) await ed.keyboard.press('Escape');
  await expect(keep).toHaveCount(0);
  await expect(ask).toHaveCount(0);
  await expect(mine).toHaveValue('Mine');
  expect(await notes()).toEqual(['', 'Theirs']);
  // Theirs is taken: mine is thrown away only where the window asks that very thing.
  await closeWindow(app, 'slide-editor.html');
  await button(keep, 'Throw them away').click();
  await slideEditorClosed(app);
  expect(await notes()).toEqual(['', 'Theirs']);
  await app.close();
});

test('“Save over the other change?” Save mine, twice in one breath: mine in the library, the editor goes on, one Undo brings theirs back', async () => {
  const { app, win, notes, ed, mine, ask } = await bothChanged();
  await ed.keyboard.press(`${MOD}+s`);
  await button(ask, 'Save mine').dblclick();
  await expect(ask).toHaveCount(0);
  await expect.poll(() => notes()).toEqual(['Mine', '']);
  // The second press fell on the slide under the question, and chose its words: the slide itself again.
  await ed.getByTestId('editor-slide-thumb').first().click();
  await expect(mine).toHaveValue('Mine');
  // What is written next is saved without a question.
  await mine.fill('Mine again');
  await ed.keyboard.press(`${MOD}+s`);
  await expect.poll(() => notes()).toEqual(['Mine again', '']);
  await expect(ask).toHaveCount(0);
  await closeWindow(app, 'slide-editor.html');
  await slideEditorClosed(app);
  await win.bringToFront();
  await chooseMenuItem(app, 'undo');
  await expect.poll(() => notes()).toEqual(['Mine', '']);
  await chooseMenuItem(app, 'undo');
  await expect.poll(() => notes(), 'as the question promises').toEqual(['', 'Theirs']);
  await app.close();
});

test('“Save over the other change?” Closing, Save changes, and the question then: Keep editing keeps the window, Save mine saves and closes', async () => {
  const { app, notes, mine, ask, keep } = await bothChanged();
  await closeWindow(app, 'slide-editor.html');
  await button(keep, 'Save changes').click();
  await expect(ask).toBeVisible();
  await button(ask, 'Keep editing').click();
  await expect(ask).toHaveCount(0);
  await expect(mine).toHaveValue('Mine');
  expect(await notes()).toEqual(['', 'Theirs']);
  await closeWindow(app, 'slide-editor.html');
  await button(keep, 'Save changes').click();
  await button(ask, 'Save mine').click();
  await slideEditorClosed(app);
  expect(await notes()).toEqual(['Mine', '']);
  await app.close();
});

test('“Keep these video edits?”: Escape and its X keep the edits, Discard leaves the video as it was, Save keeps them', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const clip = join(mkdtempSync(join(tmpdir(), 'drashti-asks-')), 'Placeholder edits.webm');
  const [id = ''] = await importAndGetIds(win, [
    await makeTestVideo(win, clip, { seconds: 2, width: 320, height: 180, hue: 30 }),
  ]);
  const speed = () =>
    win.evaluate(async (id) => {
      const read: VideoEditResult = await (globalThis as PageGlobals).drashti.media.videoEdit(id);
      if (!read.ok) throw new Error(read.message);
      return read.edit.recipe.speed;
    }, id);
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  const dialog = win.getByTestId('edit-video');
  const ask = win.getByRole('dialog', { name: 'Keep these video edits?' });
  const edit = async () => {
    await win.getByTestId('media-item').filter({ hasText: 'Placeholder edits' }).click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
    await dialog.getByRole('button', { name: 'Speed and fades', exact: true }).click();
    await dialog.getByLabel('Speed', { exact: true }).selectOption('2');
  };
  await edit();
  for (const back of [
    () => win.keyboard.press('Escape'),
    () => ask.getByRole('button', { name: 'Close', exact: true }).click(),
    () => ask.getByRole('button', { name: 'Keep editing', exact: true }).click(),
  ]) {
    await win.keyboard.press('Escape');
    await expect(ask).toBeVisible();
    await back();
    await expect(ask).toHaveCount(0);
    await expect(dialog.getByLabel('Speed', { exact: true }), 'the edits are still there').toHaveValue('2');
  }
  await win.keyboard.press('Escape');
  await ask.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await speed(), 'thrown away').toBe(1);
  await edit();
  await win.keyboard.press('Escape');
  await ask.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 60_000 });
  expect(await speed(), 'kept').toBe(2);
  await app.close();
});

test('“Finishing Undo or Redo”: a slow Undo of a PDF’s pages holds the editor, loses nothing, and lets go when it fails', async () => {
  test.setTimeout(150_000);
  const s = await openGeneratedPdf();
  /** Main's answer to this Undo waits for the test; let go, it does the work, or fails. */
  const hold = () =>
    s.app.evaluate(({ ipcMain }) => {
      const g = globalThis as typeof globalThis & {
        a31Go?: (how: 'work' | 'fail') => void;
        a31Asked?: number;
      };
      const all = (ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> })
        ._invokeHandlers;
      const channel = 'library:show-extracted-pdf';
      const was = all.get(channel);
      if (!was) throw new Error(`Main has no ${channel}.`);
      g.a31Asked = 0;
      all.set(channel, async (...a: unknown[]) => {
        g.a31Asked = (g.a31Asked ?? 0) + 1;
        const how = await new Promise<'work' | 'fail'>((go) => (g.a31Go = go));
        all.set(channel, was);
        if (how === 'fail') throw new Error('Placeholder failure');
        return was(...a);
      });
    });
  const go = (how: 'work' | 'fail') =>
    s.app.evaluate((_, how) => {
      const g = globalThis as typeof globalThis & {
        a31Go?: (how: 'work' | 'fail') => void;
        a31Asked?: number;
      };
      g.a31Go?.(how);
      return g.a31Asked;
    }, how);
  const count = () =>
    s.win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations()).length,
    );
  const waits = s.ed.getByTestId('pdf-history-pending');
  const undo = s.ed.getByRole('button', { name: 'Undo', exact: true });
  const redo = s.ed.getByRole('button', { name: 'Redo', exact: true });
  try {
    const before = await count();
    await usePdfTools(s.ed);
    await s.ed.getByRole('button', { name: /^(Copy pages out|Extract pages)…$/u }).click();
    const dialog = s.ed.getByTestId('pdf-pages-dialog');
    await dialog.getByRole('textbox').first().fill('2-3');
    await dialog.getByRole('button', { name: /^(Copy 2 pages out|Extract pages)$/u }).click();
    await expect(dialog).toHaveCount(0);
    expect(await count()).toBe(before + 1);

    await hold();
    await undo.click();
    await expect(waits).toBeVisible();
    // Impatience: Escape, Undo again, Save.
    await s.ed.keyboard.press('Escape');
    await s.ed.keyboard.press(`${MOD}+z`);
    await s.ed.keyboard.press(`${MOD}+s`);
    await expect(waits, 'it is not finished yet').toBeVisible();
    expect(await go('work'), 'Main was asked once').toBe(1);
    await expect(waits).toHaveCount(0);
    await expect.poll(count).toBe(before);
    await expect(redo, 'one step, no more').toBeEnabled();

    await hold();
    await redo.click();
    await expect(waits).toBeVisible();
    await go('fail');
    await expect(waits, 'a failure lets go too').toHaveCount(0);
    await expect(s.editor.getByTestId('editor-note'), 'and is said').toContainText('could not be');
    expect(await count()).toBe(before);
    await redo.click();
    await expect.poll(count, { message: 'tried again, it works' }).toBe(before + 1);
    await expect(s.editor.getByTestId('editor-slide-thumb')).toHaveCount(3);
    s.unchanged();
  } finally {
    await s.app.close();
  }
});

test('a node: asked before it is unpaired, removed or made the Main; Cancel and Escape leave the hall as it is, each yes does what it says', async () => {
  test.setTimeout(300_000);
  const main = await launchMain();
  const node = await launchNode({ DRASHTI_TEST_NO_RELAUNCH: '1' });
  let gone = false;
  try {
    const nodeId = await pairNode(main, node);
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-asks-')), 'Placeholder Hall Words.txt');
    writeFileSync(file, '[Verse]\nPlaceholder on every screen\n');
    const [id = ''] = await importAndGetIds(main.win, [file]);
    await setUpScreen(main.win, 'Placeholder Hall', 1);
    const displays = () =>
      main.win.evaluate(
        async (id) =>
          (await (globalThis as PageGlobals).drashti.screens.get()).nodes
            .find((n) => n.id === id)
            ?.displays.map((d) => d.id) ?? [],
        nodeId,
      );
    await expect.poll(async () => (await displays()).length).toBeGreaterThanOrEqual(2);
    await main.win.evaluate(
      async ({ nodeId, display, id }) => {
        const d = (globalThis as PageGlobals).drashti;
        const hall = (await d.screens.get()).groups.find((g) => g.name === 'Placeholder Hall')?.id ?? '';
        const put = await d.screens.assignNodeDisplay(hall, nodeId, display);
        if (!put.ok) throw new Error(put.message);
        await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
      },
      { nodeId, display: (await displays())[1] ?? -1, id },
    );
    const out = await outputPage(node.app);
    await nodeScreenReady(await waitsFor(main.win), out);
    /** The hall behind the node still shows the words, and both computers still say so. */
    const asItWas = async (after: string) => {
      await expect(out.locator('[data-layer="slide"]'), `${after}: the hall`).toContainText(
        'Placeholder on every screen',
      );
      expect((await nodeView(node.page)).paired, `${after}: the node`).not.toBeNull();
      expect((await nodesStatus(main.win)).nodes.find((n) => n.id === nodeId)?.online, `${after}: Main`).toBe(
        true,
      );
    };
    const answer = async (page: Page, open: () => Promise<unknown>, testId: string) => {
      const ask = page.getByTestId(testId);
      await open();
      await expect(ask.getByRole('button', { name: 'Cancel', exact: true }), 'Cancel first').toBeFocused();
      await page.keyboard.press('Enter');
      await expect(ask).toHaveCount(0);
      await asItWas(`${testId}, Enter`);
      await open();
      await page.keyboard.press('Escape');
      await expect(ask).toHaveCount(0);
      await asItWas(`${testId}, Escape`);
      await open();
      return ask;
    };
    const press = (name: string) => () => node.page.getByRole('button', { name, exact: true }).click();

    const unpair = await answer(node.page, press('Unpair…'), 'node-unpair-confirm');
    await unpair.getByRole('button', { name: 'Unpair', exact: true }).click();
    await expect(node.page.getByTestId('node-pair-form')).toBeVisible();
    await expect
      .poll(async () => (await nodesStatus(main.win)).nodes.some((n) => n.online), {
        message: 'Main sees it gone',
        timeout: 20_000,
      })
      .toBe(false);
    await expect(main.win.locator('body'), 'Main’s own window goes on').toBeVisible();

    // Paired again with a new code, and removed on Main from the dashboard.
    await typePairing(node.page, main.port, await nodeCode(main.win));
    await expect(node.page.getByTestId('node-link-state')).toHaveText('Online', { timeout: 20_000 });
    await main.win.getByTestId('screens-summary').click();
    const dashboard = main.win.getByTestId('screens-dashboard');
    const online = dashboard
      .getByTestId('dashboard-node')
      .filter({ has: main.win.getByTestId('dashboard-node-online').getByText('Online', { exact: true }) });
    const remove = main.win.getByTestId('dashboard-remove-node');
    const openRemove = () => online.getByRole('button', { name: /^Remove the node/u }).click();
    await openRemove();
    await main.win.keyboard.press('Escape');
    await expect(remove).toHaveCount(0);
    await expect(dashboard, 'Escape closes the question alone').toBeVisible();
    await expect(node.page.getByTestId('node-link-state')).toHaveText('Online');
    await openRemove();
    await holdTo(remove, 'remove');
    await expect(online).toHaveCount(0);
    await expect(node.page.getByText('This node was removed on Main. Pair it again to use it.')).toBeVisible({
      timeout: 20_000,
    });
    await main.win.keyboard.press('Escape');

    // Made the Main: Cancel and Escape first, then yes: it closes, and starts as Main, its library its own.
    const asMain = node.page.getByTestId('node-use-as-main-confirm');
    const openMain = press('Use this computer as Main…');
    for (const no of ['Enter', 'Escape']) {
      await openMain();
      await expect(asMain.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
      await node.page.keyboard.press(no);
      await expect(asMain).toHaveCount(0);
      expect(readRole(node.userData), `${no}: still a node`).not.toBe('main');
    }
    await openMain();
    const closed = node.app.waitForEvent('close', { timeout: 30_000 });
    await asMain.getByRole('button', { name: 'Restart as Main', exact: true }).click();
    await closed;
    gone = true;
    expect(readRole(node.userData)).toBe('main');
    const again = await relaunchApp(node.userData, { DRASHTI_WINDOWED_OUTPUTS: '1' });
    await operatorReady(await operatorPage(again.app));
    await again.app.close();
  } finally {
    if (!gone) await node.app.close();
    await main.app.close();
  }
});

test('several rows with the live one among them, an audio playlist, a camera: asked first; Escape keeps all and gives the keyboard back, yes takes them, Undo brings the rows back', async () => {
  const { app, win } = await showUp({ width: 1280, height: 800 });
  try {
    const inside = (dialog: ReturnType<Page['getByTestId']>) =>
      expect.poll(
        () => dialog.evaluate((el) => el.contains(document.activeElement)),
        'the keyboard is in it',
      );
    const rows = win.getByTestId('playlist-items').getByTestId('playlist-item');
    const names = () => rows.allInnerTexts();
    const live = rows.filter({ hasText: KIRTAN }).last();
    const film = rows.filter({ hasText: 'clip.webm' });
    const all = await names();
    expect(new Set(all).size, 'each row has words of its own').toBe(6);
    for (const row of [film, live])
      if ((await row.getAttribute('aria-pressed')) !== 'true') await row.click({ modifiers: [MOD] });
    await live.focus();
    await win.keyboard.press('Delete');
    const ask = win.getByTestId('remove-items-confirm');
    await expect(ask).toHaveAccessibleName(`Take 2 items out of “${PLAYLIST}”?`);
    await inside(ask).toBe(true);
    await win.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    expect(await names(), 'Escape keeps every row').toEqual(all);
    await expect(live, 'the keyboard is back on the row').toBeFocused();
    await win.keyboard.press('Delete');
    await button(ask, 'Take out').press('Enter');
    await expect.poll(names, 'the two are out').toHaveLength(all.length - 2);
    // Undo is a key of the menu, which a test's own keys do not come to on a Mac.
    await chooseMenuItem(app, 'undo');
    await expect.poll(names, 'one Undo brings both back').toEqual(all);

    await openSection(win, 'audio');
    const lists = win.getByTestId('music-playlist');
    const before = await lists.allTextContents();
    await win
      .getByTestId('tool-slot-audio')
      .getByRole('button', { name: /^Delete.*“Placeholder/u })
      .first()
      .press('Enter');
    const deleting = win.getByRole('alertdialog', { name: /^Delete the audio playlist “Placeholder/u });
    await inside(deleting).toBe(true);
    await win.keyboard.press('Escape');
    await expect(deleting).toHaveCount(0);
    expect(await lists.allTextContents(), 'Escape keeps it').toEqual(before);

    await openLibrary(win);
    await win.getByTestId('library-tab-media').press('Enter');
    const camera = win.getByTestId('video-input-show').filter({ hasText: 'Placeholder camera' });
    await camera.focus();
    const trash = win.getByRole('button', { name: 'Delete “Placeholder camera”', exact: true });
    await trash.press('Enter');
    const removing = win.getByTestId('video-input-remove');
    await expect(removing).toHaveAccessibleName('Delete the video input “Placeholder camera”?');
    await inside(removing).toBe(true);
    await win.keyboard.press('Escape');
    await expect(removing).toHaveCount(0);
    await expect(camera, 'Escape keeps it').toHaveCount(1);
    await expect(trash, 'the keyboard is back on its key').toBeFocused();
    await win.keyboard.press('Enter');
    // By key it is pressed twice: once alone takes nothing.
    const key = button(removing, 'Hold to delete');
    await key.press('Enter');
    await expect(camera).toHaveCount(1);
    await button(removing, 'Press again').press('Enter');
    await expect(camera).toHaveCount(0);
    await expect(win.locator('body'), 'the keyboard is somewhere').not.toBeFocused();
    await closeLibrary(win);
    expect(await names(), 'the rows are as they were all the while').toEqual(all);
  } finally {
    await app.close();
  }
});

test('a cut film’s right-click menu is whole in the window when its last choice has come in', async () => {
  const { app, win } = await showUp({ width: 1280, height: 800 });
  try {
    const film = win
      .getByTestId('playlist-items')
      .getByTestId('playlist-item')
      .filter({ hasText: 'clip.webm' });
    await film.last().click({ button: 'right' });
    const menu = win.getByRole('menu', { name: /clip\.webm/u });
    // Its trim is read after the menu is there, and adds nothing of its own (alpha.33): all of it is in Edit video….
    await expect(menu.getByRole('menuitem', { name: 'Edit video…' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Reset to original' })).toHaveCount(0);
    await expect
      .poll(
        () => menu.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom),
        'room under the menu',
      )
      .toBeGreaterThanOrEqual(3);
    await expect(menu.locator(':focus'), 'the keyboard is on one of its choices').toHaveCount(1);
  } finally {
    await app.close();
  }
});
