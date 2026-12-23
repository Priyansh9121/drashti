import { ACTIVE_APPEARANCES, DEFAULT_DARK, DEFAULT_LIGHT } from './approved-appearance-axis';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../src/shared/lower-thirds';
import { settled } from './a11y';
import { neverMoves } from './every-frame';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
} from './helpers';
import { helpOn } from './help';
import { type ExpectedLiveTool, selectLiveTool } from './live-tools';
import { watchMovement } from './watch-movement';
import { sizeOperatorWindow } from './window-size';

/*
 * Motion in the interface (Session 26g, "Rising"): show controls, thumbnails and the live picture
 * never move; dialogs, sheets, menus, notices and a playlist row moving Up or Down arrive (and
 * leave) with their tokens; and with the computer set to reduce motion, nothing in the window moves
 * at all. Placeholder content and a generated picture only.
 */

/**
 * What the operator layer never paints over, nor paints a dialog that holds it (operator-paint.ts OPERATOR_PROTECTED
 * and operatorTargetSafe).
 */
const PROTECTED_FROM_PAINT =
  '[data-show-control], [data-a11y-picture], [data-slide-row], [data-queue-item], [data-testid="playlist-item"], [data-live-dot], [data-live-edge]';

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** A small generated picture, saved to a temporary folder. */
async function picture(win: Page): Promise<string> {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-motion-')), 'Placeholder picture.png');
  const base64 = await win.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.fillStyle = 'rgb(40,90,160)';
    ctx.fillRect(0, 0, 320, 180);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  });
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

/**
 * Everything under these elements (and the elements themselves, with ::before and ::after) that
 * would move: a transition or an animation, as getComputedStyle says, and running animations.
 */
function moving(win: Page, selector: string) {
  return win.evaluate((sel) => {
    const found: string[] = [];
    const roots = [...document.querySelectorAll(sel)];
    const name = (el: Element) =>
      el.getAttribute('data-testid') ??
      el.getAttribute('aria-label') ??
      (el.textContent.trim().slice(0, 30) || el.tagName);
    for (const root of roots)
      for (const el of [root, ...root.querySelectorAll('*')])
        for (const pseudo of [null, '::before', '::after']) {
          const st = getComputedStyle(el, pseudo);
          const transition = st.transitionDuration.split(',').some((d) => Number.parseFloat(d) > 0);
          if (transition && st.transitionProperty !== 'none') found.push(`${name(root)}: a transition`);
          if (st.animationName !== 'none') found.push(`${name(root)}: animation ${st.animationName}`);
        }
    for (const a of document.getAnimations()) {
      const target = (a.effect as KeyframeEffect | null)?.target;
      if (target && roots.some((r) => r.contains(target))) found.push(`${name(target)}: running`);
    }
    return [...new Set(found)];
  }, selector);
}

/**
 * The bar's buttons, but for Lower Thirds: it opens its studio and changes no screen (data-opener, alpha.28 P7), and
 * answers a press as every such button does since alpha.30. Every other one is a show control, and never moves.
 */
const BAR_SHOW = '[data-testid="layer-bar"] button:not([data-opener])';

/** Lower Thirds is the bar's one opener, no show control, and its own box has nothing to move it. */
async function lowerThirdsAloneOpens(win: Page): Promise<void> {
  const openers = await win.locator('[data-testid="layer-bar"] [data-opener]').evaluateAll((all) =>
    all.map((el) => {
      const moves = /transform|translate|scale|rotate|opacity|all/u.test(
        getComputedStyle(el).transitionProperty,
      );
      return {
        id: el.getAttribute('data-testid'),
        show: el.closest('[data-show-control]') !== null || el.querySelector('[data-show-control]') !== null,
        moves,
      };
    }),
  );
  expect(openers).toEqual([{ id: 'bar-lower-thirds', show: false, moves: false }]);
}

test('the window opens settled with what its first data shows; what comes later still arrives', async () => {
  // Opening is when a computer without a graphics chip can least spare frames (ui/motion.ts): the
  // empty playlist list that comes with the window's first data is simply there, with no smoke.
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const empty = win.locator('.lamp-empty').filter({ has: win.getByText('No playlists yet') });
  await expect(empty).toBeVisible();
  await expect(empty).not.toHaveAttribute('data-motion');
  await expect(empty.locator('.lamp-wisp')).toHaveCount(0);
  // Nothing in it moves: no animation, nothing running, and no transition but its buttons' colours, which move
  // nothing. alpha.29's operator motion layer (847a5be00) holds a button's translate at none and lets only its colours
  // change, over at most --dur-hover (operator-motion.css:18-21), from the window's first frame; alpha.28 gave its
  // buttons no transition until the window had opened (ui/motion.css). The lead's C041 ruling, 16 Dec 2026.
  expect(
    await win.evaluate(() => {
      const found: string[] = [];
      for (const root of document.querySelectorAll('.lamp-empty'))
        for (const el of [root, ...root.querySelectorAll('*')])
          for (const pseudo of [null, '::before', '::after']) {
            const st = getComputedStyle(el, pseudo);
            const name = `${el.getAttribute('data-testid') ?? (el.textContent.trim().slice(0, 30) || el.tagName)}${pseudo ?? ''}`;
            if (st.animationName !== 'none') found.push(`${name}: animation ${st.animationName}`);
            const times = st.transitionDuration.split(',').map((d) => Number.parseFloat(d));
            if (st.transitionProperty === 'none' || !times.some((t) => t > 0)) continue;
            const colours =
              pseudo === null &&
              el.matches('[data-variant]') &&
              st.transitionProperty === 'color, background-color, border-color' &&
              times.every((t) => t <= 0.12);
            // Owner-added magnetic paint declares its transition while idle. No target is transformed and the
            // running-animation guard below still rejects any startup movement (E9's retained protection).
            const idleMagnetic =
              pseudo === null &&
              st.transitionProperty === 'transform' &&
              times.every((t) => t <= 0.24) &&
              st.transform === 'none' &&
              st.translate === 'none' &&
              (st.scale === 'none' || st.scale === '1');
            if (!colours && !idleMagnetic)
              found.push(`${name}: a transition of ${st.transitionProperty} over ${st.transitionDuration}`);
          }
      for (const a of document.getAnimations()) {
        const target = (a.effect as KeyframeEffect | null)?.target;
        if (target?.closest('.lamp-empty')) found.push(`${target.tagName}: running`);
      }
      return found;
    }),
  ).toEqual([]);
  // Settled without a key or a click (the page says so once it has), the keys sheet, opened from the
  // menu, is marked as arriving (alpha.28 rose it; under the operator layer its own frame is still,
  // operator-motion.css:2-17, and what arrives is the layer's: motion :183).
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  await chooseMenuItem(app, 'keyboard-shortcuts');
  await expect(win.locator('[role="dialog"][data-motion="dialog"]')).toBeVisible();
  await app.close();
});

test('show controls, thumbnails and the live picture never move, in Pro Mode and Simple Mode', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // A picture in a playlist (its card), and a presentation live (its thumbnails and the live picture).
  const [pictureId = ''] = await importAndGetIds(win, [await picture(win)]);
  await win.evaluate(async (mediaId) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.playlists.create('Placeholder motion', null, false);
    if (!made.ok) throw new Error(made.message);
    await d.playlists.addItems(made.ids[0] ?? '', null, [{ kind: 'media', mediaId }]);
  }, pictureId);
  await win
    .getByTestId('playlist-node')
    .filter({ hasText: /^Placeholder motion/u })
    .click();
  // One click on its card puts it up (Session 54; Session 55: its row in the playlist says LIVE, the middle having
  // no picture of its own for it any more).
  const card = win.getByTestId('playlist-item').first();
  await card.click();
  await expect(card).toHaveAttribute('data-live', 'true');
  // The picture's row, live: still (a show control never fades).
  await card.hover();
  expect(await moving(win, '[data-testid="playlist-item"], [data-testid="live-preview"]')).toEqual([]);
  const presentation = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
  );
  // With no playlist open, the library's chosen presentation shows in the middle as rows (Session 55).
  await win.getByTestId('playlist-close').click();
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button').first().click();
  await dispatch(win, { type: 'goLive', presentationId: presentation, slideIndex: 0 });
  await expect(win.getByTestId('slide-thumb').first()).toHaveAttribute('aria-current', 'true');

  await lowerThirdsAloneOpens(win);
  const SHOW = `${BAR_SHOW}, [data-testid="show-next"], [data-testid="show-back"], [data-testid="slide-thumb"], [data-testid="playlist-item"], [data-testid="live-preview"]`;
  expect(await moving(win, SHOW)).toEqual([]);
  // Hovered, pressed and lit too.
  await win.getByTestId('blackout-button').hover();
  await dispatch(win, { type: 'setBlackout', on: true });
  expect(await moving(win, SHOW)).toEqual([]);
  await dispatch(win, { type: 'setBlackout', on: false });
  await win.getByRole('button', { name: 'Clear all' }).click();
  await expect(win.getByTestId('put-back')).toBeVisible();
  expect(await moving(win, SHOW)).toEqual([]);
  await win.getByTestId('put-back').click();

  // Simple Mode, on the playlist opened again in Pro Mode (its one playlist, Session 55, Part 18): its show's controls
  // (Pro Mode's, fewer) and its rows still.
  await closeLibrary(win);
  await win
    .getByTestId('playlist-node')
    .filter({ hasText: /^Placeholder motion/u })
    .click();
  await win.getByRole('button', { name: 'Simple Mode', exact: true }).dblclick();
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.getByTestId('simple-mode').getByTestId('playlist-item')).toHaveCount(1);
  expect(
    await moving(
      win,
      '[data-testid="simple-buttons"] button, [data-testid="show-next"], [data-testid="show-back"], [data-testid="playlist-item"], [data-testid="live-preview"]',
    ),
  ).toEqual([]);
  await app.close();
});

/*
 * alpha.28's dialogs, side sheets and their dim arrived by CSS over their tokens (ui/transient-motion.css). Under
 * alpha.29's operator motion layer (847a5be00) that arrival is retired (operator-motion.css:2-17), as a menu's, help's
 * and a notice's own frames already were, and the layer paints an arrival instead, for the pointer only
 * (operator-bindings.ts). A key opens and closes the keys sheet with nothing painted and no copy left. The Screens sheet
 * holds the pictures of the screens (data-a11y-picture), so nothing paints on it (operator-bindings.ts:382,
 * operator-paint.ts:2-7): only the pressed Screens answers. Help paints nothing (operator-bindings.ts
 * surfaceFor does not name it), a notice its arrival alone (M1-09). Their pointer-free insides still arrive by CSS over
 * 160 ms, as before (transient-motion.css:48-64), and with reduced motion not at all. The lead's C041 ruling, 16 Dec
 * 2026: the same moments, the same or stricter limits, each mode pinned.
 *
 * alpha.31: Console's own approved motion took two of the layer's paints over (operator-bindings.ts play and surfaceFor
 * pass them by): a press moves the pressed button's words and icon, and a menu grows from where it was asked for, its
 * face over 220 ms and its rows after it, 55 ms each (ui/Menu.tsx; the owner's twenty small movements, nos. 16 and 17:
 * a notice opens from the pill round its icon in 300 ms, where it came up 6 px). So the layer paints nothing here any more, in any mode,
 * and what does move is read as it starts: for the pointer alone, with a chip alone, never with reduced motion.
 */
test('dialogs, sheets, menus and notices: still where a key opens them, painted by the operator layer where the pointer does, and they leave unseen by the show’s keys (847a5be00)', async () => {
  test.setTimeout(300_000);
  await eachOperatorMode(async (app, win, mode) => {
    if (mode.first) {
      await helpOn(win);
      await stillColour(app, win);
    }
    const animationOf = (sel: string) =>
      win
        .locator(sel)
        .first()
        .evaluate((el) => {
          const st = getComputedStyle(el);
          return `${st.animationName} ${st.animationDuration}`;
        });
    const watched = await watchPaints(win);
    const moves = await watchMoves(win);
    // Once the show's keys have put a presentation live, the live dot breathes on its own in Lively (M1-11, ambient,
    // operator-items.ts): not these moments', so not read here.
    const paints = async () => (await watched()).filter((line) => !line.startsWith('ring on live-dot:'));
    const said = (what: string) => `${mode.name}: ${what}`;

    // The keys sheet, by its key: there at once, its dim too, nothing painted.
    await quiet(win);
    await watchPaints(win);
    await watchMoves(win);
    await win.keyboard.press('Shift+Slash');
    const keys = win.getByTestId('keys-sheet');
    await expect(keys).toBeVisible();
    expect(await animationOf('[role="dialog"][data-motion="dialog"]'), said('the keys sheet')).toBe(
      'none 0s',
    );
    expect(await animationOf('[data-motion="scrim"]'), said('its dim')).toBe('none 0s');
    // It leaves by its key: no copy, nothing painted, and the show's keys work at once.
    await win.keyboard.press('Escape');
    await expect(keys).toHaveCount(0);
    await expect(win.locator('[aria-modal="true"]')).toHaveCount(0);
    await letTimePass(win, 300, 'long enough for a paint or a leaving copy to have started');
    expect(await paints(), said('nothing paints for a key')).toEqual([]);
    expect(await moves(), said('nothing moves for a key')).toEqual([]);
    await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
    if (mode.first) {
      const presentation = await win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
      );
      await openLibrary(win);
      await win.getByTestId('presentation-list').getByRole('button').first().click();
      await win.keyboard.press('ArrowRight');
      await expect
        .poll(() =>
          win.evaluate(
            async () =>
              (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.live.presentationId,
          ),
        )
        .toBe(presentation);
      await expect(win.locator('[data-leaving-host]')).toHaveCount(0);
      await closeLibrary(win);
    }

    // The Screens side sheet, by the pointer: there at once; it holds what the layer never moves (the screens' pictures),
    // so only Screens answers its press.
    await quiet(win);
    await watchPaints(win);
    await watchMoves(win);
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const sheet = win.locator('[data-motion="sheet"]');
    await expect(sheet).toBeVisible();
    expect(await animationOf('[data-motion="sheet"]'), said('the Screens sheet')).toBe('none 0s');
    expect(await animationOf('[data-motion="scrim"]'), said('its dim')).toBe('none 0s');
    expect(
      await sheet.locator(PROTECTED_FROM_PAINT).count(),
      said('it holds what the layer never moves'),
    ).toBeGreaterThan(0);
    await letTimePass(win, 400, 'long enough for an arrival to have started');
    expect(await paints(), said('the layer paints nothing')).toEqual([]);
    onlyThePressedAnswers(await moves(), 'Screens', mode, 'only the pressed Screens answers');
    await watchPaints(win);
    await watchMoves(win);
    await win.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await letTimePass(win, 300, 'long enough for a leaving copy to have started');
    expect(await paints(), said('it leaves by its key, nothing painted')).toEqual([]);
    expect(await moves(), said('it leaves by its key, nothing moving')).toEqual([]);

    // A menu, by the pointer: its frame and its choices there at once; its face grows and its words fade in.
    await openLibrary(win);
    await quiet(win);
    await watchPaints(win);
    await watchMoves(win);
    await win.getByTestId('presentation-list').getByRole('button').first().click({ button: 'right' });
    await expect(win.getByRole('menu')).toBeVisible();
    expect(await animationOf('[role="menu"]'), said('the menu')).toBe('none 0s');
    expect(await animationOf('[role="menu"] .motionui-visual'), said('its visuals')).toBe('none 0s');
    await letTimePass(win, 400, 'long enough for an arrival to have started');
    expect(await paints(), said('the layer paints nothing over the menu')).toEqual([]);
    expect(
      (await moves()).filter((line) => /^menu(?:item)?: /u.test(line)),
      said('the menu grows once'),
    ).toEqual(
      // Its face, that face's own first fade and its shadow; then its rows, what is in them (which this page's watch
      // knows by the row's name, not the menu's) and the lines between them.
      mode.console
        ? [
            'menu: clipPath 220',
            'menu: opacity 220',
            'menuitem: opacity 55',
            'menuitem: translate 55',
            'menu: opacity 55',
          ]
        : [],
    );
    // Grown, nothing is left on it: its choices are drawn as they stand.
    expect(
      await win
        .getByRole('menu')
        .evaluate((menu) => [menu, ...menu.querySelectorAll('*')].flatMap((el) => el.getAnimations()).length),
      said('the menu at rest'),
    ).toBe(0);
    await watchPaints(win);
    await watchMoves(win);
    await win.keyboard.press('Escape');
    await expect(win.getByRole('menu')).toHaveCount(0);
    await letTimePass(win, 300, 'long enough for a leaving copy to have started');
    expect(await paints(), said('it leaves by its key, nothing painted')).toEqual([]);
    expect(await moves(), said('it leaves by its key, nothing moving')).toEqual([]);

    // Help, by the pointer: its frame and action rectangles there at once, its words fading in place.
    await quiet(win);
    await watchPaints(win);
    await win.getByTestId('what-is-this-live').click();
    await expect(win.getByTestId('what-is-this')).toBeVisible();
    expect(await animationOf('[data-testid="what-is-this"]'), said('help')).toBe('none 0s');
    expect(await animationOf('[data-testid="what-is-this"] > p'), said('its words')).toBe(
      mode.plays === 'none' ? 'none 0s' : 'fade-in 0.16s',
    );
    expect(
      await win
        .getByTestId('what-is-this')
        .locator(':scope > p')
        .evaluate((el) => getComputedStyle(el).transform),
    ).toBe('none');
    await letTimePass(win, 400, 'long enough for an arrival to have started');
    expect(await paints(), said('help paints nothing')).toEqual([]);
    await win.getByTestId('what-is-this').press('Escape');
    await expect(win.getByTestId('what-is-this')).toHaveCount(0);

    // A notice the main process sends (as after saving diagnostics): its frame there at once, its words rising by CSS.
    await quiet(win);
    await watchPaints(win);
    await watchMoves(win);
    const text = `Placeholder notice, ${mode.name}`;
    await app.evaluate(({ BrowserWindow }, notice) => {
      for (const w of BrowserWindow.getAllWindows())
        if (w.webContents.getURL().includes('index.html')) w.webContents.send('app:notice', { text: notice });
    }, text);
    const notice = win.getByTestId('operator-notice');
    await expect(notice).toContainText(text);
    expect(await animationOf('[data-testid="operator-notice"]'), said('the notice')).toBe('none 0s');
    // alpha.31: where it opens from its pill its words come with that alone, no longer rising as well (ui/answers31.css).
    expect(await animationOf('[data-testid="operator-notice"] > p'), said('its words')).toBe(
      mode.console || mode.plays === 'none' ? 'none 0s' : 'surface-in 0.16s',
    );
    await letTimePass(win, 400, 'long enough for an arrival to have started');
    // alpha.31: where Console's motion plays a notice opens from its pill (motion/notice31.ts), and the layer passes it
    // by: its 6 px were not seen. Without a chip it is M1-09's, as approved (operator-items.ts): it comes from three
    // quarters; and nothing at all with reduced motion.
    expect(await paints(), said('the notice paints its arrival alone')).toEqual(
      mode.console || mode.plays === 'none' ? [] : ['face on operator-notice: opacity 0.75 → 1, 90 ms'],
    );
    expect(
      (await moves()).filter((line) => line === 'operator-notice: clipPath 300'),
      said('it opens from its pill, once'),
    ).toHaveLength(mode.console ? 1 : 0);
    await closeLibrary(win);
  });
});

/*
 * alpha.28 slid a moved row to its place over 180 ms (ui/motion.ts slideRows). Under alpha.29's operator motion layer
 * (847a5be00) slideRows yields (operatorMotionOwned), and the layer never moves a playlist row (operator-paint.ts
 * OPERATOR_PROTECTED): the row is at its place at once and still. The lead's C041 ruling, 16 Dec 2026: the same moment,
 * a stricter limit, each mode pinned. alpha.31: the layer's paint on the pressed Up is gone too; Up's words and icon give
 * as every button's do where Console's motion plays (M1-01, the lead's ruling of 23 Dec 2026), and nothing else moves.
 */
test('a playlist row moved Up or Down is at its place at once and still, and so is everything else but the pressed button’s own give (847a5be00; alpha.28’s 180 ms slide retired)', async () => {
  test.setTimeout(240_000);
  await eachOperatorMode(async (_app, win, mode) => {
    if (mode.first) {
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const [a, b] = await d.library.listPresentations();
        const made = await d.playlists.create('Placeholder order', null, false);
        if (!made.ok) throw new Error(made.message);
        await d.playlists.addItems(made.ids[0] ?? '', null, [
          { kind: 'presentation', presentationId: a?.id ?? '' },
          { kind: 'presentation', presentationId: b?.id ?? '' },
        ]);
      });
      await win
        .getByTestId('playlist-node')
        .filter({ hasText: /^Placeholder order/u })
        .click();
    }
    const rows = win.getByTestId('playlist-item');
    await expect(rows).toHaveCount(2);
    await rows.nth(1).click();
    const moved = await rows.nth(1).getAttribute('data-item-id');
    // Up takes a click once it has been there a moment (Session 54: never a double click's second).
    await quiet(win);
    // Up's icon swells as the mouse comes to it, as every button's does (buttons31.css, 13): over before the press.
    await win.locator('[data-move="up"]').hover();
    await letTimePass(win, 400, 'longer than the swell of an icon pointed at');
    const paints = await watchPaints(win);
    /**
     * For 700 ms: anything in the rows that moves, other than a paint or a colour (operator-motion.css:18-21), and, where
     * Console's motion plays, the words and icon of the pressed Up giving under the press, as every button's do (M1-01).
     */
    const rowsMoving = win.evaluate(
      (gives) =>
        new Promise<string[]>((resolve) => {
          const seen = new Set<string>();
          const up = document.querySelector('[data-move="up"]');
          const from = performance.now();
          const look = () => {
            for (const a of document.getAnimations()) {
              const target = (a.effect as KeyframeEffect | null)?.target;
              if (!(target instanceof HTMLElement) || !target.closest('[data-item-row]')) continue;
              if (target.dataset['operatorMotionPaint'] !== undefined) continue;
              if (
                a instanceof CSSTransition &&
                ['color', 'background-color', 'border-color'].includes(a.transitionProperty)
              )
                continue;
              if (
                gives &&
                a instanceof CSSTransition &&
                a.transitionProperty === 'transform' &&
                target.parentElement === up
              )
                continue;
              const what =
                a instanceof CSSTransition
                  ? `a transition of ${a.transitionProperty}`
                  : a instanceof CSSAnimation
                    ? `animation ${a.animationName}`
                    : `an animation over ${String(a.effect?.getComputedTiming().duration)} ms`;
              seen.add(
                `${target.getAttribute('data-testid') ?? target.getAttribute('data-move') ?? target.tagName}: ${what}`,
              );
            }
            if (performance.now() - from < 700) requestAnimationFrame(look);
            else resolve([...seen]);
          };
          look();
        }),
      mode.console,
    );
    const moves = await watchMoves(win);
    // Held as a hand holds it, so its give is always read, on a fast computer too.
    await win.locator('[data-move="up"]').click({ delay: 100 });
    await expect(rows.first()).toHaveAttribute('data-item-id', moved ?? '');
    expect(await rowsMoving, `${mode.name}: nothing in the rows moves, no slide`).toEqual([]);
    // The move's Undo (undo-removal) is a notice, its arrival M1-09's (operator-notice.ts), not this row's.
    const pressed = (await paints()).filter((line) => !line.includes(' on undo-removal:'));
    expect(pressed, `${mode.name}: the layer paints nothing`).toEqual([]);
    // Up gives where Console's motion plays, and nothing else does: that it is its words and icon alone is read above.
    const started = (await moves()).filter((line) => !line.startsWith('undo-removal: '));
    const gave = started.filter((line) => mode.console && /^up: transform \d+$/u.test(line));
    expect(gave.length > 0, `${mode.name}: Up gives (${started.join('; ')})`).toBe(mode.console);
    expect(
      started.filter((line) => !gave.includes(line)),
      `${mode.name}: nothing else in the window moves with it`,
    ).toEqual([]);
  });
});

/** Anything in the window that moves, except the pictures of the screens (what the hall sees). */
const movingNow = (win: Page): Promise<string[]> =>
  win.evaluate(() => {
    const out: string[] = [];
    const picture = (el: Element) => el.closest('[data-a11y-picture]') !== null;
    for (const el of document.querySelectorAll('body *')) {
      if (picture(el)) continue;
      for (const pseudo of [null, '::before', '::after']) {
        const st = getComputedStyle(el, pseudo);
        if (st.animationName !== 'none') out.push(`${el.tagName}.${el.className}: ${st.animationName}`);
        if (st.transitionDuration.split(',').some((d) => Number.parseFloat(d) > 0))
          out.push(`${el.tagName}.${el.className}: transition`);
      }
    }
    for (const a of document.getAnimations()) {
      const target = (a.effect as KeyframeEffect | null)?.target;
      if (target && !picture(target)) out.push(`${target.tagName}: running`);
    }
    if (document.querySelector('[data-leaving-host]')) out.push('a leaving copy');
    return [...new Set(out)];
  });

/** Interface motion, as the Appearance window sets it (Session 40), and the window drawn with it. */
async function interfaceMotion(win: Page, motion: 'calm' | 'lively' | 'off'): Promise<void> {
  const set = await win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), motion);
  expect(set).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', motion);
}

/*
 * With a graphics chip on every runner (chipforce, the lead's 20:45 plan): the folds, the Library's arrival and exit
 * and every Lively move need one (fold.ts, motion.ts livelyWith), and CI's Windows draws without one, so there the
 * checks below that nothing moves (or that Lively moves no show control) had nothing that could. The chip is chosen as
 * a25-rail-drawer.spec.ts chooses it, and data-chip proves it took.
 */
const WITH_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };

/** A colour whose light stands still: a shiny one's passes over its bars by itself, whatever is pressed (LookMotion.tsx). */
async function stillColour(app: ElectronApplication, win: Page): Promise<void> {
  const plain = ACTIVE_APPEARANCES.find((a) => a.base === 'dark' && !a.moving?.kinds.length)?.id ?? '';
  await chooseMenuItem(app, `appearance-${plain}`);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', plain);
  await expect(win.locator('html')).toHaveAttribute('data-look-motion', '');
}

/** LIVE's place in Pro Mode's Console (d10581c36), the open tool's under it, and the Sound desk's under that. */
const LIVE_SLOT = '[data-arrangement-slot="live"]';
const TOOL_SLOT = '[data-arrangement-slot="tool"]';
const DESK_SLOT = '[data-arrangement-slot="desk"]';

/** What nothingMoves watches with, movement allowed: it sees the window move, or its silence there would say nothing. */
async function seenToMove(win: Page): Promise<void> {
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
  const ran = await watchMovement(win, { but: ['[data-a11y-picture]'] });
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  await expect(win.getByRole('dialog')).toBeVisible();
  expect(await movingNow(win), 'the window as it stands, movement allowed').not.toEqual([]);
  await letTimePass(win, 400, 'what the press and the sheet start has begun');
  expect(await ran(), 'what ran, movement allowed').not.toEqual([]);
  await win.keyboard.press('Escape');
  await expect(win.getByRole('dialog')).toHaveCount(0);
}

/** Every kind of thing that would arrive or leave, each checked to move not at all. */
async function nothingMoves(app: ElectronApplication, win: Page): Promise<void> {
  const ran = await watchMovement(win, { but: ['[data-a11y-picture]'] });
  const still = async (page: Page, what: string) => {
    expect(await movingNow(page), what).toEqual([]);
    // And whatever began a little later, or was over already: all that ran since the last look.
    expect(await ran(), `${what}: what ran`).toEqual([]);
  };
  await helpOn(win);
  await still(win, 'the window');
  await win.keyboard.press('Shift+Slash');
  await expect(win.getByTestId('keys-sheet')).toBeVisible();
  await still(win, 'a dialog');
  await win.keyboard.press('Escape');
  await still(win, 'a dialog closing');
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  await still(win, 'a side sheet');
  await win.keyboard.press('Escape');
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button').first().click({ button: 'right' });
  await expect(win.getByRole('menu')).toBeVisible();
  await still(win, 'a menu');
  await win.keyboard.press('Escape');
  await win.getByTestId('what-is-this-live').click();
  await still(win, 'What is this?');
  // A notice, as the main process sends one.
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html'))
        w.webContents.send('app:notice', { text: 'Placeholder notice' });
  });
  await expect(win.getByTestId('operator-notice')).toBeVisible();
  await still(win, 'a notice');
  await win.getByTestId('operator-notice').getByRole('button', { name: 'Dismiss' }).click();
  await still(win, 'a notice leaving');
  // A playlist row moving, a playlist opening (Lively's arrivals), a tab chosen and a panel opened.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [a, b] = await d.library.listPresentations();
    const made = await d.playlists.create('Placeholder still', null, false);
    if (!made.ok) throw new Error(made.message);
    await d.playlists.addItems(made.ids[0] ?? '', null, [
      { kind: 'presentation', presentationId: a?.id ?? '' },
      { kind: 'presentation', presentationId: b?.id ?? '' },
    ]);
  });
  await closeLibrary(win);
  await win
    .getByTestId('playlist-node')
    .filter({ hasText: /^Placeholder still/u })
    .click();
  await still(win, 'a playlist opening');
  await win.getByTestId('playlist-item').nth(1).click();
  await letTimePass(win, 600, 'Up and Down take a click once they have been there a moment');
  await win.locator('[data-move="up"]').click();
  await still(win, 'a row moving up');
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  await still(win, 'a tab chosen');
  // A section under LIVE opening (Audio, a group as More tools was until alpha.22; folded at the start), and folding
  // again (alpha.24: no copy of it is drawn).
  await win.getByTestId('tool-rail-audio').click();
  await still(win, 'a panel opening');
  await win.getByTestId('group-audio-toggle').click();
  await still(win, 'a panel folding');
  await letTimePass(win, 400, 'the last of it would have begun');
  await still(win, 'at the end');
}

/** The page anew, the computer set to reduce motion from its first moment. */
async function reducedFromTheStart(win: Page): Promise<void> {
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await win.reload();
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
  await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'off');
}

test('with the computer set to reduce motion, nothing in the window moves at all', async () => {
  // As a new install starts: the tests' own start is calm, where most of it would not move anyway.
  const { app } = await launchApp({ ...WITH_CHIP, DRASHTI_TEST_MOTION_AT_START: 'lively' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await seenToMove(win);
  await reducedFromTheStart(win);
  await nothingMoves(app, win);
  await app.close();
});

test('with interface motion Off, nothing in the window moves at all (Session 40)', async () => {
  const { app } = await launchApp({ ...WITH_CHIP, DRASHTI_TEST_MOTION_AT_START: 'lively' });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await seenToMove(win);
  await interfaceMotion(win, 'off');
  await win.reload();
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'off');
  await nothingMoves(app, win);
  await app.close();
});

test('with the computer set to reduce motion, Lively moves nothing either (Session 40)', async () => {
  const { app } = await launchApp(WITH_CHIP);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  // Chosen by the operator here, where the first of these starts with it.
  await interfaceMotion(win, 'lively');
  await seenToMove(win);
  await reducedFromTheStart(win);
  await nothingMoves(app, win);
  await app.close();
});

/** Whether Chromium draws without a graphics chip, once it has said (data-chip: unknown until then). */
async function chipless(win: Page): Promise<boolean> {
  await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
  const chip = await win.locator('html').getAttribute('data-chip');
  // In the run's log, so a reader sees which branch of each step ran (the release lead's review of uimotion, S1).
  console.log(`data-chip: ${chip ?? 'none'}`);
  return chip === 'no';
}

/*
 * alpha.29's operator motion layer (847a5be00) owns the operator window's motion: it never moves a control or a surface
 * itself, only a paint it adds beside one (operator-paint.ts), and only for the pointer (operator-bindings.ts cause and
 * allowed: what a key opens or closes paints nothing). Lively with a graphics chip plays the items' Bold channels, Calm
 * and Lively without a chip their Calm ones, reduced motion and Off none (operator-bindings.ts mode, operator-items.ts).
 */
type OperatorPlays = 'bold' | 'calm' | 'none';
interface OperatorMode {
  name: string;
  plays: OperatorPlays;
  /** Whether Console's own motion plays (alpha.30, motion/console-motion30.ts): with a chip, Lively and Calm alike. */
  console: boolean;
  /** The first of the modes in its window (each window starts with the placeholder library alone). */
  first: boolean;
}

/**
 * Runs `step` in each of the four: Lively with a chip, Calm and reduced motion in one window with a chip (WITH_CHIP),
 * then Lively in one without (as CI's Windows draws), each pinned by data-chip and by the layer's own reading of its
 * mode, the window 1280 × 720 and opened.
 */
async function eachOperatorMode(
  step: (app: ElectronApplication, win: Page, mode: OperatorMode) => Promise<void>,
): Promise<void> {
  for (const chip of [true, false]) {
    let first = true;
    const { app } = await launchApp(chip ? WITH_CHIP : { DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software' });
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    await expect(win.locator('html')).toHaveAttribute('data-chip', chip ? 'yes' : 'no');
    const modes = chip
      ? ([
          ['Lively with a chip', 'lively', false, 'bold', 'lively'],
          ['Calm', 'calm', false, 'calm', 'calm'],
          ['reduced motion', 'lively', true, 'none', 'off'],
        ] as const)
      : ([['Lively without a chip', 'lively', false, 'calm', 'calm']] as const);
    for (const [name, motion, reduced, plays, layerMode] of modes) {
      await win.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await interfaceMotion(win, motion);
      await expect
        .poll(() =>
          win.evaluate(() => {
            const read: unknown = Reflect.get(
              document.documentElement,
              Symbol.for('drashti.operator-motion.observation'),
            );
            return typeof read === 'function'
              ? (read as () => { mode: string }).call(null).mode
              : 'not installed';
          }),
        )
        .toBe(layerMode);
      const console = chip && !reduced;
      await expect(win.locator('html')).toHaveAttribute('data-console-motion30', console ? 'on' : 'off');
      await test.step(name, () => step(app, win, { name, plays, console, first }));
      first = false;
    }
    await app.close();
  }
}

/**
 * From now, each animation of every operator paint added in the window (operator-paint.ts), read as it starts (Motion's
 * animate starts them a frame later, or after their delay) for up to half a second: `<paint> on <what holds it>: <the
 * property> <from> → <to>, <ms> ms`, and `+<delay> ms` where it waits. What holds it is named by its test id, its move,
 * its role, its label or its words. A release while the press still runs starts from where the press has the face:
 * `now`. One after the press has stopped (at --dur-press, its hard stop) starts at its own first frame.
 */
async function watchPaints(win: Page): Promise<() => Promise<string[]>> {
  await win.evaluate(() => {
    const w = globalThis as unknown as { paintMoves?: string[]; paintWatch?: boolean };
    w.paintMoves = [];
    if (w.paintWatch) return;
    w.paintWatch = true;
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes) {
          if (!(node instanceof HTMLElement) || node.dataset['operatorMotionPaint'] === undefined) continue;
          const host = node.parentElement;
          const words = host?.textContent.trim().slice(0, 24) ?? '';
          const on =
            host?.getAttribute('data-testid') ??
            host?.getAttribute('data-move') ??
            host?.getAttribute('role') ??
            host?.getAttribute('aria-label') ??
            (words === '' ? (host?.tagName.toLowerCase() ?? 'nothing') : words);
          const made = performance.now();
          const look = () => {
            const animations = node.getAnimations();
            if (animations.length === 0) {
              if (performance.now() - made < 500) requestAnimationFrame(look);
              return;
            }
            for (const animation of animations) {
              const effect = animation.effect as KeyframeEffect;
              const frames = effect.getKeyframes();
              const timing = effect.getTiming();
              const props = [...new Set(frames.flatMap((k) => Object.keys(k)))].filter(
                (key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key),
              );
              for (const prop of props) {
                const from = String(frames[0]?.[prop] ?? '');
                const to = String(frames.at(-1)?.[prop] ?? '');
                const delay = timing.delay ?? 0;
                w.paintMoves?.push(
                  `${node.dataset['operatorMotionPaint'] ?? ''} on ${on}: ${prop} ${from.startsWith('matrix') ? 'now' : from} → ${to}, ${String(timing.duration)} ms${delay > 0 ? ` +${String(delay)} ms` : ''}`,
                );
              }
            }
          };
          look();
        }
    }).observe(document.documentElement, { childList: true, subtree: true });
  });
  return () => win.evaluate(() => (globalThis as unknown as { paintMoves?: string[] }).paintMoves ?? []);
}

/**
 * From now, everything that starts to move in the window, by a script or by CSS: `<what holds it>: <what of it> <ms>`,
 * each once. A colour, a shadow or a light on a button's own face moves nothing. The live dot's breath and the start's
 * own unseen warm-ups are not a press's, and the line drawn over an arriving dialog's edge (sutra-thread,
 * layout-dialogs.css) has its own test (src/main/dialog-parts.test.ts).
 */
async function watchMoves(win: Page): Promise<() => Promise<string[]>> {
  await win.evaluate(() => {
    const w = globalThis as unknown as { moves?: Set<string> };
    if (w.moves) {
      w.moves.clear();
      return;
    }
    const moves = (w.moves = new Set<string>());
    const keep = (target: Element | null | undefined, properties: string[], ms: unknown) => {
      if (
        !target ||
        target.closest(
          '[data-live-dot], [data-testid="live-dot"], [data-warm-up], [data-chip-warm-up], [data-warm-ui-drawing]',
        )
      )
        return;
      const what = properties.filter(
        (p) => !/colou?r|^background|^fill$|^stroke|shadow|^outline|^visibility$/iu.test(p),
      );
      if (what.length === 0) return;
      const host =
        target.closest('[data-testid], [data-move], [role="menu"], [role="dialog"], button') ?? target;
      const name =
        host.getAttribute('data-testid') ??
        host.getAttribute('data-move') ??
        host.getAttribute('role') ??
        host.getAttribute('aria-label') ??
        (host.textContent.trim().slice(0, 24) || host.localName);
      moves.add(`${name}: ${what.sort().join(' and ')} ${String(Math.round(Number(ms)))}`);
    };
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
    Element.prototype.animate = function (this: Element, frames, options) {
      const animation = own.call(this, frames, options);
      const drawn = (animation.effect as KeyframeEffect).getKeyframes();
      const properties = [...new Set(drawn.flatMap((k) => Object.keys(k)))].filter(
        (key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key),
      );
      keep(this, properties, animation.effect?.getComputedTiming().duration);
      return animation;
    };
    const css = (event: Event) => {
      const target = event.target as Element;
      for (const animation of target.getAnimations({ subtree: true })) {
        const effect = animation.effect as KeyframeEffect;
        if (animation instanceof CSSTransition && event instanceof TransitionEvent) {
          if (animation.transitionProperty === event.propertyName)
            keep(effect.target, [event.propertyName], effect.getTiming().duration);
        } else if (animation instanceof CSSAnimation && event instanceof AnimationEvent)
          if (animation.animationName === event.animationName && event.animationName !== 'sutra-thread')
            keep(effect.target, [`animation ${event.animationName}`], effect.getTiming().duration);
      }
    };
    document.addEventListener('transitionrun', css, true);
    document.addEventListener('animationstart', css, true);
  });
  return () => win.evaluate(() => [...((globalThis as unknown as { moves?: Set<string> }).moves ?? [])]);
}

/**
 * Console's answer to a press (alpha.30's approved buttons, alpha.31's times): the pressed button's own words and icon,
 * and nothing else in the window, each within 300 ms; nothing at all without a chip or with reduced motion.
 */
function onlyThePressedAnswers(moves: string[], pressed: string, mode: OperatorMode, what: string): void {
  expect(
    moves.filter((line) => !line.startsWith(`${pressed}: `)),
    `${mode.name}: ${what}: nothing else moves`,
  ).toEqual([]);
  expect(
    moves.length > 0,
    `${mode.name}: ${what}: it answers where Console's motion plays (${moves.join('; ')})`,
  ).toBe(mode.console);
  for (const line of moves) {
    expect(line, `${mode.name}: ${what}`).toMatch(/: (?:transform|scale|rotate|translate) \d+$/u);
    expect(Number(line.split(' ').at(-1)), `${mode.name}: ${line}`).toBeLessThanOrEqual(300);
  }
}

/** The pointer resting away from everything for longer than the layer's 800 ms after a show change (operator-runtime.ts). */
async function quiet(win: Page): Promise<void> {
  await win.mouse.move(2, 400);
  await letTimePass(win, 900, 'nothing has changed for longer than the layer waits after a show change');
}

/** Every animation running in the window now that is not a leaving copy's: its target and length. */
const running = (win: Page) =>
  win.evaluate(() =>
    document.getAnimations().flatMap((a) => {
      const effect = a.effect as KeyframeEffect | null;
      const target = effect?.target;
      if (!target || target.closest('[data-leaving-host]')) return [];
      const what = `${target.getAttribute('data-testid') ?? target.tagName}${effect.pseudoElement ?? ''}`;
      return [{ what, ms: Number(effect.getComputedTiming().duration ?? 0) }];
    }),
  );

/** Every animation that starts in the page within `ms` of now (what a change sets moving). */
const watchAnimations = (win: Page, ms: number) =>
  win.evaluate(
    (wait) =>
      new Promise<{ what: string; ms: number; delay: number }[]>((resolve) => {
        const seen = new Map<Animation, { what: string; ms: number; delay: number }>();
        const look = () => {
          for (const a of document.getAnimations()) {
            const effect = a.effect as KeyframeEffect | null;
            const target = effect?.target;
            if (!target || seen.has(a)) continue;
            const timing = effect.getComputedTiming();
            seen.set(a, {
              what: `${target.getAttribute('data-testid') ?? (target.hasAttribute('data-glide') ? 'underline' : target.tagName)}${effect.pseudoElement ?? ''}`,
              ms: Number(timing.duration ?? 0),
              delay: effect.getTiming().delay ?? 0,
            });
          }
          requestAnimationFrame(look);
        };
        look();
        setTimeout(() => {
          resolve([...seen.values()]);
        }, wait);
      }),
    ms,
  );

/**
 * Every animation that starts in the page within `ms` of the next click it takes (what that click sets moving). The
 * watch starts as the click reaches the window, not as the test asks for it: on CI's Mac VM a click can take over a
 * second to land (Session 55's gate: 1,151 ms, against an 800 ms watch started just before it). It looks at the page
 * as it changes as well as at each frame, so a slow frame there can't hide an animation that started.
 */
const watchClick = (win: Page, ms: number) =>
  win.evaluate(
    (wait) =>
      new Promise<{ what: string; ms: number; delay: number }[]>((resolve) => {
        const seen = new Map<Animation, { what: string; ms: number; delay: number }>();
        const look = () => {
          for (const a of document.getAnimations()) {
            const effect = a.effect as KeyframeEffect | null;
            const target = effect?.target;
            if (!target || seen.has(a)) continue;
            const timing = effect.getComputedTiming();
            seen.set(a, {
              what: `${target.getAttribute('data-testid') ?? (target.hasAttribute('data-console-ring30') ? 'ring' : target.tagName)}${effect.pseudoElement ?? ''}`,
              ms: Number(timing.duration ?? 0),
              delay: effect.getTiming().delay ?? 0,
            });
          }
        };
        window.addEventListener(
          'click',
          () => {
            look();
            const changes = new MutationObserver(look);
            changes.observe(document, { subtree: true, childList: true, attributes: true });
            let frame = 0;
            const each = () => {
              look();
              frame = requestAnimationFrame(each);
            };
            frame = requestAnimationFrame(each);
            setTimeout(() => {
              changes.disconnect();
              cancelAnimationFrame(frame);
              resolve([...seen.values()]);
            }, wait);
          },
          { capture: true, once: true },
        );
      }),
    ms,
  );

/*
 * Lively's moves as alpha.24 to alpha.28 drew them (a playlist's cards arriving one after another, the chosen
 * playlist's highlight and the Library tab's underline gliding, a section's insides unrolling as it opened, a button's
 * press as a transform of its own) are no longer the operator window's: a lead-approved supersede, 16 Dec, by 847a5be00
 * "Add approved operator paint motion with strict safety gates" (and d10581c36, which took LIVE's column of sections,
 * and with it the legacy fixture mountLegacyLiveTools, out of Pro Mode). The operator motion owns the window:
 * ui/motion.ts useLivelyArrival, glideFrom and glideHighlight move nothing while it does, ui/fold.ts newMotionNow() is
 * null, and operator-motion.css takes the transform transition off every button. What replaced them is proven natively
 * in ui29-operator-motion-items.spec.ts: M1-04 (the marker gliding between the Library's tabs), M1-05 (a tool's body
 * opening from its chip), M1-01 (a button's press, as paint); M1-03's cascade is the Library's rows and the list's
 * playlists, and a playlist's cards and its chosen row's highlight no longer move at all. Audio's insides, holding the
 * music's show controls, there at once (S2), is the rule of "a show control near a fold" below (Lower Thirds' and
 * Timers' insides, opened from their chips). What is left of this test's rule, kept as it was: a show control never
 * answers, and an appearance change draws at once, with a graphics chip (chosen here, as the chipforce tests below
 * choose it, so this is the case it checks on every runner).
 */
test('Lively: a show control never answers a press, and appearance changes draw instantly (alpha.24 safety decision)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(WITH_CHIP);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await interfaceMotion(win, 'lively');

  // A show control never answers a press: Next, LIVE's (its slot in Pro Mode's Console, d10581c36).
  const transitions = (sel: string) =>
    win
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).transitionProperty);
  await expect(win.locator(`${LIVE_SLOT} [data-testid="show-next"]`)).toHaveAttribute(
    'data-show-control',
    '',
  );
  expect(await transitions(`${LIVE_SLOT} [data-testid="show-next"]`)).toBe('none');

  // Appearance changes are instant even with a graphics chip: no document-wide capture can suppress a show press.
  const started = watchAnimations(win, 800);
  await chooseMenuItem(app, `appearance-${DEFAULT_LIGHT.id}`);
  await chooseMenuItem(app, `appearance-${DEFAULT_DARK.id}`);
  expect((await started).filter((a) => a.what.includes('::view-transition'))).toEqual([]);
  await app.close();
});

/*
 * alpha.29 (lead-approved, 16 Dec): the band's sweep is the operator motion's D-02 (847a5be00; operator-bindings.ts
 * sweep), started by the pointer as the look changes: here, as a colour is chosen in the Appearance window (the other
 * Layouts, whose choice started it here too, left with alpha.30: Console is the one there is).
 * alpha.28's band-sweep-a/-b, the CSS sweep as the appearance changed, is retired by 847a5be00 (operator-motion.css
 * stops `[data-band] > *`'s animations): that an appearance change runs neither is pinned here, not just untested.
 * - Lively with a graphics chip: each band block's face is painted in turn, its opacity and its slide, each block's
 *   start after the one before (--stagger-sweep), within the layer's three-at-a-time budget (operator-runtime.ts); once,
 *   then nothing stays; the next change plays it again.
 * - Calm, and Lively without a graphics chip (Calm's channel, operator-bindings.ts mode()): no sweep, no slide.
 * - Reduced motion: nothing at all (the layer is off).
 * - From the menu, in every mode: no sweep (alpha.29's menu ids; a menu choice is no pointer gesture).
 * The approved colours have no band, so the band is an appearance of one's own (Make your own…, as
 * ui29-operator-motion-items.spec's D-02), chosen away from and back to; the other is Drashti's own dark, with none.
 */
test('Lively: the band sweeps in once as its colour is chosen, a block at a time; an appearance change runs no band-sweep-a/-b (847a5be00); never in Calm, nor with reduced motion (Session 42), nor without a graphics chip (alpha.24)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await interfaceMotion(win, 'lively');
  // Without a graphics chip (CI's Windows), Lively is held whole (alpha.24's review of uimotion, MUST-1): no sweep.
  const noChip = await chipless(win);
  // Not as the window opened: nothing has asked the band to sweep.
  expect(await win.evaluate(() => document.documentElement.dataset['bandSweep'] ?? null)).toBeNull();
  const band = win.locator('[data-band][data-testid="band"]').first();
  const made = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.appearance.make({
      name: 'Placeholder band sweep',
      base: 'dark',
      accent: '#0b5c7a',
    }),
  );
  if (!made.ok) throw new Error(made.message);
  const own = made.id;
  await expect(win.locator('html')).toHaveAttribute('data-appearance', own);
  await expect.poll(() => band.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(0);
  await letTimePass(win, 900, 'the show has not changed for a moment, as Lively waits for');
  /** From now: each alpha.28 sweep of a band block (its animation and delay), and each D-02 paint on a block. */
  const listen = () =>
    win.evaluate(() => {
      const w = globalThis as unknown as {
        sweeps?: string[];
        bandPaints?: { block: number; props: string[]; start: number }[];
      };
      if (!w.sweeps) {
        document.addEventListener('animationstart', (e) => {
          const block = e.target as Element;
          if (block.parentElement?.hasAttribute('data-band'))
            w.sweeps?.push(`${e.animationName} ${getComputedStyle(block).animationDelay}`);
        });
        new MutationObserver((changes) => {
          for (const change of changes)
            for (const node of change.addedNodes) {
              const host = change.target;
              if (
                !(node instanceof HTMLElement) ||
                node.dataset['operatorMotionPaint'] === undefined ||
                !(host instanceof HTMLElement) ||
                !host.parentElement?.hasAttribute('data-band')
              )
                continue;
              // Its animations as they start (Motion's animate starts them on a later frame, or after a delay of
              // its own): read on each frame until they are there, for up to half a second.
              const entry = {
                block: [...host.parentElement.children].indexOf(host),
                props: [] as string[],
                start: Number.NaN,
              };
              w.bandPaints?.push(entry);
              const made = performance.now();
              const look = () => {
                const timings = node.getAnimations().map((a) => {
                  const effect = a.effect as KeyframeEffect;
                  return {
                    props: effect
                      .getKeyframes()
                      .flatMap((k) => Object.keys(k))
                      .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
                    delay: effect.getTiming().delay ?? 0,
                  };
                });
                if (timings.length === 0) {
                  if (performance.now() - made < 500) requestAnimationFrame(look);
                  return;
                }
                entry.props = [...new Set(timings.flatMap((t) => t.props))].sort();
                // When its face starts to move: when its animations are there, and their own delay (the stagger).
                entry.start = performance.now() + Math.min(...timings.map((t) => t.delay));
              };
              look();
            }
        }).observe(document.documentElement, { childList: true, subtree: true });
      }
      w.sweeps = [];
      w.bandPaints = [];
    });
  const sweeps = () => win.evaluate(() => (globalThis as unknown as { sweeps?: string[] }).sweeps ?? []);
  const bandPaints = () =>
    win.evaluate(
      () =>
        (globalThis as unknown as { bandPaints?: { block: number; props: string[]; start: number }[] })
          .bandPaints ?? [],
    );
  const bandMoving = () =>
    win.evaluate(
      () =>
        document.querySelectorAll('[data-band] > * > [data-operator-motion-paint]').length +
        document
          .getAnimations()
          .filter((a) =>
            ((a.effect as KeyframeEffect | null)?.target?.parentElement ?? null)?.hasAttribute('data-band'),
          ).length,
    );
  /** An appearance change, by its menu id, that brings the band back: alpha.28 swept it here. */
  const appearanceChange = async () => {
    await chooseMenuItem(app, `appearance-${DEFAULT_DARK.id}`);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', DEFAULT_DARK.id);
    await listen();
    await chooseMenuItem(app, `appearance-${own}`);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', own);
    await expect.poll(() => band.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(0);
    await letTimePass(win, 600, 'long enough for a sweep to have started');
  };

  // An appearance change runs no band-sweep-a/-b: alpha.28's CSS sweep is retired (847a5be00, operator-motion.css),
  // pinned here. A menu choice is no pointer gesture, so D-02 starts nothing for it either (operator-bindings.ts
  // cause; operator-band-sweep.ts: a change the keyboard made is passed).
  await appearanceChange();
  expect(await sweeps(), 'no band-sweep-a/-b as the appearance changes (847a5be00)').toEqual([]);
  expect(await bandPaints(), 'no band sweep for a menu choice').toEqual([]);

  // The colour's choice, in the Appearance window, by the pointer: away from the band's own and back to it.
  // In front and shown: by design the owner starts nothing in a hidden window (ui29-operator-motion-items).
  await win.bringToFront();
  const dialog = win.getByTestId('appearance-dialog');
  const openDialog = async () => {
    await chooseMenuItem(app, 'appearance-window');
    await expect(dialog).toBeVisible();
  };
  const closeDialog = async () => {
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  };
  await openDialog();
  const toColour = async (id: string) => {
    const choice = dialog.locator(`[data-testid="appearance-choice"][data-choice="${id}"]`);
    await choice.scrollIntoViewIfNeeded();
    await choice.click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
  };
  /** Away from the band's colour and back to it, by the pointer: what is painted on the band from then. */
  const colourSweep = async () => {
    await toColour(DEFAULT_DARK.id);
    await letTimePass(win, 900, 'the show has not changed for a moment, as Lively waits for');
    await listen();
    await toColour(own);
    await expect.poll(() => band.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(0);
    await letTimePass(win, 600, 'long enough for a sweep to have started');
    expect(await sweeps(), 'no band-sweep-a/-b (847a5be00)').toEqual([]);
    return bandPaints();
  };
  const slides = (painted: { props: string[] }[]) => painted.filter((p) => p.props.includes('transform'));
  if (noChip) {
    // Calm's channel without a chip (operator-bindings.ts mode()): no slide, no sweep.
    expect(slides(await colourSweep()), 'no sweep without a graphics chip').toEqual([]);
  } else {
    // A block at a time: each block's face, its opacity and its slide, after the block before and starting later.
    const painted = await colourSweep();
    expect(painted.length, 'the band swept as its colour was chosen').toBeGreaterThan(0);
    expect(painted.length, 'within the layer’s three-at-a-time budget').toBeLessThanOrEqual(3);
    for (const p of painted)
      expect(p.props, `block ${String(p.block)}’s face`).toEqual(['opacity', 'transform']);
    for (const [i, p] of painted.entries())
      if (i > 0) {
        expect(p.block, 'the next block along').toBeGreaterThan(painted[i - 1]?.block ?? -1);
        expect(p.start, `block ${String(p.block)} starts after the one before`).toBeGreaterThan(
          painted[i - 1]?.start ?? 0,
        );
      }
    // Once: then it is still, and nothing keeps moving.
    await expect.poll(bandMoving).toBe(0);
    // The next change plays it again.
    expect((await colourSweep()).length, 'again on the next choice').toBeGreaterThan(0);
    await expect.poll(bandMoving).toBe(0);
  }
  await closeDialog();

  // Calm: no sweep, from the menu or by the pointer's choice (a crossfade at most: no slide, no block after block).
  await interfaceMotion(win, 'calm');
  await appearanceChange();
  expect(await sweeps()).toEqual([]);
  expect(await bandPaints()).toEqual([]);
  await openDialog();
  expect(slides(await colourSweep()), 'no sweep in Calm').toEqual([]);
  await closeDialog();
  // Lively, with the computer set to reduce motion: none either, nothing painted at all.
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await interfaceMotion(win, 'lively');
  await appearanceChange();
  expect(await sweeps()).toEqual([]);
  expect(await bandPaints()).toEqual([]);
  await openDialog();
  expect(await colourSweep(), 'no sweep with reduced motion').toEqual([]);
  await closeDialog();
  await app.close();
});

test('Lively never moves a show control or the live picture, starts nothing as the slide changes, and the window opens settled (Session 40)', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp(WITH_CHIP);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await interfaceMotion(win, 'lively');
  await stillColour(app, win);
  const presentation = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
  );
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button').first().click();
  await dispatch(win, { type: 'goLive', presentationId: presentation, slideIndex: 0 });
  await expect(win.getByTestId('slide-thumb').first()).toHaveAttribute('aria-current', 'true');
  await lowerThirdsAloneOpens(win);
  const SHOW = `${BAR_SHOW}, [data-testid="show-next"], [data-testid="show-back"], [data-testid="slide-thumb"], [data-testid="live-preview"]`;
  expect(await moving(win, SHOW)).toEqual([]);
  // Next, pressed: the slide changes at once and nothing in the window starts moving with it.
  const started = watchClick(win, 700);
  const beforeNext = await Promise.race([
    started.then(() => 'ended'),
    letTimePass(win, 900, 'Next can take longer to reach the page than the animation watch').then(
      () => 'waiting',
    ),
  ]);
  expect(beforeNext, 'the animation watch is still waiting for Next').toBe('waiting');
  await win.getByTestId('show-next').click();
  await expect(win.getByTestId('slide-thumb').nth(1)).toHaveAttribute('aria-current', 'true');
  // But for the ring alpha.30 draws round Next once its slide is up, on a paint of its own (a30-button-motion.spec.ts).
  expect(await started).toEqual([{ what: 'ring', ms: 420, delay: 0 }]);
  expect(await moving(win, SHOW)).toEqual([]);
  await app.close();

  // Started again in Lively: whatever is there as the window opens is simply there.
  const again = await relaunchApp(userData, WITH_CHIP);
  const next = await operatorPage(again.app);
  await expect(next.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
  await operatorReady(next);
  await expect(next.locator('html')).toHaveAttribute('data-chip', 'yes');
  await expect(next.locator('html')).toHaveAttribute('data-opened', '');
  expect(await running(next)).toEqual([]);
  await again.app.close();
});

/*
 * alpha.31: the tests above choose a colour whose light stands still, as a passing light is movement too. So here, in the
 * colour with the most of it (Palace Sunrise, five pools of light and a glint along its metal, which slow to rest as
 * something goes live and go on after Clear all), only the boxes of the keys that change the show are read, in every
 * frame, as each is pressed by the pointer and by its key.
 */
test('in a colour with moving light, Next, Back, Oops, Black-out and Clear all stay where they are as each is pressed', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(WITH_CHIP);
  const win = await operatorPage(app);
  await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await interfaceMotion(win, 'lively');
  await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s75'));
  await expect(win.locator('html')).toHaveAttribute('data-look-motion', /light/u);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-show-keys-')), 'Placeholder Show Keys.txt');
  writeFileSync(file, ['One', 'Two', 'Three', 'Four'].map((n) => `[Verse]\nPlaceholder ${n}\n`).join('\n'));
  const [presentation = ''] = await importAndGetIds(win, [file]);
  await dispatch(win, { type: 'goLive', presentationId: presentation, slideIndex: 0 });
  await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'true');
  const KEYS = {
    Next: '[data-testid="show-next"]',
    Back: '[data-testid="show-back"]',
    Oops: '[data-testid="show-oops"]',
    'Black-out': '[data-testid="blackout-button"]',
    'Clear all': '[data-bar-room="clear-all"] button',
  };
  const changed = async (act: () => Promise<void>) => {
    const revision = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).rev);
    const before = await revision();
    await act();
    await expect.poll(revision, 'the show changed').toBeGreaterThan(before);
  };
  const press = (name: keyof typeof KEYS) =>
    neverMoves(win, Object.values(KEYS), `${name} pressed`, () =>
      changed(() => win.locator(KEYS[name]).click()),
    );
  // Nor does a script play anything on them (motion/answers-bindings31.ts hears every press in the window).
  await win.evaluate(() => {
    const w = globalThis as typeof globalThis & { playedOnShow31?: string[] };
    const played: string[] = (w.playedOnShow31 = []);
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')?.value as Element['animate'];
    Element.prototype.animate = function (this: Element, ...how) {
      if (this.closest('[data-show-control]')) played.push(this.outerHTML.slice(0, 160));
      return own.apply(this, how);
    };
  });
  await press('Next');
  await press('Next');
  await press('Back');
  await press('Oops');
  await press('Black-out');
  await press('Black-out');
  await neverMoves(win, Object.values(KEYS), 'Next and Back by their keys', async () => {
    await changed(() => win.keyboard.press('ArrowRight'));
    await changed(() => win.keyboard.press('ArrowLeft'));
  });
  await press('Clear all');
  expect(
    await win.evaluate(
      () => (globalThis as typeof globalThis & { playedOnShow31?: string[] }).playedOnShow31,
    ),
    'nothing is played on a show control',
  ).toEqual([]);
  // And a key is Next's at once: all that hears it in the window is done in under 2 ms, 50 times over.
  const heldMs = await win.getByTestId('show-next').evaluate((next) => {
    const took = Array.from({ length: 50 }, () => {
      const from = performance.now();
      next.dispatchEvent(new KeyboardEvent('keydown', { key: 'F13', bubbles: true, cancelable: true }));
      return performance.now() - from;
    });
    return took.sort((a, b) => a - b)[25] ?? Infinity;
  });
  expect(heldMs, 'how long the window’s listeners hold a key').toBeLessThan(2);
  await app.close();
});

/*
 * The window opens settled under a resting pointer too (:684 above; a28-prefinal, 12 Dec 2026: started again in Lively
 * under a pointer resting on a tool's button, the button lifted just after the window opened). Where the pointer rests
 * as a window opens is the computer's, so this one rests it itself: on a button that is not a show control, the window
 * as it was while it opened (no data-opened), then opening as ui/motion.ts settle() opens it. Nothing on the button
 * starts, in Lively or in Calm: what it looks like pointed at is there all along, and only its moving waits.
 *
 * The computer's own pointer is still wherever it is, often inside this window, and moving it sends the window native
 * pointer events this test never sent: they take the hover off the button, and its colours fade back as a pointer
 * leaving should (E160; sc-opmo, SC-OPMO-EDGE-AND-SWEEP-REPORT.md). The test sends nothing from its hover to its last
 * look, so a pointer event anywhere but where it rests the pointer is the computer's: that round is void, recorded, and
 * run again (lead-approved, 16 Dec 2026). Each mode still needs its one valid round, which is judged exactly as before.
 */
test('a button pointed at while the window opens starts nothing as it opens, in Lively and in Calm (motion :684)', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp(WITH_CHIP);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  const network = win.getByTestId('open-network');
  const look = () =>
    network.evaluate((el) => {
      const style = getComputedStyle(el);
      // All a key can answer the mouse with: the top bar's keys answer by their ground and ink (buttons31.css).
      return [
        style.translate,
        style.boxShadow,
        style.backgroundColor,
        style.backgroundImage,
        style.borderColor,
        style.color,
      ].join(' | ');
    });
  const moving = () => network.evaluate((el) => el.getAnimations({ subtree: true }).length);
  // Where the test rests the pointer (its own last move, until armed), and each pointer event elsewhere once armed.
  await win.evaluate(() => {
    const rest = { x: Number.NaN, y: Number.NaN, armed: false, foreign: [] as string[] };
    Reflect.set(globalThis, '__motion684Pointer', rest);
    const note = (event: Event) => {
      const { clientX: x, clientY: y, type } = event as PointerEvent;
      if (!rest.armed) Object.assign(rest, { x, y });
      else if (Math.abs(x - rest.x) > 1 || Math.abs(y - rest.y) > 1)
        rest.foreign.push(`${type} at ${String(Math.round(x))},${String(Math.round(y))}`);
    };
    for (const type of ['pointermove', 'pointerover', 'pointerout', 'pointerdown', 'pointerup'])
      document.addEventListener(type, note, true);
  });
  /** Arms or disarms the watch, and says what landed elsewhere since it was last set. */
  const pointer = (armed: boolean) =>
    win.evaluate((on) => {
      const rest = Reflect.get(globalThis, '__motion684Pointer') as { armed: boolean; foreign: string[] };
      const foreign = rest.foreign;
      Object.assign(rest, { armed: on, foreign: [] });
      return foreign;
    }, armed);
  const ROUNDS = 5;
  for (const motion of ['lively', 'calm'] as const)
    for (let round = 1; ; round++) {
      await interfaceMotion(win, motion);
      await pointer(false);
      await win.mouse.move(2, 2);
      const away = await look();
      await network.hover();
      await pointer(true);
      // Pointed at and settled: Lively's lift or Calm's edge drawn, nothing on it still moving.
      await expect.poll(look, motion).not.toBe(away);
      await expect.poll(moving, motion).toBe(0);
      const pointedAt = await look();
      // As the window was while it opened, whatever losing data-opened changed done changing.
      await win.evaluate(() => document.documentElement.removeAttribute('data-opened'));
      await expect.poll(moving, motion).toBe(0);
      // The window opens: what starts on the button in the next 400 ms (a transition is said as it is made).
      const started = await network.evaluate(
        (el) =>
          new Promise<string[]>((resolve) => {
            const seen: string[] = [];
            const note = (event: Event) => {
              if (!(event.target instanceof Node) || !el.contains(event.target)) return;
              seen.push(
                event instanceof TransitionEvent
                  ? `transition ${event.propertyName}`
                  : `animation ${(event as AnimationEvent).animationName}`,
              );
            };
            document.addEventListener('transitionrun', note, true);
            document.addEventListener('animationstart', note, true);
            document.documentElement.setAttribute('data-opened', '');
            setTimeout(() => {
              document.removeEventListener('transitionrun', note, true);
              document.removeEventListener('animationstart', note, true);
              resolve(seen);
            }, 400);
          }),
      );
      const atEnd = await look();
      const foreign = await pointer(false);
      await win.mouse.move(2, 2);
      if (foreign.length > 0 && round < ROUNDS) {
        const description = `${motion}, round ${String(round)}: ${foreign.join(', ')}; started ${JSON.stringify(started)}`;
        test.info().annotations.push({ type: 'void round: the computer moved the pointer', description });
        console.log(`motion :684 void round: ${description}`);
        continue;
      }
      expect(
        foreign,
        `${motion}: the computer moved the pointer in ${String(ROUNDS)} rounds running`,
      ).toEqual([]);
      expect(started, motion).toEqual([]);
      expect(atEnd, motion).toBe(pointedAt);
      break;
    }
  await app.close();
});

/*
 * alpha.24 (uimotion; the owner's QA24-UI-3 "a more interactive and more animated, more transitions"): a section under
 * LIVE folded and unfolded as its heading was pressed. Calm faded its insides in and a copy of them out, every box in
 * its place in the frame the press landed; Lively unrolled them as what was under it glided; none of it without a
 * graphics chip, with Off or with reduced motion, or while the show changed; no copy and no glide where a show control
 * was near.
 *
 * alpha.29 (a lead-approved supersede, 16 Dec): Pro Mode has no column of sections under LIVE any more (d10581c36
 * "Mount native arrangement composition in operator App": in the Console the tools are the top bar's chips, and the
 * open tool is alone in its own slot under LIVE, so alpha.28's LIVE column is mounted only by Simple Mode; the legacy
 * fixture that mounted it here, mountLegacyLiveTools, is retired). And a fold moves nothing (847a5be00 "Add approved
 * operator paint motion with strict safety gates": the operator motion owns the window, so ui/fold.ts newMotionNow() is
 * null and pressFold returns before leave(), with no glide, no arrival and no copy; operator-motion.css sets animation
 * none on [data-fold] and [data-lively]; only a menu's, a dialog's and a notice's exit is the owner's paint-only ghost,
 * motion.ts leave() → leaveOperatorPaint). A tool's fold is now pressed as the operator presses it: its chip in the top
 * bar opens it (Panel.tsx presses its heading's fold as the body comes), its heading's button in its slot folds it. The
 * tests here whose rule is left are moved onto that; those that only measured the fold's own motion are retired where
 * they were.
 */

/** Pro Mode's Console (alpha.29's first arrangement, 68105b6ba), its columns sized for the window's `width`. */
async function consoleAt(win: Page, width: number): Promise<void> {
  const grid = win.getByTestId('arrangement-grid');
  await expect(grid).toHaveAttribute('data-arrangement', 'console');
  await expect(grid).toHaveAttribute('data-tool-placement', 'rail');
  // The grid sizes its columns as it hears the window's resize (ArrangementGrid.tsx): measured once it has.
  await expect(grid).toHaveAttribute('data-window-width', String(width));
}

interface FoldMoves {
  /** Each glide's length (ms). */
  glides: number[];
  /** Each copy's kind. */
  copies: string[];
  /** Each insides' arrival: its animation's name and length (ms). */
  arrivals: string[];
  /**
   * Each animation made by a script on a show control, in one or on anything holding one, anywhere in the window: none
   * may be (alpha.29: the operator's paint plays on its own nodes, never on a show control or around one).
   */
  held: string[];
}

/**
 * What a press sets moving in the tool's slot (where the sections under LIVE were: LiveColumn's live-rest), and on any
 * show control, from the click's arrival, for `ms`.
 */
const watchFold = (win: Page, ms: number) =>
  win.evaluate(
    ({ wait, scope }) =>
      new Promise<FoldMoves>((resolve) => {
        const glides: number[] = [];
        const copies: string[] = [];
        const arrivals: string[] = [];
        const held: string[] = [];
        const seen = new Set<Animation>();
        const look = () => {
          for (const a of document.getAnimations()) {
            if (seen.has(a) || a instanceof CSSTransition) continue;
            seen.add(a);
            const effect = a.effect as KeyframeEffect | null;
            const target = effect?.target;
            if (!effect || !target) continue;
            const ms = Number(effect.getComputedTiming().duration ?? 0);
            if (
              !(a instanceof CSSAnimation) &&
              (target.closest('[data-show-control]') !== null ||
                target.querySelector('[data-show-control]') !== null)
            )
              held.push(`${target.getAttribute('data-testid') ?? target.tagName} ${String(ms)}`);
            if (!target.closest(scope)) continue;
            if (a instanceof CSSAnimation) {
              if (target.matches('[id$="-body"]')) arrivals.push(`${a.animationName} ${String(ms)}`);
            } else if (
              effect.getKeyframes().some((k) => String(k['transform'] ?? '').startsWith('translateY'))
            )
              glides.push(ms);
          }
        };
        const hosts = new MutationObserver((records) => {
          for (const r of records)
            for (const n of r.addedNodes)
              if (n instanceof HTMLElement && n.dataset['leavingHost']) copies.push(n.dataset['leavingHost']);
        });
        window.addEventListener(
          'click',
          () => {
            hosts.observe(document.body, { childList: true });
            const changes = new MutationObserver(look);
            changes.observe(document, { subtree: true, childList: true, attributes: true });
            let frame = 0;
            const each = () => {
              look();
              frame = requestAnimationFrame(each);
            };
            frame = requestAnimationFrame(each);
            setTimeout(() => {
              hosts.disconnect();
              changes.disconnect();
              cancelAnimationFrame(frame);
              resolve({ glides, copies, arrivals, held });
            }, wait);
          },
          { capture: true, once: true },
        );
      }),
    { wait: ms, scope: TOOL_SLOT },
  );

/*
 * Video inputs, in Pro Mode: its insides are words and a button (Add a Video Input…), the same however long it has been
 * open (Messages' list comes a moment after it opens, and would move what is under it then).
 */
const SECTION: ExpectedLiveTool = 'video-inputs';

/** The top of what is under the open tool in LIVE's column (the Sound desk's slot), now. */
const belowTop = (win: Page) =>
  win.locator(DESK_SLOT).evaluate((el) => Math.round(el.getBoundingClientRect().top));

/** A tool's insides as they are now: their data-fold, data-lively, animation's name and length. */
const arrival = (win: Page, id: ExpectedLiveTool = SECTION) =>
  win
    .locator(TOOL_SLOT)
    .getByTestId(`group-${id}-toggle`)
    .locator('xpath=ancestor::section[1]')
    .evaluate((section) => {
      const body = section.querySelector<HTMLElement>('[id$="-body"]');
      if (!body) return 'no body';
      const st = getComputedStyle(body);
      return `${body.dataset['fold'] ?? 'none'} ${body.dataset['lively'] ?? 'none'} ${st.animationName} ${st.animationDuration}`;
    });

/**
 * Press a tool's fold (Video inputs' unless named), and what it set moving; then everything settled. Folded, its button
 * in the rail at the far right (the top bar's chip until alpha.30), then its body checked as selectLiveTool checks it; open, its heading's button in its slot, then its
 * chip no longer open.
 */
async function pressFold(
  win: Page,
  id: ExpectedLiveTool = SECTION,
): Promise<FoldMoves & { topAtOnce: number }> {
  const chip = win.locator(`[data-arrangement-slot="rail"] [data-testid="tool-rail-${id}"]`);
  await expect(chip).toBeVisible();
  const opening = (await chip.getAttribute('aria-expanded')) !== 'true';
  const watch = watchFold(win, 800);
  await (opening ? chip : win.locator(TOOL_SLOT).getByTestId(`group-${id}-toggle`)).click();
  const topAtOnce = await belowTop(win);
  const moved = await watch;
  await settled(win);
  if (opening) await selectLiveTool(win, id);
  else await expect(chip).toHaveAttribute('aria-expanded', 'false');
  return { ...moved, topAtOnce };
}

/*
 * Retired (a lead-approved supersede, 16 Dec: 847a5be00, with d10581c36), was "a section under LIVE: Calm fades its
 * insides in and a copy of them out, every box in place at once; Lively unrolls it as what is under it glides; Off
 * moves nothing; a change of motion never plays an arrival again (alpha.24)": Calm's fade and copy, Lively's unrolling
 * and glides, the chevron's turn and the arrival forgotten were the fold's own motion, which no longer exists. What is
 * left: Off and reduced motion with a tool opened and folded, nothing in the window moving, are this file's "with
 * interface motion Off, nothing in the window moves at all (Session 40)" and the two reduced-motion tests beside it; a
 * tool's body arriving, its paint's channels, end and still native boxes, is ui29-operator-motion-items.spec.ts M1-05
 * ("Panel backplate as a tool's body opens from the rail"); a change of motion never replaying is
 * ui29-operator-motion.spec.ts "a live Off change cancels actual owned paint immediately and cannot replay on keyboard
 * input"; every box in place at once, nothing gliding and no copy, in Calm and Lively, is "without a graphics chip a
 * fold moves nothing" below.
 */

/*
 * Retired (a lead-approved supersede, 16 Dec: 847a5be00, with d10581c36), was "a change of motion just after a section
 * opens never plays its arrival again: Calm, Off and back; Lively, Calm and back (alpha.24, lead 2's item 8; the review
 * of uimotion, NOTE-4)": a section's insides have no arrival to play once or again (operator-motion.css: [data-fold]
 * and [data-lively] animation none; ui/fold.ts newMotionNow() null). What is left, a change of motion stopping what
 * moves and never playing it again, is ui29-operator-motion.spec.ts "a live Off change cancels actual owned paint
 * immediately and cannot replay on keyboard input".
 */

test('a show control near a fold: insides holding one are there at once, nothing glides past one, and no copy covers one (alpha.24, the release lead’s review: MUST-2, S2, S4)', async () => {
  test.setTimeout(120_000);
  // With a graphics chip, so Lively's paint is the one that could play (chosen as the chipforce tests choose it).
  const { app } = await launchApp(WITH_CHIP);
  const win = await operatorPage(app);
  try {
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    await consoleAt(win, 1280);
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    // A placeholder lower third (its Show is a show control) and a placeholder timer (its Start, Pause, Reset and Show
    // for the audience are, since the review's S4).
    await win.evaluate(async (look) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.lowerThirds.save(null, {
        lines: ['Placeholder name', 'Placeholder title', ''],
        look,
        where: 'hall',
        animation: 'fade-quick',
      });
      if (!made.ok) throw new Error(made.message);
      const timer = await d.timers.create({
        name: 'Placeholder countdown',
        kind: 'countdown',
        durationMs: 300_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!timer.ok) throw new Error(timer.message);
    }, DEFAULT_LOWER_THIRD_LOOK);
    const slot = win.locator(TOOL_SLOT);
    await letTimePass(win, 900, 'the show has not changed for a moment, as the operator’s paint waits for');
    for (const motion of ['calm', 'lively'] as const) {
      await interfaceMotion(win, motion);
      await letTimePass(win, 900, 'the show has not changed for a moment, as the operator’s paint waits for');
      // Lower Thirds opened: its insides, Show and all, are there at once (S2); and nothing under it glides.
      let pressed = await pressFold(win, 'lower-thirds');
      await expect(slot.getByTestId('lower-third-show').first()).toBeVisible();
      await expect(slot.getByTestId('lower-third-show').first()).toHaveAttribute('data-show-control', '');
      expect(pressed.arrivals, motion).toEqual([]);
      expect(pressed.glides, motion).toEqual([]);
      expect(pressed.held, motion).toEqual([]);
      // Timers (in Lower Thirds' place: one tool is open at a time), its timer's buttons show controls, opened and
      // folded: nothing glides, and no copy is drawn (MUST-2).
      pressed = await pressFold(win, 'timers');
      await expect(slot.getByTestId('timer-show')).toHaveAttribute('data-show-control', '');
      expect(pressed.arrivals, motion).toEqual([]);
      expect(pressed.glides, motion).toEqual([]);
      expect(pressed.held, motion).toEqual([]);
      pressed = await pressFold(win, 'timers');
      expect(pressed.copies, motion).toEqual([]);
      expect(pressed.glides, motion).toEqual([]);
      expect(pressed.held, motion).toEqual([]);
      // Video inputs opened and folded: the show controls higher in LIVE's column (LIVE's own, where Lower Thirds' Show
      // was in alpha.28's column) and under it (the Sound desk's) stay where they are; no copy is drawn (a fold draws
      // none since 847a5be00: ui/fold.ts pressFold returns before leave()), and no show control lies where its insides
      // were (the review's MUST-2).
      await pressFold(win);
      // The whole row, heading and insides, in view before measuring or clicking again. Otherwise the unclipped body
      // rectangle can reach past the slot even though what is drawn is clipped to it (Windows red 46036239333).
      const whole = slot.getByTestId(`group-${SECTION}-toggle`).locator('xpath=ancestor::section[1]');
      await whole.scrollIntoViewIfNeeded();
      await expect(whole, `${motion}: the heading and insides wholly in the tool's slot`).toBeInViewport({
        ratio: 1,
      });
      const near = () =>
        win.locator(`${LIVE_SLOT} [data-show-control], ${DESK_SLOT} [data-show-control]`).evaluateAll((all) =>
          all.map((c) => {
            const r = c.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          }),
        );
      const nearAt = await near();
      expect(nearAt.length, `${motion}: show controls in LIVE's column`).toBeGreaterThan(0);
      const insides = await whole.evaluate((section) => {
        const r = section.querySelector('[id$="-body"]')?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right } : null;
      });
      pressed = await pressFold(win);
      expect(pressed.copies, motion).toEqual([]);
      expect(pressed.glides, motion).toEqual([]);
      expect(pressed.held, motion).toEqual([]);
      expect(await near(), `${motion}: LIVE's and the desk's show controls stay where they are`).toEqual(
        nearAt,
      );
      const under = await win.evaluate((box) => {
        if (!box) return ['no insides'];
        return [...document.querySelectorAll('[data-show-control]')].flatMap((c) => {
          const r = c.getBoundingClientRect();
          const over =
            r.width > 0 &&
            r.top < box.bottom &&
            r.bottom > box.top &&
            r.left < box.right &&
            r.right > box.left;
          return over ? [c.getAttribute('data-testid') ?? c.tagName] : [];
        });
      }, insides);
      expect(under, `${motion}: no show control where its insides were`).toEqual([]);
      // Nothing is left open for the next round (alpha.28 folded Lower Thirds again here; Timers' opening closed it).
      await expect(win.locator('[data-tool-body]')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});

/*
 * Retired (a lead-approved supersede, 16 Dec: d10581c36, with 847a5be00), was "a Lively fold at the column's end: the
 * column scrolls back at once and nothing glides over the heading above (alpha.24, lead 2's hands-on pass, problem 1)":
 * it measured five sections open at once in LIVE's one scrolling column, which Pro Mode no longer has (one tool open at
 * a time, in its own slot, scrolling inside it), and the glide a fold no longer makes. What is left, a fold gliding
 * nothing and drawing no copy, is "a show control near a fold" above and "without a graphics chip a fold moves nothing"
 * below.
 */

/*
 * Retired (a lead-approved supersede, 16 Dec: 847a5be00, with d10581c36), was "a fold's copy draws in the window's
 * appearance and look: Follow the computer (Depth), White and Sandalwood, Calm and Lively (alpha.24, lead 2's hands-on
 * pass of uilook, problem 1; lead 2's item 3)": a fold draws no copy (ui/fold.ts pressFold returns before leave()). The
 * exits left (a menu's, a dialog's, a notice's) are the operator's paint-only ghost, a plain box in the panel's own
 * background colour and corners with no copied word or control (operator-bindings.ts, the owner's leave); no test in
 * this suite measures that ghost's colours yet.
 */

/*
 * Retired (a lead-approved supersede, 16 Dec: 847a5be00, with d10581c36), was "a fold's copy shows what its canvases
 * showed, never blank (alpha.24, lead 2's item 12; the review of uimotion, a NIT)": a fold draws no copy, and the exits
 * left are paint-only ghosts that copy nothing, canvases included (operator-bindings.ts: "this ghost contains only
 * paint, never a copied word or control"). Nothing is left to measure.
 */

/*
 * alpha.29: a fold still moves nothing without a graphics chip (it moves nothing with one either, 847a5be00), and a
 * tool opened from its chip shows its insides at once; what the operator motion paints as it opens (M1-05's backplate,
 * Calm's without a chip: operator-bindings.ts takes Lively as Calm without one, as
 * src/renderer/src/motion/operator-runtime.test.ts "uses Calm for unknown GPU and permits no ambient effect in Calm"
 * proves) is on its own node, no glide, copy or arrival.
 */
test('without a graphics chip a fold moves nothing, in Calm or Lively (alpha.24; the show changing: ui/fold.test.ts)', async () => {
  test.setTimeout(120_000);
  // Without a chip (as CI's Windows always is): Calm and Lively alike.
  const chipOff = await launchApp({ DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software' });
  const win = await operatorPage(chipOff.app);
  try {
    await win.setViewportSize({ width: 1280, height: 720 });
    await operatorReady(win);
    await consoleAt(win, 1280);
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    expect(await chipless(win)).toBe(true);
    await letTimePass(win, 900, 'the show has not changed for a moment, as the operator’s paint waits for');
    for (const motion of ['calm', 'lively'] as const) {
      await interfaceMotion(win, motion);
      for (let i = 0; i < 2; i++) {
        const pressed = await pressFold(win);
        expect(pressed, motion).toEqual({
          glides: [],
          copies: [],
          arrivals: [],
          held: [],
          topAtOnce: await belowTop(win),
        });
        expect(await arrival(win)).toMatch(/^(none none none 0s|no body)$/u);
      }
    }
  } finally {
    await chipOff.app.close();
  }
});

test('a new install starts in Lively and keeps it; a computer that had Drashti before starts as it was, Calm until chosen (alpha.24)', async () => {
  test.setTimeout(120_000);
  // An installed Drashti's own new install (the other specs start in Calm: DRASHTI_TEST_MOTION_AT_START, helpers.ts).
  const asInstalled = { DRASHTI_TEST_MOTION_AT_START: '' };
  const { app, userData } = await launchApp(asInstalled);
  const win = await operatorPage(app);
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
  await operatorReady(win);
  await app.close();
  const again = await relaunchApp(userData, asInstalled);
  const next = await operatorPage(again.app);
  await expect(next.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
  await operatorReady(next);
  await again.app.close();

  // Started before alpha.24 (a data folder Drashti has run in, nothing chosen in the Appearance window): Calm.
  const before = await launchApp();
  const old = await operatorPage(before.app);
  await expect(old.locator('html')).toHaveAttribute('data-interface-motion', 'calm');
  await operatorReady(old);
  await before.app.close();
  const updated = await relaunchApp(before.userData, asInstalled);
  const now = await operatorPage(updated.app);
  await expect(now.locator('html')).toHaveAttribute('data-interface-motion', 'calm');
  await operatorReady(now);
  await updated.app.close();
});

/*
 * alpha.28 sank a pressed button a pixel and Lively lifted one pointed at (ui/motion.css). Under alpha.29's operator
 * motion layer (847a5be00) neither moves the button itself: operator-motion.css:18-21 holds its translate at none and
 * lets only its colours change. The focus ring is there at once, as before, and a show control never answers
 * (operator-bindings.ts pointerDown). A menu's choices change only their colours and shadow, at most over Console's hover
 * time (160 ms, --a30-hover; console-look30.css), where alpha.24's had no transition at all. The lead's C041 ruling,
 * 16 Dec 2026: the same moments, the same or stricter limits, each mode pinned.
 *
 * alpha.31: the press's answer is Console's own, on the words and icon in the button (alpha.30's approved buttons), with a
 * chip in Lively and in Calm; the layer's paint on it is gone (M1-01).
 */
test('the controls that are not show controls answer by the operator layer: the button itself never sinks, lifts or dims, the focus ring is there at once; a show control never answers (847a5be00; was alpha.24’s, the Sutra’s alpha.28 UI pass)', async () => {
  test.setTimeout(300_000);
  await eachOperatorMode(async (_app, win, mode) => {
    const said = (what: string) => `${mode.name}: ${what}`;
    const style = (sel: string, ...names: string[]) =>
      win
        .locator(sel)
        .first()
        .evaluate((el, n) => n.map((name) => getComputedStyle(el).getPropertyValue(name)).join(' | '), names);
    // A button that is not a show control: its focus ring is there at once, 2 px wide and 2 px out, nothing of it moving
    // (lead 2's decision on the hands-on pass, problem 3).
    const network = '[data-testid="open-network"]';
    expect(await style(network, 'transition-property'), said('its ring never moves')).not.toContain(
      'outline',
    );
    await win.locator(network).focus();
    await win.keyboard.press('Shift+Tab');
    await win.keyboard.press('Tab');
    await expect(win.locator(network)).toBeFocused();
    expect(await style(network, 'outline-style', 'outline-width', 'outline-offset')).toBe(
      'solid | 2px | 2px',
    );
    // Pressed and held, the button itself stays as it was, at once and after --dur-press: no sink, no dim, no scale.
    await quiet(win);
    const paints = await watchPaints(win);
    const moves = await watchMoves(win);
    await win.locator(network).hover();
    await win.mouse.down();
    const still = '1 | none | none | none';
    expect(await style(network, 'opacity', 'filter', 'translate', 'transform'), said('pressed')).toBe(still);
    await letTimePass(win, 150, 'longer than --dur-press, the sink alpha.28 took');
    expect(await style(network, 'opacity', 'filter', 'translate', 'transform'), said('held')).toBe(still);
    // Held past --dur-press, the press's own paint has stopped and gone (its hard stop: operator-runtime.ts), so the
    // release below follows a press that has ended, on every machine: a late timer cannot let the release in first.
    await expect(
      win.locator(`${network} > [data-operator-motion-paint="face"]`),
      said('held: the press has stopped and its paint has gone'),
    ).toHaveCount(0);
    await win.mouse.move(2, 2);
    await win.mouse.up();
    // Let go elsewhere, nothing is pressed and it is as it was.
    expect(await style(network, 'opacity', 'translate', 'transform'), said('let go')).toBe('1 | none | none');
    await letTimePass(win, 400, 'long enough for a paint to have started');
    // What answered, down and let go: its own words or icon, and nothing of the layer's. Its tooltip's own coming and
    // leaving is not the press's, so not read.
    expect(
      (await paints()).filter((line) => line.includes(' on open-network:')),
      said('the layer paints nothing'),
    ).toEqual([]);
    onlyThePressedAnswers(
      (await moves()).filter((line) => line.startsWith('open-network: ')),
      'open-network',
      mode,
      'its press answers inside it',
    );
    // Pointed at, in every mode: no lift (alpha.28's Lively pixel is retired).
    await quiet(win);
    await win.locator(network).hover();
    await letTimePass(win, 200, 'longer than --dur-hover');
    expect(await style(network, 'translate', 'transform'), said('pointed at')).toBe('none | none');
    await win.mouse.move(2, 2);
    // Audience and Stage change the hall's screens (uitop; the release lead's review, MUST-2): pointed at and held, they
    // stay as they are: no dimming, no lift, no press, nothing moving, nothing painted. Let go away from it: no click.
    const stage = '[data-testid="switch-stage"]';
    await quiet(win);
    await watchPaints(win);
    await win.locator(stage).hover();
    await win.mouse.down();
    expect(
      await style(stage, 'opacity', 'translate', 'transform', 'transition-property'),
      said('Stage held'),
    ).toBe('1 | none | none | none');
    expect(await win.locator(stage).evaluate((el) => el.getAnimations().length)).toBe(0);
    await win.mouse.move(2, 2);
    await win.mouse.up();
    await letTimePass(win, 400, 'long enough for a paint to have started');
    expect(await paints(), said('a show control never answers')).toEqual([]);
    expect(
      (await moves()).filter((line) => line.startsWith('switch-stage: ')),
      said('nothing in a show control moves'),
    ).toEqual([]);
    // A show control, pointed at: no transition, no lift, no dimming.
    await win.getByTestId('show-next').hover();
    expect(
      await style('[data-testid="show-next"]', 'transition-property', 'translate', 'filter', 'opacity'),
      said('Next pointed at'),
    ).toBe('none | none | none | 1');
    // A menu's choices change only their colours, never their place, size or strength.
    await openLibrary(win);
    await win.getByTestId('presentation-list').getByRole('button').first().click({ button: 'right' });
    await expect(win.getByRole('menu')).toBeVisible();
    const choice = '[role="menu"] [role^="menuitem"]';
    const [property, duration] = (await style(choice, 'transition-property', 'transition-duration')).split(
      ' | ',
    );
    // In every mode, reduced motion too (console-look30.css; with reduced motion operator-motion.css:18-21's own).
    expect(
      (property ?? '')
        .split(', ')
        .filter((p) => !['none', 'color', 'background-color', 'border-color', 'box-shadow'].includes(p)),
      said('a choice changes only its colours and shadow'),
    ).toEqual([]);
    for (const each of (duration ?? '').split(','))
      expect(Number.parseFloat(each), said('at most over --a30-hover')).toBeLessThanOrEqual(0.16);
    await win.keyboard.press('Escape');
    await closeLibrary(win);
  });
});
