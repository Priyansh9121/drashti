import type { ChosenWallpaper } from '../../../../shared/wallpapers/wallpapers';

/*
 * When a wallpaper on a screen (render/wallpaper/WallpaperView.tsx) is drawn again (sc-pout, alpha.29): only when what it draws
 * changes, never on a timer of its own in between.
 */

/** How far ahead the painting looks for a fade (WallpaperView's paint): a drawing then starts its frames. */
export const WALLPAPER_PAINT_AHEAD_MS = 150;

/**
 * When the drawing next needs a look, by the engine's time (sc-pout, alpha.29): just before the next fade starts, so
 * the painting (which looks WALLPAPER_PAINT_AHEAD_MS ahead) sees it and paints its frames from its start; and as the
 * step ends (the incoming picture becomes the one up). Null when it never changes (one picture). Between those it
 * draws nothing new: it was drawn again ten times a second before.
 */
export function nextWallpaperLook(
  wallpaper: Pick<ChosenWallpaper, 'pictures' | 'secondsEach' | 'fadeMs' | 'since'>,
  now: number,
): number | null {
  if (wallpaper.pictures.length < 2) return null;
  const each = Math.max(1, wallpaper.secondsEach) * 1000;
  const fadeMs = Math.min(Math.max(0, wallpaper.fadeMs), each / 2);
  const step = Math.floor(Math.max(0, now - wallpaper.since) / each);
  const stepEnd = wallpaper.since + (step + 1) * each;
  // Looked at so the painting's look ahead lands inside the fade: 50 ms into it (half of a shorter one).
  const fadeLook = stepEnd - fadeMs - (WALLPAPER_PAINT_AHEAD_MS - Math.min(50, fadeMs / 2));
  return fadeMs > 0 && fadeLook > now ? fadeLook : stepEnd;
}
