import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaUsage } from '../../../../shared/video-and-sound/media-removal';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import { clickMedia, useMedia } from './library-store';
import { requestMediaRemoval } from './media-removal';

/*
 * What the Media list says was last clicked, once chosen files are deleted (alpha.31): the Delete key reads it
 * (row-place.ts, deleteKey), so a file Cmd-clicked in and out again is not still "just taken out" of those that went.
 * Placeholder names.
 */
let stored: string[] = [];
const file = (id: string) => ({ id, name: `Placeholder ${id}`, kind: 'image' }) as MediaSummary;
const none = { names: [], count: 0 };
const nothing: MediaUsage = { presentations: none, playlists: none, music: none, themes: none, live: false };

beforeEach(() => {
  stored = ['A', 'B', 'C'];
  vi.stubGlobal('window', {
    drashti: {
      media: {
        usage: () => Promise.resolve(nothing),
        remove: (ids: string[]) => {
          stored = stored.filter((id) => !ids.includes(id));
          return Promise.resolve({ ok: true, ids });
        },
      },
      library: { listMedia: () => Promise.resolve(stored.map(file)) },
      playlists: { tree: () => Promise.resolve([]), items: () => Promise.resolve([]) },
    },
  });
  useMedia.setState({ media: stored.map(file), loaded: true, marked: [], anchorId: null, dropOnly: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
  useMedia.setState({ media: [], loaded: false, marked: [], anchorId: null });
});

const toggle = { toggle: true, range: false };

describe('deleting the chosen media', () => {
  it('forgets the one last clicked when it was only taken out of them', async () => {
    clickMedia('A', { toggle: false, range: false });
    clickMedia('C', toggle);
    clickMedia('C', toggle);
    expect(useMedia.getState()).toMatchObject({ marked: ['A'], anchorId: 'C' });
    await requestMediaRemoval();
    expect(stored).toEqual(['B', 'C']);
    expect(useMedia.getState()).toMatchObject({ marked: [], anchorId: null });
  });

  it('keeps it while it is still one of the chosen ones: another file’s own trash', async () => {
    clickMedia('A', { toggle: false, range: false });
    await requestMediaRemoval('C');
    expect(stored).toEqual(['A', 'B']);
    expect(useMedia.getState()).toMatchObject({ marked: ['A'], anchorId: 'A' });
  });
});
