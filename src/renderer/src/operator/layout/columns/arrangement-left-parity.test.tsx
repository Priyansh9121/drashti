import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as PlaylistStore from '../../../playlists/panel/playlist-store';
import { ArrangementListColumn } from './ArrangementLeftColumn';

const fixture = vi.hoisted(() => {
  const state: { openId: string | null; folders: boolean } = { openId: 'placeholder', folders: false };
  return state;
});
vi.mock('../../../playlists/panel/PlaylistPanel', () => ({ PlaylistPanel: () => null }));
vi.mock('../../../playlists/panel/PlaylistQueue', () => ({ PlaylistQueue: () => null }));
vi.mock('../../../playlists/panel/PlaylistFolders', () => ({
  PlaylistFolders: () => null,
  usePlaylistFolders: () => fixture.folders,
}));
vi.mock('../../../playlists/panel/playlist-store', async (load) => ({
  ...(await load<typeof PlaylistStore>()),
  usePlaylists: (select: (state: typeof fixture) => unknown) => select(fixture),
}));

function draw() {
  const storage = { getItem: () => null, setItem: () => undefined };
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }),
  );
  vi.stubGlobal('document', { readyState: 'loading' });
  return renderToStaticMarkup(createElement(ArrangementListColumn, { platform: 'darwin', foot: null }));
}
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the existing playlist/folder resizer keeps its purpose', () => {
  it('keeps Calendar in its binding top-bar home instead of crowding the two closed space buttons', () => {
    fixture.openId = null;
    fixture.folders = false;
    const html = draw();
    expect(html).toContain('data-testid="library-button"');
    expect(html).toContain('data-testid="sabha-flow-button"');
    expect(html).not.toContain('data-testid="today-calendar-room"');
    expect(html).not.toContain('data-testid="today-calendar"');
  });

  // Its Sabha flow's room was measured by three watchers and handed down from here, to the 3,900 parts of a mandir's
  // lists: each opening and closing styled them all again, for a height the space has anyway (alpha.31).
  it('hands no measure down to all that is in the column', () => {
    expect(draw()).toContain('<div class="arrangement-list-column">');
  });

  it('does not invent a folders resizer or change its stored share for a normal open playlist', () => {
    fixture.openId = 'placeholder';
    fixture.folders = false;
    expect(draw()).not.toContain('Resize the playlists and the folders');
  });
  it('retains the existing resizer for an actual folder playlist', () => {
    fixture.openId = 'placeholder';
    fixture.folders = true;
    expect(draw()).toContain('Resize the playlists and the folders');
  });
  it('keeps a closed playlist’s ordinary list-column body', () => {
    fixture.openId = null;
    fixture.folders = false;
    expect(draw()).not.toContain('Resize the playlists and the folders');
  });
});
