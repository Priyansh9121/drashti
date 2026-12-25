import { expect, type Page, test } from '@playwright/test';
import { chooseMenuItem, closeLibrary, openLibrary, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/** Every lean the row in the hand is given from now on, in degrees: its end alone is upright again after 70 ms. */
const watchLeans = (win: Page) =>
  win.evaluate(() => {
    const page = globalThis as { leans30?: number[] };
    page.leans30 = [];
    new MutationObserver((changes) => {
      for (const { target } of changes)
        if (target instanceof HTMLElement && target.matches('[data-console-drag-ghost30]'))
          page.leans30?.push(Math.abs(Number.parseFloat(target.style.rotate) || 0));
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
  });
/** The deepest of them, and they begin anew. */
const deepestLean = (win: Page) =>
  win.evaluate(() => {
    const page = globalThis as { leans30?: number[] };
    const deepest = Math.max(0, ...(page.leans30 ?? []));
    page.leans30 = [];
    return deepest;
  });
/**
 * The next row that flies back to its place, seen by the page itself as it sets off: its flight is over in 240 ms, and on
 * a busy computer the mouse's own release took longer than that to come back to the test.
 */
const watchReturn = (win: Page) =>
  win.evaluate(() => {
    const page = globalThis as { return30?: { seen: boolean; durations: unknown[] } | null };
    page.return30 = null;
    const watch = new MutationObserver((changes) => {
      for (const { target } of changes)
        if (target instanceof HTMLElement && target.matches('[data-console-drag-return30]')) {
          const { width, height } = target.getBoundingClientRect();
          page.return30 = {
            seen: width > 0 && height > 0 && getComputedStyle(target).visibility === 'visible',
            durations: target.getAnimations().map((animation) => animation.effect?.getTiming().duration),
          };
          watch.disconnect();
          return;
        }
    });
    watch.observe(document.body, { subtree: true, attributeFilter: ['data-console-drag-return30'] });
  });
for (const id of ['s58', 's37'])
  test(`${id}: private faces, liquid heart and real native drag stay bounded and preserve Undo`, async () => {
    test.setTimeout(120_000);
    const { app, win } = await launchMotionApp({
      DRASHTI_TEST_MOTION_AT_START: 'lively',
      DRASHTI_TEST_SEED_PLACEHOLDERS: '',
    });
    try {
      await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id);
      const state = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
      const sheet = await openLibrary(win),
        button = sheet.getByRole('button', { name: 'Import…', exact: true });
      await expect(button).toHaveAttribute('data-console-magnetic30', '');
      await sheet.evaluate(async (node) => {
        await Promise.all(
          node
            .getAnimations({ subtree: true })
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        );
      });
      const before = await button.boundingBox();
      if (!before) throw new Error('No native Import target');
      await win.mouse.move(before.x + before.width - 2, before.y + before.height / 2);
      const face = button.locator('[data-console-magnetic-surface30]');
      await expect(face).toHaveCount(1);
      await face.evaluate((node) => node.getAnimations().forEach((animation) => animation.finish()));
      const offset = await face.evaluate((node) =>
        getComputedStyle(node).translate.split(' ').map(Number.parseFloat),
      );
      expect(Math.abs(offset[0] ?? 0)).toBeGreaterThan(0);
      expect(Math.abs(offset[0] ?? 0)).toBeLessThanOrEqual(4);
      expect(Math.abs(offset[1] ?? 0)).toBeLessThanOrEqual(4);
      expect(await button.boundingBox()).toEqual(before);
      await win.screenshot({ path: test.info().outputPath(`${id}-magnetic.png`) });
      await win.keyboard.press('Tab');
      await expect(face).toHaveCount(0);
      await chooseMenuItem(app, 'appearance-window');
      const dialog = win.getByTestId('appearance-dialog'),
        favourite = dialog.getByTestId('appearance-favourite');
      await expect(favourite).toBeVisible();
      const heart = favourite.locator('[data-liquid-heart30]'),
        wave = heart.locator('[data-heart-wave30]');
      // Held part-way by the page itself as it begins: on a busy computer its half second is over before a test can look.
      await wave.evaluate((node) => {
        node.addEventListener(
          'transitionrun',
          () => {
            node.getAnimations().forEach((animation) => {
              animation.pause();
              animation.currentTime = 240;
            });
          },
          { once: true },
        );
      });
      await favourite.click();
      await expect(heart).toHaveAttribute('data-filled', 'true');
      await expect
        .poll(() => wave.evaluate((node) => node.getAnimations().map((a) => [a.playState, a.currentTime])))
        .toEqual([['paused', 240]]);
      await win.screenshot({ path: test.info().outputPath(`${id}-heart-half.png`) });
      await wave.evaluate((node) => node.getAnimations().forEach((animation) => animation.finish()));
      await expect(wave).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -24, -3)');
      const card = dialog.getByTestId('appearance-choice').first();
      await card.hover();
      const light = card.locator('[data-console-pointer-light-paint30] > i');
      await expect(light).toHaveCSS('width', '180px');
      await expect(light).toHaveCSS('opacity', '0.34');
      await win.screenshot({ path: test.info().outputPath(`${id}-pointer-light.png`) });
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await favourite.click();
      await expect(heart).toHaveAttribute('data-filled', 'false');
      expect(await wave.evaluate((node) => node.getAnimations().length)).toBe(0);
      await expect(dialog.locator('[data-console-pointer-light-paint30]')).toHaveCount(0);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await win.keyboard.press('Escape');
      await closeLibrary(win);
      const list = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.playlists.create('Motion row proof', null, false);
        if (!made.ok || !made.ids[0]) throw new Error('Could not create native drag proof');
        await d.playlists.addItems(
          made.ids[0],
          null,
          ['First', 'Second', 'Third'].map((label) => ({ kind: 'header' as const, label })),
        );
        return made.ids[0];
      });
      await win.getByTestId('playlist-node').filter({ hasText: 'Motion row proof' }).click();
      const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
      await expect(rows).toHaveCount(3);
      const original = await win.evaluate(
        (list) => (globalThis as PageGlobals).drashti.playlists.items(list),
        list,
      );
      await watchLeans(win);
      const from = await rows.last().boundingBox(),
        to = await rows.first().boundingBox();
      if (!from || !to) throw new Error('Missing actual native rows');
      await win.evaluate(() =>
        document.addEventListener(
          'dragstart',
          (event) => {
            document.documentElement.dataset['proofDragStartY30'] = String(event.clientY);
          },
          { once: true, capture: true },
        ),
      );
      // Each picture taken below brings a move of the Mac's own mouse too, wherever it lies, with no button: one is a stray
      // to the list, but two in a row (somebody at the Mac) mean let go of. The hand here is this test's alone.
      await win.evaluate(() => {
        window.addEventListener(
          'pointermove',
          (event) => {
            if (event.buttons === 0) event.stopImmediatePropagation();
          },
          true,
        );
      });
      await win.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await win.mouse.down();
      await win.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 12, { steps: 4 });
      const ghost = win.locator('[data-console-drag-ghost30]');
      await expect(ghost).toBeVisible();
      const edge = await rows.last().evaluate((node) => {
        const list = node.closest(
          '[data-testid="playlist-items"],[data-testid="playlists"],[role="listbox"],[role="list"]',
        );
        if (!list) throw new Error('No native list boundary');
        return list.getBoundingClientRect().top;
      });
      const outside = Math.max(60, edge - 70);
      await win.mouse.move(to.x + to.width / 2, outside, { steps: 4 });
      const given = await ghost.evaluate((node) =>
        Number.parseFloat((node as HTMLElement).style.translate.split(' ')[1] ?? '0'),
      );
      const startedAt = await win.evaluate(() =>
        Number(document.documentElement.dataset['proofDragStartY30']),
      );
      expect(Number.isFinite(startedAt)).toBe(true);
      const ghostPointer = given + startedAt;
      expect(ghostPointer).toBeCloseTo(edge - Math.min(24, (edge - outside) / 3), 1);
      expect(ghostPointer).toBeGreaterThanOrEqual(edge - 24.1);
      expect(ghostPointer).toBeLessThanOrEqual(edge);
      await win.screenshot({ path: test.info().outputPath(`${id}-rubber-edge.png`) });
      await win.mouse.move(to.x + to.width / 2 + 15, to.y + 2, { steps: 4 });
      const rotation = await ghost.evaluate((node) => Number.parseFloat((node as HTMLElement).style.rotate));
      expect(Number.isFinite(rotation)).toBe(true);
      // alpha.31 (8dcae11c2, the lifted row): with nothing live a row leans up to 8 degrees in the hand, and a wide one
      // less, so that neither end rises more than 30 px and its words can be read. While the show is on, 4 as ever (below).
      const lean = await deepestLean(win);
      expect(lean, 'it leans at all').toBeGreaterThan(0);
      expect(lean).toBeLessThanOrEqual(8);
      expect((Math.sin((lean * Math.PI) / 180) * from.width) / 2).toBeLessThanOrEqual(30.01);
      await win.screenshot({ path: test.info().outputPath(`${id}-native-drag.png`) });
      await win.mouse.up();
      await expect(win.locator('[data-console-drag-return30]')).toHaveCount(0);
      await expect(ghost).toHaveCount(0);
      await expect
        .poll(async () =>
          (await win.evaluate((list) => (globalThis as PageGlobals).drashti.playlists.items(list), list)).map(
            (item) => item.id,
          ),
        )
        .toEqual([original[2]?.id, original[0]?.id, original[1]?.id]);
      await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
      await expect
        .poll(async () =>
          (await win.evaluate((list) => (globalThis as PageGlobals).drashti.playlists.items(list), list)).map(
            (item) => item.id,
          ),
        )
        .toEqual(original.map((item) => item.id));
      await win.screenshot({ path: test.info().outputPath(`${id}-native-undo.png`) });
      const cancelFrom = await rows.last().boundingBox();
      if (!cancelFrom) throw new Error('Missing native source after Undo');
      await win.mouse.move(cancelFrom.x + cancelFrom.width / 2, cancelFrom.y + cancelFrom.height / 2);
      await win.mouse.down();
      await win.mouse.move(
        cancelFrom.x + cancelFrom.width / 2 + 15,
        cancelFrom.y + cancelFrom.height / 2 + 15,
        { steps: 4 },
      );
      await expect(ghost).toBeVisible();
      // A native drop on the window's drag region is rejected, rather than invoking another list's drop.
      await win.mouse.move(cancelFrom.x + cancelFrom.width / 2, 8, { steps: 4 });
      await watchReturn(win);
      await win.mouse.up();
      const returned = win.locator('[data-console-drag-return30]');
      const flight = () =>
        win.evaluate(() => (globalThis as { return30?: { seen: boolean; durations: unknown[] } }).return30);
      await expect.poll(flight).toMatchObject({ seen: true });
      expect((await flight())?.durations).toContain(240);
      await win.screenshot({ path: test.info().outputPath(`${id}-native-cancel-return.png`) });
      await expect(returned).toHaveCount(0);
      expect(await rows.last().evaluate((node) => (node as HTMLElement).style.opacity)).toBe('');
      expect(
        (await win.evaluate((list) => (globalThis as PageGlobals).drashti.playlists.items(list), list)).map(
          (item) => item.id,
        ),
      ).toEqual(original.map((item) => item.id));
      expect(
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers,
      ).toEqual(state.state.layers);

      // While the show is on, no row in the hand leans more than 4 degrees, as before alpha.31.
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'showMessage',
          message: { id: 'placeholder', text: 'Placeholder message' },
        }),
      );
      await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
      await deepestLean(win);
      const live = await rows.last().boundingBox();
      if (!live) throw new Error('Missing native source with the show on');
      const middle = { x: live.x + live.width / 2, y: live.y + live.height / 2 };
      await win.mouse.move(middle.x, middle.y);
      await win.mouse.down();
      await win.mouse.move(middle.x + 15, middle.y + 15, { steps: 4 });
      await expect(ghost).toBeVisible();
      await win.mouse.move(middle.x + 60, to.y + 2, { steps: 4 });
      const quiet = await deepestLean(win);
      expect(quiet, 'it leans at all').toBeGreaterThan(0);
      expect(quiet).toBeLessThanOrEqual(4);
      await win.mouse.move(middle.x, 8, { steps: 4 });
      await win.mouse.up();
      await expect(ghost).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
