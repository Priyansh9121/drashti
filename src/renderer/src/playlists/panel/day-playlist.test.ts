import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewItem, PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import { undoRemoval, useUndo } from '../../library/undo/undo';
import { useMode } from '../../operator/top-bar/mode-store';
import { useEngine } from '../../engine/engine-store';
import { chooseNothing } from '../../library/list/library-store';
import { chooseLive, closePlaylist, dayDestination, usePlaylists } from './playlist-store';

/*
 * Something added in Simple Mode with no playlist open (alpha.33): it makes the day's playlist, one however many drops end
 * together, never one again that was deleted meanwhile, and its Undo takes the playlist away with it unless it has been
 * used since. The main process is stood in for by the playlists and their rows.
 */

const lists = new Map<string, { name: string; rows: string[] }>();
const removed = vi.fn();
let next = 0;

const node = ([id, l]: [string, { name: string; rows: string[] }]): PlaylistNode => ({
  id,
  name: l.name,
  isFolder: false,
  kind: 'normal',
  parentId: null,
  itemCount: l.rows.length,
  placeholders: 0,
  imported: false,
  template: false,
});
const clip = (n: number): NewItem[] => [{ kind: 'media', mediaId: `clip-${String(n)}` }];
const rowsFor = (items: NewItem[]) => items.map(() => `row-${String(++next)}`);

beforeEach(() => {
  lists.clear();
  removed.mockReset();
  useMode.setState({ mode: 'simple' });
  useUndo.setState({ stack: [] });
  (globalThis as { window?: unknown }).window = {
    drashti: {
      playlists: {
        startWith: (items: NewItem[]) => {
          const playlistId = `day-${String(++next)}`;
          const ids = rowsFor(items);
          lists.set(playlistId, { name: `Sabha ${playlistId}`, rows: [...ids] });
          return Promise.resolve({ ok: true, playlistId, ids });
        },
        addItems: (id: string, _at: number | null, items: NewItem[]) => {
          const list = lists.get(id);
          if (!list) return Promise.resolve({ ok: false, message: 'That playlist no longer exists.' });
          const ids = rowsFor(items);
          list.rows.push(...ids);
          return Promise.resolve({ ok: true, ids });
        },
        remove: (ids: string[]) => {
          removed(ids);
          for (const id of ids) lists.delete(id);
          return Promise.resolve({ ok: true, ids });
        },
        removeItems: (ids: string[]) => {
          for (const l of lists.values()) l.rows = l.rows.filter((r) => !ids.includes(r));
          return Promise.resolve({ ok: true, ids });
        },
        tree: () => Promise.resolve([...lists].map(node)),
        templates: () => Promise.resolve([]),
        items: (id: string) =>
          Promise.resolve(
            (lists.get(id)?.rows ?? []).map((r) => ({ id: r, kind: 'header', label: r }) as PlaylistItemInfo),
          ),
        opened: () => Promise.resolve(null),
      },
    },
  };
  closePlaylist();
  usePlaylists.setState({ tree: [], templates: [], selectedNodeId: null, problem: null });
});

const held = () => [...lists.values()].map((l) => l.rows.length);

describe('the first thing added in Simple Mode with none open', () => {
  it('makes the day’s playlist and opens it; Undo takes both away', async () => {
    await dayDestination()(clip(1));
    expect(held()).toEqual([1]);
    expect(usePlaylists.getState().openId).toBe([...lists.keys()][0]);
    expect(await undoRemoval('simple')).toBe(true);
    expect(held()).toEqual([]);
    expect(usePlaylists.getState().openId).toBeNull();
  });

  it('two drops that end together, and what comes later of one of them, are in one playlist', async () => {
    const [a, b] = [dayDestination(), dayDestination()];
    await Promise.all([a(clip(1)), b(clip(2))]);
    await a(clip(3));
    expect(held()).toEqual([3]);
  });

  it('Undo takes only its rows once something else is in it, or it has another name', async () => {
    await dayDestination()(clip(1));
    const [first] = lists.values();
    first?.rows.push('a-persons');
    await undoRemoval('simple');
    expect(held()).toEqual([1]);
    closePlaylist();
    await dayDestination()(clip(2));
    const second = [...lists.values()].at(-1);
    if (second) second.name = 'Placeholder evening';
    await window.drashti.playlists.tree().then((tree) => usePlaylists.setState({ tree }));
    await undoRemoval('simple');
    expect(held()).toEqual([1, 0]);
    expect(removed).not.toHaveBeenCalled();
  });

  it('what comes after the person deleted it says so, and makes no other', async () => {
    const into = dayDestination();
    await into(clip(1));
    lists.clear();
    await expect(into(clip(2))).rejects.toThrow('That playlist no longer exists.');
    expect(held()).toEqual([]);
  });

  it('more things than one request takes all come in, in the one playlist', async () => {
    await dayDestination()(Array.from({ length: 1201 }, (_, n) => clip(n)).flat());
    expect(held()).toEqual([1201]);
  });
});

describe('a show that is going from a playlist', () => {
  const live = (playlistId: string) => {
    useEngine.setState({
      state: { live: { playlist: { playlistId, itemId: 'row' }, presentationId: null } },
    } as unknown as Partial<ReturnType<typeof useEngine.getState>>);
  };

  it('is shown in the middle as the window opens on it or comes back from Simple Mode, but never once it was deleted (alpha.33)', async () => {
    chooseNothing();
    lists.set('there', { name: 'Placeholder there', rows: ['row'] });
    live('there');
    chooseLive();
    await vi.waitFor(() => expect(usePlaylists.getState().openId).toBe('there'));
    closePlaylist();
    chooseNothing();
    live('deleted');
    chooseLive();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(usePlaylists.getState().openId).toBeNull();
    useEngine.setState({ state: null });
  });
});
