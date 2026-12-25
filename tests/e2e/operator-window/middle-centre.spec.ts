import { DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from '../helpers/a11y';
import {
  closeLibrary,
  launchApp,
  NO_PLACEHOLDERS,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { KIRTAN, PICTURE, PLAYLIST, setUpPlaceholderShow, WELCOME } from '../helpers/shows/placeholder-show';
import { openPanel } from '../sabha-flow/sabha-flow';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The middle's places lined up (alpha.27, ui-centre11, the owner's "i still see a lot of UI mis-center in the app" of 9
 * Dec). Measured on rc6: Start here's drawn parts (the lamp's stem to step 3) sat 14 px under the middle's centre, the
 * 72 px lamp drawn 28 px down its box; at 1024 × 645 its steps' words were squeezed to two to four lines beside their
 * buttons; a presentation's slides' heading with an Arrangement ended its name "Placehold…" at 1280 × 720 with the ⋯
 * menu alone on a second row (at 1024 × 645 on a third); the Sabha flow's "No Sabha flow yet" sat at its panel's top;
 * the open playlist's timing line began under its icon, 22 px left of its name; a chosen row's trash sat on its
 * name's line, 7.5 px above its live dot and picture; and an empty place's lamp (ui/panels/States.tsx) was drawn 17 px under
 * its padding, the Library's "The library is empty" 8.6 px under its sheet's centre. Each is pinned here, by what is
 * drawn (a lamp's strokes, not its box), in Black (the appearance does not move any of it).
 */

const OWNERS_WINDOW = { width: 1410, height: 900 } as const;
const SIZES = [
  CI_WINDOW,
  { width: 1280, height: 720 },
  OWNERS_WINDOW,
  { width: 1920, height: 1080 },
] as const;
const at = (size: { width: number; height: number }) => `${String(size.width)} × ${String(size.height)}`;

/** Laid out after a size change: three frames, then every animation finished. */
async function laidOut(win: Page): Promise<void> {
  await win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }),
  );
  await settled(win);
}

/**
 * Where a place's drawn parts sit in what can be seen of it: their middle against the place's (up and down, and across),
 * and whether the place scrolls (then its top must be in sight instead). A lamp's strokes count by their geometry and
 * half their width; its wisp of smoke (gone once the place has arrived) does not count.
 */
const drawnIn = (win: Page, placeId: string) =>
  win.evaluate((id) => {
    const place = document.querySelector(`[data-testid="${id}"]`);
    if (!place) throw new Error(`no ${id}`);
    const p = place.getBoundingClientRect();
    const top = Math.max(p.top, 0);
    const bottom = Math.min(p.bottom, window.innerHeight);
    let inkTop = Infinity;
    let inkBottom = -Infinity;
    let inkLeft = Infinity;
    let inkRight = -Infinity;
    for (const el of place.querySelectorAll('path, h2, p, li, button')) {
      if (el.classList.contains('lamp-wisp') || getComputedStyle(el).display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 && r.height < 1) continue;
      // The empty room round words drawn in a metal of their own (Today's greeting) is not drawn.
      const cs = getComputedStyle(el);
      const room = (side: 'Top' | 'Right' | 'Bottom' | 'Left') =>
        el.matches('h2, p') ? Number.parseFloat(cs[`padding${side}`]) : 0;
      const half =
        el instanceof SVGGeometryElement
          ? (Number.parseFloat(getComputedStyle(el).strokeWidth || '0') *
              (el.ownerSVGElement?.getScreenCTM()?.a ?? 1)) /
            2
          : 0;
      inkTop = Math.min(inkTop, r.top - half + room('Top'));
      inkBottom = Math.max(inkBottom, r.bottom + half - room('Bottom'));
      inkLeft = Math.min(inkLeft, r.left - half + room('Left'));
      inkRight = Math.max(inkRight, r.right + half - room('Right'));
    }
    return {
      down: (inkTop + inkBottom) / 2 - (top + bottom) / 2,
      across: (inkLeft + inkRight) / 2 - (p.left + p.right) / 2,
      scrolls: place.scrollHeight > place.clientHeight + 1,
      topInSight: inkTop >= top - 0.5,
    };
  }, placeId);

/** Each Start here step: its title on one line, and its button beside its words or wholly under them. */
const stepsLaidOut = (win: Page) =>
  win.getByTestId('start-step').evaluateAll((steps) =>
    steps.map((step) => {
      const title = step.querySelector('span.block.font-medium');
      const button = step.querySelector('button')?.getBoundingClientRect();
      const words = title?.parentElement?.getBoundingClientRect();
      if (!title || !button || !words) throw new Error('a step without its title, words or button');
      const range = document.createRange();
      range.selectNodeContents(title);
      const lines = new Set(
        [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)),
      ).size;
      const beside = Math.abs(button.top + button.height / 2 - (words.top + words.height / 2)) <= 0.5;
      const under = button.top >= words.bottom - 0.5;
      return { title: title.textContent, titleLines: lines, placed: beside || under };
    }),
  );

test('Start here: what is drawn is centred in the middle where it fits, from its top where it does not; its steps’ titles on one line, their buttons beside or under their words', async () => {
  const { app } = await launchApp({ ...NO_PLACEHOLDERS, DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(win.getByTestId('start-here')).toBeVisible();
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    // Since the alpha.28 UI pass (P8) the steps stand in Today, the place centred in the middle.
    const drawn = await drawnIn(win, 'today');
    if (drawn.scrolls) expect.soft(drawn.topInSight, `${at(size)}: its top in sight`).toBe(true);
    else {
      // Rc6: 14 px low at 1280 × 720 and 1920 × 1080.
      expect
        .soft(Math.abs(drawn.down), `${at(size)}: centred up and down (${drawn.down.toFixed(1)} px)`)
        .toBeLessThanOrEqual(1);
      expect.soft(Math.abs(drawn.across), `${at(size)}: centred across`).toBeLessThanOrEqual(1);
    }
    // Rc6 at 1024 × 645: "Make this week’s / playlist" and "The screens set / themselves" on two lines.
    for (const step of await stepsLaidOut(win)) {
      expect.soft(step.titleLines, `${at(size)}: “${step.title}” on one line`).toBe(1);
      expect.soft(step.placed, `${at(size)}: “${step.title}”'s button beside or under its words`).toBe(true);
    }
  }
  // The Sabha flow with no PDF chosen: its empty place centred in the panel's body, as the Library's is in its own
  // (rc6: 175 px above the middle, at the body's top). By its box: its icon's strokes sit 1.4 px down their own box.
  const panel = await openPanel(win);
  await expect(panel.getByTestId('flow-empty')).toBeVisible();
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    const [body, empty] = await Promise.all([
      panel.getByTestId('sabha-flow-body').boundingBox(),
      panel.getByTestId('flow-empty').boundingBox(),
    ]);
    if (!body || !empty) throw new Error('the flow panel’s body or its empty place is not drawn');
    const off = empty.y + empty.height / 2 - (body.y + body.height / 2);
    if (empty.height > body.height)
      expect
        .soft(empty.y, `${at(size)}: the flow's empty place, its top in sight`)
        .toBeGreaterThanOrEqual(body.y - 0.5);
    else
      expect
        .soft(Math.abs(off), `${at(size)}: the flow's empty place centred (${off.toFixed(1)} px)`)
        .toBeLessThanOrEqual(1);
  }
  await app.close();
});

/**
 * Each of the window's empty places now in sight (ui/panels/States.tsx's EmptyState with `lamp`): its words, how much more room
 * its drawn parts have above them than below them inside its padding (none where its box fits them, and none where its
 * box is taller and centres them), and where they sit in the box it is in (as for drawnIn). Their unlit lamp, drawn
 * 212/544 of its size down its box, was measured by its strokes; since 11 Dec 2026 (the owner, of that diya: "Both of
 * those") each shows its own icon, measured by its box, as an icon is drawn on its grid (its margin on every side);
 * since 12 Dec 2026 (alpha.28 UI P2, welcome audit E0a/E0c) its icon sits on a tile, the top of what is drawn, and its
 * title is a heading (re-pinned exactly: the tile for the icon, the heading for its words).
 * Since 25 Dec 2026 a line figure may stand in the tile's place (ui/drawing/LineFigure.tsx): measured by its box too, and how far
 * its middle is beside the title's under it (`aside`). In a short room it goes first, and only it may: the title is the
 * top of what is drawn then.
 */
const lampPlaces = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.lamp-empty')]
      // Not the motion warm-up's hidden copy (ui/panels/structure-warm-up.tsx): its lamp is its own.
      .filter(
        (empty) =>
          !empty.closest('[data-chip-warm-up]') &&
          empty.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          empty.getBoundingClientRect().height > 0,
      )
      .map((empty) => {
        const e = empty.getBoundingClientRect();
        const cs = getComputedStyle(empty);
        let lampTop = Infinity;
        let inkBottom = -Infinity;
        for (const el of empty.querySelectorAll(':scope > [data-empty-tile], p, div')) {
          const r = el.getBoundingClientRect();
          if (r.width < 1 && r.height < 1) continue;
          if (el.hasAttribute('data-empty-tile')) lampTop = Math.min(lampTop, r.top);
          else inkBottom = Math.max(inkBottom, r.bottom);
        }
        const title = empty.querySelector('[data-empty-title]');
        const words = title?.getBoundingClientRect();
        const figure = empty.querySelector(':scope > [data-line-figure]');
        const drawn = figure?.getBoundingClientRect();
        if (figure && getComputedStyle(figure).display === 'none') lampTop = words?.top ?? Infinity;
        const place = empty.parentElement;
        if (!place || lampTop === Infinity) throw new Error('an empty place without its icon or its place');
        const p = place.getBoundingClientRect();
        const top = Math.max(p.top, 0);
        const bottom = Math.min(p.bottom, window.innerHeight);
        return {
          title: title?.textContent,
          // Null where no figure is drawn.
          aside:
            drawn && words && drawn.width > 0
              ? {
                  by: (drawn.left + drawn.right - words.left - words.right) / 2,
                  above: words.top - drawn.bottom,
                }
              : null,
          uneven:
            lampTop -
            (e.top + Number.parseFloat(cs.paddingTop)) -
            (e.bottom - Number.parseFloat(cs.paddingBottom) - inkBottom),
          down: (lampTop + inkBottom) / 2 - (top + bottom) / 2,
          scrolls: place.scrollHeight > place.clientHeight + 1,
          topInSight: lampTop >= top - 0.5,
        };
      }),
  );

test('an empty place’s icon (its unlit lamp until 11 Dec 2026): what is drawn sits evenly in its box, and the Library’s “The library is empty” is centred in its sheet', async () => {
  const { app } = await launchApp({ ...NO_PLACEHOLDERS, DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(win.getByText('No playlists yet')).toBeVisible();
  const sheet = await openLibrary(win);
  await expect(sheet.getByText('The library is empty')).toBeVisible();
  let figures = 0;
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    const places = await lampPlaces(win);
    expect(places.map((p) => p.title)).toContain('The library is empty');
    for (const place of places) {
      // Rc6: 17.1 px more above (the 44 px lamp drawn 212/544 of its size down its box). Its box fits it ("No
      // playlists yet") or is the sheet's height and centres it ("The library is empty").
      expect
        .soft(
          Math.abs(place.uneven),
          `${at(size)}: “${String(place.title)}” evenly in its box (${place.uneven.toFixed(1)} px more above)`,
        )
        .toBeLessThanOrEqual(1);
      if (place.aside) {
        const { by, above } = place.aside;
        const figure = `${at(size)}: “${String(place.title)}”, its line figure`;
        figures += 1;
        expect
          .soft(Math.abs(by), `${figure} evenly over the title (${by.toFixed(1)} px)`)
          .toBeLessThanOrEqual(1);
        expect.soft(above, `${figure} clear of it`).toBeGreaterThanOrEqual(0);
      }
      if (place.title !== 'The library is empty') continue;
      if (place.scrolls)
        expect.soft(place.topInSight, `${at(size)}: the Library's empty place, its top in sight`).toBe(true);
      // Rc6: 8.6 px low.
      else
        expect
          .soft(
            Math.abs(place.down),
            `${at(size)}: the Library's empty place centred (${place.down.toFixed(1)} px)`,
          )
          .toBeLessThanOrEqual(1);
    }
  }
  expect(figures, 'a line figure drawn at one size at least').toBeGreaterThan(0);
  await app.close();
});

/** The slides' heading: how many rows its parts take, its name cut or not, Edit slides and ⋯ on one row. */
const slidesHeading = (win: Page) =>
  win
    .getByTestId('slide-grid')
    .locator('[data-strip]')
    .first()
    .evaluate((strip) => {
      const middles = [...strip.querySelectorAll('h2, button, select, label')]
        .map((p) => p.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => Math.round(r.top + r.height / 2));
      const name = strip.querySelector('h2 [title]') ?? strip.querySelector('h2');
      const edit = strip.querySelector('[data-testid="edit-slides"]')?.getBoundingClientRect();
      const menu = strip.querySelector('[data-testid="presentation-menu"]')?.getBoundingClientRect();
      if (!name || !edit || !menu) throw new Error('the heading without its name, Edit slides or ⋯');
      const s = strip.getBoundingClientRect();
      return {
        rows: new Set(middles).size,
        nameCut: name.scrollWidth > name.clientWidth + 1,
        editAndMenu: Math.abs(edit.top + edit.height / 2 - (menu.top + menu.height / 2)),
        menuInside: menu.right <= s.right + 0.5 && menu.left >= s.left - 0.5,
      };
    });

test('a presentation’s slides’ heading with an Arrangement: its name whole where there is room, Edit slides and ⋯ never apart; the open playlist’s timing line under its name', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  const sheet = await openLibrary(win);
  await sheet.getByTestId('presentation-row').filter({ hasText: KIRTAN }).first().click();
  await closeLibrary(win);
  const grid = win.getByTestId('slide-grid');
  await expect(grid.getByRole('heading', { level: 2 })).toHaveText(KIRTAN);
  await expect(grid.getByTestId('arrangement')).toBeVisible();
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    const heading = await slidesHeading(win);
    // Rc6 at 1280 × 720: "Placehold…", the ⋯ menu alone on a second row.
    expect.soft(heading.editAndMenu, `${at(size)}: Edit slides and ⋯ on one row`).toBeLessThanOrEqual(0.5);
    expect.soft(heading.menuInside, `${at(size)}: ⋯ inside the heading`).toBe(true);
    if (size.width >= 1280) expect.soft(heading.nameCut, `${at(size)}: “${KIRTAN}” whole`).toBe(false);
    // At most two rows where there is room for the name beside its View; three only at CI's 1024 (name, Arrangement,
    // Edit slides with ⋯).
    expect
      .soft(heading.rows, `${at(size)}: the heading's rows`)
      .toBeLessThanOrEqual(size.width >= 1280 ? 2 : 3);
  }
  // The full HD window: one row, as before.
  expect((await slidesHeading(win)).rows).toBe(1);

  // A presentation without one (middle-help.spec.ts's case): still one row at CI's window.
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const again = await openLibrary(win);
  await again.getByTestId('presentation-row').filter({ hasText: WELCOME }).first().click();
  await closeLibrary(win);
  await expect(grid.getByRole('heading', { level: 2 })).toHaveText(WELCOME);
  await laidOut(win);
  expect.soft((await slidesHeading(win)).rows, `${at(CI_WINDOW)}: ${WELCOME}'s heading on one row`).toBe(1);

  // The open playlist: its timing line starts under its name (rc6: under its icon, 22 px to the left).
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await expect(win.getByTestId('playlist-totals')).toBeVisible();
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    const [totals, title] = await Promise.all([
      win.getByTestId('playlist-totals').boundingBox(),
      win.getByTestId('playlist-title').boundingBox(),
    ]);
    expect
      .soft(Math.abs((totals?.x ?? 0) - (title?.x ?? -9)), `${at(size)}: the timing line under the name`)
      .toBeLessThanOrEqual(0.5);
  }
  // A row chosen and up (one click puts the picture up): its trash on the row's middle, with its live dot and picture
  // (rc6: on the name's line, 7.5 px above them in its two-line row). In the list; the grid and cards keep the corner.
  const pictureRow = win
    .getByTestId('open-playlist')
    .locator('[data-item-row]')
    .filter({ has: win.getByTestId('playlist-item').filter({ hasText: PICTURE }) });
  await pictureRow.getByTestId('playlist-item').click();
  await expect(pictureRow.getByTestId('playlist-item')).toHaveAttribute('data-live', 'true');
  await expect(pictureRow.getByTestId('row-delete')).toBeVisible();
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    const [row, trash] = await Promise.all([
      pictureRow.getByTestId('playlist-item').boundingBox(),
      pictureRow.getByTestId('row-delete').boundingBox(),
    ]);
    if (!row || !trash) throw new Error('the picture row or its trash is not drawn');
    const off = trash.y + trash.height / 2 - (row.y + row.height / 2);
    expect
      .soft(Math.abs(off), `${at(size)}: the trash on the row's middle (${off.toFixed(1)} px)`)
      .toBeLessThanOrEqual(0.5);
    expect
      .soft(trash.x + trash.width, `${at(size)}: the trash inside its row`)
      .toBeLessThanOrEqual(row.x + row.width + 0.5);
  }
  await app.close();
});

/**
 * A list's first drawn row's first button, focused from the keyboard with the list at its top (or where it is, with
 * `atTop` false): whether its ring is drawn, how wide, how far it reaches, and how much of it the list cuts off (the
 * list's client box clips what overflows it). The ring is drawn 2 px out as the window draws it, or inside the row where
 * the row runs to its scroller's end (alpha.29: the playlists' column's lists before a straddling line, the Library's
 * presentations among them, arrangement-left.css; the lead's ruling of 16 Dec, 2868ffbfcc). Its cut is read from its
 * outer edge either way.
 */
const firstRingCut = (win: Page, listId: string, atTop = true) =>
  win.evaluate(
    ([id, toTop]) => {
      const list = document.querySelector(`[data-testid="${id}"]`);
      const button = list?.querySelector('li button');
      if (!list || !(button instanceof HTMLElement)) throw new Error(`no ${id}, or no row in it`);
      if (toTop) list.scrollTop = 0;
      button.focus({ preventScroll: true, focusVisible: true });
      const cs = getComputedStyle(button);
      const reach = Number.parseFloat(cs.outlineOffset) + Number.parseFloat(cs.outlineWidth);
      const r = button.getBoundingClientRect();
      const l = list.getBoundingClientRect();
      const left = l.left + list.clientLeft;
      const top = l.top + list.clientTop;
      const cut = Math.max(
        0,
        top - (r.top - reach),
        left - (r.left - reach),
        r.right + reach - (left + list.clientWidth),
      );
      const ring = button.matches(':focus-visible') && cs.outlineStyle !== 'none';
      const width = Number.parseFloat(cs.outlineWidth) || 0;
      button.blur();
      return { ring, width, reach, cut };
    },
    [listId, atTop] as const,
  );

test('the Library’s first rows, presentations and media, show their whole focus ring at the list’s top', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  // Their rows are placed from the list's top edge, which clips what overflows it (rc6: the first row's ring, 4 px
  // out, was cut 3 px there).
  const sheet = await openLibrary(win);
  await win.keyboard.press('Shift');
  for (const [tab, list] of [
    ['Presentations', 'presentation-list'],
    ['Media', 'media-list'],
  ] as const) {
    await sheet.getByRole('tab', { name: tab }).click();
    await expect(sheet.getByTestId(list).locator('li button').first()).toBeVisible();
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      await laidOut(win);
      const ring = await firstRingCut(win, list);
      expect.soft(ring.ring, `${at(size)}: ${tab}' first row's ring drawn`).toBe(true);
      // Shown where it is drawn at least 2 px wide, inside the row or out, as middle-help.spec.ts and a27-ui-top-lines
      // read a ring (the lead's ruling of 16 Dec): the presentations' is drawn inside, the media's 2 px out.
      expect
        .soft(ring.width, `${at(size)}: ${tab}' ring at least 2 px wide, inside or out`)
        .toBeGreaterThanOrEqual(2);
      expect
        .soft(ring.cut, `${at(size)}: ${tab}' first row's ring whole (${ring.cut.toFixed(1)} px cut)`)
        .toBeLessThanOrEqual(0.5);
    }
  }
  await app.close();
});

test('the first presentation, chosen again with the list scrolled to its end, comes back with its whole focus ring', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const sheet = await openLibrary(win);
  const list = sheet.getByTestId('presentation-list');
  const rows = list.getByTestId('presentation-row');
  await expect(rows.first()).toBeVisible();
  const before = Number(await list.getAttribute('data-count'));
  // Enough presentations for the list to scroll in the CI window.
  await win.evaluate(async () => {
    const { library } = (globalThis as PageGlobals).drashti;
    for (let i = 1; i <= 16; i++) {
      const made = await library.newFromWords(
        `Placeholder scrolled ${String(i)}`,
        'Placeholder scrolled line',
      );
      if (!made.ok) throw new Error(made.message);
    }
  });
  await expect(list).toHaveAttribute('data-count', String(before + 16));
  await laidOut(win);
  expect(await list.evaluate((ul) => ul.scrollHeight - ul.clientHeight)).toBeGreaterThan(200);
  // The first one chosen, the list scrolled to its end, a lower one added and taken away again (Cmd/Ctrl-click):
  // the first is the chosen one again, and the list brings it back into view.
  await rows.first().click();
  await list.evaluate((ul) => {
    ul.scrollTop = ul.scrollHeight;
  });
  await expect.poll(() => list.evaluate((ul) => ul.scrollTop)).toBeGreaterThan(200);
  await laidOut(win);
  await rows.last().click({ modifiers: ['ControlOrMeta'] });
  await expect(sheet.getByTestId('chosen-bar')).toContainText('2 presentations chosen');
  await rows.last().click({ modifiers: ['ControlOrMeta'] });
  await expect.poll(() => list.evaluate((ul) => ul.scrollTop)).toBeLessThan(60);
  await laidOut(win);
  await win.keyboard.press('Shift');
  // Rc6 with pass 2's room above the first row: scrolled to 4, past that room, the ring cut 3 px.
  const ring = await firstRingCut(win, 'presentation-list', false);
  expect(ring.ring, 'the first row’s ring drawn').toBe(true);
  expect(ring.cut, `the first row’s ring whole (${ring.cut.toFixed(1)} px cut)`).toBeLessThanOrEqual(0.5);
  await app.close();
});

test('a slide’s words and its name, cut with “…” where they are long, are whole on hover, as Truncate’s are', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  const sheet = await openLibrary(win);
  await sheet.getByTestId('presentation-row').filter({ hasText: KIRTAN }).first().click();
  await closeLibrary(win);
  // Rc6: no title, the slide row's own name only for a screen reader.
  const whole = async (part: Locator) => {
    await expect(part.first()).toBeVisible();
    for (const words of await part.all())
      await expect(words).toHaveAttribute('title', (await words.textContent()) ?? '');
  };
  // Alone, its slides say their own words: the name stands above them (alpha.31).
  const grid = win.getByTestId('slide-grid');
  await whole(grid.getByTestId('slide-line'));
  await expect(grid.getByTestId('slide-label').first()).toBeHidden();
  // In a playlist, where several presentations stand together, the name stands under the words.
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  const open = win.getByTestId('open-playlist');
  await whole(open.getByTestId('slide-line'));
  await whole(open.getByTestId('slide-label'));
  await app.close();
});

test('an open playlist’s Shuffled line starts under its name, as its timing line does, in Pro and Simple Mode', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await win.getByRole('button', { name: 'Playlist actions' }).click();
  await win.getByRole('menuitemcheckbox', { name: 'Shuffle', exact: true }).click();
  const options = win.getByTestId('playlist-play-options');
  await expect(options).toHaveText('Shuffled');
  const startsAt = () =>
    options.evaluate((p) => {
      const range = document.createRange();
      range.selectNodeContents(p);
      const title = document.querySelector('[data-testid="playlist-title"]')?.getBoundingClientRect();
      if (!title) throw new Error('no playlist title');
      return range.getBoundingClientRect().left - title.left;
    });
  for (const mode of ['pro', 'simple'] as const) {
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
    await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
    for (const size of [CI_WINDOW, { width: 1920, height: 1080 }]) {
      await sizeOperatorWindow(app, win, size);
      await laidOut(win);
      // Rc6: under the header's icon, 22 px to the left.
      const off = await startsAt();
      expect
        .soft(Math.abs(off), `${mode}, ${at(size)}: Shuffled under the name (${off.toFixed(1)} px)`)
        .toBeLessThanOrEqual(0.5);
    }
  }
  await app.close();
});
