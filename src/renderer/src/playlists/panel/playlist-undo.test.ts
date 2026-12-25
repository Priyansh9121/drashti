import { beforeEach, describe, expect, it } from 'vitest';
import type { NewItem, PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { undoRemoval, useUndo } from '../../library/undo/undo';
import { addFromLibrary, moveItemBy, moveItems, usePlaylists } from './playlist-store';

/*
 * Undo for moving playlist items (Session 25): one step puts every moved item back where it was,
 * whichever way and however many were moved. The main process is stood in for by a fake that moves
 * items as src/main/db/playlists/playlists.ts does: the moved ones keep their order and land at a place among
 * the rest. Placeholder headers only.
 */

let order: string[] = [];

const fake = {
  items: () =>
    Promise.resolve(
      order.map((id): PlaylistItemInfo => ({ id, kind: 'header', label: `Placeholder ${id}`, color: null })),
    ),
  moveItems: (_playlistId: string, ids: readonly string[], to: number) => {
    const moving = order.filter((id) => ids.includes(id));
    const rest = order.filter((id) => !ids.includes(id));
    const where = Math.max(0, Math.min(to, rest.length));
    order = [...rest.slice(0, where), ...moving, ...rest.slice(where)];
    return Promise.resolve({ ok: true as const, ids: [...ids] });
  },
  // As playlist-ipc.ts takes them: 500 at a time, and 1,000 names.
  addItems: (_playlistId: string, at: number | null, items: readonly NewItem[]) => {
    if (items.length > 500)
      return Promise.resolve({ ok: false as const, message: 'Those items cannot be added.' });
    const ids = items.map((i) => (i.kind === 'header' ? i.label : i.kind));
    order.splice(at ?? order.length, 0, ...ids);
    return Promise.resolve({ ok: true as const, ids });
  },
  removeItems: (ids: readonly string[]) => {
    if (ids.length > 1000) return Promise.resolve({ ok: false as const, message: 'Nothing was removed.' });
    order = order.filter((id) => !ids.includes(id));
    return Promise.resolve({ ok: true as const, ids: [...ids] });
  },
};

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti: { playlists: fake } };
  order = ['A', 'B', 'C', 'D', 'E'];
  useUndo.setState({ stack: [] });
  usePlaylists.setState({
    openId: 'P',
    tree: [
      {
        id: 'P',
        name: 'Placeholder Sabha',
        parentId: null,
        isFolder: false,
        template: false,
        itemCount: 5,
        placeholders: 0,
      } as never,
    ],
    items: await fake.items(),
    marked: [],
    anchorId: null,
  });
});

describe('undoing a move in a playlist', () => {
  it('puts several items dragged to the top back where each was', async () => {
    await moveItems(['D', 'E'], 0);
    expect(order).toEqual(['D', 'E', 'A', 'B', 'C']);
    await undoRemoval();
    expect(order).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('puts items picked from here and there, dragged up or down, back where each was', async () => {
    await moveItems(['B', 'D'], 0);
    expect(order).toEqual(['B', 'D', 'A', 'C', 'E']);
    await undoRemoval();
    expect(order).toEqual(['A', 'B', 'C', 'D', 'E']);
    await moveItems(['A', 'C'], 5);
    expect(order).toEqual(['B', 'D', 'E', 'A', 'C']);
    await undoRemoval();
    expect(order).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('takes back Up and Down one at a time', async () => {
    await moveItemBy('E', -1);
    await moveItemBy('E', -1);
    expect(order).toEqual(['A', 'B', 'E', 'C', 'D']);
    await undoRemoval();
    expect(order).toEqual(['A', 'B', 'C', 'E', 'D']);
    await undoRemoval();
    expect(order).toEqual(['A', 'B', 'C', 'D', 'E']);
  });
});

describe('many at once (alpha.31: more than 500 were refused, all of them)', () => {
  it('go in where they were dropped, in their order, and one Undo takes all of them out', async () => {
    const names = Array.from({ length: 1201 }, (_, n) => `N${String(n)}`);
    const ids = await addFromLibrary(
      'P',
      1,
      names.map((label) => ({ kind: 'header', label })),
    );
    expect(ids).toEqual(names);
    expect(order).toEqual(['A', ...names, 'B', 'C', 'D', 'E']);
    expect(usePlaylists.getState()).toMatchObject({ marked: names, problem: null });
    expect(useUndo.getState().stack).toHaveLength(1);
    await undoRemoval();
    expect(order).toEqual(['A', 'B', 'C', 'D', 'E']);
  });
});
