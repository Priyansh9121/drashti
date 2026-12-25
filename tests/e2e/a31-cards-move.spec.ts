import { expect, test, type Page } from '@playwright/test';
import { answersLate, cardsShow, catchAt, clearAll, letGo, NAMES, openToday, RECENT } from './a31-cards';
import { letTimePass, type PageGlobals } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';

/*
 * The cards and the arrivals of the owner's twenty (alpha.31: 1 tilt, 2 numbers, 5 the plus menu, 8 the group, 9 the fan,
 * 12 and 15 the skeleton, 13 the words, 19 what leads on). Each is caught in the middle of its movement in the real app,
 * then left to end: nothing of it may stay in the page. Placeholder content only.
 */

/** Everything any of them adds while it plays. */
const TRACES = [
  '[data-tilting31]',
  '[data-tilt-sheet31]',
  '[data-tilt-light31]',
  '[data-tilt-part31]',
  // Its pace too, which it writes on the card itself.
  '[style*="--tilt-"]',
  '[data-roll-figures31]',
  '[data-rolling31]',
  'span[data-goo31]',
  '[data-stepped31]',
  '[data-lifted31]',
  '.card-fan31 > *',
  '[data-word-reveal31]',
  '[data-skeleton-wipe31]',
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
        for (const { name } of node.attributes) if (name.endsWith('31')) seen.add(name);
      if (document.querySelector('.card-fan31 > *')) seen.add('fan');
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

const LEADS = '[data-testid="bar-lower-thirds"]';
/**
 * What moves in Lower Thirds' ↗ (ui/arrows.css), and for how long: all of it now, or whatever begins in any frame until
 * the mouse has been on its button for 400 ms.
 */
const arrowMoves = (win: Page, when: 'now' | 'pointed at') =>
  win.locator(`${LEADS} [data-opens-window]`).evaluate(
    (arrow, watched) =>
      new Promise<string[]>((done) => {
        const seen = new Map<Animation, string>();
        let since = Infinity;
        const look = () => {
          for (const a of arrow.getAnimations({ subtree: true })) {
            const effect = a.effect as KeyframeEffect;
            const what = new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)));
            for (const about of ['offset', 'computedOffset', 'easing', 'composite']) what.delete(about);
            seen.set(a, `${[...what].join()} ${String(effect.getTiming().duration)}`);
          }
          if (since === Infinity && arrow.closest('button')?.matches(':hover')) since = performance.now();
          if (watched && performance.now() < since + 400) requestAnimationFrame(look);
          else done([...seen.values()].sort());
        };
        look();
      }),
    when === 'pointed at',
  );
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
  win.getByTestId('playlist-node').filter({ hasText: name }).locator('[data-roll-number30]');
const plus = (win: Page) => win.getByRole('button', { name: 'New playlist or folder' });

/** Showpieces wait until the show has been quiet for 800 ms (ui/motion.ts QUIET_MS); what the set-up moved has ended. */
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
    await expect(card).toHaveAttribute('data-tilting31', '');
    // Its paint is turned, right edge nearer (matrix3d's 13th number of a turn about the upright), its own box is not.
    const turned = () =>
      card.locator('[data-tilt-sheet31]').evaluate((node) => {
        const m = new DOMMatrix(getComputedStyle(node).transform);
        return { flat: m.is2D, z: Math.round(m.m13 * 1000) / 1000 };
      });
    await expect.poll(async () => (await turned()).z).toBeGreaterThan(0.02);
    expect(await card.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
    // The next two pictures come out of its own, turned one to each side.
    const fan = card.locator('.card-fan31 > *');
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
    await expect(win.locator('[data-tilting31]')).toHaveCount(1);
    await expect(win.getByTestId('today-recent').first()).toHaveAttribute('data-tilting31', '');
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
    await expect(tileNow).toHaveAttribute('data-tilting31', '');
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
    const tile = win.locator('li[data-tilt31]').first();
    await tile.scrollIntoViewIfNeeded();
    await letTimePass(win, 300, 'Today may have scrolled, which lays a card flat');
    const held = await tile.boundingBox();
    if (!held) throw new Error('no Import tile');
    await win.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
    await expect(tile).toHaveAttribute('data-tilting31', '');
    // Its left edge: the Mac's own scrollbar lies along Today's right one while it shows, and takes the mouse there.
    await win.mouse.move(held.x + 1.5, held.y + held.height / 2);
    await letTimePass(win, 300, 'it leans');
    await expect(tile).toHaveAttribute('data-tilting31', '');
    await win.mouse.down();
    await win.mouse.up();
    await expect(win.getByRole('menu')).toBeVisible();
    await win.keyboard.press('Escape');
    // The keyboard puts a leaning card down at once.
    await over(win, 'today-continue', 0.9, 0.2);
    await expect(card).toHaveAttribute('data-tilting31', '');
    await win.keyboard.press('Shift');
    await expect(win.locator('[data-tilting31]')).toHaveCount(0);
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
    let caught = catchAt(win, 200, '[data-word-reveal31]');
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

    // 8: the hall's chips.
    const chips = win.locator('.today-chip');
    const resting = await chips.nth(1).boundingBox();
    await chips.nth(1).hover();
    await expect
      .poll(() => chips.evaluateAll((all) => all.map((node) => getComputedStyle(node).translate)))
      .toEqual(['-12px', '0px -9px', '12px']);
    // They are whole as they step aside: their dots, and no mark of a row in the hand (motion/drag-lift31.css).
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

    // 2: a playlist's rows, 3 to 4. The number is right at once; its figure pops in over it.
    caught = catchAt(win, 60, '[data-roll-figures31]');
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
    const goo = win.locator('span[data-goo31]');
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
    // By a key the menu is simply there.
    await button.focus();
    expect(await seenDuring(win, () => win.keyboard.press('Enter'))).toEqual([]);
    await expect(win.getByRole('menu')).toBeVisible();
    await win.keyboard.press('Escape');

    // 12 and 15: a playlist slow to open waits in its own shape under a drifting light, then is wiped in.
    await answersLate(app, 'playlists:items', 900);
    await away(win);
    await openPlaylist(win, RECENT[0]);
    const waits = win.getByTestId('playlist-items').locator('[data-operator-skeleton30]').first();
    await expect(waits).toHaveAttribute('data-phase', 'shown');
    await expect(waits).toHaveAttribute('data-shape31', 'slides');
    expect(
      await waits.evaluate((node) =>
        node.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName),
      ),
    ).toEqual(['skeleton-cloud31-a', 'skeleton-cloud31-b', 'skeleton-cloud31-c']);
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
    const moved = catchAt(win, 100, `${LEADS} [data-opens-window]`);
    await win.locator(LEADS).hover();
    await moved;
    expect(await arrowMoves(win, 'now')).toEqual(['--arrow-run 300', '--arrow-turn 200']);
    await letGo(win);
    await today(win);
    await win.getByTestId('today-open').hover();
    await expect
      .poll(() =>
        win
          .getByTestId('today-open')
          .locator('[data-help-link-words30]')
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
    const arrow = arrowMoves(win, 'pointed at');
    await win.locator(LEADS).hover();
    expect(await arrow, 'reduced motion: ↗ stands').toEqual([]);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await quiet(win);

    // A card that leans as something goes up lies down.
    await today(win);
    await over(win, 'today-continue', 0.9, 0.3);
    await expect(win.getByTestId('today-continue')).toHaveAttribute('data-tilting31', '');
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const [first] = await d.library.listPresentations();
      if (!first) throw new Error('no presentation');
      await d.engine.dispatch({ type: 'goLive', presentationId: first.id, slideIndex: 0 });
    });
    await nothingLeft(win, 'the card lay down as the slide went live');
    expect(await seenDuring(win, tryAll), 'live: no tilt, no fan, no words').toEqual([]);
    const answers = await seenDuring(win, small);
    expect(answers).toContain('data-roll-figures31');
    expect(answers).toContain('data-goo31');
    // People and screens that stand together keep still too, in a sabha (the lead, 23 Dec).
    expect(answers).not.toContain('data-stepped31');
    await nothingLeft(win, 'nothing left while live either');
    await clearAll(win);
  } finally {
    await app.close();
  }
});
