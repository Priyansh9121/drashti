import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { manualChapter } from '../../../src/shared/help/manual';
import { ACTIVE_LAYOUTS } from '../helpers/seeing/approved-appearance-axis';
import { PANEL_HELP } from '../../../src/shared/help/panel-help';
import { NETWORK_ENV, networkOn } from '../helpers/shows/devices';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { helpOn, settledRead } from '../helpers/help';
import { makeTestImage } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The operator window's edges line up (alpha.27, ui-top11; the owner, 9 Dec: "i still see a lot of UI mis-center in the
 * app. please fix all UI issues"). In the left column: the Library and Sabha flow pills start and end where the playlist
 * rows and the wallpapers' tiles do, their icons on the Playlists and Wallpapers headings' icon line; each strip's last
 * part ends on that same right edge and is New or Import… itself, its ? (or the ?'s held room) before it (call C); each
 * strip's heading and button share a centre. In the top bar and the status bar every part shares the bar's centre, the
 * screens' summary and Sound are centred in their held slots, and the calendar's held slot is after Help (call B); the
 * top bar's group's buttons all as tall, Audience and Stage too. In
 * Pro (Help off and on) and Simple Mode, with a playlist and a wallpaper, at CI's 1024 × 645 and at 1280 × 720; the
 * status bar again where its words show (from 1536 px), drawn at half size.
 *
 * alpha.29, Pro Mode (the Console arrangement, 68105b6ba): the wallpapers are chosen in a picker from the Wallpaper row
 * at the column's foot, in the tiles' place (781956238, 33ed72189; ui29 CHANGES-29.md Layout §5, design-zones/BUILD-SPEC.md
 * §1b), so the column has one heading (Playlists) and the row starts where the rows do; and the date is the top bar's
 * Calendar button, right after the name, its icon alone in alpha.28.1's 24 px box below 1100 px and its words beside it
 * from there (badcdf7ba; CHANGES-29.md Layout §3, "The date is the Calendar button"; PARITY-PHOTOS.md row 5). Where its
 * list column is under 220 px (CI's 1024 × 645), the pills draw their words alone (781956238; BUILD-SPEC.md §1a). Simple
 * Mode keeps alpha.28's column and top bar (CHANGES-29.md Layout §9).
 * alpha.31, Pro Mode (the owner's approved picture, 22 Dec 2026): a column's heading is its words alone, no icon, and the
 * Library and Sabha flow switch is two halves of one tray with each one's icon and words in the middle of its half. So
 * the heading's words start on the line the rows' own words or icons start on, the tray runs from the rows' edge to their
 * edge with its halves 3 px inside it all round, and each half's contents are centred in it.
 * Placeholder content only.
 */

const SIZES = [CI_WINDOW, { width: 1280, height: 720 }] as const;

/** Every box this test lines up, as numbers (CSS px). */
const lines = (win: Page) =>
  win.evaluate(() => {
    const seen = (el: Element) => el.getClientRects().length > 0;
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, middle: r.top + r.height / 2 };
    };
    const name = (el: Element) =>
      el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 24);
    const column = document.querySelector('[data-left-column]');
    const pills = ['library-button', 'sabha-flow-button'].map((id) =>
      column?.querySelector(`[data-testid="${id}"]`),
    );
    const strips = [...(column?.querySelectorAll('[data-strip]') ?? [])].filter(seen);
    // What an element draws, from its first icon or letter to its last.
    const drawnIn = (el: Element) => {
      const drawn = [...el.querySelectorAll('svg')].filter(seen).map((svg) => svg.getBoundingClientRect());
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim() || n.parentElement?.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        drawn.push(...[...range.getClientRects()].filter((r) => r.width > 0.5));
      }
      return { left: Math.min(...drawn.map((r) => r.left)), right: Math.max(...drawn.map((r) => r.right)) };
    };
    const header = document.querySelector('[data-header]');
    const headerParts = header
      ? [
          ...header.querySelectorAll(
            'h1, [data-badge], [data-testid="live-text"], [data-top-group], span.w-px, button:not([data-what-is-this])',
          ),
        ].filter(seen)
      : [];
    // The calendar's held room (call B's, the status bar's until alpha.28.1): last of Pro Mode's left column's space
    // buttons, after Sabha flow, and in Simple Mode's top bar after the screens' count; 24 px square, on their line,
    // drawn or not, so its coming moves nothing.
    const held = '[data-testid="today-calendar"], [data-testid="today-calendar-room"]';
    const today = column?.querySelector(held) ?? null;
    const inTopBar = header?.querySelector(held) ?? null;
    const room = (today ?? inTopBar)?.getBoundingClientRect();
    // alpha.29's arranged top bar (Pro Mode): the Calendar button itself, always drawn, after the name.
    const arranged = header?.hasAttribute('data-header-arranged') === true;
    const before = (
      arranged
        ? header.querySelector('.arrangement-header-brand')
        : today
          ? column?.querySelector('[data-testid="sabha-flow-button"]')
          : header?.querySelector('[data-testid="screens-summary"]')
    )?.getBoundingClientRect();
    const calendarHeld =
      (today === null) !== (inTopBar === null) &&
      room !== undefined &&
      before !== undefined &&
      (arranged
        ? inTopBar?.getAttribute('data-testid') === 'today-calendar' &&
          (innerWidth >= 1100 ? room.width > 24.5 : Math.abs(room.width - 24) <= 0.5)
        : Math.abs(room.width - 24) <= 0.5) &&
      Math.abs(room.height - 24) <= 0.5 &&
      room.left >= before.right &&
      Math.abs(room.top + room.height / 2 - (before.top + before.height / 2)) <= 0.5;
    // The screens' count (the top bar's since alpha.28.1) and Sound (LIVE's Audio row's): what each draws centred in its
    // own 24 px box (its centre against the middle of what is drawn in it: the icon or the digits).
    const slotted = header
      ? [
          ...document.querySelectorAll(
            '[data-testid="screens-summary"], [data-testid="sound-status"], [data-testid="sound-warning"]',
          ),
        ]
          .filter(seen)
          .map((el) => {
            const own = el.getBoundingClientRect();
            const drawn = drawnIn(el);
            return { name: name(el), off: (drawn.left + drawn.right) / 2 - (own.left + own.width / 2) };
          })
      : [];
    // The top bar's group (Pro Mode): each of its buttons' heights.
    const groupHeights = [
      ...(header?.querySelectorAll('[data-top-group] button:not([data-what-is-this])') ?? []),
    ]
      .filter(seen)
      .map((b) => ({ name: name(b), height: b.getBoundingClientRect().height }));
    return {
      groupHeights,
      pills: pills.flatMap((p) => {
        const icon = p?.querySelector('svg');
        return p && seen(p)
          ? [{ ...box(p), icon: icon && seen(icon) ? (box(icon)?.left ?? null) : null, drawn: drawnIn(p) }]
          : [];
      }),
      // The headings' words and the rows' own first icon or letter (Pro Mode since alpha.31).
      headingWords: [...(column?.querySelectorAll('[data-strip] h2') ?? [])]
        .filter(seen)
        .map((h) => drawnIn(h).left),
      rowWords: [...(column?.querySelectorAll('[data-testid="playlist-node"]') ?? [])]
        .filter(seen)
        .map((row) => drawnIn(row).left),
      // alpha.29, Pro Mode: a list column under 220 px draws its pills' words alone (781956238; ui29 design-zones/
      // BUILD-SPEC.md §1a "Narrow columns").
      listNarrow:
        (document.querySelector('.arrangement-list-column')?.getBoundingClientRect().width ?? 220) < 220,
      rows: [...(column?.querySelectorAll('[data-testid="playlist-node"]') ?? [])].filter(seen).map(box),
      tiles: [...(column?.querySelectorAll('[data-testid="wallpaper-tile"]') ?? [])].filter(seen).map(box),
      // alpha.29, Pro Mode: the Wallpaper row at the column's foot (the grid's wallpaper slot), in the tiles' place.
      wall: box(
        document.querySelector('[data-arrangement-slot="wallpaper"] [data-testid="wallpaper-button"]'),
      ),
      headingIcons: [...(column?.querySelectorAll('[data-strip] h2 svg') ?? [])]
        .filter(seen)
        .map((s) => box(s)?.left),
      strips: strips.map((s) => {
        const parts = [...s.children].filter(seen);
        // A strip's own control (New, Import…), not a ?: the last part since the ? went before it (ui-top11, call C).
        const control = (el: Element | undefined) =>
          el !== undefined &&
          (el.matches('button:not([data-what-is-this])') ||
            el.querySelector('button:not([data-what-is-this])') !== null);
        return {
          name: name(s),
          last: box(parts.at(-1) ?? null)?.right ?? null,
          controlLast: !parts.some((p) => control(p)) || control(parts.at(-1)),
          middles: parts.map((p) => ({ name: name(p), middle: box(p)?.middle ?? null })),
        };
      }),
      header: {
        middle: box(header)?.middle ?? 0,
        border: header ? parseFloat(getComputedStyle(header).borderBottomWidth) : 0,
        parts: headerParts.map((p) => ({ name: name(p), middle: box(p)?.middle ?? 0 })),
      },
      calendarHeld,
      calendarInTopBar: inTopBar !== null,
      // The calendar (or its room) at the end of the pills' last line, which it ends since alpha.28.1.
      today: box(today),
      slotted,
    };
  });

/** The rim of the Library and Sabha flow switch's tray round its halves (look.css). */
const TRAY = 3;

/** Within half a pixel. */
const near = (a: number | null | undefined, b: number | null | undefined) =>
  a !== null && a !== undefined && b !== null && b !== undefined && Math.abs(a - b) <= 0.5;

test('the left column’s pills, headings, rows, tiles (Pro Mode: the Wallpaper row) and strip buttons share their edges, and every part of the top bar and the strips shares its centre, the top bar’s buttons as tall as each other, the screens’ count and Sound centred in their boxes and the calendar held (Pro Mode: the top bar’s Calendar after the name), in Pro (Help off and on) and Simple Mode at 1024 × 645 and 1280 × 720, and at 2048 wide (ui-top11)', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // A playlist of the placeholder presentations, and a wallpaper of a generated picture, chosen.
  const picture = await makeTestImage(
    win,
    join(mkdtempSync(join(tmpdir(), 'drashti-lines-')), 'Placeholder backdrop.png'),
    {
      width: 320,
      height: 180,
      color: '#1d4e89',
    },
  );
  await importAndGetIds(win, [picture]);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const listed = await d.library.listPresentations();
    const made = await d.playlists.create('Placeholder Ravi Sabha', null, false);
    if (!made.ok) throw new Error(made.message);
    const added = await d.playlists.addItems(
      made.ids[0] ?? '',
      null,
      listed.map((p) => ({ kind: 'presentation' as const, presentationId: p.id })),
    );
    if (!added.ok) throw new Error(added.message);
    const media = await d.library.listMedia();
    const walls = await d.wallpapers.add(
      [media.find((m) => m.name.startsWith('Placeholder backdrop'))?.id ?? ''],
      null,
    );
    if (!walls.ok) throw new Error(walls.message);
    const chose = await d.wallpapers.choose(walls.ids[0] ?? null);
    if (!chose.ok) throw new Error(chose.message);
  });
  // Chosen: Pro Mode's Wallpaper row shows its picture (alpha.29; its tile is in the picker), Simple Mode's tile below.
  await expect(
    win.locator('[data-arrangement-slot="wallpaper"] [data-wallpaper-thumbnail]'),
  ).not.toHaveAttribute('data-wallpaper-thumbnail', '');

  // Pro with Help off and on (each ? in its held room), then Simple Mode (no ?).
  for (const [mode, help] of [
    ['pro', false],
    ['pro', true],
    ['simple', false],
  ] as const) {
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
    await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
    const toggle = win.getByTestId('help-toggle');
    if ((await toggle.getAttribute('aria-pressed')) !== String(help)) await toggle.dispatchEvent('click');
    await expect(toggle).toHaveAttribute('aria-pressed', String(help));
    for (const size of SIZES) {
      const at = `${mode}${help ? ', Help on,' : ''} ${String(size.width)} × ${String(size.height)}`;
      await sizeOperatorWindow(app, win, size);
      const got = await settledRead(win, size, () => lines(win), `${at}: the window settled`);
      expect(got.rows.length, `${at}: playlist rows`).toBeGreaterThan(0);
      // Pro Mode (alpha.29): no tile and no Wallpapers heading in the column, the Wallpaper row in their place.
      expect(got.tiles.length, `${at}: wallpaper tiles`).toBe(mode === 'pro' ? 0 : 1);
      expect(got.wall !== null, `${at}: the Wallpaper row`).toBe(mode === 'pro');
      expect(got.headingIcons, `${at}: a heading is its words alone`).toEqual([]);
      expect(got.headingWords.length, `${at}: Playlists and Wallpapers headings`).toBe(
        mode === 'pro' ? 1 : 2,
      );
      const [row] = got.rows;
      const tile = mode === 'pro' ? got.wall : got.tiles[0];
      const left = row?.left ?? NaN;
      const right = row?.right ?? NaN;
      const faults: string[] = [];
      if (!near(tile?.left, left))
        faults.push(
          `the ${mode === 'pro' ? 'Wallpaper row' : 'tile'} starts at ${String(tile?.left)}, the rows at ${String(left)}`,
        );
      // Pro Mode's Library and Sabha flow pills (Simple Mode shows Sabha flow only when chosen there).
      if (mode === 'pro') expect(got.pills.length, `${at}: the pills`).toBe(2);
      // Simple Mode's two headings on one line; Pro Mode's on its rows' own.
      const line = mode === 'pro' ? got.rowWords[0] : got.headingWords[0];
      for (const words of got.headingWords)
        if (!near(words, line))
          faults.push(`the headings' words start at ${String(got.headingWords)}, not ${String(line)}`);
      // The pills side by side, or one under the other where the column is narrow: each line of them starts where the
      // rows start, in the tray's rim, and ends where the rows end (with the calendar's
      // 24 px box, on its line, since alpha.28.1: the line's last part then).
      const pillLines = [...new Set(got.pills.map((p) => Math.round(p.middle ?? 0)))].map((middle) =>
        got.pills.filter((p) => Math.round(p.middle ?? 0) === middle),
      );
      for (const line of pillLines) {
        const first = line.reduce((a, b) => ((a.left ?? 0) <= (b.left ?? 0) ? a : b));
        const today = got.today;
        const ends = [
          ...line,
          ...(today && Math.round(today.middle) === Math.round(line[0]?.middle ?? NaN) ? [today] : []),
        ];
        const last = ends.reduce((a, b) => ((a.right ?? 0) >= (b.right ?? 0) ? a : b));
        if (!near(first.left, left + TRAY))
          faults.push(`a line of pills starts at ${String(first.left)}, the rows at ${String(left)}`);
        if (got.listNarrow) {
          for (const pill of line)
            if (pill.icon !== null)
              faults.push(`a pill's icon drawn at ${String(pill.icon)}, the column under 220 px`);
        } else if (line.some((pill) => pill.icon === null)) faults.push('a pill has no icon');
        for (const pill of line) {
          const off = (pill.drawn.left + pill.drawn.right - (pill.left ?? NaN) - (pill.right ?? NaN)) / 2;
          if (!(Math.abs(off) <= 0.5))
            faults.push(`a pill's icon and words are ${off.toFixed(1)} px off its middle`);
        }
        if (!near(last.right, right - TRAY))
          faults.push(`a line of pills ends at ${String(last.right)}, the rows at ${String(right)}`);
      }
      for (const strip of got.strips) {
        if (!near(strip.last, right))
          faults.push(`${strip.name} ends at ${String(strip.last)}, the rows at ${String(right)}`);
        if (!strip.controlLast)
          faults.push(`${strip.name}: its ? (or the ?'s held room) is after its button`);
        const first = strip.middles[0]?.middle;
        for (const part of strip.middles)
          if (!near(part.middle, first))
            faults.push(
              `${strip.name}: ${part.name} centred at ${String(part.middle)}, not ${String(first)}`,
            );
      }
      // The bars: every part on the bar's centre (inside its 1 px line: the header's under it, the footer's over it).
      const headerMiddle = got.header.middle - got.header.border / 2;
      for (const part of got.header.parts)
        if (!near(part.middle, headerMiddle))
          faults.push(`top bar: ${part.name} centred at ${String(part.middle)}, not ${String(headerMiddle)}`);
      // The top bar's group (Pro Mode): every button as tall as the others, Audience and Stage too.
      if (mode === 'pro') {
        expect(got.groupHeights.length, `${at}: the top bar's group`).toBeGreaterThanOrEqual(7);
        const tall = got.groupHeights[0]?.height;
        for (const b of got.groupHeights)
          if (!near(b.height, tall))
            faults.push(`top bar: ${b.name} is ${String(b.height)} px tall, not ${String(tall)}`);
      }
      // No status bar since alpha.28.1 (the owner: "also remove this line from bottom"): its parts in their homes.
      if (!got.calendarHeld)
        faults.push(
          'the calendar is not after the name (Pro, its own button) nor its room after the screens’ count (Simple)',
        );
      if (mode === 'pro' && (got.today !== null || !got.calendarInTopBar))
        faults.push('Pro Mode: the calendar is not the top bar’s');
      expect(got.slotted.length, `${at}: the screens' count and Sound`).toBe(2);
      for (const part of got.slotted)
        if (Math.abs(part.off) > 0.5)
          faults.push(`${part.name} is ${part.off.toFixed(1)} px off its box's centre`);
      expect(faults, at).toEqual([]);
    }
  }

  // Wider than CI's screens allow (the status bar's words came from 1536 px until alpha.28.1: "No screens set up" in the
  // summary's 144 px slot, Sound's in its 176, 33 px off its middle in Simple Mode before, as ui-centre11 and ui-live11
  // saw; the count and Sound are 24 px boxes since), so the page is drawn at half size and CI's 1024 × 645 lays out as
  // 2048 × 1290.
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html')) w.webContents.setZoomFactor(0.5);
  });
  const wide = { width: CI_WINDOW.width * 2, height: CI_WINDOW.height * 2 };
  for (const mode of ['simple', 'pro'] as const) {
    const at = `${mode}, ${String(wide.width)} × ${String(wide.height)} (drawn at half size)`;
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
    await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
    const got = await settledRead(win, wide, () => lines(win), `${at}: the window settled`);
    // The summary's count drawn (the top bar's, since alpha.28.1: the status bar drew its words from 1536 px), its words
    // its name and its tooltip.
    const summary = win.getByTestId('screens-summary');
    await expect(summary, `${at}: the summary's words`).toHaveAccessibleName('No screens set up');
    const said = await summary.evaluate((el) => {
      const runs: string[] = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode())
        if (n.textContent?.trim() && !n.parentElement?.closest('.sr-only')) runs.push(n.textContent.trim());
      return runs.join(' ');
    });
    // The approved Simple top bar says Screens beside its count; Pro's icon slot keeps the count alone.
    expect(said, `${at}: the summary's count`).toBe(mode === 'simple' ? '0 screens' : '0');
    // Each against its own slot only: at half size a 1 px line may be drawn as a whole screen pixel, so the bar's
    // centre is checked at full size above.
    const faults: string[] = [];
    if (!got.calendarHeld)
      faults.push(
        'the calendar is not after the name (Pro, its own button) nor its room after the screens’ count (Simple)',
      );
    expect(got.slotted.length, `${at}: the screens' count and Sound`).toBe(2);
    for (const part of got.slotted)
      if (Math.abs(part.off) > 0.5)
        faults.push(`${part.name} is ${part.off.toFixed(1)} px off its box's centre`);
    expect(faults, at).toEqual([]);
  }
  await app.close();
});

/** The page's room, for a failure's message: the window, and the root's view of what it scrolls (CSS px). */
const pageRoom = (win: Page) =>
  win.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    return `window ${String(innerWidth)} × ${String(innerHeight)}, root ${String(root.clientWidth)} × ${String(root.clientHeight)} of ${String(root.scrollWidth)} × ${String(root.scrollHeight)}`;
  });

/**
 * A dialog's header: where each of its controls is, the ? or its held room among them (CSS px), with the dialog at
 * rest. A side panel arrives sliding in from 8 px to the right (transient-motion.css), so the read waits for its own
 * arrival to finish, and fails if it never does: on CI's Mac the compositor can stall while the stream's page warms
 * up, holding the arrival at its first frame for longer than a still read waits, and every place was read 8 px to the
 * right with Help off (a27 fallback run 48242112638).
 */
const headerPlaces = async (dialog: Locator) => {
  const arriving = await dialog.evaluate(async (panel) => {
    const arrivals = panel.getAnimations();
    const ended = Promise.all(arrivals.map((a) => a.finished.catch(() => undefined))).then(() => true);
    const late = new Promise<false>((resolve) => setTimeout(() => resolve(false), 15_000));
    if (await Promise.race([ended, late])) return [];
    return arrivals
      .filter((a) => a.playState !== 'finished')
      .map(
        (a) =>
          `${a instanceof CSSAnimation ? a.animationName : 'an animation'} ${a.playState} at ${String(a.currentTime)}`,
      );
  });
  expect(arriving, 'the panel has arrived (its slide in finished) within 15 s').toEqual([]);
  return dialog
    .locator('header')
    .first()
    .locator('button, [data-what-is-this-room]')
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      }),
    );
};

test('Stream’s and Phones’ ? are in their panels’ headers, not the top bar: with Help on one click opens the manual over the panel at their passage and Esc gives the keyboard back to the ?, and with Help off their room is held, so nothing in the header moves as Help comes and goes (ui-top11, the lead’s call A)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const toggle = win.getByTestId('help-toggle');
  const size = await win.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  for (const [topic, opener, panel, close] of [
    ['stream', 'open-stream', 'stream-panel', 'Close stream'],
    ['phones', 'open-network', 'network-panel', 'Close phones and tablets'],
  ] as const) {
    const help = PANEL_HELP[topic];
    const dialog = win.getByTestId(panel);
    const ask = dialog.getByTestId(`what-is-this-${topic}`);
    // Help off: no ?, its room held.
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await win.getByTestId(opener).click();
    await expect(dialog).toBeVisible();
    await expect(ask).toHaveCount(0);
    await expect(dialog.locator('header [data-what-is-this-room]')).toHaveCount(1);
    const off = await settledRead(
      win,
      size,
      () => headerPlaces(dialog),
      `${topic}: its panel settled, Help off`,
    );
    const roomOff = await pageRoom(win);
    await dialog.getByRole('button', { name: close }).click();
    await expect(dialog).toHaveCount(0);
    // Help on: its ? where its room was, nothing else in the header moved, and none in the top bar.
    await toggle.dispatchEvent('click');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await win.getByTestId(opener).click();
    await expect(ask).toBeVisible();
    await expect(ask).toHaveAccessibleName(`What is this? ${help.title}`);
    const on = await settledRead(
      win,
      size,
      () => headerPlaces(dialog),
      `${topic}: its panel settled, Help on`,
    );
    expect(
      on,
      `${topic}: Help on, nothing in its panel's header moved (Help off: ${roomOff}; on: ${await pageRoom(win)})`,
    ).toEqual(off);
    await expect(win.getByTestId('app-header').locator('[data-what-is-this]')).toHaveCount(0);
    // One click: the manual over the panel (a dialog over a dialog), the keyboard in it, at its chapter, its feature
    // marked and in view (review11's T1).
    await ask.click();
    const manual = win.getByTestId('manual');
    await expect(manual).toBeVisible();
    await expect
      .poll(() => manual.evaluate((el) => el.contains(document.activeElement)), {
        message: `${topic}: the keyboard in the manual`,
      })
      .toBe(true);
    await expect(manual.getByRole('heading', { level: 1 })).toHaveText(manualChapter(help.chapter).title);
    const passage = manual.locator('[data-passage][data-current="true"]');
    await expect(passage).toHaveText(help.feature);
    await expect(passage).toBeInViewport();
    // Esc closes the manual only: its panel still open under it, the keyboard back on the panel's ?. Then the panel
    // closes and Help goes off again.
    await win.keyboard.press('Escape');
    await expect(manual).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(ask, `${topic}: the keyboard back on its ?`).toBeFocused();
    await dialog.getByRole('button', { name: close }).click();
    await expect(dialog).toHaveCount(0);
    await toggle.dispatchEvent('click');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  }
  await app.close();
});

test('Simple Mode’s approved Pro/Simple segments are one height, and both mode and network state sit on the header’s middle', async () => {
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  await networkOn(win);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  const header = win.getByTestId('simple-mode').locator('[data-header]');
  // Owner's Console replaces the separate Simple Mode badge with the two-segment mode control.
  const simple = header.locator('[data-console-mode-current]');
  const pro = header.getByTestId('simple-leave');
  const network = header.getByTestId('network-badge');
  await expect(simple).toBeVisible();
  await expect(simple).toHaveText('Simple');
  await expect(pro).toBeVisible();
  await expect(header.locator('.console-mode-group')).toHaveAccessibleName('Interface mode: Simple');
  await expect(network).toBeVisible();
  const size = await win.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const got = await settledRead(
    win,
    size,
    () =>
      header.evaluate((h) => {
        const box = (el: Element | null) => {
          const b = el?.getBoundingClientRect();
          return b ? { height: b.height, middle: b.top + b.height / 2 } : null;
        };
        const hb = h.getBoundingClientRect();
        const s = getComputedStyle(h);
        return {
          simple: box(h.querySelector('[data-console-mode-current]')),
          pro: box(h.querySelector('[data-testid="simple-leave"]')),
          network: box(h.querySelector('[data-testid="network-badge"]')),
          middle: (hb.top + hb.bottom - parseFloat(s.borderBottomWidth)) / 2,
        };
      }),
    'Simple Mode’s header settled, the network on',
  );
  expect(got.simple, 'the current Simple segment').not.toBeNull();
  expect(got.pro, 'the Pro segment').not.toBeNull();
  expect(got.network, 'the network’s badge').not.toBeNull();
  expect(Math.abs((got.simple?.height ?? 0) - (got.pro?.height ?? 0)), 'their heights').toBeLessThanOrEqual(
    0.5,
  );
  expect(
    Math.abs((got.simple?.middle ?? 0) - got.middle),
    'the Simple segment on the header’s middle',
  ).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs((got.pro?.middle ?? 0) - got.middle),
    'the Pro segment on the header’s middle',
  ).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs((got.network?.middle ?? 0) - got.middle),
    'the network’s badge on the header’s middle',
  ).toBeLessThanOrEqual(0.5);
  await app.close();
});

/** Focus a control as the keyboard does: whether it has the keyboard, draws a ring, and how much of it what holds it cuts. */
const ringCut = (target: Locator) =>
  target.evaluate((el) => {
    (el as HTMLElement).focus({ focusVisible: true });
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    const out = Math.max(0, parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth));
    const ring = { l: b.left - out, t: b.top - out, r: b.right + out, b: b.bottom + out };
    let worst = 0;
    for (let x = el.parentElement; x; x = x.parentElement) {
      const xs = getComputedStyle(x);
      if (xs.overflowX === 'visible' && xs.overflowY === 'visible') continue;
      const xb = x.getBoundingClientRect();
      const l = xb.left + parseFloat(xs.borderLeftWidth);
      const t = xb.top + parseFloat(xs.borderTopWidth);
      worst = Math.max(
        worst,
        l - ring.l,
        ring.r - (l + x.clientWidth),
        t - ring.t,
        ring.b - (t + x.clientHeight),
      );
    }
    return {
      focused: document.activeElement === el && el.matches(':focus-visible'),
      ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
      worst,
    };
  });

/*
 * alpha.27 (ui-top11's pass 2): the empty playlists note scrolled at 1024 × 645, the Wallpapers panel under it, so it
 * took the keyboard there (ui/lists/scrolls.ts) and its ring was read. alpha.29 moved the Wallpapers panel's tiles into the
 * Wallpaper row (781956238), and the note no longer scrolls at any size the window allows: measured 16 Dec 2026, its box
 * 449 px at 1024 × 645 and its words at most 407 (Ek, with what each kind is unfolded), Help on or off, and the window's
 * least (1024 × 640 outside, operator-window.ts) leaves the column as tall, the page scrolling instead. So it is no tab
 * stop, and the ring is read where the column does scroll: in each of its scrollers, at both ends. The lead's C027
 * ruling, 16 Dec 2026: equally strict, nothing deleted.
 */
test('the left column’s focus rings are whole: the empty playlists note, which no longer scrolls at any size the window allows, is no tab stop; each scroller in the column, scrolling, takes the keyboard with its ring whole at both ends (1024 × 645, Help off; ui-top11’s pass 2: 4 px of it cut before)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // The least the window allows on this computer (its content as the operating system keeps it).
  const least = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    w?.setContentSize(1024, 1);
    const [width = 0, height = 0] = w?.getContentSize() ?? [];
    return { width, height };
  });
  expect(least.height, 'the window keeps a least height').toBeGreaterThan(400);
  const note = win.locator('[data-left-column] [data-testid="playlist-tree"][aria-label="No playlists yet"]');
  const more = note.getByTestId('what-each-is-more');
  const layoutBefore = await win.locator('html').getAttribute('data-layout');
  for (const help of [false, true]) {
    if (help) await helpOn(win);
    for (const size of [CI_WINDOW, least])
      for (const layout of ACTIVE_LAYOUTS)
        for (const unfolded of [false, true]) {
          await sizeOperatorWindow(app, win, size);
          await win.evaluate((l) => (globalThis as PageGlobals).drashti.appearance.setLayout(l), layout);
          await expect(win.locator('html')).toHaveAttribute('data-layout', layout);
          await expect(note).toBeVisible();
          if ((await more.evaluate((el) => (el as HTMLDetailsElement).open)) !== unfolded)
            await more.locator('summary').click();
          await expect.poll(() => more.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(unfolded);
          const where = `${layout} at ${String(size.width)} × ${String(size.height)}, Help ${help ? 'on' : 'off'}${unfolded ? ', what each kind is unfolded' : ''}`;
          // Read once laid out (a frame for the note's own resize observer, ui/lists/scrolls.ts).
          await win.evaluate(
            () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
          );
          expect(
            await note.evaluate((el) => el.scrollHeight - el.clientHeight),
            `${where}: the note does not scroll`,
          ).toBeLessThanOrEqual(1);
          await expect(note, `${where}: so it is no tab stop`).not.toHaveAttribute('tabindex');
        }
  }
  if (layoutBefore !== null)
    await win.evaluate(
      (l) => (globalThis as PageGlobals).drashti.appearance.setLayout(l as never),
      layoutBefore,
    );
  await win.getByTestId('help-toggle').dispatchEvent('click');
  await expect(win.getByTestId('help-toggle')).toHaveAttribute('aria-pressed', 'false');
  // Enough playlists that the column scrolls (1024 × 645, Help off): each of its scrollers takes the keyboard, itself
  // where it holds nothing that can, else by what it holds, and the ring is whole at its first and its last.
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (let i = 0; i < 40; i++)
      await d.playlists.create(`Placeholder list ${String(i + 1).padStart(2, '0')}`, null, false);
  });
  await expect(win.getByTestId('playlist-node')).toHaveCount(40);
  const found = await win.evaluate(() => {
    const out: string[] = [];
    let n = 0;
    for (const el of document.querySelectorAll<HTMLElement>('[data-left-column] *')) {
      const st = getComputedStyle(el);
      if (!/(auto|scroll)/u.test(st.overflowY) || el.scrollHeight <= el.clientHeight + 1) continue;
      el.dataset['ringScroller'] = String(n++);
      out.push(el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName);
    }
    return out;
  });
  expect(found, 'the column scrolls somewhere').not.toEqual([]);
  for (const [index, name] of found.entries()) {
    const scroller = win.locator(`[data-ring-scroller="${String(index)}"]`);
    const own = (await scroller.getAttribute('tabindex')) === '0';
    const takers = own
      ? [scroller]
      : [
          scroller.locator('button:not(:disabled), [role="treeitem"], [role="option"]').first(),
          scroller.locator('button:not(:disabled), [role="treeitem"], [role="option"]').last(),
        ];
    for (const [i, taker] of takers.entries()) {
      const ring = await ringCut(taker);
      const which = `${name}${own ? '' : i === 0 ? ', its first' : ', its last'}`;
      expect(ring.focused, `${which} has the keyboard`).toBe(true);
      expect(ring.ring, `${which}: its ring is drawn`).toBe(true);
      expect(ring.worst, `${which}: px of its ring cut by what holds it`).toBeLessThanOrEqual(0.5);
    }
  }
  await app.close();
});

/*
 * alpha.29, Pro Mode: the wallpapers' tiles are in the Wallpaper row's picker (781956238, 33ed72189; ui29 CHANGES-29.md
 * Layout §5: "The picker does exactly what alpha.28's Wallpapers panel does"; design-zones/BUILD-SPEC.md §1b), so the
 * first tile's ring is read there, the picker opened from the row's ▾ (as ui-art.spec.ts reads its empty place).
 */
test('the first wallpaper tile’s focus ring is whole, in the Wallpaper row’s picker (1024 × 645, Help off; ui-top11’s pass 2: 4 px of it cut before)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  // A wallpaper: its tile, the first row's, at the list's top edge.
  const picture = await makeTestImage(
    win,
    join(mkdtempSync(join(tmpdir(), 'drashti-rings-')), 'Placeholder backdrop.png'),
    { width: 320, height: 180, color: '#1d4e89' },
  );
  await importAndGetIds(win, [picture]);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const media = await d.library.listMedia();
    const walls = await d.wallpapers.add(
      [media.find((m) => m.name.startsWith('Placeholder backdrop'))?.id ?? ''],
      null,
    );
    if (!walls.ok) throw new Error(walls.message);
  });
  // Opened as the keyboard opens it (▾ then Enter): the picker gives the first tile the keyboard itself
  // (wallpaper-picker.ts focusWallpaperPicker), which a pointer's press would leave without its ring.
  await win.getByTestId('wallpaper-choose').focus();
  await win.keyboard.press('Enter');
  const picker = win.getByTestId('wallpaper-picker');
  await expect(picker).toBeVisible();
  const tile = picker.getByTestId('wallpaper-tile');
  await expect(tile).toHaveCount(1);
  await expect(tile).toBeFocused();
  const onTile = await ringCut(tile);
  expect(onTile.focused, 'the tile has the keyboard').toBe(true);
  expect(onTile.ring, 'its ring is drawn').toBe(true);
  expect(onTile.worst, 'px of its ring cut by what holds it').toBeLessThanOrEqual(0.5);
  await app.close();
});
