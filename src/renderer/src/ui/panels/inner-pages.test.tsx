import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import type * as PlaylistStore from '../../playlists/panel/playlist-store';
import { PlaylistFolders } from '../../playlists/panel/PlaylistFolders';
import { INNER_PAGE } from './InnerPages';

const fixture = vi.hoisted(() => ({
  tree: [{ id: 'p', name: 'Placeholder Sabha' }],
  openId: 'p',
  items: [] as PlaylistItemInfo[],
  folder: '',
}));
vi.mock('../../playlists/panel/playlist-store', async (load) => ({
  ...(await load<typeof PlaylistStore>()),
  usePlaylists: (select: (state: typeof fixture) => unknown) => select(fixture),
}));
afterEach(() => {
  Object.assign(fixture, { items: [], folder: '' });
});
const header = (path: string): PlaylistItemInfo => ({ id: path, kind: 'header', label: path, color: null });

describe('a page inside a side panel', () => {
  it('has come, with every row that moves, in a quarter of a second', () => {
    expect((INNER_PAGE.rows - 1) * INNER_PAGE.step + INNER_PAGE.ms).toBeLessThanOrEqual(250);
  });

  it('has a way back above it, named, and each row that opens one says which', () => {
    fixture.items = [header('Week 1'), header('Week 1 › Videos'), header('Week 2')];
    const top = renderToStaticMarkup(createElement(PlaylistFolders));
    expect(top).not.toContain('data-inner-back');
    expect([...top.matchAll(/data-inner-row="([^"]*)"/gu)].map(([, page]) => page)).toEqual([
      'Week 1',
      'Week 2',
    ]);
    fixture.folder = 'Week 1';
    const inside = renderToStaticMarkup(createElement(PlaylistFolders));
    expect(inside).toMatch(/data-inner-back=""[^>]*data-testid="folder-up".*Back to Placeholder Sabha/su);
    // Its title comes in with the first of its rows.
    expect(inside.indexOf('data-inner-head')).toBeLessThan(inside.indexOf('data-inner-back'));
    expect(inside).toContain('Folders in Week 1');
  });
});
