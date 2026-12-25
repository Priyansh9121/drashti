import { describe, expect, it, vi } from 'vitest';
import type { FileTarget } from '../files/file-menu';
import { fileMenuEntries } from '../files/file-menu';
import { usePlaylists } from '../playlists/panel/playlist-store';
import type * as WallpaperStore from './wallpaper-store';
import { watchWallpapers } from './wallpaper-store';
import { startWallpaperRow } from './WallpaperRow';

/*
 * alpha.29 (RC14, SC-SPECS2's wallpapers:479): alpha.28's Wallpapers panel, always under the playlists, put When it ends
 * in every video's menu as it mounted. In the arrangements that panel is drawn only inside the Wallpaper row's open
 * picker, so a video's menu had no When it ends until the picker had been opened once. The row, always mounted in the
 * wallpaper slot, now does what the panel did once for the window. English and Gujarati row names; placeholder media.
 */

vi.mock('./wallpaper-store', async (load) => {
  const actual = await load<typeof WallpaperStore>();
  return { ...actual, watchWallpapers: vi.fn() };
});

const video = (label: string) => ({
  id: 'i-clip',
  kind: 'media' as const,
  label,
  mediaId: 'clip',
  media: 'video' as const,
  missing: false,
  unplayable: null,
  timers: [],
});

const target = (name: string): FileTarget => ({
  kind: 'video',
  name,
  place: 'playlist',
  playlistId: 'pl',
  itemId: 'i-clip',
});

const whenEnds = (name: string, simple = false) =>
  fileMenuEntries(target(name), 'darwin', { simple })
    .map((entry) => entry.label)
    .filter((label) => label.startsWith('When it ends'));

const FOUR = [
  'When it ends: Wallpaper',
  'When it ends: Next item',
  'When it ends: Loop',
  'When it ends: Freeze',
];

describe('the Wallpaper row does what the always-mounted panel did once for the window', () => {
  it('puts When it ends in a video’s menu, in Pro and Simple Mode, without the picker ever being opened', () => {
    for (const name of ['Placeholder clip', 'પ્લેસહોલ્ડર ક્લિપ']) {
      usePlaylists.setState({ items: [video(name)] });
      // Nothing has opened the picker (the only place Pro draws the panel): no When it ends yet.
      expect(whenEnds(name)).toEqual([]);
    }
    startWallpaperRow();
    expect(watchWallpapers).toHaveBeenCalledOnce();
    for (const name of ['Placeholder clip', 'પ્લેસહોલ્ડર ક્લિપ']) {
      usePlaylists.setState({ items: [video(name)] });
      expect(whenEnds(name)).toEqual(FOUR);
      expect(whenEnds(name, true)).toEqual(FOUR);
    }
  });

  it('adds them once however often the row mounts (an arrangement switch draws it again)', () => {
    startWallpaperRow();
    startWallpaperRow();
    usePlaylists.setState({ items: [video('Placeholder clip')] });
    expect(whenEnds('Placeholder clip')).toEqual(FOUR);
  });
});
