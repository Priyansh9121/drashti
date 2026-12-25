import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistNode } from '../../../../shared/playlists/playlists';
import { PlaylistPanel } from '../panel/PlaylistPanel';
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
 * REPEAT-START-OVER-ROW (alpha.29 full run, shard 3: repeat-slides.spec.ts:72): in alpha.29's narrower list a Repeat
 * Slides row is 218 px at 1280 × 720, and its Start (5.5rem from the row's end, 28 px wide) lay over the row's middle,
 * so a click on the row started it going round instead of opening it. Start lies over a row's middle wherever the row
 * is under 232 px (2 × 116 px, its reach from the row's end). In a list under 15rem the row puts its buttons' line under
 * its name, and Start begins that line, its icon under the row's own icon. The real layout is that spec and
 * narrow-playlist-names.spec.ts; this pins the classes it rests on. Placeholder names only.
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

const setTree = (tree: PlaylistNode[]) => {
  usePlaylists.setState({
    view: 'playlists',
    tree,
    templates: [],
    closed: [],
    openId: null,
    selectedNodeId: tree[0]?.id ?? null,
    markedNodes: [],
    renaming: null,
    unread: { playlists: false, itemsOf: null },
  });
};
beforeEach(() => {
  setTree([ordinary, repeat, folder, inFolder]);
});

const markup = () =>
  renderToStaticMarkup(createElement(PlaylistPanel, { platform: 'darwin', simple: false }));
const itemOf = (html: string, id: string) =>
  new RegExp(`<li\\b[^>]*data-select-id="${id}"[^>]*>[\\s\\S]*?</li>`, 'u').exec(html)?.[0] ?? '';
const openingOf = (item: string) => /^<li\b[^>]*>/u.exec(item)?.[0] ?? '';
const classesOf = (element: string) => (/\bclass="([^"]*)"/u.exec(element)?.[1] ?? '').split(/\s+/u);
const startPlace = (item: string) => {
  const after = item.slice(item.indexOf('</button>') + '</button>'.length);
  return (
    /<span class="([^"]*)">(?:<[^>]*>)*?<button\b[^>]*data-testid="repeat-row-start"/u.exec(after)?.[1] ?? ''
  ).split(' ');
};

describe('a Repeat Slides row’s Start in a narrow list (REPEAT-START-OVER-ROW)', () => {
  it('measures the list’s own width for its rows', () => {
    const list = /<ul\b[^>]*data-testid="playlist-tree"[^>]*>/u.exec(markup())?.[0] ?? '';
    expect(classesOf(list)).toContain('@container/ptree');
  });

  it('under 15rem, puts the row’s buttons’ line under its name, and Start at that line’s start; wider, as before', () => {
    const html = markup();
    for (const { id } of [repeat, inFolder]) {
      const item = itemOf(html, id);
      const end = /<span\b[^>]*data-row-end=""[^>]*>/u.exec(item)?.[0] ?? '';
      expect(classesOf(end), id).toEqual(
        expect.arrayContaining(['h-7', 'shrink-0', '@max-[15rem]/ptree:basis-full']),
      );
      expect(startPlace(item), id).toEqual(
        expect.arrayContaining([
          'absolute',
          'right-[5.5rem]',
          'bottom-0.5',
          '@max-[15rem]/ptree:right-auto',
          '@max-[15rem]/ptree:left-(--repeat-start)',
        ]),
      );
    }
  });

  it('puts Start’s play icon under the row’s own icon (its 1 px edge, its depth, and the folders’ chevron)', () => {
    // The row's icon is 1 + 7 + 14 × depth px in, 22 px more (the chevron's 16 and a 6 px gap) where any row is a
    // folder; a 15 px icon over a 28 px button's middle is 6.5 px in from it: Start 6 px left of the icon, whole pixels.
    let html = markup();
    expect(openingOf(itemOf(html, repeat.id))).toContain('style="--repeat-start:24px"');
    expect(openingOf(itemOf(html, inFolder.id))).toContain('style="--repeat-start:38px"');
    for (const { id } of [ordinary, folder])
      expect(openingOf(itemOf(html, id)), id).not.toContain('--repeat-start');
    setTree([ordinary, repeat]);
    html = markup();
    expect(openingOf(itemOf(html, repeat.id))).toContain('style="--repeat-start:2px"');
  });
});
