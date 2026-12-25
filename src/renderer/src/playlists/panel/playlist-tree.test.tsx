import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { PlaylistNode } from '../../../../shared/playlists/playlists';
import { PlaylistPanel } from './PlaylistPanel';
import { usePlaylists } from './playlist-store';

/*
 * alpha.31: a long list of playlists is drawn a screenful at once and the rest a few a turn, so coming back to it from
 * Templates does not stop the window. Placeholder names. (Drawn to a string, a store gives what it began with.)
 */

const began = usePlaylists.getInitialState();
const was = { tree: began.tree, selectedNodeId: began.selectedNodeId };
afterEach(() => {
  Object.assign(began, was);
});

const drawn = (count: number, selected: number | null) => {
  const tree = Array.from({ length: count }, (_, n): PlaylistNode => ({
    id: `p-${String(n)}`,
    name: `Placeholder ${String(n)}`,
    isFolder: false,
    kind: 'normal',
    parentId: null,
    itemCount: 0,
    placeholders: 0,
    imported: false,
    template: false,
  }));
  Object.assign(began, { tree, selectedNodeId: selected === null ? null : `p-${String(selected)}` });
  const page = renderToStaticMarkup(<PlaylistPanel platform="darwin" simple={false} />);
  return page.match(/data-testid="playlist-node"/g)?.length;
};

describe('a long list of playlists', () => {
  it('draws what is seen of it at once, up to the chosen one', () => {
    expect(drawn(12, null)).toBe(12);
    expect(drawn(100, null)).toBe(30);
    expect(drawn(100, 57)).toBe(58);
  });
});
