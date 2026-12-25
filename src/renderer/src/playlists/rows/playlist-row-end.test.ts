import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistNode } from '../../../../shared/playlists/playlists';
import {
  CHOSEN_SHOWN,
  CHOSEN_SHOWN_ROOM,
  FORCED_END_GAP,
  MORE_ROOM,
  PlaylistPanel,
  ROW_END_ROOM,
} from '../panel/PlaylistPanel';
import { usePlaylists } from '../panel/playlist-store';
import type * as PlaylistStore from '../panel/playlist-store';

// Read the store's current state in server rendering, where Zustand normally uses its initial snapshot.
vi.mock('../panel/playlist-store', async (importOriginal) => {
  const actual = await importOriginal<typeof PlaylistStore>();
  return {
    ...actual,
    usePlaylists: Object.assign(
      (selector: (state: ReturnType<typeof actual.usePlaylists.getState>) => unknown) =>
        selector(actual.usePlaylists.getState()),
      actual.usePlaylists,
    ),
  };
});

/*
 * A Repeat Slides row's end room (a25's narrow "Repeat" name): the room Start, Rename, Delete and the mouse's ⋯ sit
 * over is the row's last part, not padding beside its name, so where the name would get less than 3rem the room wraps
 * to a line of its own under the name, and the buttons (at the row's foot) go with it. On one line the row's pr-2, one
 * gap and the end part are exactly the buttons' reach (7.25rem since alpha.28; the old end padding, 8rem, before). Every
 * other row keeps alpha.25's end padding and its one line (the owner's ruling, 2 Dec 2026: Repeat rows only; a day
 * playlist's name may end in "…", QA23-STAGE8-5). The real layout in a narrow column, on both systems, is
 * tests/e2e/playlists/narrow-playlist-names.spec.ts. Placeholder names only.
 */

const node = (over: Partial<PlaylistNode> & Pick<PlaylistNode, 'id' | 'name'>): PlaylistNode => ({
  isFolder: false,
  kind: 'normal',
  parentId: null,
  itemCount: 2,
  placeholders: 0,
  imported: false,
  template: false,
  ...over,
});

const ordinary = node({ id: 'placeholder-ordinary', name: 'Placeholder ordinary playlist' });
const repeat = node({ id: 'placeholder-repeat', name: 'Placeholder Hall Pictures', kind: 'repeat' });
const folder = node({ id: 'placeholder-folder', name: 'Placeholder folder', isFolder: true, itemCount: 0 });
const inFolder = node({
  id: 'placeholder-repeat-in-folder',
  name: 'Placeholder repeat in a folder',
  kind: 'repeat',
  parentId: folder.id,
});

beforeEach(() => {
  usePlaylists.setState({
    view: 'playlists',
    tree: [ordinary, repeat, folder, inFolder],
    templates: [],
    closed: [],
    openId: null,
    selectedNodeId: ordinary.id,
    markedNodes: [],
    renaming: null,
    unread: { playlists: false, itemsOf: null },
  });
});

const markup = (simple = false) =>
  renderToStaticMarkup(createElement(PlaylistPanel, { platform: 'win32', simple }));

/** A row's whole list item (its button and the buttons over its end). */
function itemOf(html: string, id: string): string {
  const item = new RegExp(`<li\\b[^>]*data-select-id="${id}"[^>]*>[\\s\\S]*?</li>`, 'u').exec(html)?.[0];
  expect(item, `the row of ${id}`).toBeDefined();
  return item ?? '';
}

/** The row itself: its button. */
const buttonOf = (item: string) =>
  /<button\b[^>]*data-testid="playlist-node"[\s\S]*?<\/button>/u.exec(item)?.[0] ?? '';
const classesOf = (element: string) => (/\bclass="([^"]*)"/u.exec(element)?.[1] ?? '').split(/\s+/u);
const rem = (width: string) => Number(/^w-\[([\d.]+)rem\]$/u.exec(width)?.[1] ?? Number.NaN);

describe('a Repeat Slides row’s end room (a25 narrow Repeat name)', () => {
  const repeats = [repeat, inFolder];
  const others = [ordinary, folder];

  it('wraps a Repeat Slides row rather than squeezing its name: no end padding, and the name may grow from 3rem', () => {
    const html = markup();
    for (const { id } of repeats) {
      const row = buttonOf(itemOf(html, id));
      const opening = /^<button\b[^>]*>/u.exec(row)?.[0] ?? '';
      expect(classesOf(opening), id).toEqual(
        expect.arrayContaining(['flex', 'flex-wrap', 'min-h-8', 'min-w-0', 'items-center', 'gap-x-1.5']),
      );
      // No padding of its own: the 28 px end part and the row's 1 px border make its 32 px (min-h-8); a wrapped
      // end part keeps 2 px from the name (gap-y-0.5), so the buttons at the row's foot are clear of it.
      expect(classesOf(opening), id).toEqual(expect.arrayContaining(['py-0', 'gap-y-0.5', 'pr-2', 'border']));
      expect(
        classesOf(opening).filter((c) => /^pr-(?:24|32)$/u.test(c)),
        id,
      ).toEqual([]);
      const name = /<span\b[^>]*data-testid="playlist-node-name"[^>]*>/u.exec(row)?.[0] ?? '';
      expect(classesOf(name), id).toEqual(expect.arrayContaining(['min-w-0', 'truncate', 'flex-[1_1_3rem]']));
    }
  });

  it('holds a Repeat Slides row’s end room in its last part, as tall as the buttons, hidden from screen readers', () => {
    const html = markup();
    for (const { id } of repeats) {
      const row = buttonOf(itemOf(html, id));
      const last = /<span\b[^>]*><\/span><\/button>$/u.exec(row)?.[0] ?? '';
      expect(last, `${id}: the row ends in its end part`).toContain('data-row-end=""');
      expect(last).toContain('aria-hidden="true"');
      const classes = classesOf(last);
      expect(classes).toEqual(expect.arrayContaining(['h-7', 'shrink-0']));
      const width = classes.find((c) => c.startsWith('w-[')) ?? '';
      // Exactly the buttons' reach, as every other row's room since alpha.27 (the lead's D2, ROW_END_ROOM): Start, the
      // furthest in, from 5.5rem and 28 px wide, reaches 7.25rem = pr-2 (0.5rem) + one gap-x-1.5 (0.375rem) + the end
      // part. The old 8rem left 12 px no button took, and since the left column's even start (alpha.28, the owner's
      // 11 Dec look) a Repeat Slides row in a folder lost its one line at the default 316 px (a25-narrow:335).
      expect(rem(width) + 0.5 + 0.375, id).toBe(7.25);
      // Start's place, which that reach is measured from (and a small IconButton is h-7 w-7, 28 px).
      const item = itemOf(html, id);
      const after = item.slice(item.indexOf('</button>') + '</button>'.length);
      expect(after, id).toMatch(
        /<span class="absolute right-\[5\.5rem\][^"]*">(?:<[^>]*>)*?<button\b[^>]*\bh-7 w-7\b[^>]*data-testid="repeat-row-start"/u,
      );
      // 4 px more in a contrast theme, where the buttons have edges (FORCED_END_GAP's rule for every other row).
      const forced = classes.find((c) => c.startsWith('forced-colors:w-[')) ?? '';
      expect(rem(forced.replace('forced-colors:', '')) - rem(width), `${id}: contrast theme`).toBe(0.25);
      // After the count, so the count stays beside the name.
      expect(row.indexOf('tabular-nums'), id).toBeLessThan(row.indexOf('data-row-end'));
    }
  });

  it('puts every end button of a Repeat Slides row at the row’s foot, where the end part is (centred on one line)', () => {
    const html = markup();
    for (const { id } of repeats) {
      const item = itemOf(html, id);
      const after = item.slice(item.indexOf('</button>') + '</button>'.length);
      const places = [...after.matchAll(/<span class="([^"]*\babsolute\b[^"]*)"/gu)].map((m) => m[1] ?? '');
      // Start, Rename, Delete and the mouse's ⋯.
      expect(places, id).toHaveLength(4);
      for (const place of places) expect(place.split(' '), `${id}: ${place}`).toContain('bottom-0.5');
      expect(after, id).toContain('data-testid="repeat-row-start"');
    }
  });

  // Re-pinned 12 Dec 2026 (alpha.28 UI P2, the lead's D1 ruling; was the chosen row taking pr-22 under the pointer or
  // the keyboard's focus, so its name moved): Rename and Delete lie over the chosen row's end on a backing; no padding
  // changes.
  it('keeps the buttons’ reach (alpha.27, the lead’s D2): Rename from 3.75rem, 28 px wide, reaches 5.5rem, pr-22 (pr-24 before), and lays the chosen row’s backing under all of it while they show, nothing moving (alpha.28 UI P2)', () => {
    expect(ROW_END_ROOM).toBe('pr-22');
    // From ⋯'s room (2rem) 3.75rem in: 4 px past Rename's reach (5.5rem), 1 px in from the row's edges, never under the
    // pointer; solid in the chosen fill (re-pinned 12 Dec 2026, the lead: was a 4.5rem backing fading in over 1rem, a
    // gradient, which appearance-drawing forbids), written as rowClass writes the chosen row's fill since P3 (re-pinned
    // 12 Dec 2026, a28-review-ui #4: was bg-[color:var(--state-fill,var(--color-panel-3))]); Canvas in a contrast theme.
    expect(CHOSEN_SHOWN_ROOM.split(' ')).toEqual([
      'pointer-events-none',
      'absolute',
      'inset-y-px',
      'right-8',
      'w-[3.75rem]',
      'bg-(--state-fill,var(--color-panel-3))',
      'forced-colors:bg-[color:Canvas]',
    ]);
    // Shown when, and as, the room is taken: the mouse's ⋯'s classes, and the keyboard's focus in the row.
    expect(CHOSEN_SHOWN.split(' ')).toEqual([
      'opacity-0',
      'group-hover:opacity-100',
      'group-has-[:focus-visible]:opacity-100',
    ]);
    const html = markup();
    for (const { id } of others) {
      const item = itemOf(html, id);
      const after = item.slice(item.indexOf('</button>') + '</button>'.length);
      // Rename, the furthest in: right-[3.75rem], and a small IconButton is h-7 w-7 (28 px): 60 + 28 = 88 = 5.5rem.
      expect(after, id).toMatch(/<span class="[^"]*\bright-\[3\.75rem\]/u);
      expect(after, id).toContain('h-7 w-7');
      // The backing, on the chosen row only, shown as its buttons are, before them (under them).
      const backing = /<span aria-hidden="true" data-row-backing="" class="([^"]*)"/u.exec(after);
      if (id === ordinary.id) {
        expect(backing?.[1], id).toBe(`${CHOSEN_SHOWN_ROOM} ${CHOSEN_SHOWN}`);
        expect(after.indexOf('data-row-backing'), id).toBeLessThan(after.indexOf('right-[3.75rem]'));
      } else expect(backing, id).toBeNull();
    }
  });

  it('leaves every other row as alpha.25 drew it: its end padding, one line, the name flex-1, the buttons centred', () => {
    const html = markup();
    for (const { id } of others) {
      const item = itemOf(html, id);
      const row = buttonOf(item);
      const opening = /^<button\b[^>]*>/u.exec(row)?.[0] ?? '';
      expect(classesOf(opening), id).toEqual(
        expect.arrayContaining(['flex', 'min-h-8', 'min-w-0', 'items-center', 'gap-1.5', 'py-1']),
      );
      // Every row keeps only ⋯'s room (the owner's 9 Dec answer), the chosen one too, under the pointer and the keyboard
      // alike (the owner's 10 Dec answer: its name has the whole row). Re-pinned 12 Dec 2026 (alpha.28 UI P2, the
      // lead's D1 ruling; was the chosen row taking CHOSEN_SHOWN_ROOM's pr-22 then): no padding of any state's.
      expect(classesOf(opening), id).toContain(MORE_ROOM);
      expect(classesOf(opening), id).not.toContain(ROW_END_ROOM);
      // In a contrast theme the chosen row takes the buttons' room while they show (re-pinned 13 Dec 2026, GA28b's
      // a27-stream-simple-ui :156, the lead: was no state's padding there either). A state with a bracket in it
      // (group-has-[:focus-visible]) is read whole too: its ":" had hidden it from this check.
      expect(
        classesOf(opening).filter((c) => /^(?:forced-colors:)?group-(?:[^:[]|\[[^\]]*\])+:pr-/u.test(c)),
        id,
      ).toEqual(
        id === ordinary.id
          ? ['forced-colors:group-hover:pr-23', 'forced-colors:group-has-[:focus-visible]:pr-23']
          : [],
      );
      expect(classesOf(opening), id).not.toContain('flex-wrap');
      const name = /<span\b[^>]*data-testid="playlist-node-name"[^>]*>/u.exec(row)?.[0] ?? '';
      expect(classesOf(name), id).toEqual(expect.arrayContaining(['min-w-0', 'truncate', 'flex-1']));
      expect(row, id).not.toContain('data-row-end');
      const after = item.slice(item.indexOf('</button>') + '</button>'.length);
      const places = [...after.matchAll(/<span class="([^"]*\babsolute\b[^"]*)"/gu)].map((m) => m[1] ?? '');
      // Rename, Delete and the mouse's ⋯.
      expect(places, id).toHaveLength(3);
      for (const place of places) expect(place.split(' '), `${id}: ${place}`).not.toContain('bottom-0.5');
    }
  });

  it('shows Rename and Delete on the chosen row only, never under the mouse on another, where they are not drawn (hidden), and keeps a row not chosen to ⋯’s room (alpha.27, the owner’s 9 Dec answer, “Yes, show only ⋯”; a11y-display: drawn unseen there, they were controls covered by the row)', () => {
    // ⋯ from 0.25rem, a small IconButton (28 px): 2rem, pr-8.
    expect(MORE_ROOM).toBe('pr-8');
    // Pro Mode's playlists, and Simple Mode's: the same tree (a11y-display checks both at 200%).
    for (const simple of [false, true]) {
      const html = markup(simple);
      const shown = [ordinary, repeat, folder, inFolder].filter(({ id }) =>
        html.includes(`data-select-id="${id}"`),
      );
      // Pro Mode draws all four rows; Simple Mode at least the chosen row and a folder.
      expect(
        shown.map(({ id }) => id),
        `simple ${String(simple)}: the chosen row and others`,
      ).toEqual(
        simple
          ? expect.arrayContaining([ordinary.id, folder.id])
          : [ordinary.id, repeat.id, folder.id, inFolder.id],
      );
      for (const { id: row } of shown) {
        const item = itemOf(html, row);
        const id = `${simple ? 'Simple Mode' : 'Pro Mode'}, ${row}`;
        const chosen = row === ordinary.id;
        for (const which of ['row-rename', 'row-delete']) {
          const button = new RegExp(`<button\\b[^>]*data-testid="${which}"[^>]*>`, 'u').exec(item)?.[0] ?? '';
          expect(button, `${id}: ${which}`).not.toBe('');
          const classes = classesOf(button);
          expect(classes, `${id}: ${which}`).toContain(chosen ? 'visible' : 'invisible');
          expect(classes, `${id}: ${which} never under the mouse alone`).not.toContain('group-hover:visible');
          // Its room takes no pointer where it never shows: a name run under it is the row's to choose. Nor is it drawn
          // there (hidden), so nothing unseen lies over the row.
          const room = new RegExp(
            `<span class="([^"]*)"( hidden="")?>(?:<span\\b[^>]*>)?<button\\b[^>]*data-testid="${which}"`,
            'u',
          ).exec(item);
          expect(room, `${id}: ${which}'s room`).not.toBeNull();
          // Placed over the row's end (absolute), out of its flow and after its button: shown or hidden as the row is
          // chosen, it moves nothing in the row.
          expect(classesOf(`class="${room?.[1] ?? ''}"`), `${id}: ${which}'s room out of the flow`).toContain(
            'absolute',
          );
          expect(buttonOf(item), `${id}: ${which} not in the row's button`).not.toContain(
            `data-testid="${which}"`,
          );
          if (chosen) {
            expect(classesOf(`class="${room?.[1] ?? ''}"`), `${id}: ${which}'s room`).not.toContain(
              'pointer-events-none',
            );
            expect(room?.[2], `${id}: ${which}'s room drawn`).toBeUndefined();
            // See-through until the pointer is over the row or the keyboard's focus in it (alpha.28), never unseen:
            // a Tab stop, and in the accessibility tree (nothing hides it from a screen reader).
            expect(classesOf(`class="${room?.[1] ?? ''}"`), `${id}: ${which} see-through at rest`).toEqual(
              expect.arrayContaining(CHOSEN_SHOWN.split(' ')),
            );
            expect(button, `${id}: ${which} a Tab stop`).toContain('tabindex="0"');
            expect(button, `${id}: ${which} to a screen reader`).not.toContain('aria-hidden');
          } else {
            expect(
              classesOf(`class="${room?.[1] ?? ''}"`),
              `${id}: ${which}'s room takes no pointer`,
            ).toContain('pointer-events-none');
            expect(room?.[2], `${id}: ${which}'s room not drawn`).toBe(' hidden=""');
            expect(classesOf(`class="${room?.[1] ?? ''}"`), `${id}: ${which}`).not.toContain('opacity-0');
          }
        }
        // The mouse's ⋯ still shows under the mouse on every row.
        expect(item, `${id}: ⋯`).toMatch(/opacity-0 group-hover:opacity-100/u);
      }
    }
  });

  // Re-pinned 13 Dec 2026 back to its alpha.28 value before UI P2 (GA28b, CI Windows' a27-stream-simple-ui :156, the
  // lead): in a contrast theme the chosen row takes pr-23 while Rename and Delete show, so its count ends 4 px before
  // Rename's edge as laid out; D1's overlay (nothing moves) stays in the other looks.
  it('keeps 4 px between a row’s words and its buttons’ edges in a contrast theme (forced colours), where those buttons have edges: pr-23 on the chosen row while Rename and Delete show, pr-9 otherwise, nothing more elsewhere (alpha.27, ui-top11’s A pass: the chosen row’s count touched Rename’s edge)', () => {
    expect(FORCED_END_GAP).toEqual({ chosen: 'forced-colors:pr-23', other: 'forced-colors:pr-9' });
    const html = markup();
    for (const { id } of [ordinary, folder]) {
      const opening = /^<button\b[^>]*>/u.exec(buttonOf(itemOf(html, id)))?.[0] ?? '';
      const chosen = id === ordinary.id;
      // At rest every row has ⋯'s gap; the chosen row takes pr-23 while Rename and Delete show (alpha.28).
      expect(classesOf(opening), id).toContain(FORCED_END_GAP.other);
      expect(classesOf(opening), id).not.toContain(FORCED_END_GAP.chosen);
      expect(
        classesOf(opening).filter((c) => c.startsWith('forced-colors:group-')),
        id,
      ).toEqual(
        chosen ? ['forced-colors:group-hover:pr-23', 'forced-colors:group-has-[:focus-visible]:pr-23'] : [],
      );
      // In the other looks the room is as before at rest: the owner's answers' (9 and 10 Dec).
      expect(classesOf(opening), id).toContain(MORE_ROOM);
    }
    // A Repeat Slides row's end is its own part, not padding (a25): none there.
    for (const { id } of [repeat, inFolder]) {
      const opening = /^<button\b[^>]*>/u.exec(buttonOf(itemOf(html, id)))?.[0] ?? '';
      expect(
        classesOf(opening).filter((c) => c.startsWith('forced-colors:pr-')),
        id,
      ).toEqual([]);
    }
  });
});
