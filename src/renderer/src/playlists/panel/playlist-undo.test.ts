import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewItem, PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { LINE_MS, lineRemoval, undoRemoval, useUndo } from '../../library/undo/undo';
import {
  addFromLibrary,
  moveItemBy,
  moveItems,
  openImportDestination,
  removeMarkedItems,
  usePlaylists,
} from './playlist-store';

/*
 * Undo for moving playlist items (Session 25): one step puts every moved item back where it was,
 * whichever way and however many were moved. The main process is stood in for by a fake that moves
 * items as src/main/db/playlists/playlists.ts does: the moved ones keep their order and land at a place among
 * the rest. Placeholder headers only.
 */

let order: string[] = [];
/** How many rows each move asked of main named. */
let asked: number[] = [];

const fake = {
  items: () =>
    Promise.resolve(
      order.map((id): PlaylistItemInfo => ({ id, kind: 'header', label: `Placeholder ${id}`, color: null })),
    ),
  moveItems: (_playlistId: string, ids: readonly string[], to: number | readonly number[]) => {
    asked.push(ids.length);
    const moving = order.filter((id) => ids.includes(id));
    const rest = order.filter((id) => !ids.includes(id));
    if (typeof to !== 'number') {
      order = rest;
      for (const [at, id] of ids.map((id, n) => [to[n] ?? 0, id] as const).sort((a, b) => a[0] - b[0]))
        order.splice(at, 0, id);
      return Promise.resolve({ ok: true as const, ids: [...ids] });
    }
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
  restoreItems: (ids: readonly string[]) => {
    order.push(...ids);
    return Promise.resolve({ ok: true as const, ids: [...ids] });
  },
};

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti: { playlists: fake } };
  order = ['A', 'B', 'C', 'D', 'E'];
  asked = [];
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

  it('is one write however many were moved: Next never meets an order half put back (alpha.33)', async () => {
    order = Array.from({ length: 600 }, (_, n) => `R${String(n)}`);
    const before = [...order];
    usePlaylists.setState({ items: await fake.items() });
    const every2nd = before.filter((_, n) => n % 2 === 1);
    await moveItems(every2nd, 0);
    expect(order.slice(0, 300)).toEqual(every2nd);
    await undoRemoval();
    expect(order).toEqual(before);
    expect(asked).toEqual([300, 300]);
  });

  it('takes back Up and Down one at a time', async () => {
    await moveItemBy('E', -1);
    await moveItemBy('E', -1);
    // Each is there as it is pressed (alpha.33); main has both a moment later, one after the other.
    expect(usePlaylists.getState().items.map((i) => i.id)).toEqual(['A', 'B', 'E', 'C', 'D']);
    await expect.poll(() => order).toEqual(['A', 'B', 'E', 'C', 'D']);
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

describe('files that come in after a row was taken out (alpha.31, a walk by chance: seed 201)', () => {
  const says = () => lineRemoval(useUndo.getState(), 'pro')?.text;
  const takeOut = async (id: string) => {
    usePlaylists.setState({ marked: [id], anchorId: id });
    await removeMarkedItems();
  };
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('leave Undo and its line to the row, dropped before it as they were; the next Undo takes them out', async () => {
    const first = openImportDestination();
    const second = openImportDestination();
    await takeOut('B');
    await first?.([{ kind: 'header', label: 'N1' }]);
    await second?.([{ kind: 'header', label: 'N2' }]);
    expect(says()).toBe('Removed “Placeholder B” from “Placeholder Sabha”');
    await undoRemoval();
    expect(order).toEqual(['A', 'C', 'D', 'E', 'N1', 'N2', 'B']);
    expect(says()).toBe('Added “Placeholder N2” to “Placeholder Sabha”');
    await undoRemoval();
    await undoRemoval();
    expect(order).toEqual(['A', 'C', 'D', 'E', 'B']);
  });

  it('are undone from the last to come in: files asked for together do not go under each other', async () => {
    const drops = [openImportDestination(), openImportDestination(), openImportDestination()];
    for (const [n, drop] of drops.entries()) {
      await drop?.([{ kind: 'header', label: `N${String(n + 1)}` }]);
      expect(says()).toBe(`Added “Placeholder N${String(n + 1)}” to “Placeholder Sabha”`);
    }
    await undoRemoval();
    expect(order).toEqual(['A', 'B', 'C', 'D', 'E', 'N1', 'N2']);
    expect(says()).toBe('Added “Placeholder N2” to “Placeholder Sabha”');
  });

  it('are the last change when they were dropped after it, or once its line has gone', async () => {
    await takeOut('B');
    await openImportDestination()?.([{ kind: 'header', label: 'N1' }]);
    expect(says()).toBe('Added “Placeholder N1” to “Placeholder Sabha”');
    const late = openImportDestination();
    await takeOut('C');
    vi.advanceTimersByTime(LINE_MS + 1);
    expect(says()).toBeUndefined();
    await late?.([{ kind: 'header', label: 'N2' }]);
    expect(says()).toBe('Added “Placeholder N2” to “Placeholder Sabha”');
    await undoRemoval();
    expect(order).toEqual(['A', 'D', 'E', 'N1']);
  });
});
