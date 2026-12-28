import { expect, test, type Locator } from '@playwright/test';
import { holdNext } from '../helpers/seeing/every-frame';
import { chooseMenuItem, openLibrary, closeLibrary, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp, OPERATOR_OWNER, owner } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
/** Existing panel entrances are retained; compare targets only after their native arrival has finished. */
async function settledSurface(surface: Locator) {
  await expect
    .poll(() =>
      surface.evaluate((node) => {
        const animations = new Set(node.getAnimations({ subtree: true }));
        for (let parent = node.parentElement; parent; parent = parent.parentElement)
          for (const animation of parent.getAnimations()) animations.add(animation);
        return [...animations].filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity &&
            (animation.playState === 'running' || animation.pending),
        ).length;
      }),
    )
    .toBe(0);
}
async function step(target: Locator, at: number) {
  await expect.poll(() => target.evaluate((n) => n.getAnimations().length)).toBeGreaterThan(0);
  await target.evaluate((n, t) => {
    for (const animation of n.getAnimations()) {
      animation.pause();
      animation.currentTime = t;
    }
  }, at);
}
async function finish(target: Locator) {
  await target.evaluate((n) => n.getAnimations().forEach((a) => a.finish()));
}
for (const id of ['s58', 's37'])
  test(`${id}: native choice paint keeps commands immediate and targets still, including Reduced and Off`, async () => {
    test.setTimeout(180_000);
    const info = test.info();
    const { app, win } = await launchMotionApp({
      DRASHTI_TEST_MOTION_AT_START: 'lively',
      DRASHTI_TEST_SEED_PLACEHOLDERS: '',
    });
    const errors: string[] = [];
    win.on('pageerror', (e) => errors.push(e.message));
    const photo = async (name: string) => {
      const path = info.outputPath(`${id}-${name}.png`);
      await win.screenshot({ path });
      await info.attach(`${id}-${name}`, { path, contentType: 'image/png' });
    };
    try {
      await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
      expect(
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id),
      ).toEqual({ ok: true });
      // The plain switches: a new install starts with the drawn ones (alpha.32), which move in their own ways.
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setSwitches('plain')),
      ).toEqual({ ok: true });
      const fixture = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const deck = await d.library.newFromWords('Choice motion proof', 'જય સ્વામિનારાયણ\n\nઅગામી સ્લાઇડ');
        if (!deck.ok) throw Error(deck.message);
        const list = await d.playlists.create('Choice motion playlist', null, false);
        if (!list.ok || !list.ids[0]) throw Error('Missing playlist');
        const added = await d.playlists.addItems(list.ids[0], null, [
          { kind: 'presentation', presentationId: deck.id },
        ]);
        if (!added.ok) throw Error(added.message);
        return { deck: deck.id, list: list.ids[0] };
      });
      let sheet = await openLibrary(win);
      await sheet.getByTestId('presentation-row').filter({ hasText: 'Choice motion proof' }).click();
      await win.getByTestId('slide-thumb').first().click();
      await closeLibrary(win);
      const state = async () =>
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers;
      const layers = await state();
      expect(layers.slide).toMatchObject({ presentationId: fixture.deck, slideIndex: 0 });
      await chooseMenuItem(app, 'keyboard-shortcuts');
      const keys = win.getByTestId('keys-sheet');
      await expect(keys).toBeVisible();
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
      const toggle = keys.getByTestId('keys-single'),
        knob = toggle.locator('[data-toggle-track]>span');
      await settledSurface(keys);
      // The slide has just gone up: for 0.8 s after the show changes nothing starts to move (engine/show-quiet.ts), and a
      // fast computer was here within it.
      await expect
        .poll(
          async () => (await owner(win, OPERATOR_OWNER)).sinceShow ?? 0,
          'the show has not changed for 0.8 s',
        )
        .toBeGreaterThan(800);
      await toggle.hover();
      const target = await toggle.boundingBox(),
        initial = await toggle.getAttribute('aria-checked');
      await holdNext(win, '[data-testid="keys-single"] [data-toggle-track] > span');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', initial === 'true' ? 'false' : 'true');
      expect(await toggle.boundingBox(), 'native switch target does not move or stretch').toEqual(target);
      await step(knob, 96);
      const squash = await knob.evaluate((n) => {
        const m = new DOMMatrixReadOnly(getComputedStyle(n).transform);
        return { x: m.m11, y: m.m22, channels: n.getAnimations().map((a) => a.effect?.getTiming().duration) };
      });
      expect(squash.x).toBeCloseTo(4 / 3, 3);
      expect(squash.y).toBeCloseTo(0.875, 3);
      expect(squash.channels).toEqual([240, 240]);
      await photo('toggle-40percent');
      await finish(knob);
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', initial ?? 'false');
      expect(await knob.evaluate((n) => n.getAnimations().length)).toBe(0);
      await photo('toggle-reduced');
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off')),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', initial === 'true' ? 'false' : 'true');
      expect(await knob.evaluate((n) => n.getAnimations().length)).toBe(0);
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively')),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
      await keys.getByRole('button', { name: 'Close the list of keys', exact: true }).click();
      sheet = await openLibrary(win);
      const tabs = sheet.getByRole('tablist', { name: 'Library', exact: true }),
        media = tabs.getByRole('tab', { name: 'Media', exact: true }),
        pill = tabs.locator('[data-console-choice-pill]');
      await settledSurface(sheet);
      await media.hover();
      const mediaBox = await media.boundingBox();
      await holdNext(win, '[data-testid="library-sheet"] [data-console-choice-pill]');
      await media.click();
      await expect(media).toHaveAttribute('aria-selected', 'true');
      await expect(pill).toHaveCount(1);
      await expect(tabs.locator('[data-glide]')).toHaveCount(0);
      expect(await media.boundingBox()).toEqual(mediaBox);
      await step(pill, 96);
      await photo('pill-glide');
      await finish(pill);
      await media.press('ArrowLeft');
      await expect(tabs.getByRole('tab', { name: 'Presentations', exact: true })).toBeFocused();
      const importer = sheet.getByRole('button', { name: 'Import…', exact: true });
      await settledSurface(sheet);
      await importer.hover();
      const importBox = await importer.boundingBox();
      await holdNext(win, '[data-console-choice-menu] [data-console-choice-surface]');
      await importer.click();
      const menu = win.getByRole('menu', { name: 'Import', exact: true });
      await expect(menu).toHaveAttribute('data-console-choice-menu', '');
      // Only the menu's face grows (ui/dialogs/Menu.tsx): the menu itself, and with it each choice's place, never moves.
      const face = menu.locator('[data-console-choice-surface]');
      await step(face, 96);
      expect(await menu.evaluate((n) => n.getAnimations().length), 'the menu itself never moves').toBe(0);
      expect(await importer.boundingBox(), 'native menu trigger stays stationary').toEqual(importBox);
      await photo('menu-from-trigger');
      // alpha.31 (the owner's twenty small movements, no. 16): the face no longer swells from a point at the button's
      // middle; it begins as the button's own rectangle and opens to the menu's.
      await step(face, 0);
      const begins = await face.evaluate((n) => {
        const box = n.getBoundingClientRect();
        const [cut = ''] = getComputedStyle(n).clipPath.split('round');
        // In shares of the face (motion/showpieces/cut.ts); the browser may leave out a side that is as another.
        const sides = [...cut.matchAll(/(-?[\d.]+)%/gu)].map(([, share]) => Number(share) / 100);
        if (sides.length === 0) throw new Error(`no shares in ${cut}`);
        const [down = 0, across = down, up = down, back = across] = sides;
        const [top, right, bottom, left] = [
          down * box.height,
          across * box.width,
          up * box.height,
          back * box.width,
        ];
        return {
          x: box.left + left,
          y: box.top + top,
          width: box.width - left - right,
          height: box.height - top - bottom,
        };
      });
      if (!importBox) throw Error('Missing native Import target');
      for (const side of ['x', 'y', 'width', 'height'] as const)
        expect(begins[side], `it begins at the button: ${side}`).toBeCloseTo(importBox[side], 1);
      await menu.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(importer).toBeFocused();
      await expect(win.locator('[data-console-choice-exit] button')).toHaveCount(0);
      await closeLibrary(win);
      await win.locator(`[data-testid="playlist-node"][data-node-id="${fixture.list}"]`).click();
      const search = win.getByRole('search', { name: 'Find in playlist', exact: true }),
        searchButton = search.getByRole('button', { name: 'Find in playlist', exact: true });
      // Its paint stands still from its first frame, so that it is looked at while the field is typed in: on a busy
      // computer it was over by the time the typing was.
      const paint = search.locator('[data-console-search-paint]');
      await paint.evaluate((node) => {
        const own = node.animate.bind(node);
        node.animate = (frames, options) => {
          const animation = own(frames, options);
          animation.pause();
          return animation;
        };
      });
      await searchButton.click();
      const field = search.getByRole('textbox', { name: 'Find in playlist', exact: true });
      await expect(field).toBeFocused();
      await field.fill('જય');
      await expect(win.getByTestId('playlist-find-count')).toHaveText('1 of 1');
      const drawn = await paint.evaluate((node) =>
        node.getAnimations().flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes()),
      );
      const moves = drawn.flatMap((frame) =>
        Object.keys(frame).filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)),
      );
      expect([...new Set(moves)].sort(), 'only its paint moves, never its room').toEqual([
        'opacity',
        'transform',
      ]);
      expect(drawn[0], 'it opens from the button, unseen').toMatchObject({ opacity: '0' });
      await step(paint, 96);
      await photo('search-from-icon');
      await field.press('Escape');
      await expect(field).toHaveCount(0);
      await expect(searchButton).toBeFocused();
      expect(await state(), 'choice and preference actions never change the actual LIVE layers').toEqual(
        layers,
      );
      expect(errors).toEqual([]);
    } finally {
      await app.close();
    }
  });
