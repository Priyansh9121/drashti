import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import type * as PlaylistStore from './playlist-store';
import { PlaylistQueue } from './PlaylistQueue';

interface QueueState {
  openId: string | null;
  shownItem: string | null;
  marked: string[];
  items: PlaylistItemInfo[];
  tree: PlaylistNode[];
  templates: PlaylistNode[];
}

const data = vi.hoisted(() => {
  const state: QueueState = {
    openId: 'placeholder-playlist',
    shownItem: 'placeholder-audio',
    marked: ['placeholder-audio'],
    items: [],
    tree: [],
    templates: [],
  };
  return { state };
});

vi.mock('./playlist-store', async (load) => {
  const actual = await load<typeof PlaylistStore>();
  return { ...actual, usePlaylists: (select: (state: typeof data.state) => unknown) => select(data.state) };
});

const media: PlaylistItemInfo = {
  id: 'placeholder-audio',
  kind: 'media',
  label: 'Placeholder sound',
  mediaId: 'placeholder-sound',
  media: 'audio',
  missing: true,
  unplayable: null,
  durationMs: 90_000,
  timers: [],
};

describe('the compact open playlist in the list column', () => {
  it('shows a Playlist band, the open name, item count and semantic tool identity', () => {
    data.state.openId = 'placeholder-playlist';
    data.state.items = [media];
    data.state.tree = [
      {
        id: 'placeholder-playlist',
        name: 'Placeholder Sabha',
        isFolder: false,
        kind: 'normal',
        parentId: null,
        itemCount: 1,
        placeholders: 0,
        imported: false,
        template: false,
      },
    ];
    const html = renderToStaticMarkup(createElement(PlaylistQueue, { platform: 'darwin' }));
    expect(html).toContain('aria-label="Playlist: Placeholder Sabha"');
    expect(html).toContain('data-list-band="playlist"');
    expect(html).toContain('Placeholder Sabha');
    expect(html).toContain('1 item');
    expect(html).toContain('Placeholder sound');
    expect(html).toContain('data-playlist-identity="audio"');
    expect(html).toContain('1:30');
    expect(html).toContain('data-queue-item="placeholder-audio"');
  });

  it('says of a row whose one click puts it up that it does, so a press that shuts a menu never does (Menu.tsx)', () => {
    data.state.items = [
      media,
      { id: 'placeholder-header', kind: 'header', label: 'Placeholder part' } as never,
    ];
    const html = renderToStaticMarkup(createElement(PlaylistQueue, { platform: 'darwin' }));
    const tag = (id: string) => new RegExp(`<button[^>]*data-queue-item="${id}"[^>]*>`, 'u').exec(html)?.[0];
    expect(tag('placeholder-audio')).toContain('data-puts-up');
    expect(tag('placeholder-header')).toBeDefined();
    expect(tag('placeholder-header')).not.toContain('data-puts-up');
  });

  it('does not create a second slide surface or duplicate the middle’s item test IDs', () => {
    data.state.items = [media];
    const html = renderToStaticMarkup(createElement(PlaylistQueue, { platform: 'darwin' }));
    expect(html).not.toContain('data-testid="playlist-item"');
    expect(html).not.toContain('data-testid="slide-rows"');
    expect(html).not.toContain('data-testid="slide-thumb"');
  });

  it('has no empty copy when no playlist is open', () => {
    data.state.openId = null;
    expect(renderToStaticMarkup(createElement(PlaylistQueue, { platform: 'darwin' }))).toBe('');
  });
});
