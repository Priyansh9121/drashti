import { consoleColumn } from '../helpers/seeing/console-columns';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * a25's narrow "Repeat" name (gate 46636238003, Windows: repeat-slides.spec.ts:171 found the Repeat Slides row's name
 * there but never visible). A Repeat Slides row's end buttons (Start, Rename, Delete and the mouse's ⋯) kept their
 * room at the row's end; in a narrow column that room, a folder's depth and a scrollbar left the name nothing. Now
 * that room is the row's last part (PlaylistPanel.tsx, REPEAT_ROW_END) and wraps under the name where the name would
 * get less than 3rem, the buttons with it. Only Repeat Slides rows: the owner's ruling (2 Dec 2026, "Repeat rows
 * only"); every other row keeps alpha.25's end padding and one line, so a day playlist's name may end in "…"
 * (QA23-STAGE8-5, operator-fit.spec.ts).
 *
 * Measured in the real window, in the narrow layouts the operator gets (CI's 1024 × 645 as it opens, and the
 * playlists at their least there and at the owner's 1410 × 900), with enough playlists for a scrollbar, for each kind
 * of row (a playlist, a Repeat Slides playlist, a folder, and both kinds inside the folder), idle, chosen (Rename and
 * Delete shown) and under the pointer (⋯ shown). A Repeat Slides row's name has 3rem at least, is drawn and takes the
 * pointer. For every row, as alpha.25 promised: its name ends inside its row, no button shown lies over its name or
 * its count, each is inside the column and its row and takes the pointer, and the row never changes size as it is
 * chosen or hovered (that would cancel a drag). In a wide column every row is as it was: one 32 px line, its name and
 * its buttons centred on it. Placeholder names only.
 *
 * Since alpha.27 (the owner's 9 Dec 2026 answer, "Yes, show only ⋯"; ui-centre11 found every name cut to two or three
 * letters at 1024 × 645): a row not chosen shows only the mouse's ⋯ under the pointer (and a Repeat Slides row its
 * Start), and keeps only ⋯'s room at its end; Rename and Delete are the chosen row's, and in the ⋯ menu. So each row is
 * also seen not chosen and under the pointer, its controls just those.
 *
 * Since alpha.28 (the owner's 10 Dec 2026 answer: the chosen playlist's name has the whole row): the chosen row keeps
 * only ⋯'s room too, and shows Rename and Delete under the pointer or with the keyboard's focus in it, taking their room
 * back then. So the chosen row with the pointer away shows neither (a Repeat Slides row its Start), and under the
 * pointer all three, beside its name (playlist-name-room.spec.ts measures that, and the keyboard).
 */

const OWNERS_WINDOW = { width: 1410, height: 900 } as const;
const FILLERS = 24;
// alpha.28 UI: 242, so 218 px of content beside the column divider's empty 24 px (operator/layout/Layout.tsx). Simple Mode keeps
// it in alpha.29 (ui29 design-zones/BUILD-SPEC.md §1b: Simple Mode stays as it is, alpha.28's own layout).
const PLAYLISTS_LEAST = 242;
// alpha.29, Pro Mode (the arrangements, 6883eeb92 and 96a5ae10b; BUILD-SPEC.md §2, A `console`, the arrangement Drashti
// opens in: the list column 224 px at 1024 and 258 px at 1280): the list column's least is its 1024 px width, at every
// window width (arrangement-columns.ts). alpha.28's was 242, as Simple Mode's above.
const PRO_PLAYLISTS_LEAST = consoleColumn(1024, 'list').min;
// alpha.29, Pro Mode: as the playlists open in a window 1280 px wide or wider (the same notes: "Columns are given at
// 1024 px and 1280 px; between those, interpolate linearly", and 6883eeb92's arrangement-grid.test.ts keeps the approved
// endpoints outside that range). alpha.28's was 316.
const PRO_PLAYLISTS_WIDE = consoleColumn(1410, 'list').defaultValue;

type Key = 'repeat' | 'repeatIn' | 'inside' | 'ordinary' | 'folder';
type Ids = Record<Key | 'filler', string>;

/** Children before their folder: choosing the folder with the pointer folds it. */
const ROWS: readonly { key: Key; what: string; start: boolean; count: boolean }[] = [
  { key: 'repeat', what: 'a Repeat Slides playlist', start: true, count: true },
  { key: 'repeatIn', what: 'a Repeat Slides playlist in a folder', start: true, count: true },
  { key: 'inside', what: 'a playlist in a folder', start: false, count: true },
  { key: 'ordinary', what: 'a playlist', start: false, count: true },
  { key: 'folder', what: 'a folder', start: false, count: false },
];

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}
interface Seen {
  row: Rect;
  name: Rect;
  nameHit: boolean;
  count: Rect | null;
  column: Rect;
  scrollbar: number;
  scrolls: boolean;
  rem: number;
  controls: { label: string; rect: Rect; hit: boolean }[];
  /** The chosen row's backing under its Rename and Delete (alpha.28 UI P2), while it can be seen. */
  backing: Rect | null;
}

async function makeRows(win: Page): Promise<Ids> {
  const ids = await win.evaluate(async (fillers) => {
    const d = (globalThis as PageGlobals).drashti;
    const first = (
      made: { ok: true; ids: string[] } | { ok: false; message: string },
      what: string,
    ): string => {
      const id = made.ok ? made.ids[0] : undefined;
      if (id === undefined) throw new Error(`could not make ${what}`);
      return id;
    };
    const folder = first(
      await d.playlists.create('Placeholder folder for narrow rows', null, true),
      'the folder',
    );
    const repeat = first(await d.playlists.createRepeat(null), 'a Repeat Slides playlist');
    await d.playlists.rename(repeat, 'Placeholder Hall Pictures');
    const repeatIn = first(await d.playlists.createRepeat(folder), 'a Repeat Slides playlist in the folder');
    await d.playlists.rename(repeatIn, 'Placeholder Repeat Slides inside the folder');
    const inside = first(
      await d.playlists.create('Placeholder playlist inside the folder', folder, false),
      'a playlist in the folder',
    );
    const ordinary = first(
      await d.playlists.create('Placeholder ordinary playlist', null, false),
      'a playlist',
    );
    let filler = '';
    for (let i = 1; i <= fillers; i++)
      filler = first(await d.playlists.create(`Placeholder filler ${String(i)}`, null, false), 'a filler');
    return { folder, repeat, repeatIn, inside, ordinary, filler };
  }, FILLERS);
  for (const id of Object.values(ids)) await expect(rowOf(win, id)).toHaveCount(1);
  return ids;
}

const rowOf = (win: Page, id: string): Locator =>
  win.locator(`[data-testid="column-left"] [data-testid="playlist-node"][data-node-id="${id}"]`);

const playlistsSplitter = (win: Page) =>
  win.getByRole('separator', { name: 'Resize the playlists', exact: true });

/** The pointer over the middle, so no row is under it. */
async function pointerAway(win: Page): Promise<void> {
  const middle = await win.getByTestId('column-middle').boundingBox();
  if (!middle) throw new Error('no middle column');
  await win.mouse.move(Math.round(middle.x + middle.width / 2), Math.round(middle.y + middle.height / 2));
}

/**
 * The folder open, so the rows in it are drawn (choosing it with the pointer folds it). The pointer on its name's first
 * letters, as everyRow's: chosen (everyRow's last row), with the pointer away, the middle of its name can lie where its
 * see-through Rename comes (since alpha.28), as it did on CI's 1024-wide windows beside a drawn scrollbar (run 270).
 */
async function folderOpen(win: Page, ids: Ids): Promise<void> {
  const folder = rowOf(win, ids.folder);
  if ((await folder.getAttribute('aria-expanded')) === 'false')
    await folder.getByTestId('playlist-node-name').click({ position: { x: 4, y: 4 } });
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
}

async function layout(
  app: ElectronApplication,
  win: Page,
  size: { width: number; height: number },
  /** The playlists' least, to press Home to and find there; null keeps them as they are. */
  least: number | null,
): Promise<void> {
  await sizeOperatorWindow(app, win, size);
  const splitter = playlistsSplitter(win);
  if (least !== null) {
    await splitter.focus();
    await splitter.press('Home');
    await expect(splitter).toHaveAttribute('aria-valuenow', String(least));
  }
  await pointerAway(win);
}

/** Where a row's parts are, which of its end buttons are shown, and what the pointer finds on each. */
const seen = (win: Page, id: string): Promise<Seen> =>
  win.evaluate((id) => {
    const box = (el: Element): Rect => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const takes = (el: Element) => {
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return at !== null && (at === el || el.contains(at));
    };
    const item = document.querySelector(`[data-testid="column-left"] li[data-select-id="${id}"]`);
    const row = item?.querySelector('[data-testid="playlist-node"]');
    const name = row?.querySelector('[data-testid="playlist-node-name"]');
    const column = document.querySelector('[data-testid="column-left"]');
    const list = item?.closest('ul');
    if (!(item instanceof HTMLElement) || !row || !name || !column || !(list instanceof HTMLElement))
      throw new Error(`no row ${id}`);
    const count = [...row.querySelectorAll('span')].find(
      (el) =>
        /^\d+$/u.test(el.textContent.trim()) && el.closest('[data-testid="playlist-node-name"]') === null,
    );
    const shown = (el: HTMLElement) => {
      if (getComputedStyle(el).visibility === 'hidden' || el.getClientRects().length === 0) return false;
      for (let at: HTMLElement | null = el; at && at !== item; at = at.parentElement)
        if (Number(getComputedStyle(at).opacity) === 0) return false;
      return true;
    };
    const controls = [...item.querySelectorAll('button')]
      .filter((el) => el !== row && shown(el))
      .map((el) => ({ label: el.getAttribute('aria-label') ?? '', rect: box(el), hit: takes(el) }));
    return {
      row: box(row),
      name: box(name),
      nameHit: takes(name),
      count: count ? box(count) : null,
      column: box(column),
      scrollbar: list.offsetWidth - list.clientWidth,
      scrolls: list.scrollHeight > list.clientHeight + 1,
      rem: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
      controls,
      backing: (() => {
        const under = item.querySelector<HTMLElement>('[data-row-backing]');
        return under && shown(under) ? box(under) : null;
      })(),
    };
  }, id);

const over = (a: Rect, b: Rect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

/**
 * `rest`: the chosen row with the pointer away, given for one whose Rename and Delete lie over its end while they show
 * (alpha.28 UI P2, the lead's D1 ruling: every chosen row but a Repeat Slides one, whose buttons have a room of their
 * own).
 */
function check(s: Seen, where: string, kind: (typeof ROWS)[number], state: string, rest?: Seen): void {
  const at = `${where}, ${kind.what}, ${state}`;
  // A Repeat Slides row's name, always in sight (the owner's ruling: Repeat rows only).
  if (kind.start) {
    expect(s.name.width, `${at}: its name has 3rem at least`).toBeGreaterThanOrEqual(3 * s.rem - 0.5);
    expect(s.name.height, `${at}: its name is drawn`).toBeGreaterThan(0);
    expect(s.nameHit, `${at}: the pointer on its name finds its name`).toBe(true);
  }
  expect(s.name.right, `${at}: its name ends inside its row`).toBeLessThanOrEqual(s.row.right + 0.5);
  if (kind.count) expect(s.count?.width ?? 0, `${at}: its count is shown`).toBeGreaterThan(0);
  if (kind.start)
    expect(
      s.controls.some((c) => c.label.startsWith('Start ')),
      `${at}: its Start is shown`,
    ).toBe(true);
  for (const c of s.controls) {
    // Re-pinned 12 Dec 2026 (alpha.28 UI P2, the lead's D1 ruling; was never over its name or count, the chosen row's
    // padding taking their room so its name moved): the chosen row's Rename and Delete, while they show, lie over its
    // end on its backing, its name and count where they were at rest (below); ⋯, Start and every other row's never.
    if (rest && /^(?:Rename|Delete) /u.test(c.label))
      expect(s.backing !== null && over(s.backing, c.rect), `${at}: “${c.label}” on the row’s backing`).toBe(
        true,
      );
    else {
      expect(over(s.name, c.rect), `${at}: “${c.label}” lies over its name`).toBe(false);
      if (s.count) expect(over(s.count, c.rect), `${at}: “${c.label}” lies over its count`).toBe(false);
    }
    expect(c.rect.right, `${at}: “${c.label}” inside the column`).toBeLessThanOrEqual(s.column.right + 0.5);
    expect(c.rect.top, `${at}: “${c.label}” inside its row`).toBeGreaterThanOrEqual(s.row.top - 0.5);
    expect(c.rect.bottom, `${at}: “${c.label}” inside its row`).toBeLessThanOrEqual(s.row.bottom + 0.5);
    expect(c.hit, `${at}: “${c.label}” takes the pointer`).toBe(true);
  }
  if (rest) {
    expect(s.name, `${at}: its name where it was with the pointer away`).toEqual(rest.name);
    expect(s.count, `${at}: its count where it was with the pointer away`).toEqual(rest.count);
  }
}

/** Each kind of row idle, chosen and under the pointer, in the layout as it is now. */
async function everyRow(win: Page, ids: Ids, where: string, pro: boolean): Promise<Record<string, number>> {
  const widths: Record<string, number> = {};
  await folderOpen(win, ids);
  for (const kind of ROWS) {
    const id = ids[kind.key];
    const row = rowOf(win, id);
    const name = row.getByTestId('playlist-node-name');
    // Idle: another row chosen, the pointer elsewhere.
    await rowOf(win, ids.filler).getByTestId('playlist-node-name').click();
    await expect(row).not.toHaveAttribute('aria-current', 'true');
    await pointerAway(win);
    await row.scrollIntoViewIfNeeded();
    const idle = await seen(win, id);
    expect(idle.scrolls, `${where}: the playlists scroll (a scrollbar where the system draws one)`).toBe(
      true,
    );
    check(idle, where, kind, 'idle');
    widths[`${kind.key} (scrollbar ${String(idle.scrollbar)})`] = Math.round(idle.name.width);
    // Not chosen, under the pointer: ⋯ alone (and a Repeat Slides row's Start), Rename and Delete not (the owner's
    // 9 Dec answer, "Yes, show only ⋯").
    await name.hover();
    const idleHovered = await seen(win, id);
    check(idleHovered, where, kind, 'not chosen, under the pointer');
    expect(
      idleHovered.controls.map((c) => c.label.split(' ')[0]),
      `${where}, ${kind.what}, not chosen, under the pointer: only ⋯${kind.start ? ' and Start' : ''} shown`,
    ).toEqual(kind.start ? ['Start', 'More'] : ['More']);
    // Chosen with the pointer on its visible name (repeat-slides.spec.ts:171's own step), then the pointer away.
    await name.click();
    await expect(row).toHaveAttribute('aria-current', 'true');
    if (pro && kind.key === 'repeat')
      await expect(win.getByTestId('playlist-title')).toHaveText('Placeholder Hall Pictures');
    await pointerAway(win);
    await row.scrollIntoViewIfNeeded();
    const chosen = await seen(win, id);
    check(chosen, where, kind, 'chosen');
    // Rename and Delete see-through until the pointer or the keyboard's focus is in the row (the owner's 10 Dec 2026
    // answer, alpha.28: the chosen row's name has the whole row; playlist-name-room.spec.ts).
    expect(
      chosen.controls.map((c) => c.label.split(' ')[0]),
      `${where}, ${kind.what}, chosen, the pointer away: Rename and Delete not seen${kind.start ? ', Start seen' : ''}`,
    ).toEqual(kind.start ? ['Start'] : []);
    // Under the pointer: Rename, Delete and the mouse's ⋯; Rename and Delete on the backing over its end, a Repeat
    // Slides row's beside its name, ⋯ over neither its name nor its count (check). The pointer on its
    // name's first letters: at rest, in a narrow column, the middle of the name lies where Rename and Delete come, and
    // there, see-through, they take the pointer (a11y-display's reach), showing as it comes over the row.
    await name.hover({ position: { x: 4, y: 4 } });
    const hovered = await seen(win, id);
    check(hovered, where, kind, 'under the pointer', kind.start ? undefined : chosen);
    expect(
      hovered.controls.map((c) => c.label.split(' ')[0]),
      `${where}, ${kind.what}, chosen, under the pointer: Rename, Delete and ⋯ shown`,
    ).toEqual(expect.arrayContaining(['Rename', 'Delete', 'More']));
    // The same size, idle, chosen and hovered.
    for (const other of [idleHovered, chosen, hovered]) {
      expect(other.row.height, `${where}, ${kind.what}: the row keeps its height`).toBeCloseTo(
        idle.row.height,
        1,
      );
      expect(other.row.width, `${where}, ${kind.what}: the row keeps its width`).toBeCloseTo(
        idle.row.width,
        1,
      );
    }
  }
  return widths;
}

test('Pro Mode, narrow playlists (1024 × 645 as it opens, and the playlists at their least there and at 1410 × 900), with a scrollbar: a Repeat Slides row keeps 3rem of its name, and no row’s name or count is under its buttons, idle, chosen and under the pointer', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const ids = await makeRows(win);
    for (const { size, least, where } of [
      { size: CI_WINDOW, least: null, where: '1024 × 645, the playlists as they open' },
      { size: CI_WINDOW, least: PRO_PLAYLISTS_LEAST, where: '1024 × 645, the playlists at their least' },
      { size: OWNERS_WINDOW, least: PRO_PLAYLISTS_LEAST, where: '1410 × 900, the playlists at their least' },
    ]) {
      await layout(app, win, size, least);
      const widths = await everyRow(win, ids, where, true);
      test
        .info()
        .annotations.push({ type: 'name widths (px)', description: `${where}: ${JSON.stringify(widths)}` });
    }
  } finally {
    await app.close();
  }
});

test('Simple Mode, the playlists at their least in 1024 × 645, with a scrollbar: a Repeat Slides row keeps 3rem of its name, and no row’s name or count is under its buttons, idle, chosen and under the pointer', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const ids = await makeRows(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await layout(app, win, CI_WINDOW, PLAYLISTS_LEAST);
    const where = 'Simple Mode, 1024 × 645, the playlists at their least';
    const widths = await everyRow(win, ids, where, false);
    test
      .info()
      .annotations.push({ type: 'name widths (px)', description: `${where}: ${JSON.stringify(widths)}` });
  } finally {
    await app.close();
  }
});

test('a wide column (1410 × 900, the playlists as they open): every kind of row is one 32 px line as before, or a Repeat Slides row two lines, its name and its end buttons centred on it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const ids = await makeRows(win);
    await layout(app, win, OWNERS_WINDOW, null);
    await expect(playlistsSplitter(win)).toHaveAttribute('aria-valuenow', String(PRO_PLAYLISTS_WIDE));
    await folderOpen(win, ids);
    for (const kind of ROWS) {
      const row = rowOf(win, ids[kind.key]);
      await row.getByTestId('playlist-node-name').hover();
      const s = await seen(win, ids[kind.key]);
      const where = `1410 × 900, ${kind.what}, under the pointer`;
      check(s, '1410 × 900', kind, 'under the pointer');
      const middle = (r: Rect) => (r.top + r.bottom) / 2;
      // Where the list's scrollbar takes room (Windows, CI's Mac VM: 11 px), a Repeat Slides playlist in a folder may
      // put its end buttons on a second line under its name, as a25's narrow rule does (its name keeps its 3rem, whole,
      // and nothing lies over it: check above): the owner's ruling for the left column (12 Dec 2026, ~10:2x: "Yes, A2";
      // the playlists' even 32 px edges kept). Where the scrollbar takes none, as on his Mac, one 32 px line as before.
      // alpha.29 (the lead's ruling under the owner's delegation, 15 Dec 2026: two-line rows in the narrower alpha.29
      // column are accepted): Pro Mode's list column opens here at 258 px, not alpha.28's 316, so a Repeat Slides row,
      // in a folder or not, may take that same second line with or without a scrollbar (a25's narrow rule: only Repeat
      // Slides rows wrap, REPEAT_ROW_END). Every other kind of row keeps one 32 px line, as before.
      if (kind.start && s.row.height > 2 * s.rem + 0.5) {
        const at = `${where}, scrollbars taking ${String(s.scrollbar)} px`;
        expect(
          s.row.height,
          `${at}: its line and its buttons' 1.75rem under it, no more`,
        ).toBeLessThanOrEqual(3.75 * s.rem + 0.5);
        expect(s.name.top, `${at}: its name on its first line`).toBeGreaterThanOrEqual(s.row.top - 0.5);
        for (const c of s.controls)
          expect(c.rect.top, `${at}: “${c.label}” under its name`).toBeGreaterThanOrEqual(
            s.name.bottom - 0.5,
          );
        continue;
      }
      expect(s.row.height, `${where}: one 2rem line`).toBeCloseTo(2 * s.rem, 1);
      expect(Math.abs(middle(s.name) - middle(s.row)), `${where}: its name centred`).toBeLessThanOrEqual(1);
      for (const c of s.controls)
        expect(
          Math.abs(middle(c.rect) - middle(s.row)),
          `${where}: “${c.label}” centred`,
        ).toBeLessThanOrEqual(1);
    }
  } finally {
    await app.close();
  }
});
