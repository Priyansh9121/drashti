import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import {
  answersLate,
  cardsShow,
  catchAt,
  clearAll,
  letGo,
  NAMES,
  openToday,
  RECENT,
} from '../every-colour/cards';
import { letTimePass, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The cards and the arrivals of the owner's twenty (alpha.31: 1 tilt, 2 numbers, 5 the plus menu, 8 the group, 9 the fan,
 * 12 and 15 the skeleton, 13 the words, 19 what leads on). Each is caught in the middle of its movement in the real app,
 * then left to end: nothing of it may stay in the page. Placeholder content only.
 */

/** Everything any of them adds while it plays. */
const TRACES = [
  '[data-tilting]',
  '[data-tilt-sheet]',
  '[data-tilt-light]',
  '[data-tilt-part]',
  // Its pace too, which it writes on the card itself.
  '[style*="--tilt-"]',
  '[data-roll-figures]',
  '[data-rolling]',
  'span[data-goo]',
  '[data-stepped]',
  '[data-lifted]',
  '.card-fan > *',
  '[data-word-reveal]',
  '[data-skeleton-wipe]',
].join(', ');

const left = (win: Page) =>
  win.evaluate(
    (traces) => [...document.querySelectorAll(traces)].map((node) => node.outerHTML.slice(0, 120)),
    TRACES,
  );
const nothingLeft = (win: Page, what: string) => expect.poll(() => left(win), what).toEqual([]);

/** What of `TRACES` was in the page at any moment while `act` was done and 600 ms after. */
async function seenDuring(win: Page, act: () => Promise<void>): Promise<string[]> {
  await win.evaluate((traces) => {
    const at = globalThis as { a31Seen?: Set<string>; a31Watch?: MutationObserver };
    const seen = (at.a31Seen = new Set());
    const look = () => {
      for (const node of document.querySelectorAll(traces))
        for (const { name } of node.attributes) if (traces.includes(`[${name}]`)) seen.add(name);
      if (document.querySelector('.card-fan > *')) seen.add('fan');
    };
    at.a31Watch = new MutationObserver(look);
    at.a31Watch.observe(document, { subtree: true, childList: true, attributes: true });
    look();
  }, TRACES);
  await act();
  await letTimePass(win, 600, 'long enough for any of them to have begun');
  return win.evaluate(() => {
    const at = globalThis as { a31Seen?: Set<string>; a31Watch?: MutationObserver };
    at.a31Watch?.disconnect();
    return [...(at.a31Seen ?? [])].sort();
  });
}

const away = (win: Page) => win.mouse.move(700, 6);
/**
 * A new size, and its last `resize` over: that can come after the size is read, and each lets go of who is pointed at
 * until the mouse moves again (motion/cards/group-lift.ts), which a test's mouse does once.
 */
const sized = async (app: ElectronApplication, win: Page, size: { width: number; height: number }) => {
  await sizeOperatorWindow(app, win, size);
  await letTimePass(win, 500, 'the window’s last resize is over');
};

const LEADS = '[data-testid="bar-lower-thirds"]';
/** What begins to move in Lower Thirds' ↗ (ui/movement/arrows.css), and for how long, until the mouse has been on it for 400 ms. */
const arrowMoves = async (win: Page): Promise<string[]> => {
  const seen = win.locator(`${LEADS} [data-opens-window]`).evaluate(
    (arrow) =>
      new Promise<string[]>((done) => {
        const moves = new Map<Animation, string>();
        let until = Infinity;
        const look = () => {
          for (const a of arrow.getAnimations({ subtree: true })) {
            const effect = a.effect as KeyframeEffect;
            const what = new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)));
            for (const about of ['offset', 'computedOffset', 'easing', 'composite']) what.delete(about);
            moves.set(a, `${[...what].join()} ${String(effect.getTiming().duration)}`);
          }
          if (until === Infinity && arrow.closest('button')?.matches(':hover'))
            until = performance.now() + 400;
          if (performance.now() < until) requestAnimationFrame(look);
          else done([...moves.values()].sort());
        };
        look();
      }),
  );
  await win.locator(LEADS).hover();
  return seen;
};
const over = async (win: Page, testId: string, x: number, y: number, nth = 0) => {
  const box = await win.getByTestId(testId).nth(nth).boundingBox();
  if (!box) throw new Error(`${testId} is not there`);
  await win.mouse.move(box.x + box.width * x - 3, box.y + box.height * y);
  await win.mouse.move(box.x + box.width * x, box.y + box.height * y);
  return box;
};
const today = async (win: Page) => {
  await away(win);
  await openToday(win);
  await nothingLeft(win, 'Today stands');
};
const openPlaylist = (win: Page, name: string) =>
  win.getByTestId('playlist-node').filter({ hasText: name }).click();
const addRow = (win: Page, name: string) =>
  win.evaluate(async (called) => {
    const d = (globalThis as PageGlobals).drashti;
    const id = (await d.playlists.tree()).find((p) => p.name === called)?.id ?? '';
    await d.playlists.addItems(id, null, [{ kind: 'header', label: 'Placeholder header' }]);
  }, name);
const count = (win: Page, name: string) =>
  win.getByTestId('playlist-node').filter({ hasText: name }).locator('[data-roll-number]');
const plus = (win: Page) => win.getByRole('button', { name: 'New playlist or folder' });

/** Showpieces wait until the show has been quiet for 800 ms (ui/movement/motion.ts QUIET_MS); what the set-up moved has ended. */
const quiet = async (win: Page) => {
  await letTimePass(win, 1000, 'the show is quiet');
  await nothingLeft(win, 'the set-up’s own numbers stand');
};

async function start() {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  await cardsShow(win);
  await quiet(win);
  return { app, win };
}

test('cards lean toward the pointer and fan out what comes next, one at a time, and a press at the edge opens', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start();
  try {
    await today(win);
    const card = win.getByTestId('today-continue');
    await over(win, 'today-continue', 0.95, 0.5);
    await expect(card).toHaveAttribute('data-tilting', '');
    // Its paint is turned, right edge nearer (matrix3d's 13th number of a turn about the upright), its own box is not.
    const turned = () =>
      card.locator('[data-tilt-sheet]').evaluate((node) => {
        const m = new DOMMatrix(getComputedStyle(node).transform);
        return { flat: m.is2D, z: Math.round(m.m13 * 1000) / 1000 };
      });
    await expect.poll(async () => (await turned()).z).toBeGreaterThan(0.02);
    expect(await card.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
    // The next two pictures come out of its own, turned one to each side.
    const fan = card.locator('.card-fan > *');
    await expect(fan).toHaveCount(2);
    await expect
      .poll(() =>
        fan.evaluateAll((all) =>
          all.map((node) => {
            const { a, b } = new DOMMatrix(getComputedStyle(node).transform);
            return Math.round((Math.atan2(b, a) * 180) / Math.PI);
          }),
        ),
      )
      .toEqual([9, -6]);
    // Its words step aside for them where they stand beside the picture, and only there.
    const beside = await card.evaluate((node) => {
      const at = (what: string) => node.querySelector(what)?.getBoundingClientRect() ?? new DOMRect();
      return at('.today-kicker').top < at('.today-thumb').bottom;
    });
    await expect
      .poll(() => card.locator('.today-card-name').evaluate((node) => getComputedStyle(node).translate))
      .toBe(beside ? '22px' : 'none');
    // On to a tile: only that one leans.
    await over(win, 'today-recent', 0.3, 0.5);
    await expect(win.locator('[data-tilting]')).toHaveCount(1);
    await expect(win.getByTestId('today-recent').first()).toHaveAttribute('data-tilting', '');
    await away(win);
    await nothingLeft(win, 'the cards lie flat again');
    // The first movement after a key, straight onto a tile: it has its own paint again when all is over (the magnet, which
    // is told of the mouse first, once put the tile's paint aside before the lean did, and it stayed without).
    const tileNow = win.getByTestId('today-recent').first();
    const paint = () =>
      tileNow.evaluate((node: HTMLElement) => {
        const drawn = getComputedStyle(node);
        return [drawn.backgroundColor, drawn.borderTopColor, drawn.boxShadow, node.style.cssText];
      });
    const own = await paint();
    await win.keyboard.press('Shift');
    const on = await tileNow.boundingBox();
    if (!on) throw new Error('no tile');
    for (const by of [0, 1, 3, 6]) await win.mouse.move(on.x + on.width / 2 + by, on.y + on.height / 2);
    await expect(tileNow).toHaveAttribute('data-tilting', '');
    await letTimePass(win, 400, 'the magnet has let go');
    await away(win);
    await nothingLeft(win, 'the tile lies flat');
    await expect.poll(paint, 'with its own background, edge and shadow').toEqual(own);
    // Pressed on the very edge that leans away from the pointer's side: it opens what it is.
    const box = await over(win, 'today-recent', 0.5, 0.04);
    await letTimePass(win, 300, 'it leans');
    await win.mouse.move(box.x + 1.5, box.y + 2 + box.height / 2);
    await letTimePass(win, 300, 'it leans the other way');
    await win.mouse.down();
    await win.mouse.up();
    await expect(win.getByTestId('playlist-items')).toHaveAttribute('aria-label', `Items in ${RECENT[1]}`);
    await nothingLeft(win, 'and nothing of the card is left');
    // A tile that holds its button (Import): the flat tile's edge is that button's too.
    await today(win);
    const tile = win.locator('li[data-tilt]').first();
    await tile.scrollIntoViewIfNeeded();
    await letTimePass(win, 300, 'Today may have scrolled, which lays a card flat');
    const held = await tile.boundingBox();
    if (!held) throw new Error('no Import tile');
    await win.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
    await expect(tile).toHaveAttribute('data-tilting', '');
    // Its left edge: the Mac's own scrollbar lies along Today's right one while it shows, and takes the mouse there.
    await win.mouse.move(held.x + 1.5, held.y + held.height / 2);
    await letTimePass(win, 300, 'it leans');
    await expect(tile).toHaveAttribute('data-tilting', '');
    await win.mouse.down();
    await win.mouse.up();
    await expect(win.getByRole('menu')).toBeVisible();
    await win.keyboard.press('Escape');
    // The keyboard puts a leaning card down at once.
    await over(win, 'today-continue', 0.9, 0.2);
    await expect(card).toHaveAttribute('data-tilting', '');
    await win.keyboard.press('Shift');
    await expect(win.locator('[data-tilting]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('words, numbers, the plus menu, a group, a slow playlist and what leads on: each plays, then nothing is left', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  try {
    // 13: Today's greeting, whole words, in order; then the plain text again.
    await openPlaylist(win, NAMES.PLAYLIST);
    await letTimePass(win, 500, 'the playlist is open');
    let caught = catchAt(win, 200, '[data-word-reveal]');
    await win.getByTestId('drashti-home').click();
    expect(await caught).toBeGreaterThanOrEqual(4);
    const words = win.getByTestId('today').locator('.word31');
    expect((await words.allTextContents()).slice(0, 2)).toEqual(['જય', 'સ્વામિનારાયણ']);
    // The metal is painted once, by the words that move; the line would draw each of them again where it begins.
    const paint = (node: Element) => getComputedStyle(node).backgroundImage;
    expect(await win.locator('[data-today-greeting]').evaluate(paint)).toBe('none');
    expect(await words.first().locator('> span').evaluate(paint)).toContain('gradient');
    const heights = () => win.locator('.today-head').evaluate((node) => node.getBoundingClientRect().height);
    const during = await heights();
    await letGo(win);
    await nothingLeft(win, 'the greeting is plain text again');
    expect(await heights()).toBe(during);
    await expect(win.getByTestId('today')).toContainText('જય સ્વામિનારાયણ');

    // 8: the hall's chips, in a window where the three stand in one line beside Windows' scroll bar too.
    await sized(app, win, { width: 1280, height: 720 });
    const chips = win.locator('.today-chip');
    const resting = await chips.nth(1).boundingBox();
    await chips.nth(1).hover();
    await expect
      .poll(() => chips.evaluateAll((all) => all.map((node) => getComputedStyle(node).translate)))
      .toEqual(['-12px', '0px -9px', '12px']);
    // They are whole as they step aside: their dots, and no mark of a row in the hand (motion/cards/drag-lift.css).
    expect(
      await chips.evaluateAll((all) =>
        all.map((node) => {
          const dot = node.querySelector('.today-dot');
          return [getComputedStyle(node).outlineStyle, dot && getComputedStyle(dot).opacity];
        }),
      ),
    ).toEqual([
      ['none', '1'],
      ['none', '1'],
      ['none', '1'],
    ]);
    await away(win);
    await nothingLeft(win, 'the chips are back');
    expect(await chips.nth(1).boundingBox()).toEqual(resting);
    await sized(app, win, CI_WINDOW);
    // Rows with a button, as the displays, the phones and the people in the chat have. Those need a second display or
    // phones, so here are two with the same marks: the words step aside, and no button moves from under the pointer.
    await win.evaluate(() => {
      const group = document.createElement('ul');
      group.setAttribute('data-group-lift', '');
      group.dataset['testid'] = 'placeholder-rows';
      group.style.cssText = 'position: fixed; z-index: 99; top: 200px; left: 300px; width: 400px';
      for (const name of ['Placeholder row one', 'Placeholder row two']) {
        const row = document.createElement('li');
        row.style.cssText = 'display: flex; align-items: center; height: 60px; padding: 0 20px';
        const [face, button] = [document.createElement('span'), document.createElement('button')];
        face.setAttribute('data-lift-face', '');
        face.style.flex = '1';
        face.textContent = name;
        button.textContent = 'Placeholder';
        row.append(face, button);
        group.append(row);
      }
      document.body.append(group);
    });
    const placeholders = win.getByTestId('placeholder-rows');
    const buttons = () =>
      placeholders.locator('button').evaluateAll((all) =>
        all.map((node) => {
          const { x, y } = node.getBoundingClientRect();
          return [x, y];
        }),
      );
    const stood = await buttons();
    await placeholders.locator('button').first().hover();
    await expect
      .poll(() =>
        placeholders
          .locator('[data-lift-face]')
          .evaluateAll((all) => all.map((node) => getComputedStyle(node).translate)),
      )
      .toEqual(['0px -9px', '0px 12px']);
    expect(await buttons()).toEqual(stood);
    await away(win);
    await nothingLeft(win, 'the rows are back');
    await placeholders.evaluate((node) => {
      node.remove();
    });

    // 2: a playlist's rows, 3 to 4. The number is right at once; its figure pops in over it.
    caught = catchAt(win, 60, '[data-roll-figures]');
    await addRow(win, RECENT[0]);
    expect(await caught).toBeGreaterThanOrEqual(2);
    await expect(count(win, RECENT[0])).toHaveText('4');
    await letGo(win);
    await nothingLeft(win, 'the number stands alone');

    // 5: + New.
    const button = plus(win);
    await button.hover();
    await letTimePass(win, 400, 'the button is itself');
    caught = catchAt(win, 100, '[role="menu"]');
    await button.click();
    expect(await caught).toBeGreaterThan(5);
    const goo = win.locator('span[data-goo]');
    await expect(goo.locator('i')).toHaveCount((await win.getByRole('menuitem').count()) + 1);
    // The words stand outside what the filter draws, and each choice is in its place already.
    expect(await goo.locator('[role="menuitem"]').count()).toBe(0);
    const first = win.getByRole('menuitem').first();
    const place = await first.boundingBox();
    await letGo(win);
    await nothingLeft(win, 'the drops and their filter are gone');
    expect(await first.boundingBox()).toEqual(place);
    expect(await button.locator('svg').evaluate((node) => getComputedStyle(node).rotate)).toBe('135deg');
    await win.keyboard.press('Escape');
    await expect(win.getByRole('menu')).toHaveCount(0);
    // Held where the drops are still on their way and no word shows yet: a bare press where a choice will be chooses it.
    await button.hover();
    caught = catchAt(win, 20, '[role="menu"]');
    await button.click();
    await caught;
    const folder = win.getByRole('menuitem', { name: 'New folder' });
    const there = await folder.boundingBox();
    if (!there) throw new Error('New folder has no place in the menu');
    expect(await folder.evaluate((node) => getComputedStyle(node).opacity)).toBe('0');
    await expect(goo).toHaveCount(1);
    await win.mouse.click(there.x + there.width / 2, there.y + there.height / 2);
    await expect(win.getByRole('menu')).toHaveCount(0);
    await expect(win.getByRole('textbox', { name: 'Folder name' })).toBeFocused();
    await win.keyboard.press('Escape');
    await nothingLeft(win, 'the drops went with the menu');
    // By a key the menu is simply there.
    await button.focus();
    expect(await seenDuring(win, () => win.keyboard.press('Enter'))).toEqual([]);
    await expect(win.getByRole('menu')).toBeVisible();
    await win.keyboard.press('Escape');

    // 12 and 15: a playlist slow to open waits in its own shape under a drifting light, then is wiped in.
    await answersLate(app, 'playlists:items', 900);
    await away(win);
    await openPlaylist(win, RECENT[0]);
    const waits = win.getByTestId('playlist-items').locator('[data-operator-skeleton]').first();
    await expect(waits).toHaveAttribute('data-phase', 'shown');
    await expect(waits).toHaveAttribute('data-shape31', 'slides');
    expect(
      await waits.evaluate((node) =>
        node.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName),
      ),
    ).toEqual(['skeleton-cloud-a', 'skeleton-cloud-b', 'skeleton-cloud-c']);
    await waits.evaluate(
      (node) =>
        new Promise<void>((done) => {
          const look = () => {
            if (node.getAttribute('data-phase') === 'leaving') done();
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
    // The rows are there, under it, from the first frame of the wipe.
    expect(await win.getByTestId('playlist-items').locator('[data-item-id]').count()).toBeGreaterThan(0);
    await answersLate(app, 'playlists:items', 0);
    await nothingLeft(win, 'the skeleton is gone');

    // 19: ↗ lifts off its corner and its light goes out; what opens has its line drawn from the left.
    await away(win);
    expect(await arrowMoves(win)).toEqual(['--arrow-run 300', '--arrow-turn 200']);
    await today(win);
    await win.getByTestId('today-open').hover();
    await expect
      .poll(() =>
        win
          .getByTestId('today-open')
          .locator('[data-help-link-words]')
          .evaluate((node) => getComputedStyle(node, '::after').transform),
      )
      .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/u);
    await away(win);
    await nothingLeft(win, 'and at the end nothing at all');
    await expect
      .poll(() =>
        win.evaluate(
          () => document.querySelectorAll('[style*="will-change"], [style*="perspective"]').length,
        ),
      )
      .toBe(0);
  } finally {
    await app.close();
  }
});

test('with reduced motion none of them plays; while a slide is live the showpieces and groups stay still, small answers go', async () => {
  test.setTimeout(150_000);
  const { app, win } = await start();
  const tryAll = async () => {
    await openPlaylist(win, NAMES.PLAYLIST);
    await win.getByTestId('drashti-home').click();
    await expect(win.getByTestId('today')).toBeVisible();
    await over(win, 'today-continue', 0.9, 0.3);
    await letTimePass(win, 300, 'the card is pointed at');
    await over(win, 'today-recent', 0.2, 0.5);
    await letTimePass(win, 300, 'a tile is pointed at');
    await away(win);
  };
  const small = async () => {
    await win.locator('.today-chip').first().hover();
    await addRow(win, RECENT[1]);
    await plus(win).click();
    await expect(win.getByRole('menu')).toBeVisible();
    await letTimePass(win, 300, 'the menu is open');
    await win.keyboard.press('Escape');
    await away(win);
  };
  try {
    await win.emulateMedia({ reducedMotion: 'reduce' });
    expect(
      await seenDuring(win, async () => {
        await tryAll();
        await small();
      }),
      'reduced motion',
    ).toEqual([]);
    expect(await arrowMoves(win), 'reduced motion: ↗ stands').toEqual([]);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await quiet(win);

    // A card that leans as something goes up lies down.
    await today(win);
    await over(win, 'today-continue', 0.9, 0.3);
    await expect(win.getByTestId('today-continue')).toHaveAttribute('data-tilting', '');
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const [first] = await d.library.listPresentations();
      if (!first) throw new Error('no presentation');
      await d.engine.dispatch({ type: 'goLive', presentationId: first.id, slideIndex: 0 });
    });
    await nothingLeft(win, 'the card lay down as the slide went live');
    expect(await seenDuring(win, tryAll), 'live: no tilt, no fan, no words').toEqual([]);
    const answers = await seenDuring(win, small);
    expect(answers).toContain('data-roll-figures');
    expect(answers).toContain('data-goo');
    // People and screens that stand together keep still too, in a sabha (the lead, 23 Dec).
    expect(answers).not.toContain('data-stepped');
    await nothingLeft(win, 'nothing left while live either');
    await clearAll(win);
  } finally {
    await app.close();
  }
});
