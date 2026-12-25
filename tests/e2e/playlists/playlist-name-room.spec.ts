import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The chosen playlist's name has the whole row (the owner, 10 Dec 2026, alpha.28): "The chosen playlist's name uses the
 * full width, and its Rename and Delete buttons appear on hover or keyboard focus, as list rows already do." Before,
 * the chosen row kept Rename's and Delete's room (pr-22) whether they were wanted or not, so its name lost 56 px to
 * every other row's and was cut even at 1920 × 1080.
 *
 * Now the chosen row keeps only the mouse's ⋯'s room, as every other row does; under the pointer, or with the keyboard's
 * focus in it, it takes Rename's and Delete's room again and they show beside its name, never over it, and the row
 * keeps its size (a row that changes size under the pointer cancels a drag). Unseen, they stay in the Tab order and
 * to a screen reader: Tab reaches each from the row, Shift+Tab from the row after, and either shows them.
 *
 * Measured at 1920 × 1080 and CI's 1024 × 645, in Pro Mode. Placeholder names only.
 */

const SIZES = [{ width: 1920, height: 1080 }, CI_WINDOW] as const;

/** Words for a name as long as the room allows (cut to fit by measuring). */
const WORDS =
  'Placeholder A, Sunday evening sabha with the youth kirtan, the katha and the bal mandal in the main hall, then the arti and the prasad in the courtyard for everyone';

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

interface Seen {
  row: Rect;
  name: Rect;
  room: number;
  cut: boolean;
  count: Rect | null;
  /** The buttons over the row's end that can be seen now, by label, with whether the pointer finds each. */
  shown: { label: string; rect: Rect; hit: boolean }[];
  /** The chosen row's backing under them (alpha.28 UI P2), while it can be seen. */
  backing: Rect | null;
}

/** A row's name, its count and which of its end buttons are seen (opacity and visibility up to its list item). */
const seen = (win: Page, id: string): Promise<Seen> =>
  win.evaluate((id) => {
    const box = (el: Element): Rect => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const item = document.querySelector(`[data-testid="column-left"] li[data-select-id="${id}"]`);
    const row = item?.querySelector('[data-testid="playlist-node"]');
    const name = row?.querySelector('[data-testid="playlist-node-name"]');
    if (!(item instanceof HTMLElement) || !row || !(name instanceof HTMLElement))
      throw new Error(`no row ${id}`);
    const count = row.querySelector('span.tabular-nums');
    const visible = (el: HTMLElement) => {
      if (getComputedStyle(el).visibility === 'hidden' || el.getClientRects().length === 0) return false;
      for (let at: HTMLElement | null = el; at && at !== item; at = at.parentElement)
        if (Number(getComputedStyle(at).opacity) === 0) return false;
      return true;
    };
    const takes = (el: Element) => {
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return at !== null && (at === el || el.contains(at));
    };
    return {
      row: box(row),
      name: box(name),
      room: name.clientWidth,
      cut: name.scrollWidth > name.clientWidth,
      count: count ? box(count) : null,
      backing: (() => {
        const under = item.querySelector<HTMLElement>('[data-row-backing]');
        return under && visible(under) ? box(under) : null;
      })(),
      shown: [...item.querySelectorAll<HTMLElement>('button')]
        .filter((el) => el !== row && visible(el))
        .map((el) => ({
          label: el.getAttribute('aria-label') ?? '',
          rect: box(el),
          hit: takes(el),
        })),
    };
  }, id);

const over = (a: Rect, b: Rect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

/** The pointer over the middle column, so no row is under it. */
async function pointerAway(win: Page): Promise<void> {
  const middle = await win.getByTestId('column-middle').boundingBox();
  if (!middle) throw new Error('no middle column');
  await win.mouse.move(Math.round(middle.x + middle.width / 2), Math.round(middle.y + middle.height / 2));
}

/** The longest start of WORDS whose drawn width, in the row's own font, is at most `width`. */
const nameOfWidth = (win: Page, id: string, width: number) =>
  win.evaluate(
    ({ id, width, words }) => {
      const name = document.querySelector(
        `[data-testid="column-left"] li[data-select-id="${id}"] [data-testid="playlist-node-name"]`,
      );
      if (!name) throw new Error(`no row ${id}`);
      const context = document.createElement('canvas').getContext('2d');
      if (!context) throw new Error('no canvas');
      context.font = getComputedStyle(name).font;
      let best = '';
      for (let end = 1; end <= words.length; end++) {
        const text = words.slice(0, end).trimEnd();
        if (context.measureText(text).width <= width) best = text;
        else break;
      }
      return { text: best, width: context.measureText(best).width };
    },
    { id, width, words: WORDS },
  );

test('the chosen playlist’s name has the whole row, at 1920 × 1080 and 1024 × 645: Rename and Delete show beside it only under the pointer or with the keyboard’s focus, never over it, the row never changing size, and they stay in the Tab order and to a screen reader (the owner, 10 Dec 2026)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const ids = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const made = async (name: string) => {
        const result = await d.playlists.create(name, null, false);
        const id = result.ok ? result.ids[0] : undefined;
        if (id === undefined) throw new Error(`could not make ${name}`);
        return id;
      };
      // In this order in the list: the one chosen, then another, so Shift+Tab from the other reaches Delete.
      return { chosen: await made('Placeholder A chosen'), other: await made('Placeholder B other') };
    });
    const panel = win.getByRole('region', { name: 'Playlists', exact: true });
    const rowOf = (id: string) => panel.locator(`[data-testid="playlist-node"][data-node-id="${id}"]`);
    const named = (label: string) => panel.getByRole('button', { name: label, exact: true });
    await expect(rowOf(ids.chosen)).toHaveCount(1);
    await expect(rowOf(ids.other)).toHaveCount(1);
    const rows = await panel
      .getByTestId('playlist-node')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id')));
    expect(rows.indexOf(ids.other), 'the other row is after the chosen one').toBe(
      rows.indexOf(ids.chosen) + 1,
    );

    for (const size of SIZES) {
      const at = `${String(size.width)} × ${String(size.height)}`;
      await sizeOperatorWindow(app, win, size);
      // Chosen with the pointer (a click: no keyboard focus shown, the last size's let go first), then the pointer away.
      await win.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      await rowOf(ids.chosen).getByTestId('playlist-node-name').click();
      await expect(rowOf(ids.chosen)).toHaveAttribute('aria-current', 'true');
      await pointerAway(win);

      // Its name has the room every other row's has (same count, same depth): ⋯'s room alone at its end.
      const other = await seen(win, ids.other);
      const rest = await seen(win, ids.chosen);
      expect
        .soft(
          rest.room,
          `${at}: the chosen row’s name has the room another row’s has (${String(other.room)} px)`,
        )
        .toBeGreaterThanOrEqual(other.room - 0.5);
      expect
        .soft(
          rest.shown.map((s) => s.label),
          `${at}: Rename and Delete unseen at rest`,
        )
        .toEqual([]);

      // A name as long as another row's room takes (10 px to spare) is whole on the chosen row too.
      const long = await nameOfWidth(win, ids.chosen, other.room - 10);
      expect(
        long.width,
        `${at}: the name is longer than the room Rename and Delete would leave`,
      ).toBeGreaterThan(other.room - 56);
      await win.evaluate(
        async ({ id, name }) => {
          const done = await (globalThis as PageGlobals).drashti.playlists.rename(id, name);
          if (!done.ok) throw new Error(done.message);
        },
        { id: ids.chosen, name: long.text },
      );
      await expect(rowOf(ids.chosen).getByTestId('playlist-node-name')).toHaveText(long.text);
      await pointerAway(win);
      const whole = await seen(win, ids.chosen);
      expect
        .soft(whole.cut, `${at}: the chosen row’s name “${long.text}” whole, not ending in “…”`)
        .toBe(false);

      // Under the pointer: Rename, Delete and ⋯ show; the row keeps its size. Re-pinned 12 Dec 2026 (alpha.28 UI P2, the
      // lead's D1 ruling; was Rename and Delete beside its name and count, never over them, the row's padding taking
      // their room so its name moved): Rename and Delete lie over its end on the backing, and its name and count keep
      // their places exactly, nothing moving.
      await rowOf(ids.chosen).hover();
      const hovered = await seen(win, ids.chosen);
      expect(
        hovered.shown.map((s) => s.label.split(' ')[0]),
        `${at}, under the pointer: Rename, Delete and ⋯ shown`,
      ).toEqual(['Rename', 'Delete', 'More']);
      expect(hovered.name, `${at}, under the pointer: its name where it was`).toEqual(whole.name);
      expect(hovered.count, `${at}, under the pointer: its count where it was`).toEqual(whole.count);
      expect(whole.backing, `${at}: no backing at rest`).toBeNull();
      for (const s of hovered.shown) {
        if (!s.label.startsWith('More'))
          expect(
            hovered.backing !== null && over(hovered.backing, s.rect),
            `${at}, under the pointer: “${s.label}” on the backing`,
          ).toBe(true);
        expect(s.hit, `${at}, under the pointer: “${s.label}” takes the pointer`).toBe(true);
      }
      // Its whole name is under the pointer in its title while the buttons take their room.
      await expect(rowOf(ids.chosen).getByTestId('playlist-node-name')).toHaveAttribute('title', long.text);
      await pointerAway(win);

      // To a screen reader, unseen: both buttons in the accessibility tree, each a Tab stop.
      for (const label of [`Rename playlist “${long.text}”`, `Delete playlist “${long.text}”`]) {
        const button = named(label);
        await expect(button, `${at}: “${label}” to a screen reader`).toHaveCount(1);
        await expect(button, `${at}: “${label}” a Tab stop`).toHaveAttribute('tabindex', '0');
      }

      // The keyboard: Tab from the row to Rename, then Delete, each shown while it has the focus; Tab on to the next
      // row (⋯ is the mouse's), where they are unseen again; Shift+Tab back reaches Delete, shown.
      await rowOf(ids.chosen).focus();
      await win.keyboard.press('Tab');
      await expect(named(`Rename playlist “${long.text}”`)).toBeFocused();
      const onRename = await seen(win, ids.chosen);
      expect(
        onRename.shown.map((s) => s.label.split(' ')[0]),
        `${at}, the keyboard on Rename: Rename and Delete shown`,
      ).toEqual(['Rename', 'Delete']);
      // Re-pinned 12 Dec 2026 (alpha.28 UI P2, the lead's D1 ruling; was never over its name): on the backing, its name
      // where it was.
      expect(onRename.name, `${at}, the keyboard on Rename: its name where it was`).toEqual(whole.name);
      for (const s of onRename.shown)
        expect(
          onRename.backing !== null && over(onRename.backing, s.rect),
          `${at}, the keyboard on Rename: “${s.label}” on the backing`,
        ).toBe(true);
      await win.keyboard.press('Tab');
      await expect(named(`Delete playlist “${long.text}”`)).toBeFocused();
      expect(
        (await seen(win, ids.chosen)).shown.map((s) => s.label.split(' ')[0]),
        `${at}, the keyboard on Delete: Rename and Delete shown`,
      ).toEqual(['Rename', 'Delete']);
      await win.keyboard.press('Tab');
      await expect(rowOf(ids.other)).toBeFocused();
      const away = await seen(win, ids.chosen);
      expect.soft(away.shown, `${at}, the keyboard on the next row: Rename and Delete unseen`).toEqual([]);
      expect.soft(away.cut, `${at}, the keyboard on the next row: the chosen row’s name whole`).toBe(false);
      await win.keyboard.press('Shift+Tab');
      await expect(named(`Delete playlist “${long.text}”`)).toBeFocused();
      expect(
        (await seen(win, ids.chosen)).shown.map((s) => s.label.split(' ')[0]),
        `${at}, Shift+Tab back to Delete: Rename and Delete shown`,
      ).toEqual(['Rename', 'Delete']);
      // And on the row itself from the keyboard: shown too (the keyboard's focus in the row).
      await win.keyboard.press('Shift+Tab');
      await win.keyboard.press('Shift+Tab');
      await expect(rowOf(ids.chosen)).toBeFocused();
      const onRow = await seen(win, ids.chosen);
      expect(
        onRow.shown.map((s) => s.label.split(' ')[0]),
        `${at}, the keyboard on the row: Rename and Delete shown`,
      ).toEqual(['Rename', 'Delete']);

      // The row the same size at rest, under the pointer and with the keyboard.
      for (const [state, s] of [
        ['under the pointer', hovered],
        ['the keyboard on Rename', onRename],
        ['the keyboard on the row', onRow],
      ] as const) {
        expect(s.row.width, `${at}, ${state}: the row keeps its width`).toBeCloseTo(whole.row.width, 1);
        expect(s.row.height, `${at}, ${state}: the row keeps its height`).toBeCloseTo(whole.row.height, 1);
      }
      // Back to a short name for the next size.
      await win.evaluate(
        async ({ id }) => {
          await (globalThis as PageGlobals).drashti.playlists.rename(id, 'Placeholder A chosen');
        },
        { id: ids.chosen },
      );
      await expect(rowOf(ids.chosen).getByTestId('playlist-node-name')).toHaveText('Placeholder A chosen');
    }
  } finally {
    await app.close();
  }
});

/*
 * The backing under Rename and Delete is the chosen row's own fill (a28-review-ui #4, 12 Dec 2026): in every Depth look
 * a control's --state-fill is a colour of its own (measured for the named looks, White's a 10 % mix of its words), so a
 * backing in it drew a block of another colour on the row. Pointed at and pressed (a pressed row takes P0's --d-press).
 * alpha.31: White and Saffron went with the old colours (the owner's approved Console set, 19 Dec 2026), so the two
 * default colours and a warm and a silver one are read instead; the check compares the two fills, never a fixed colour.
 * Console's chosen fill lets the ground through (console-look.css, --console-acs), so what is compared is what is seen:
 * the row's fill on the ground it lies on, and the backing on the row's words, which it is there to cover.
 */
test('the chosen playlist’s backing under Rename and Delete is the row’s own fill, pointed at and pressed, in four of the approved colours (a28-review-ui #4)', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const id = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.playlists.create(
        'Placeholder backing',
        null,
        false,
      );
      const chosen = made.ok ? made.ids[0] : undefined;
      if (chosen === undefined) throw new Error('could not make the playlist');
      return chosen;
    });
    const row = win.locator(`[data-testid="playlist-node"][data-node-id="${id}"]`);
    const name = row.getByTestId('playlist-node-name');
    await name.click();
    await expect(row).toHaveAttribute('aria-current', 'true');
    // The row's own: the warm-up (ui/panels/structure-warm-up.tsx) draws one more, once, out of sight.
    const backing = win.locator('[data-row-backing][aria-hidden="true"]');
    // Read once the row's and the backing's colour changes have ended (the row's fill fades over P0's press time).
    const fills = () =>
      win.evaluate(async (nodeId) => {
        const r = document.querySelector(`[data-testid="playlist-node"][data-node-id="${nodeId}"]`);
        const b = document.querySelector('[data-row-backing][aria-hidden="true"]');
        await Promise.all([r, b].flatMap((el) => el?.getAnimations().map((a) => a.finished) ?? []));
        const pixel = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
        if (!r || !b || !pixel) return { row: null, backing: null, light: ['', ''] };
        const seen = (layers: string[]) => {
          for (const layer of layers) {
            pixel.fillStyle = layer;
            pixel.fillRect(0, 0, 1, 1);
          }
          return `rgb(${[...pixel.getImageData(0, 0, 1, 1).data].slice(0, 3).join(', ')})`;
        };
        const under: string[] = [];
        for (let el: Element | null = r; el; el = el.parentElement)
          under.unshift(getComputedStyle(el).backgroundColor);
        return {
          row: seen(under),
          backing: seen([getComputedStyle(r).color, getComputedStyle(b).backgroundColor]),
          // The light on the chosen plate (shine.css): the row's last picture, over its metal edge's, and the backing's.
          light: [getComputedStyle(r).backgroundImage, getComputedStyle(b).backgroundImage],
        };
      }, id);
    for (const look of ['s75', 's76', 's81', 's58', 's47']) {
      await chooseMenuItem(app, `appearance-${look}`);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', look);
      await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
      await name.hover();
      await expect(backing).toHaveCSS('opacity', '1');
      const pointed = await fills();
      expect(pointed.row, `${look}: the chosen row has a fill`).not.toBeNull();
      expect(pointed.backing, `${look}: pointed at, the backing is the row’s own fill`).toBe(pointed.row);
      const [plate = '', end = 'none'] = pointed.light;
      expect(plate.endsWith(`, ${end}`), `${look}: the light on the row runs on over it: ${end}`).toBe(true);
      await win.mouse.down();
      try {
        const pressed = await fills();
        expect(pressed.row, `${look}: pressed, the row takes its pressed fill`).not.toBe(pointed.row);
        expect(pressed.backing, `${look}: pressed, the backing is the row’s pressed fill`).toBe(pressed.row);
      } finally {
        await win.mouse.up();
      }
    }
  } finally {
    await app.close();
  }
});
