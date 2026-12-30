import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { stopAnswering } from '../helpers/access';
import { fitFaults } from '../helpers/seeing/fit';
import { launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The screens' one line (alpha.24, lead 2's screensaid; the release lead's rules): "No screen is set to Stage." as Stage
 * goes on with no Stage screen, a display plugged in given its job, the computer mirroring its screen. Until alpha.24 it
 * came in the window's flow under the top bar, and the whole window under it moved some 50 px down as it came, the LIVE
 * picture, Back, Next, Oops and every column (and the LIVE block, its column shorter, went from standing still to
 * scrolling). From alpha.24 it was said in the status bar; since alpha.28.1, with no status bar (the owner: "also remove
 * this line from bottom"; the file keeps its name), it is a status card with the notices at the LIVE column's foot, and
 * the access line ("No access list") is last of the top bar's states. Nothing in the window moves, at any frame, as the
 * line comes or goes, in Pro and Simple Mode, at CI's 1024 × 645 and at 1410 × 900; nothing in the top bar, the strip
 * or the steady controls either; and at 1024 × 645 it and the access line show together, each in short words, whole
 * (no "…"), the whole line in its tooltip and to a screen reader. Placeholder words only.
 */

/** Stage off at the start, as an installed Drashti starts (stage-switch.spec.ts), and no display set to Stage. */
const STAGE_OFF = { DRASHTI_TEST_STAGE_AT_START: '' };

/** Checks every 2 s, each given 1 s, the access line after 12 s with no answer; its 15 days 10 minutes here. */
const QUICK = {
  DRASHTI_TEST_ACCESS_CHECK_MS: '2000',
  DRASHTI_TEST_ACCESS_TIMEOUT_MS: '1000',
  DRASHTI_TEST_ACCESS_BAR_MS: '12000',
  DRASHTI_TEST_ACCESS_STOP_MS: '600000',
};

/** The line's words in sight for Stage on with no Stage screen, and its whole line (shared/screens/screen-switches.ts). */
const NO_STAGE_SHORT = 'No Stage screen';
const NO_STAGE_WHOLE = 'No screen is set to Stage.';

/**
 * What must never move as the line comes or goes: the LIVE picture, Back, Next, Oops (Pro Mode's), the three columns,
 * the bar of clears (Simple Mode's big buttons) and every show control.
 */
const STILL = [
  '[data-testid="live-preview"]',
  '[data-testid="show-back"]',
  '[data-testid="show-next"]',
  '[data-testid="show-oops"]',
  '[data-testid="column-left"]',
  '[data-testid="column-middle"]',
  '[data-testid="column-right"]',
  '[data-testid="layer-bar"]',
  '[data-testid="simple-buttons"]',
  '[data-show-control]',
].join(', ');

/** The screens' line, wherever it is. */
const said = (win: Page) => win.getByTestId('screens-said');
const noStageLine = (win: Page) => win.locator('[data-testid="screens-said"][data-kind="no-stage"]');
/** The status cards, with the notices at the LIVE column's foot (alpha.28.1; the status bar's items until then). */
const cards = (win: Page) => win.getByTestId('status-cards');

/**
 * The placeholder presentation (its name the operator's own, LIVE_NAME), its first slide up, as in a show. The top bar's
 * live line holds the name, and gives way to the access line there (alpha.28.1): the name alone may end in “…”, whole
 * in the line's tooltip, as any name an operator gives (fit.ts).
 */
const LIVE_NAME = 'Language test slides';
const slideUp = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    if (!p) throw new Error('no placeholder presentation');
    await d.engine.dispatch({ type: 'goLive', presentationId: p.id, slideIndex: 0 });
  });

/** Where each of STILL is now, to the hundredth of a pixel, named by its test id and its place in the page. */
const stillParts = (win: Page) =>
  win.evaluate((selector) => {
    const out: string[] = [];
    document.querySelectorAll(selector).forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const id = el.getAttribute('data-testid') ?? el.tagName.toLowerCase();
      out.push(
        `${String(i)} ${id}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`,
      );
    });
    return out;
  }, STILL);

/** STILL once the window has settled at its size and mode: the same at two looks a second apart. */
async function settledStill(win: Page, where: string): Promise<string[]> {
  let last: string[] = [];
  await expect
    .poll(
      async () => {
        const now = await stillParts(win);
        const same = now.length > 0 && JSON.stringify(now) === JSON.stringify(last);
        last = now;
        return same;
      },
      { message: `${where}: the window settles`, intervals: [1000] },
    )
    .toBe(true);
  return last;
}

/**
 * Watch STILL at every frame (and every 16 ms between) from now until `stop`: each part that is not exactly where it
 * was, or is gone, with where it went (the first 20).
 */
const startWatching = (win: Page) =>
  win.evaluate((selector) => {
    const parts = [...document.querySelectorAll(selector)].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const at = (el: Element) => {
      if (!el.isConnected) return 'gone';
      const r = el.getBoundingClientRect();
      return `${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`;
    };
    const first = parts.map(at);
    const moved: string[] = [];
    let looks = 0;
    const look = () => {
      looks += 1;
      parts.forEach((el, i) => {
        const now = at(el);
        const was = first[i] ?? '';
        const line = `${el.getAttribute('data-testid') ?? el.tagName.toLowerCase()} #${String(i)}: ${was} -> ${now}`;
        if (now !== was && moved.length < 20 && !moved.includes(line)) moved.push(line);
      });
    };
    let going = true;
    const frame = () => {
      if (!going) return;
      look();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const timer = setInterval(look, 16);
    (globalThis as { screensSaidWatch?: () => { looks: number; moved: string[] } }).screensSaidWatch = () => {
      going = false;
      clearInterval(timer);
      look();
      return { looks, moved };
    };
    return parts.length;
  }, STILL);

const stopWatching = (win: Page) =>
  win.evaluate(() => {
    const stop = (globalThis as { screensSaidWatch?: () => { looks: number; moved: string[] } })
      .screensSaidWatch;
    if (!stop) throw new Error('not watching');
    return stop();
  });

/** Stage off, from Pro Mode (Simple Mode only turns the screens on), and any line said before closed. */
async function stageOffAndQuiet(win: Page, mode: 'pro' | 'simple'): Promise<void> {
  if (mode === 'simple') {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
  }
  const off = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.screenSwitches.turn('stage', false),
  );
  expect(off.ok).toBe(true);
  await expect(win.getByTestId('switch-off-stage')).toHaveCount(1);
  if ((await said(win).count()) > 0) await said(win).getByRole('button', { name: 'Dismiss' }).click();
  await expect(said(win)).toHaveCount(0);
  if (mode === 'simple') {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
  }
}

/** Stage on from Stage off's Turn on (both modes have it; its card's since alpha.28.1), with no Stage screen: the line comes. */
async function stageOnFromItsCard(win: Page): Promise<void> {
  await win.getByTestId('switch-off-stage').getByRole('button', { name: 'Turn on Stage' }).click();
  await expect(win.getByTestId('switch-off-stage')).toHaveCount(0);
  await expect(noStageLine(win).getByTestId('screens-said-text')).toHaveText(NO_STAGE_WHOLE);
}

/**
 * The line with the status cards (the status bar's until alpha.28.1): among them, inside their place at the LIVE
 * column's foot and in sight there, one line (the status bar's 24 px controls' height), never taller.
 */
async function inTheCards(win: Page, line: Locator, what: string, lines = 1): Promise<void> {
  await expect(cards(win).getByTestId('screens-said'), what).toHaveCount(lines);
  const place = await win.getByTestId('notice-place').boundingBox();
  const box = await line.boundingBox();
  expect(place, what).not.toBeNull();
  expect(box, what).not.toBeNull();
  const b = place ?? { x: 0, y: 0, width: 0, height: 0 };
  const l = box ?? { x: -1, y: -1, width: 0, height: 0 };
  expect(
    l.y >= b.y - 0.5 &&
      l.y + l.height <= b.y + b.height + 0.5 &&
      l.x >= b.x - 0.5 &&
      l.x + l.width <= b.x + b.width + 0.5,
    `${what}: the line ${JSON.stringify(l)} in the notices' place ${JSON.stringify(b)}`,
  ).toBe(true);
  expect(l.height, `${what}: one line`).toBeLessThanOrEqual(24.5);
}

for (const mode of ['pro', 'simple'] as const)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode: Stage on with no Stage screen says so with the status cards (the status bar until alpha.28.1), and nothing in the window moves as it comes or goes, at 1024 × 645 and 1410 × 900: the LIVE picture, Back, Next${mode === 'pro' ? ', Oops' : ''}, the three columns and every show control, at every frame`, async () => {
    test.setTimeout(150_000);
    const { app } = await launchApp(STAGE_OFF);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      // A slide up, as in a show (Simple Mode's first tips come only with none up, in a place of their own).
      await slideUp(win);
      await expect(win.getByTestId('live-text')).toContainText('slide 1 of');
      for (const size of [CI_WINDOW, { width: 1410, height: 900 }]) {
        const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} × ${String(size.height)}`;
        await stageOffAndQuiet(win, mode);
        await sizeOperatorWindow(app, win, size);
        const before = await settledStill(win, where);
        if (mode === 'pro')
          expect(
            before.some((p) => p.includes(' show-oops: ')),
            `${where}: Oops`,
          ).toBe(true);
        for (const id of [
          'live-preview',
          'show-back',
          'show-next',
          'column-left',
          'column-middle',
          'column-right',
        ])
          expect(
            before.some((p) => p.includes(` ${id}: `)),
            `${where}: ${id} is there`,
          ).toBe(true);
        // On: the line comes, with the status cards; nothing in the window moved at any frame, and it all stays.
        expect(await startWatching(win)).toBe(before.length);
        await stageOnFromItsCard(win);
        await letTimePass(win, 1000, 'a second of frames after the line came');
        const coming = await stopWatching(win);
        expect(coming.looks, `${where}: looked at every frame`).toBeGreaterThan(10);
        expect(coming.moved, `${where}: what moved as the line came`).toEqual([]);
        expect(await stillParts(win), `${where}: with the line`).toEqual(before);
        await inTheCards(win, noStageLine(win), where);
        // Closed: it goes, and nothing moves either.
        expect(await startWatching(win)).toBe(before.length);
        await noStageLine(win).getByRole('button', { name: 'Dismiss' }).click();
        await expect(said(win)).toHaveCount(0);
        await letTimePass(win, 500, 'frames after the line went');
        const going = await stopWatching(win);
        expect(going.moved, `${where}: what moved as the line went`).toEqual([]);
        expect(await stillParts(win), `${where}: the line gone`).toEqual(before);
      }
    } finally {
      await app.close();
    }
  });

/**
 * The top bar and the strip of show controls, and every control and part in them named by its test id, and the steady
 * controls that were the status bar's (Sound, the calendar), exactly where each is (to the fraction of a pixel): none
 * may move as the screens' line comes or goes (alpha.28.1; the status bar's parts until then).
 */
const fixedParts = (win: Page) =>
  win.evaluate(() => {
    const rows = [
      document.querySelector('[data-header]'),
      document.querySelector('section[aria-label="Show controls"]'),
    ];
    if (rows.some((row) => row === null)) return ['the top bar or the strip missing'];
    const out: string[] = [];
    const parts = [
      ...rows.flatMap((row) =>
        row
          ? [
              row,
              ...row.querySelectorAll(
                'button, a[href], input, select, [role="button"], [role="switch"], [tabindex], [data-testid]',
              ),
            ]
          : [],
      ),
      ...document.querySelectorAll(
        '[data-testid="sound-status"], [data-testid="sound-warning"], [data-testid="today-calendar"], [data-testid="today-calendar-room"]',
      ),
    ];
    for (const el of parts) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const id = el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName.toLowerCase();
      out.push(`${id}: ${String(r.x)},${String(r.y)} ${String(r.width)}×${String(r.height)}`);
    }
    return out;
  });

/**
 * Words in sight in `el`, whole (not cut, not past it) and inside its home: the status cards' place for the screens'
 * line, the top bar for the access line (the status bar for both until alpha.28.1).
 */
const wordsWhole = (el: Locator, home: string) =>
  el.evaluate((words, home) => {
    const r = words.getBoundingClientRect();
    const box = document.querySelector(home)?.getBoundingClientRect();
    const problems: string[] = [];
    if (r.width <= 1 || r.height <= 1) problems.push('not in sight');
    if (words.scrollWidth > words.clientWidth + 1)
      problems.push(`cut (${String(words.scrollWidth)} > ${String(words.clientWidth)} px)`);
    if (words.scrollHeight > words.clientHeight + 1) problems.push('cut at the bottom');
    if (
      !box ||
      r.left < box.left - 0.5 ||
      r.right > box.right + 0.5 ||
      r.top < box.top - 0.5 ||
      r.bottom > box.bottom + 0.5
    )
      problems.push(`not inside ${home}`);
    return { text: words.textContent, problems };
  }, home);
const CARDS_HOME = '[data-testid="notice-place"]';
const TOP_BAR = '[data-header]';

for (const mode of ['pro', 'simple'] as const)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1024 × 645: the access line (the top bar’s) and the screens’ line (with the status cards) together, each in short words, whole, the whole line in its tooltip; nothing in the top bar, the strip or the steady controls moves as the screens’ line comes or goes (the status bar’s until alpha.28.1)`, async () => {
    test.setTimeout(150_000);
    const { app, access: list } = await launchApp({ ...STAGE_OFF, ...QUICK });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await slideUp(win);
      await sizeOperatorWindow(app, win, CI_WINDOW);
      // The list stops answering: after 12 s here, "No access list", last of the top bar's states.
      stopAnswering(list);
      const access = win.getByTestId('access-offline-notice');
      await expect(access).toBeVisible({ timeout: 30_000 });
      await stageOffAndQuiet(win, mode);
      await expect(win.locator(TOP_BAR).getByTestId('access-offline-notice')).toBeVisible();
      // The line's place, a status region, is there before anything is said, empty.
      await expect(cards(win).getByTestId('screens-said-place')).toHaveAttribute('role', 'status');
      await expect(cards(win).getByTestId('screens-said-place').getByTestId('screens-said')).toHaveCount(0);
      await stageOnFromItsCard(win);
      const line = noStageLine(win);
      const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1024 × 645, both lines`;
      await inTheCards(win, line, where);
      // Read out as it comes: its place is a status region, there before it came, holding it now.
      const place = cards(win).getByTestId('screens-said-place');
      await expect(place, where).toHaveAttribute('role', 'status');
      await expect(place.getByTestId('screens-said'), where).toHaveCount(1);
      await expect(access, where).toBeVisible();
      // Both whole: nothing in the top bar or the LIVE column cut short, over another or past its edge (fit.ts), nor
      // past the window's end.
      await expect
        .poll(() => homeFaults(win), { message: `${where}: what does not fit in their homes` })
        .toEqual([]);
      // Each in its short words, whole; the whole line read out and in its tooltip.
      const shown = await wordsWhole(line.getByTestId('screens-said-short'), CARDS_HOME);
      expect(shown.problems, `${where}: the screens’ line’s words in sight`).toEqual([]);
      expect(shown.text, where).toBe(NO_STAGE_SHORT);
      const offline = await wordsWhole(win.getByTestId('access-offline-short'), TOP_BAR);
      expect(offline.problems, `${where}: the access line’s words in sight`).toEqual([]);
      await expect(line.getByTestId('screens-said-text'), where).toHaveText(NO_STAGE_WHOLE);
      if (mode === 'pro')
        await expect(line.getByTestId('screens-said-set-up-stage'), where).toHaveText('Set up Stage screen…');
      else await expect(line.getByTestId('screens-said-set-up-stage'), where).toHaveCount(0);
      // The two never one over the other (the screens' line first, beside it, in the status bar until alpha.28.1): the
      // access line in the top bar, the screens' line under it at the LIVE column's foot.
      const a = await line.boundingBox();
      const b = await access.boundingBox();
      expect(
        a && b ? b.y + b.height <= a.y + 0.5 : false,
        `${where}: the access line above the screens’ line, apart`,
      ).toBe(true);
      // Its whole line in its tooltip, where the mouse rests on its words, come from elsewhere as a hand comes: Turn on
      // Stage was in Stage off's card where the line's card is now (alpha.28.1), so the pointer that pressed it rests on
      // the line already, and a move within it brings no pointer in (in the status bar the line came beside the button).
      await win.mouse.move(0, 0);
      await expect(win.locator('[role="tooltip"]')).toHaveCount(0);
      await line.getByTestId('screens-said-short').hover();
      await expect(win.locator('[role="tooltip"]'), where).toHaveText(NO_STAGE_WHOLE);
      await win.mouse.move(0, 0);
      await expect(win.locator('[role="tooltip"]')).toHaveCount(0);
      // Each button its own tooltip on keyboard focus (the release lead's alpha.25 item 40, in saidwords): Set up Stage
      // screen… says what it does, the X says Dismiss with the line. By the keyboard, from what is before them (the Help
      // switch was, in the status bar, until alpha.28.1): back from the X, then on.
      await line.getByRole('button', { name: 'Dismiss' }).focus();
      await win.keyboard.press('Shift+Tab');
      if (mode === 'pro') {
        await expect(line.getByTestId('screens-said-set-up-stage'), where).toBeFocused();
        await expect(win.locator('[role="tooltip"]'), where).toHaveText(
          'Set up Stage screen…: opens Screens, to give a display the Stage job',
        );
      }
      await win.keyboard.press('Tab');
      await expect(line.getByRole('button', { name: 'Dismiss' }), where).toBeFocused();
      await expect(win.locator('[role="tooltip"]'), where).toHaveText(`Dismiss: ${NO_STAGE_WHOLE}`);
      await win.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
      });
      await expect(win.locator('[role="tooltip"]')).toHaveCount(0);
      // Closed and said again (Stage on again with no Stage screen, Stage already on): nothing in the top bar, the strip
      // or the steady controls moves as it goes or comes, the access line among them.
      const withLine = await fixedParts(win);
      await line.getByRole('button', { name: 'Dismiss' }).click();
      await expect(said(win)).toHaveCount(0);
      expect(
        await fixedParts(win),
        `${where}: nothing in the top bar or the strip moved as the line went`,
      ).toEqual(withLine);
      const on = await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.screenSwitches.turn('stage', true),
      );
      expect(on.ok).toBe(true);
      await expect(line.getByTestId('screens-said-text')).toHaveText(NO_STAGE_WHOLE);
      expect(
        await fixedParts(win),
        `${where}: nothing in the top bar or the strip moved as the line came`,
      ).toEqual(withLine);
    } finally {
      await app.close();
    }
  });

/**
 * Everything that was the status bar's that does not fit at the window's size, in its home since alpha.28.1: fitFaults'
 * own in the top bar and the LIVE column (cut, cut short, over another, past its region; the live name alone may end in
 * “…”); the top bar needing more than
 * its width, or the access line past its end (cut at the window's edge); a status card wider than the LIVE column or
 * needing more than its own width; and Sound not a whole 24 px button inside its Audio row.
 */
const homeFaults = async (win: Page): Promise<string[]> => [
  ...(await fitFaults(win, [LIVE_NAME])).filter(
    (f) => f.startsWith('the header') || f.startsWith('the live column'),
  ),
  ...(await win.evaluate(() => {
    if (document.querySelector('footer[aria-label="Status"]')) return ['a status bar'];
    const header = document.querySelector<HTMLElement>('[data-header]');
    const place = document.querySelector<HTMLElement>('[data-testid="notice-place"]');
    if (!header || !place) return ['no top bar or no notices’ place'];
    const out: string[] = [];
    if (header.scrollWidth > header.clientWidth + 1)
      out.push(
        `the top bar's items need ${String(header.scrollWidth)} px of its ${String(header.clientWidth)}`,
      );
    const edge = header.getBoundingClientRect();
    const access = document.querySelector('[data-testid="access-offline-notice"]');
    if (access && access.getBoundingClientRect().width > 0) {
      const r = access.getBoundingClientRect();
      if (!header.contains(access) || r.right > edge.right + 0.5 || r.left < edge.left - 0.5)
        out.push(`the access line past the top bar's end (${r.right.toFixed(1)} > ${edge.right.toFixed(1)})`);
    }
    const column = place.getBoundingClientRect();
    for (const card of document.querySelectorAll<HTMLElement>(
      '[data-testid="status-cards"] [data-notice-card]',
    )) {
      const r = card.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const id = card.getAttribute('data-testid') ?? card.textContent.trim().slice(0, 30);
      if (r.left < column.left - 0.5 || r.right > column.right + 0.5)
        out.push(`${id} wider than the LIVE column`);
      if (card.scrollWidth > card.clientWidth + 1)
        out.push(`${id} needs ${String(card.scrollWidth)} px of its ${String(card.clientWidth)}`);
    }
    const sound = document.querySelector('[data-testid="sound-status"], [data-testid="sound-warning"]');
    const row = sound?.parentElement?.getBoundingClientRect();
    const r = sound?.getBoundingClientRect();
    // In the Sound desk it is a key as tall as those beside it, 24 px wide still where the desk is narrow (alpha.31, as
    // top-bar-and-tools/status-bar-review.spec.ts asks it).
    const desk = sound?.closest('.sound-desk')?.getBoundingClientRect();
    // Under 780 px of window all the desk's keys are 26 px tall (alpha.33, sound-desk.css: 8 px off the bar's line).
    const [wide, high] = !desk ? [24, 24] : [desk.width < 330 ? 24 : 28, window.innerHeight < 780 ? 26 : 28];
    if (!r || !row) out.push('no Sound on the Audio row');
    else if (
      r.width !== wide ||
      r.height !== high ||
      r.left < row.left - 0.5 ||
      r.right > row.right + 0.5 ||
      r.top < row.top - 0.5 ||
      r.bottom > row.bottom + 0.5
    )
      out.push(`Sound ${r.width.toFixed(2)} × ${r.height.toFixed(2)}, not whole in its row`);
    return out;
  })),
];

/** Audience and Stage turned as asked, from Pro Mode (Simple Mode only turns them on), then back in `mode`. */
async function switchesTo(
  win: Page,
  mode: 'pro' | 'simple',
  audience: boolean,
  stage: boolean,
): Promise<void> {
  if (mode === 'simple') {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
  }
  const now = await win.evaluate(() => (globalThis as PageGlobals).drashti.screenSwitches.get());
  for (const [which, on] of [
    ['audience', audience],
    ['stage', stage],
  ] as const) {
    if (now[which] === on) continue;
    const turned = await win.evaluate(
      ([w, o]) => (globalThis as PageGlobals).drashti.screenSwitches.turn(w, o),
      [which, on] as const,
    );
    expect(turned.ok).toBe(true);
  }
  if (mode === 'simple') {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
  }
  await expect(win.getByTestId('switch-off-audience')).toHaveCount(audience ? 0 : 1);
  await expect(win.getByTestId('switch-off-stage')).toHaveCount(stage ? 0 : 1);
}

/** One state of the sweep: what to do, then Audience, Stage and the line (none, Stage's, or a display's) after it. */
interface Step {
  act: 'switches' | 'dismiss' | 'stage on again';
  audience: boolean;
  stage: boolean;
  line: 'none' | 'no-stage' | 'set' | 'mirroring';
  /** How many of the screens' lines there are: 1, but for mirroring's beside another (alpha.31). */
  lines?: number;
}

/**
 * With no display set to Stage: Stage's line only while Stage is on. It closes as Stage goes off (the release lead's
 * call, 27 Nov 2026: it says Stage is on with no Stage screen, so it ends when that is no longer so; it had stayed,
 * beside Stage off, and at 1024 × 645 with Audience off too the bar ran some 30 px past the window's edge).
 */
const NO_STAGE_STEPS: Step[] = [
  { act: 'switches', audience: true, stage: false, line: 'none' },
  { act: 'switches', audience: false, stage: false, line: 'none' },
  { act: 'switches', audience: false, stage: true, line: 'no-stage' },
  { act: 'switches', audience: true, stage: true, line: 'no-stage' },
  { act: 'dismiss', audience: true, stage: true, line: 'none' },
  { act: 'switches', audience: false, stage: true, line: 'none' },
  { act: 'stage on again', audience: false, stage: true, line: 'no-stage' },
  { act: 'switches', audience: false, stage: false, line: 'none' },
  { act: 'switches', audience: true, stage: false, line: 'none' },
];

/** Two displays just plugged in (one the stage): their line stays as Audience and Stage go off and on. */
const SET2_STEPS: Step[] = [
  { act: 'switches', audience: true, stage: false, line: 'set' },
  { act: 'switches', audience: false, stage: false, line: 'set' },
  { act: 'switches', audience: false, stage: true, line: 'set' },
  { act: 'switches', audience: true, stage: true, line: 'set' },
  { act: 'switches', audience: true, stage: false, line: 'set' },
];

/**
 * One display plugged in (the audience picture), or the computer mirroring, with Stage on at the start: the line stays as
 * Audience goes off and Stage off (Stage on again would say Stage's line in its place: no screen is set to Stage; with
 * mirroring's, beside it: both can be read, alpha.31).
 */
const ONE_LINE_STEPS = (line: 'set' | 'mirroring'): { version: Step[]; access: Step[] } => ({
  version: [
    { act: 'switches', audience: true, stage: true, line },
    { act: 'switches', audience: false, stage: true, line },
  ],
  access: [
    { act: 'switches', audience: false, stage: true, line },
    { act: 'switches', audience: false, stage: false, line },
    { act: 'switches', audience: true, stage: false, line },
    ...(line === 'mirroring' ? BOTH_STEPS : []),
  ],
});
const BOTH_STEPS: Step[] = [
  { act: 'switches', audience: true, stage: true, line: 'no-stage', lines: 2 },
  { act: 'switches', audience: true, stage: true, line: 'mirroring', lines: 2 },
  { act: 'switches', audience: true, stage: false, line: 'mirroring' },
];

/** The pretend displays, set by themselves (screens-set-themselves.spec.ts). */
const AUTO = {
  DRASHTI_TEST_AUTO_SCREENS: 'pretend',
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_DISPLAY_CHANGES: '1',
  DRASHTI_TEST_DISPLAY_SERIALS: 'PJ-A,PJ-B',
};

/** Each step in turn, at 1024 × 645: the line as it should be, and everything that was the status bar's fitting. */
async function sweep(win: Page, mode: 'pro' | 'simple', steps: Step[], access: string): Promise<void> {
  for (const step of steps) {
    const where = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode, ${access}, Audience ${step.audience ? 'on' : 'off'}, Stage ${step.stage ? 'on' : 'off'}, ${step.act}, the line ${step.line}`;
    if (step.act === 'dismiss') await said(win).getByRole('button', { name: 'Dismiss' }).click();
    else if (step.act === 'stage on again') {
      // On again, Stage already on: said again.
      const on = await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.screenSwitches.turn('stage', true),
      );
      expect(on.ok, where).toBe(true);
    } else await switchesTo(win, mode, step.audience, step.stage);
    if (step.line === 'none') await expect(said(win), where).toHaveCount(0);
    else {
      const line = win.locator(`[data-testid="screens-said"][data-kind="${step.line}"]`);
      await expect(line, where).toBeVisible();
      await inTheCards(win, line, where, step.lines);
      // Its words in sight, whole. With Audience off in a window under 1280 px wide they give way (its icon and
      // buttons stay, the whole line in its tooltip and read out), so the bar's items all fit, on the lines that keep
      // an action button (Pro Mode's Stage line and set lines) and on Simple Mode's set lines (news only: the screens
      // set themselves up). Stage's line in Simple Mode and mirroring in both modes keep their words (saidwords, lead
      // 2's (C): the warnings that matter; an icon and an X alone would not say what the line is).
      const short = line.getByTestId('screens-said-short');
      const givesWay = step.line === 'set' || (step.line === 'no-stage' && mode === 'pro');
      if (step.audience || !givesWay)
        expect((await wordsWhole(short, CARDS_HOME)).problems, where).toEqual([]);
      else await expect(short, where).toBeHidden();
      await expect(line.getByTestId('screens-said-text'), where).not.toBeEmpty();
    }
    await expect
      .poll(() => homeFaults(win), { message: `${where}: what does not fit in its home` })
      .toEqual([]);
  }
}

/** The sweep's lines: Stage's (no display), two displays', one display's, and mirroring's. */
const KINDS = {
  'no-stage': { name: 'Stage’s line', env: STAGE_OFF, plug: 0 },
  set2: { name: 'two displays’ line', env: { ...STAGE_OFF, ...AUTO }, plug: 2 },
  set1: { name: 'one display’s line', env: AUTO, plug: 1 },
  mirroring: {
    name: 'mirroring’s line',
    env: { ...AUTO, DRASHTI_TEST_MIRRORED_ONTO: 'PLACEHOLDER PJ' },
    plug: 0,
  },
} as const;

for (const mode of ['pro', 'simple'] as const)
  for (const kind of ['no-stage', 'set2', 'set1', 'mirroring'] as const)
    test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1024 × 645, ${KINDS[kind].name}: Audience on and off × Stage on and off × the line × the access line, everything that was the status bar’s fits in its home, nothing cut at the top bar’s end, Sound whole${kind === 'no-stage' ? '; Stage’s line closes as Stage goes off' : ''}${(mode === 'simple' && kind === 'no-stage') || kind === 'mirroring' ? '; its short words kept with Audience off (a warning with no action button)' : ''}`, async () => {
      test.setTimeout(180_000);
      const { app, access: list } = await launchApp({ ...QUICK, ...KINDS[kind].env });
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await slideUp(win);
        await sizeOperatorWindow(app, win, CI_WINDOW);
        if (KINDS[kind].plug > 0)
          await app.evaluate((_electron, n) => {
            (globalThis as { drashtiTestDisplays?: (n: number) => void }).drashtiTestDisplays?.(n);
          }, KINDS[kind].plug);
        if (kind === 'set2') {
          await expect(said(win).getByTestId('screens-said-text')).toHaveText(
            '“Extra display 1” shows the audience picture, and “Extra display 2” the stage.',
          );
          await expect(said(win).getByTestId('screens-said-short')).toHaveText('2 new screens set up');
        }
        if (kind === 'set1') {
          await expect(said(win).getByTestId('screens-said-text')).toHaveText(
            '“Extra display 1” shows the audience picture.',
          );
          await expect(said(win).getByTestId('screens-said-short')).toHaveText('New screen set up');
        }
        if (kind === 'mirroring') await expect(said(win)).toHaveAttribute('data-kind', 'mirroring');
        const steps =
          kind === 'no-stage'
            ? { version: NO_STAGE_STEPS, access: NO_STAGE_STEPS }
            : kind === 'set2'
              ? { version: SET2_STEPS, access: SET2_STEPS }
              : ONE_LINE_STEPS(kind === 'set1' ? 'set' : 'mirroring');
        await sweep(win, mode, steps.version, 'the version showing');
        // The list stops answering: "No access list" in the top bar, and the same again.
        stopAnswering(list);
        await expect(win.getByTestId('access-offline-notice')).toBeVisible({ timeout: 30_000 });
        await sweep(win, mode, steps.access, 'No access list showing');
      } finally {
        await app.close();
      }
    });
