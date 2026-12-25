import { afterEach, beforeEach, expect, it } from 'vitest';
import type { PresentationSummary } from '../../../../shared/library/library';
import { requestRemoval } from '../import/import-store';
import { useFilters } from './kirtan-filter';
import { clearFilters, setFilter } from './KirtanFilters';
import { clickPresentation, useLibrary } from './library-store';

/*
 * While the kirtan filters are set, only what the list shows is marked, and so deleted (alpha.31): a Shift-click took
 * every presentation between the two in the whole library, and one marked before stayed marked out of sight, so Delete
 * took them too. Placeholder names only.
 */

const g = globalThis as { window?: unknown };
let before: unknown;
let removed: string[][];

const one = (id: string, category: string | null): PresentationSummary => ({
  id,
  name: `Placeholder ${id}`,
  libraryName: 'Default',
  slideCount: 1,
  width: 1920,
  height: 1080,
  kirtanTracks: null,
  kirtan: category === null ? null : { category, kavi: null, raag: null, occasions: [] },
});

beforeEach(() => {
  before = g.window;
  removed = [];
  g.window = {
    drashti: {
      library: {
        getPresentation: () => Promise.resolve(null),
        listPresentations: () => Promise.resolve(useLibrary.getState().presentations),
        presentationUsage: () => Promise.resolve({ playlists: { names: [], count: 0 }, live: false }),
        removePresentations: (ids: string[]) => {
          removed.push(ids);
          return Promise.resolve({ ok: false, message: 'Placeholder refusal' });
        },
      },
    },
  };
  useLibrary.setState({
    presentations: [
      one('kirtan-1', 'Aarti'),
      one('talk-1', null),
      one('kirtan-2', 'Aarti'),
      one('talk-2', null),
      one('kirtan-3', 'Aarti'),
    ],
    selectedId: null,
    marked: [],
    anchorId: null,
  });
  clearFilters();
});

afterEach(() => {
  clearFilters();
  g.window = before;
});

const aarti = { category: 'Aarti', kavi: null, raag: null, occasion: null };

it('a Shift-click marks the rows the list shows between the two, and Delete takes those alone', async () => {
  useFilters.setState({ f: aarti });
  clickPresentation('kirtan-1', { toggle: false, range: false });
  clickPresentation('kirtan-3', { toggle: false, range: true });
  expect(useLibrary.getState().marked).toEqual(['kirtan-1', 'kirtan-2', 'kirtan-3']);
  await requestRemoval();
  expect(removed).toEqual([['kirtan-1', 'kirtan-2', 'kirtan-3']]);
});

it('a Cmd-click marks one beside those the list shows, never beside one marked out of sight', () => {
  // Marked by itself, as the first presentation is once the chosen one is deleted.
  useLibrary.setState({ marked: ['talk-1'], anchorId: 'talk-1' });
  useFilters.setState({ f: aarti });
  clickPresentation('kirtan-2', { toggle: true, range: false });
  clickPresentation('kirtan-3', { toggle: true, range: false });
  expect(useLibrary.getState().marked).toEqual(['kirtan-2', 'kirtan-3']);
});

it('one a filter hides is marked no more', () => {
  clickPresentation('talk-1', { toggle: false, range: false });
  clickPresentation('kirtan-1', { toggle: true, range: false });
  setFilter('category', 'Aarti');
  expect(useLibrary.getState()).toMatchObject({ marked: ['kirtan-1'], anchorId: 'kirtan-1' });
});
