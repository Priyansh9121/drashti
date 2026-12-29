import { expect, it, vi } from 'vitest';
import type { SmartPlaylistView } from '../../../../shared/playlists/playlists';

let read: () => void = () => undefined;
let reading: Promise<void> = Promise.resolve();
vi.mock('./playlist-store', () => ({ listsRead: () => reading }));

const view = (coming: string[]): SmartPlaylistView => ({
  playlistId: 'a',
  folder: '/Placeholder',
  state: 'following',
  adding: coming.length,
  coming,
  now: null,
  copying: [],
  stalled: [],
  missing: 0,
});

it('lets go of a file’s row on its way only once the list with its own row is read, the newest word winning', async () => {
  let tell: (views: SmartPlaylistView[]) => void = () => undefined;
  const both = view(['A.mp4', 'B.mp4']);
  vi.stubGlobal('window', {
    drashti: {
      playlists: {
        onSmartChanged: (then: typeof tell) => (tell = then),
        smartViews: () => Promise.resolve([both]),
      },
    },
  });
  const { connectSmart, useSmart } = await import('./smart-store');
  connectSmart();
  await vi.waitFor(() => expect(useSmart.getState().views['a']?.coming).toEqual(both.coming));
  reading = new Promise((resolve) => (read = resolve));
  tell([view(['B.mp4'])]);
  tell([view([])]);
  await Promise.resolve();
  expect(useSmart.getState().views['a']?.coming).toEqual(both.coming);
  read();
  await vi.waitFor(() => expect(useSmart.getState().views['a']?.coming).toEqual([]));
  vi.unstubAllGlobals();
});
