import type { Wallpaper, WallpapersView } from '../../../shared/wallpapers/wallpapers';

export interface WallpaperRowModel {
  words: string;
  chosen: Wallpaper | null;
  thumbnailId: string | null;
}

/** Selection and the F12 cover are independent: none means black, never the first unchosen wallpaper. */
export function wallpaperRowModel(view: WallpapersView | null, on: boolean): WallpaperRowModel {
  const chosen = view?.wallpapers.find((wallpaper) => wallpaper.id === view.chosenId) ?? null;
  const picture = chosen?.pictures.find((candidate) => !candidate.missing && !candidate.unplayable);
  return {
    words: on ? 'Wallpaper is on' : 'Wallpaper',
    chosen,
    thumbnailId: picture?.mediaId ?? null,
  };
}
