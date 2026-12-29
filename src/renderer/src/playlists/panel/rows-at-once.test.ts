import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ItemOrder,
  NewItem,
  PlaylistItemInfo,
  PlaylistNode,
  PlaylistResult,
} from '../../../../shared/playlists/playlists';
import type { PresentationSummary } from '../../../../shared/library/library';
import { useLibrary } from '../../library/list/library-store';
import { undoRemoval, useUndo } from '../../library/undo/undo';
import { useMode } from '../../operator/top-bar/mode-store';
import {
  addToOpenPlaylist,
  chooseItemOrder,
  confirmRemoveNode,
  loadItems,
  loadTree,
  moveItemBy,
  moveItems,
  removeMarkedItems,
  renameHeader,
  renameNode,
  requestRemoveNode,
  staying,
  usePlaylists,
  watchPlaylists,
} from './playlist-store';

/*
 * The open playlist's rows changed before Main has answered (alpha.33; library/undo/at-once.ts): what is shown at once,
 * what a refusal leaves, and that Main ends with the same rows as the window. Main is stood in for by a list that answers
 * when the test says, and tells of a change before it answers. Placeholder letters only.
 */

let main: string[] = [];
let orders: Record<string, ItemOrder> = {};
let labels: Record<string, string> = {};
const node = (id: string, parentId: string | null = null, isFolder = false) =>
  ({ id, name: `Placeholder ${id}`, parentId, isFolder, template: false, itemCount: 6 }) as PlaylistNode;
let tree: PlaylistNode[] = [];
let treeWas: PlaylistNode[] = [];
let away: { id: string; after: string | undefined }[] = [];
let waiting: ((refusal?: string) => void)[] = [];
let hear: () => void = () => undefined;

const row = (id: string): PlaylistItemInfo =>
  ({
    id,
    kind: 'presentation',
    label: labels[id] ?? id,
    presentationId: `p-${id.toUpperCase()}`,
    presentationName: id,
    order: orders[id] ?? { mode: 'presentation' },
    timers: [],
  }) as unknown as PlaylistItemInfo;
const asked = (ids: string[], then: () => void) =>
  new Promise<PlaylistResult>((resolve) => {
    waiting.push((refusal) => {
      if (refusal === undefined) {
        then();
        hear();
      }
      resolve(refusal === undefined ? { ok: true, ids } : { ok: false, message: refusal });
    });
  });
const drashti = {
  playlists: {
    tree: () => Promise.resolve(tree.map((node) => ({ ...node }))),
    rename: (id: string, name: string) =>
      asked([id], () => {
        tree = tree.map((node) => (node.id === id ? { ...node, name } : node));
      }),
    renameHeader: (id: string, label: string) =>
      asked([id], () => {
        labels = { ...labels, [id]: label };
      }),
    remove: (ids: string[]) =>
      asked(ids, () => {
        treeWas = tree;
        tree = tree.filter((node) => !ids.includes(node.id));
      }),
    restore: (ids: string[]) =>
      asked(ids, () => {
        tree = treeWas;
      }),
    templates: () => Promise.resolve([]),
    items: () => Promise.resolve(main.map(row)),
    opened: () => Promise.resolve(null),
    onChanged: (listener: () => void) => {
      hear = listener;
    },
    // The same presentation put in again is another row: x after X.
    addItems: (_: string, at: number | null, items: NewItem[]) => {
      const ids = items.flatMap((i) => (i.kind === 'presentation' ? [i.presentationId.slice(2)] : []));
      const made = ids.map((id) => (main.includes(id) ? id.toLowerCase() : id));
      return asked(made, () => {
        main.splice(at ?? main.length, 0, ...made);
      });
    },
    removeItems: (ids: string[]) =>
      asked(ids, () => {
        away = main.flatMap((id, i) => (ids.includes(id) ? [{ id, after: main[i - 1] }] : []));
        main = main.filter((id) => !ids.includes(id));
      }),
    restoreItems: (ids: string[]) =>
      asked(ids, () => {
        for (const { id, after } of away)
          main.splice(after === undefined ? 0 : main.indexOf(after) + 1, 0, id);
      }),
    moveItems: (_: string, ids: string[], to: number | number[]) =>
      asked(ids, () => {
        const moving = main.filter((id) => ids.includes(id));
        const rest = main.filter((id) => !ids.includes(id));
        if (typeof to === 'number') rest.splice(to, 0, ...moving);
        else for (const [i, id] of ids.entries()) rest.splice(to[i] ?? 0, 0, id);
        main = rest;
      }),
    setItemOrder: (id: string, order: ItemOrder) =>
      asked([id], () => {
        orders = { ...orders, [id]: order };
      }),
  },
  library: { getPresentation: () => Promise.resolve(null) },
};

const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const answer = async (refusal?: string) => {
  await settle();
  waiting.shift()?.(refusal);
  await settle();
};
const shown = () =>
  usePlaylists
    .getState()
    .items.map((i) => i.id)
    .join('');
const mark = (...ids: string[]) => {
  usePlaylists.setState({ marked: ids, anchorId: ids[0] ?? null });
};

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti };
  watchPlaylists();
  useMode.setState({ mode: 'pro' });
  main = ['A', 'B', 'C', 'D', 'E', 'F'];
  orders = {};
  labels = {};
  tree = [node('O'), node('P'), node('W', null, true), node('Q', 'W'), node('R')];
  waiting = [];
  useUndo.setState({ stack: [], line: false });
  usePlaylists.setState({ openId: 'P', items: [], marked: [], anchorId: null, problem: null });
  await loadTree();
  await loadItems();
});

describe('rows of the open playlist', () => {
  it('leave at once; refused, they are back in their places, chosen, and why is said', async () => {
    mark('B', 'E');
    void removeMarkedItems();
    expect(shown()).toBe('ACDF');
    await answer('Placeholder reason');
    expect(shown()).toBe('ABCDEF');
    expect(usePlaylists.getState()).toMatchObject({ marked: ['B', 'E'], problem: 'Placeholder reason' });
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('come back at once by Undo, before Main has taken them out', async () => {
    mark('B', 'C');
    void removeMarkedItems();
    const undone = undoRemoval('pro');
    expect(shown()).toBe('ABCDEF');
    await answer();
    expect(shown()).toBe('ABCDEF');
    expect(main.join('')).toBe('ADEF');
    await answer();
    expect(await undone).toBe(true);
    expect(main.join('')).toBe('ABCDEF');
    expect(usePlaylists.getState().marked).toEqual(['B', 'C']);
  });

  it('move at once, three presses straight after each other, and go back past one refused', async () => {
    await moveItemBy('A', 1);
    await moveItemBy('A', 1);
    await moveItemBy('A', 1);
    expect(shown()).toBe('BCDAEF');
    expect(usePlaylists.getState().marked).toEqual(['A']);
    await answer();
    await answer('Placeholder reason');
    await answer();
    expect(shown()).toBe('BCDAEF');
    expect(main.join('')).toBe(shown());
    // The two Main did can be undone, back to where it began.
    expect(useUndo.getState().stack).toHaveLength(2);
    void undoRemoval('pro');
    // To where Main had it before that move, not to where the refused one would have put it.
    expect(shown()).toBe('BACDEF');
    void undoRemoval('pro');
    expect(shown()).toBe('ABCDEF');
    await answer();
    await answer();
    expect(main.join('')).toBe('ABCDEF');
    expect(shown()).toBe('ABCDEF');
  });

  it('dragged, go where they are dropped at once; refused, back', async () => {
    void moveItems(['A', 'C'], 5);
    expect(shown()).toBe('BDEACF');
    await answer('Placeholder reason');
    expect(shown()).toBe('ABCDEF');
    void moveItems(['A', 'C'], 5);
    await answer();
    void undoRemoval('pro');
    expect(shown()).toBe('ABCDEF');
    await answer();
    expect(main.join('')).toBe('ABCDEF');
  });

  it('dropped where they were ask nothing and leave no Undo', async () => {
    await moveItems(['B'], 2);
    expect(waiting).toHaveLength(0);
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('changed by a phone meanwhile, end as Main has them', async () => {
    mark('B');
    void removeMarkedItems();
    main = ['F', 'A', 'B', 'X', 'C', 'D', 'E'];
    hear();
    await settle();
    expect(shown()).toBe('FAXCDE');
    void moveItemBy('X', -1);
    expect(shown()).toBe('FXACDE');
    await answer();
    await answer();
    expect(shown()).toBe(main.join(''));
  });

  it('another playlist opened before the answer keeps its own rows', async () => {
    mark('B');
    void removeMarkedItems();
    usePlaylists.setState({ openId: 'Q', items: [], marked: [] });
    await answer('Placeholder reason');
    expect(shown()).toBe('');
  });

  it('take an order of their slides at once; refused, the one they had', async () => {
    const item = usePlaylists.getState().items[0];
    if (item?.kind !== 'presentation') throw new Error('no presentation');
    const now = () => usePlaylists.getState().items[0];
    void chooseItemOrder(item, { mode: 'all' });
    expect(now()).toMatchObject({ order: { mode: 'all' } });
    await answer('Placeholder reason');
    expect(now()).toMatchObject({ order: { mode: 'presentation' } });
    void chooseItemOrder(item, { mode: 'all' });
    await answer();
    expect(now()).toMatchObject({ order: { mode: 'all' } });
  });
});

describe('what is added from the library', () => {
  const add = (...names: string[]) =>
    addToOpenPlaylist(names.map((n) => ({ kind: 'presentation', presentationId: `p-${n}` })));
  /** The rows as the list shows them, those on their way in brackets. */
  const seen = () => {
    const { items, adding } = usePlaylists.getState();
    const under = (id: string | null | undefined) =>
      adding.flatMap((a) => (a.under === id ? a.left.map((i) => `(${i.label})`) : [])).join('');
    return under(null) + items.map((i) => i.id + under(i.id)).join('') + under(undefined);
  };
  let pictures: string[] = [];
  let stop = () => undefined as unknown;
  beforeEach(() => {
    useLibrary.setState({
      presentations: ['X', 'Y'].map(
        (n) => ({ id: `p-${n}`, name: n, slideCount: 1 }) as unknown as PresentationSummary,
      ),
    });
    pictures = [];
    stop = usePlaylists.subscribe(() => pictures.push(seen()));
  });
  afterEach(() => stop());

  it('stands in its place at once, then is a row, never none and never two', async () => {
    mark('B');
    void add('X', 'Y');
    expect(seen()).toBe('AB(X)(Y)CDEF');
    // Not one of the playlist's own yet: Next and the numbers know of it only from Main.
    expect(shown()).toBe('ABCDEF');
    expect(useUndo.getState().stack.map((s) => s.text)).toEqual(['Added 2 items to “Placeholder P”']);
    pictures = [];
    await answer();
    expect(new Set(pictures)).toEqual(new Set(['AB(X)(Y)CDEF', 'ABXYCDEF']));
    expect(usePlaylists.getState()).toMatchObject({ marked: ['X', 'Y'], adding: [] });
  });

  it('refused, is gone again with its Undo, and why is said', async () => {
    void add('X');
    expect(seen()).toBe('ABCDEF(X)');
    await answer('Placeholder reason');
    expect(seen()).toBe('ABCDEF');
    expect(usePlaylists.getState().problem).toBe('Placeholder reason');
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('twice at once, stays in the order it was added, though the same', async () => {
    mark('B');
    void add('X');
    void add('X');
    void add('Y');
    expect(seen()).toBe('AB(X)(X)(Y)CDEF');
    await answer();
    expect(seen()).toBe('ABX(X)(Y)CDEF');
    await answer();
    expect(seen()).toBe('ABXx(Y)CDEF');
    await answer();
    expect(seen()).toBe('ABXxYCDEF');
    expect(main.join('')).toBe('ABXxYCDEF');
  });

  it('the first of two refused, the second is where it was put', async () => {
    mark('B');
    void add('X');
    void add('Y');
    await answer('Placeholder reason');
    expect(seen()).toBe('AB(Y)CDEF');
    await answer();
    expect(main.join('')).toBe('ABYCDEF');
    expect(seen()).toBe('ABYCDEF');
  });

  it('after a row taken out just before, which Main then keeps, it is under the same row', async () => {
    mark('A');
    void removeMarkedItems();
    mark('C');
    void add('X');
    expect(seen()).toBe('BC(X)DEF');
    await answer('Placeholder reason');
    expect(seen()).toBe('ABC(X)DEF');
    await answer();
    expect(main.join('')).toBe('ABCXDEF');
  });

  it('is out again at once by Undo, before Main has it and after', async () => {
    mark('B');
    void add('X');
    const undone = undoRemoval('pro');
    expect(seen()).toBe('ABCDEF');
    pictures = [];
    await answer();
    expect(main.join('')).toBe('ABXCDEF');
    await answer();
    expect(await undone).toBe(true);
    expect(main.join('')).toBe('ABCDEF');
    expect(new Set(pictures)).toEqual(new Set(['ABCDEF']));
    mark('B');
    void add('X');
    await answer();
    void undoRemoval('pro');
    expect(seen()).toBe('ABCDEF');
    await answer('Placeholder reason');
    expect(seen()).toBe('ABXCDEF');
  });
});

describe('a row moved right after another change', () => {
  it('that added one, counts that one in, and Undo has each back in its place', async () => {
    useLibrary.setState({
      presentations: [{ id: 'p-X', name: 'X', slideCount: 1 } as unknown as PresentationSummary],
    });
    mark('B');
    void addToOpenPlaylist([{ kind: 'presentation', presentationId: 'p-X' }]);
    void moveItemBy('D', 1);
    // Asked for before the list has been read again with the new row in it.
    await answer();
    await answer();
    expect(main.join('')).toBe('ABXCEDF');
    expect(shown()).toBe('ABXCEDF');
    void undoRemoval('pro');
    await answer();
    expect(main.join('')).toBe('ABXCDEF');
    void undoRemoval('pro');
    await answer();
    expect(main.join('')).toBe('ABCDEF');
    expect(shown()).toBe('ABCDEF');
  });

  it('that is refused, stays under the row it was put under', async () => {
    mark('A');
    void removeMarkedItems();
    void moveItemBy('C', 1);
    expect(shown()).toBe('BDCEF');
    await answer('Placeholder reason');
    expect(shown()).toBe('ABDCEF');
    await answer();
    expect(main.join('')).toBe('ABDCEF');
    expect(shown()).toBe('ABDCEF');
  });
});

describe('playlists and folders', () => {
  const listed = () =>
    staying(usePlaylists.getState().tree)
      .map((n) => n.id)
      .join('');
  const nameOf = (id: string) => usePlaylists.getState().tree.find((n) => n.id === id)?.name;
  const remove = (id: string) => {
    requestRemoveNode(id);
    void confirmRemoveNode();
  };

  it('and headers have their new name at once; refused, the one they had', async () => {
    void renameNode('Q', ' Placeholder new ');
    void renameHeader('B', 'Placeholder part');
    expect(nameOf('Q')).toBe('Placeholder new');
    expect(usePlaylists.getState().items[1]?.label).toBe('Placeholder part');
    await answer('Placeholder reason');
    await answer('Placeholder reason');
    expect(nameOf('Q')).toBe('Placeholder Q');
    expect(usePlaylists.getState().items[1]?.label).toBe('B');
    expect(usePlaylists.getState().problem).toBe('Placeholder reason');
    void renameNode('Q', 'Placeholder new');
    void renameHeader('B', 'Placeholder part');
    await answer();
    await answer();
    expect(nameOf('Q')).toBe('Placeholder new');
    expect(usePlaylists.getState().items[1]?.label).toBe('Placeholder part');
    expect(usePlaylists.getState().problem).toBeNull();
  });

  it('leave the list at once with what they hold; refused, they are back in their places', async () => {
    remove('W');
    expect(listed()).toBe('OPR');
    await answer('Placeholder reason');
    expect(listed()).toBe('OPWQR');
    expect(useUndo.getState().stack).toEqual([]);
    expect(usePlaylists.getState().problem).toBe('Placeholder reason');
  });

  it('the open one stays in the middle until it is really gone, and through a refusal', async () => {
    remove('P');
    expect(listed()).toBe('OWQR');
    expect(usePlaylists.getState()).toMatchObject({ openId: 'P' });
    expect(nameOf('P')).toBe('Placeholder P');
    expect(shown()).toBe('ABCDEF');
    await answer('Placeholder reason');
    expect(listed()).toBe('OPWQR');
    expect(usePlaylists.getState().openId).toBe('P');
    remove('P');
    await answer();
    expect(usePlaylists.getState()).toMatchObject({ openId: null, items: [] });
  });

  it('come back at once by Undo before Main has answered, the open one never shut', async () => {
    remove('P');
    let shut = false;
    const stop = usePlaylists.subscribe((s) => {
      if (s.openId === null) shut = true;
    });
    const undone = undoRemoval('pro');
    expect(listed()).toBe('OPWQR');
    await answer();
    expect(tree.map((n) => n.id)).toEqual(['O', 'W', 'Q', 'R']);
    expect(listed()).toBe('OPWQR');
    await answer();
    expect(await undone).toBe(true);
    stop();
    expect(listed()).toBe('OPWQR');
    expect(shut).toBe(false);
  });

  it('whose Undo is refused are gone, and the middle with them', async () => {
    remove('P');
    const undone = undoRemoval('pro');
    await answer();
    await answer('Placeholder reason');
    expect(await undone).toBe(false);
    await settle();
    expect(listed()).toBe('OWQR');
    expect(usePlaylists.getState().openId).toBeNull();
  });
});
