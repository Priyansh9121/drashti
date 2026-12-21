import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues, settled } from './a11y';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { displayGroupColour, surfaceColour } from '../../src/renderer/src/ui/identity-colours';
import { contrastRatio, over } from '../../src/shared/contrast';
import type { PageGlobals } from './helpers';
import {
  closeLibrary,
  dropFiles,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  relaunchApp,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from './live-tools';
import { editorClosed, openEditor, openToolPanel } from './tool-window';
import { arrangementGrid } from '../../src/renderer/src/operator/arrangement-grid';
import { arrangementColumns } from '../../src/renderer/src/operator/arrangement-columns';

/*
 * The redesigned operator window: no serious or critical accessibility
 * findings in the window or any panel, nothing cut off or overlapping at
 * 1280 x 720 and 1920 x 1080, and the columns resize from the keyboard and
 * keep their size.
 */

/** A placeholder kirtan whose groups have one, two, three and four slides. */
const GROUPS_KIRTAN = 'Placeholder Groups Kirtan';
const GROUPS = [
  ['Verse 1', 1],
  ['Chorus', 2],
  ['Verse 2', 3],
  ['Bridge', 4],
] as const;

async function importGroupsKirtan(win: Page): Promise<void> {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-groups-')), `${GROUPS_KIRTAN}.txt`);
  const lines = GROUPS.flatMap(([name, slides]) => [
    `[${name}]`,
    ...Array.from({ length: slides }, (_, i) => [`Placeholder ${name} line ${i + 1}`, '']).flat(),
  ]);
  writeFileSync(file, lines.join('\n'));
  await importAndGetIds(win, [file]);
}

/** Show the groups kirtan's slides (Session 55: the library's chosen presentation shows with no playlist open). */
async function openGroupsKirtan(win: Page): Promise<void> {
  const close = win.getByTestId('playlist-close');
  if ((await close.count()) > 0) await close.click();
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: new RegExp(`^${GROUPS_KIRTAN}`) })
    .click();
  await expect(win.getByTestId('slide-thumb')).toHaveCount(10);
}

/** Where each slide's row starts, top to bottom (Session 55: the slides are rows, one a line). */
async function rowTops(win: Page): Promise<number[]> {
  return win
    .getByTestId('slide-thumb')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
}

/**
 * The surface a group's strip is drawn on, found as the app finds it (alpha.29, 6d606bdb4: Identity.tsx
 * `adjacentSurface`): from the strip's parent outwards, the first opaque background, with the translucent ones met
 * on the way laid over it; null if a background cannot be read or none is opaque.
 */
function surfaceBehind(backgrounds: readonly string[]): string | null {
  const layers: { colour: string; alpha: number }[] = [];
  for (const css of backgrounds) {
    const found = surfaceColour(css);
    if (!found) return null;
    if (found.alpha === 1)
      return layers.reduceRight((bg, layer) => over(layer.colour, layer.alpha, bg), found.colour);
    if (found.alpha > 0) layers.push(found);
  }
  return null;
}

/** "#rrggbb" as a computed style gives an opaque colour. */
const asRgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

/**
 * The slides as rows (Session 55, Part 4: the slide grid went), one slide a row in play order, each group's name where
 * it starts, and each slide's group colour beside it.
 */
async function expectSlideRows(win: Page, what: string): Promise<void> {
  await expect(win.getByTestId('slide-list')).toHaveCount(1);
  const tops = await rowTops(win);
  expect(tops, `${what}: one slide a row`).toHaveLength(10);
  expect(
    tops.every((top, i) => i === 0 || top > (tops[i - 1] ?? 0)),
    `${what}: rows ${tops.join(', ')}`,
  ).toBe(true);
  const markers = win.getByTestId('slide-thumb').filter({ has: win.getByTestId('slide-group') });
  expect(await markers.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-index'))))).toEqual([
    0, 1, 3, 6,
  ]);
  expect(
    await win.getByTestId('slide-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-group'))),
  ).toEqual(GROUPS.map(([name]) => name));
  // Each slide's colour strip is its group's colour (verse indigo, chorus teal since Session 26g, bridge
  // purple: shared/group-colors.ts), as alpha.29 draws a saved group colour (6d606bdb4 "Give tools and slide groups
  // semantic colour identities"; design-zones/BUILD-SPEC.md §4: the 4 px group bar at 3:1 on the middle's surface, a
  // stored colour untouched and any change for AA on display only, per surface): the saved colour where it has 3:1
  // against the surface beside it, else its nearest black or white mix that has (identity-colours.ts
  // `displayGroupColour`), exactly. On Black's middle (#555655, catalogues/console.json) that is rgb(141, 163, 235),
  // rgb(64, 183, 169) and rgb(189, 151, 221), each lifted toward white; on White's (#c4c4c4) rgb(62, 98, 219),
  // rgb(13, 121, 109) and rgb(141, 77, 196), each darkened. The surface is read beside each strip, so both hold.
  const strips = await win.getByTestId('group-color').evaluateAll((els) =>
    els.map((e) => {
      const behind: string[] = [];
      for (let at = e.parentElement; at; at = at.parentElement)
        behind.push(getComputedStyle(at).backgroundColor);
      return { drawn: getComputedStyle(e).backgroundColor, behind };
    }),
  );
  const verse = '#3e63dd'; // rgb(62, 99, 221)
  const chorus = '#12a594'; // rgb(18, 165, 148)
  const bridge = '#8e4ec6'; // rgb(142, 78, 198)
  const saved = [verse, chorus, chorus, verse, verse, verse, bridge, bridge, bridge, bridge];
  expect(strips, `${what}: a colour strip a slide`).toHaveLength(saved.length);
  const expected = strips.map(({ behind }, i) => {
    const at = `${what}: slide ${String(i + 1)}'s strip`;
    const surface = surfaceBehind(behind);
    expect(surface, `${at}: the surface beside it`).not.toBeNull();
    const shown = displayGroupColour(saved[i] ?? '', surface ?? '');
    const ratio = contrastRatio(shown, surface ?? '');
    expect(ratio, `${at}: ${shown} on ${String(surface)}`).toBeGreaterThanOrEqual(3);
    return asRgb(shown);
  });
  expect(strips.map(({ drawn }) => drawn)).toEqual(expected);
}

/** Open the placeholder playlist and put the kirtan's second slide live. */
async function showRunning(win: Page) {
  await closeLibrary(win);
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  // Its slides are rows under its name in the playlist (Session 55): one click on the second puts it up.
  await win
    .getByTestId('open-playlist')
    .locator('[data-item-row]')
    .filter({ has: win.getByTestId('playlist-item').filter({ hasText: KIRTAN }) })
    .getByTestId('slide-thumb')
    .nth(1)
    .click();
  await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 2 of 5`);
}

for (const tool of EXPECTED_LIVE_TOOLS)
  test(`the ${tool.name} drawer and its complete tool dock pass accessibility checks`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await setUpPlaceholderShow(win);
      await showRunning(win);
      await selectLiveTool(win, tool.id);
      await expectNoSeriousA11yIssues(win, `${tool.name}: the entire tool dock`, '[data-testid="tool-dock"]');
      await expectNoSeriousA11yIssues(
        win,
        `${tool.name}: its selected real root`,
        `[data-testid="tool-slot-${tool.id}"]`,
      );
    } finally {
      await app.close();
    }
  });

test('the operator window and every panel pass the accessibility checks', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await setUpPlaceholderShow(win);
  // A successful file appears in the library; an empty one shows an accessible notice.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-ui-'));
  const song = join(dir, 'Placeholder Dropped Song.txt');
  const empty = join(dir, 'Placeholder Empty Song.txt');
  writeFileSync(song, 'Placeholder dropped line\n');
  writeFileSync(empty, '\n');
  await openLibrary(win);
  await dropFiles(win, win.getByTestId('library-drop'), [song, empty]);
  const notice = win.getByTestId('import-notice').filter({ hasText: 'Placeholder Empty Song' });
  await expect(notice).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the import notice', '[data-testid="import-notice"]');
  await expect(win.getByTestId('import-report')).toHaveCount(0);
  await expect(
    win.getByTestId('import-result').getByRole('button', { name: 'Report', exact: true }),
  ).toHaveCount(0);
  await expect(
    win.getByTestId('presentation-list').getByRole('button', { name: /^Placeholder Dropped Song/u }),
  ).toBeVisible();
  await notice.getByRole('button', { name: 'Dismiss import notice' }).click();
  await showRunning(win);
  await expectNoSeriousA11yIssues(win, 'the operator window');
  // With the open playlist in the centre (Session 26a), and every section under LIVE unfolded (alpha.22: each tool
  // its own section, all folded at the start).
  await expect(win.getByTestId('open-playlist')).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the tool dock under LIVE', '[data-testid="tool-dock"]');

  // The panels on the right, with their forms open (Props' too until Session 55). Since alpha.28 (UI P11, the owner's
  // "Messages and Timers on the side") each panel is under LIVE again, checked there, and its form is in the small
  // window New message (New timer) opens: checked there too, then Cancel closes it.
  for (const [panel, button] of [
    ['messages', 'New message'],
    ['timers', 'New timer'],
  ] as const) {
    const side = await openToolPanel(win, panel);
    await expectNoSeriousA11yIssues(win, `the ${panel} panel`, `[data-testid="tool-slot-${panel}"]`);
    const editor = await openEditor(app, side.getByRole('button', { name: button, exact: true }), panel);
    await expectNoSeriousA11yIssues(editor, `the ${panel} panel's form, in its small window`, 'main');
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await editorClosed(app, panel);
  }

  // Menus.
  await win.getByRole('button', { name: 'Playlist actions' }).click();
  await expect(win.getByRole('menu')).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'a menu', '[role="menu"]');
  await win.keyboard.press('Escape');

  // Each dialog.
  const dialogs: [string, () => Promise<void>, () => Promise<void>][] = [
    [
      'Screens',
      () => win.getByRole('button', { name: 'Screens', exact: true }).click(),
      () => win.getByRole('button', { name: 'Close screens' }).click(),
    ],
    [
      // The words editor (Session 55: New… from words; the open presentation's Edit words went).
      'the words editor',
      async () => {
        await openLibrary(win);
        await win.getByTestId('library-sheet').getByRole('button', { name: 'New…' }).click();
      },
      () => win.getByTestId('words-editor').getByRole('button', { name: 'Cancel' }).click(),
    ],
    [
      'Remove presentations',
      async () => {
        await openLibrary(win);
        await win
          .getByTestId('presentation-list')
          .getByRole('button', { name: /^Placeholder Welcome/ })
          .click();
        await win.keyboard.press('Delete');
      },
      () => win.getByTestId('remove-confirm').getByRole('button', { name: 'Cancel' }).click(),
    ],
  ];
  for (const [name, open, close] of dialogs) {
    await open();
    await expect(win.locator('[aria-modal="true"]')).toBeVisible();
    await expectNoSeriousA11yIssues(win, name);
    await close();
    await expect(win.locator('[aria-modal="true"]')).toHaveCount(0);
  }
  await app.close();
});

/** Every element matching `selector` is inside the window, and no two of them overlap. */
async function expectLaidOut(win: Page, what: string) {
  const problems = await win.evaluate(() => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (document.documentElement.scrollWidth > vw)
      out.push(`the page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
    if (document.documentElement.scrollHeight > vh)
      out.push(`the page scrolls down (${document.documentElement.scrollHeight} > ${vh})`);
    const name = (el: Element) =>
      el.getAttribute('aria-label') ?? el.getAttribute('data-testid') ?? el.textContent.trim().slice(0, 40);
    // The window's fixed parts: the header's and the bars' controls, and the columns.
    const groups = [
      [...document.querySelectorAll('[data-testid="app-header"] button, [data-testid="app-header"] h1')],
      [...document.querySelectorAll('[data-testid="layer-bar"] button')],
      // The status bar's parts until alpha.28.1; since, what comes and goes of them is a card with the notices.
      [...document.querySelectorAll('[data-notice-card]')],
      [...document.querySelectorAll('[data-testid^="column-"]')],
    ];
    for (const group of groups) {
      const boxes = group.map((el) => ({ el, r: el.getBoundingClientRect() })).filter((b) => b.r.width > 0);
      for (const { el, r } of boxes) {
        if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5)
          out.push(`${name(el)} is cut off by the window edge`);
        // Words in a control must fit (names cut off on purpose use Truncate, which is not a control).
        if (el instanceof HTMLButtonElement && el.scrollWidth > el.clientWidth + 1)
          out.push(`${name(el)}: its words do not fit`);
      }
      boxes.forEach((one, i) => {
        for (const other of boxes.slice(i + 1)) {
          const a = one.r;
          const b = other.r;
          // One inside the other is one thing drawn, not two overlapping: the name "Drashti" is its heading's button,
          // the way back to Today (alpha.28 UI pass, P8's 860882227). Which holds which is the page's own nesting, never
          // where they are drawn. The inner must sit whole inside its holder, and lie over nothing else the holder
          // draws: its other elements, and its words (a Range over each text node, words straight in the holder too).
          const nest = one.el.contains(other.el)
            ? { outer: one, inner: other }
            : other.el.contains(one.el)
              ? { outer: other, inner: one }
              : null;
          if (nest) {
            const { outer, inner } = nest;
            const o = outer.r;
            const n = inner.r;
            if (
              n.left < o.left - 0.5 ||
              n.top < o.top - 0.5 ||
              n.right > o.right + 0.5 ||
              n.bottom > o.bottom + 0.5
            )
              out.push(`${name(inner.el)} sticks out of ${name(outer.el)}`);
            const walk = document.createTreeWalker(outer.el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
            for (let node = walk.nextNode(); node; node = walk.nextNode()) {
              // The inner itself, what it holds, and what holds it inside the holder are it, not beside it.
              if (node.contains(inner.el) || inner.el.contains(node)) continue;
              const words = (node.textContent ?? '').trim();
              let drawn: DOMRect[] = [];
              if (node instanceof Element) drawn = [node.getBoundingClientRect()];
              else if (words !== '') {
                const range = document.createRange();
                range.selectNodeContents(node);
                drawn = [...range.getClientRects()];
              }
              for (const c of drawn)
                if (
                  Math.min(n.right, c.right) - Math.max(n.left, c.left) > 1 &&
                  Math.min(n.bottom, c.bottom) - Math.max(n.top, c.top) > 1
                )
                  out.push(
                    `${name(inner.el)} overlaps ${node instanceof Element ? name(node) : `“${words.slice(0, 40)}”`} in ${name(outer.el)}`,
                  );
            }
            continue;
          }
          const overlap =
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
          if (overlap) out.push(`${name(one.el)} overlaps ${name(other.el)}`);
        }
      });
    }
    // Every column's controls stay inside it (a row of tabs and buttons must fit its width); the centre's
    // too, with the open playlist above the slides (Session 26a).
    for (const id of ['column-left', 'column-middle', 'column-right']) {
      const column = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      if (!column) continue;
      for (const el of document.querySelectorAll(
        `[data-testid="${id}"] button, [data-testid="${id}"] [role="tab"]`,
      )) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.left < column.left - 0.5 || r.right > column.right + 0.5))
          out.push(`${name(el)} sticks out of ${id}`);
      }
    }
    // The middle has room for its rows (Session 55: the slides are rows there).
    const grid = document.querySelector('[data-testid="column-middle"]')?.getBoundingClientRect();
    if (!grid || grid.width < 380) out.push(`the slides have too little room (${grid?.width ?? 0} px)`);
    return out;
  });
  expect(problems, what).toEqual([]);
}

for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`at ${width} x ${height} nothing is cut off or overlapping`, async () => {
    const { app } = await launchApp();
    const win = await operatorPage(app);
    await win.setViewportSize({ width, height });
    await setUpPlaceholderShow(win);
    await showRunning(win);
    // A message on the screens and a sound would light more of the bar; the slide is enough here.
    await expectLaidOut(win, `the operator window at ${width} x ${height}`);
    // The slides as rows, one a line, each group's name where it starts (Session 55).
    await importGroupsKirtan(win);
    await openGroupsKirtan(win);
    await expectSlideRows(win, `the slides at ${width} x ${height}`);
    await expectLaidOut(win, `the groups kirtan at ${width} x ${height}`);
    // With a dialog open too.
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const sheet = win.getByRole('dialog', { name: 'Screens' });
    await expect(sheet).toBeVisible();
    // Where it settles, once it has slid in (Session 26g).
    await settled(win);
    const box = await sheet.boundingBox();
    expect(
      box &&
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= width + 0.5 &&
        box.y + box.height <= height + 0.5,
    ).toBe(true);
    await app.close();
  });
}

test('the columns change from the keyboard, and are kept after a restart; the slides are rows, one a line', async () => {
  // Owner-approved alpha.30 Console defaults include its rail. Keyboard step
  // sizes and every native rectangle/persistence assertion remain unchanged.
  const initial = arrangementColumns(arrangementGrid('console', 1600), 1600);
  const widenedList = initial.listColumn + 64;
  const widenedLive = initial.liveColumn + 16;
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await win.setViewportSize({ width: 1600, height: 900 });
  await importGroupsKirtan(win);
  await openGroupsKirtan(win);
  // Session 55 (Part 4): the slides are rows, a slide each (the thumbnail size went with the slide grid).
  await expectSlideRows(win, 'the slides');
  await expect(win.getByRole('slider', { name: 'Thumbnail size' })).toHaveCount(0);
  const library = win.getByRole('separator', { name: 'Resize the playlists' });
  const live = win.getByRole('separator', { name: 'Resize the live column' });
  await library.focus();
  // The focus ring shows where the keyboard is.
  await expect(library).toBeFocused();
  // From the approved Console defaults at1600: Shift+→ widens the playlists64px
  // and ← widens LIVE16px (Splitter BIG_STEP/STEP); LIVE grows leftwards.
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-window-width', '1600');
  await expect(library).toHaveAttribute('aria-valuenow', String(initial.listColumn));
  await expect(live).toHaveAttribute('aria-valuenow', String(initial.liveColumn));
  await win.keyboard.press('Shift+ArrowRight');
  await expect(library).toHaveAttribute('aria-valuenow', String(widenedList));
  await live.focus();
  await win.keyboard.press('ArrowLeft');
  await expect(live).toHaveAttribute('aria-valuenow', String(widenedLive));
  // The playlists' column is the splitter's width (the grid's `left` area, ArrangementGrid.tsx `column-left`).
  const leftWidth = await win.getByTestId('column-left').evaluate((el) => el.getBoundingClientRect().width);
  expect(leftWidth).toBe(widenedList);
  // A button shows a visible focus ring.
  await win.getByRole('button', { name: 'Screens', exact: true }).focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Tab');
  const ring = await win.evaluate(() => {
    const el = document.activeElement;
    return el ? getComputedStyle(el).outlineStyle : 'none';
  });
  expect(ring).not.toBe('none');
  await first.app.close();

  const second = await relaunchApp(first.userData);
  const win2 = await operatorPage(second.app);
  await win2.setViewportSize({ width: 1600, height: 900 });
  await openGroupsKirtan(win2);
  await expectSlideRows(win2, 'the slides after a restart');
  await expect(win2.getByTestId('arrangement-grid')).toHaveAttribute('data-window-width', '1600');
  await expect(win2.getByRole('separator', { name: 'Resize the playlists' })).toHaveAttribute(
    'aria-valuenow',
    String(widenedList),
  );
  await expect(win2.getByRole('separator', { name: 'Resize the live column' })).toHaveAttribute(
    'aria-valuenow',
    String(widenedLive),
  );
  expect(
    await win2.evaluate(async () => (await (globalThis as PageGlobals).drashti.app.getInfo()).name),
  ).toBe('Drashti');
  await second.app.close();
});
