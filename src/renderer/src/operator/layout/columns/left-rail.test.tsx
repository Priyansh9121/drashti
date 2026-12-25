import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistNode } from '../../../../../shared/playlists/playlists';
import type * as PlaylistStore from '../../../playlists/panel/playlist-store';
import { LeftRail } from './LeftRail';

const node = (id: string, name: string, more: Partial<PlaylistNode> = {}) =>
  ({ id, name, parentId: null, isFolder: false, itemCount: 0, ...more }) as PlaylistNode;

const fixture = vi.hoisted(() => ({
  tree: [] as unknown[],
  closed: [] as string[],
  selectedNodeId: null as string | null,
  unread: { playlists: false, itemsOf: null },
}));
vi.mock('../../../playlists/panel/playlist-store', async (load) => ({
  ...(await load<typeof PlaylistStore>()),
  usePlaylists: (select: (state: typeof fixture) => unknown) => select(fixture),
}));

afterEach(() => {
  Object.assign(fixture, { tree: [], closed: [], selectedNodeId: null });
  fixture.unread.playlists = false;
});

const draw = () => renderToStaticMarkup(createElement(LeftRail, { foot: 'Undo here' }));
const tiles = () =>
  [...draw().matchAll(/<button[^>]*data-testid="left-rail-playlist"[^>]*>/gu)].map(([tag]) => tag);

describe('the playlists’ column as a rail', () => {
  it('has the Library, Sabha flow, New and what was just taken away, each named', () => {
    const markup = draw();
    for (const name of ['Library', 'Sabha flow', 'New playlist or folder']) {
      expect(markup).toContain(`aria-label="${name}"`);
      expect(markup).toContain(`data-tip="${name}"`);
    }
    expect(markup).toContain('Undo here');
  });

  it('has every playlist the open list would show, named whole with its count, and marks the chosen one', () => {
    fixture.tree = [
      node('a', 'Bal Sabha', { itemCount: 5 }),
      node('f', 'Festivals', { isFolder: true }),
      node('b', 'Diwali', { parentId: 'f', itemCount: 1 }),
      node('c', 'Annakut', { parentId: 'f' }),
    ];
    fixture.selectedNodeId = 'b';
    const [first, folder, inside] = tiles();
    expect(tiles()).toHaveLength(4);
    expect(first).toContain('aria-label="Bal Sabha, 5 rows"');
    expect(first).toContain('data-tip="Bal Sabha"');
    expect(first).not.toContain('aria-current');
    expect(folder).toContain('aria-label="Festivals, 2 playlists"');
    expect(folder).toContain('aria-expanded="true"');
    expect(inside).toContain('aria-label="Diwali, 1 row"');
    expect(inside).toContain('aria-current="true"');
    // One hairline beside the folder and all that is in it, none beside a playlist of its own.
    const lines = () => [...draw().matchAll(/data-folder-line="([a-z]+)"/gu)].map(([, says]) => says);
    expect(lines()).toEqual(['begins', 'on', 'ends']);
    fixture.closed = ['f'];
    expect(tiles()).toHaveLength(2);
    expect(tiles()[1]).toContain('aria-expanded="false"');
    expect(lines(), 'folded, it stands by itself').toEqual([]);
  });

  it('says that the playlists could not be read, with a way to try again', () => {
    expect(draw()).not.toContain('left-rail-unread');
    fixture.unread.playlists = true;
    expect(draw()).toContain('data-testid="left-rail-unread"');
  });
});
