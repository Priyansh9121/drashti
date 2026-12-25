import { MADE_MAX } from '../../../../shared/wallpapers/made-backgrounds';
import type { ScreensSnapshot } from '../../../../shared/screens/screens';

/** The least height one is painted in, whatever the screens: it may go to a larger hall. */
const LEAST = 1080;

/**
 * The size to paint a background in: as sharp as the sharpest audience screen, 1080 lines at least and 3840 × 2160 at
 * most. Its shape is that screen's, or `shape`'s where a slide gives it one.
 */
export function madeSize(
  screens: Pick<ScreensSnapshot, 'groups' | 'displays' | 'status'> | null,
  shape?: { width: number; height: number },
): { width: number; height: number } {
  const audience = new Set(
    screens?.groups.flatMap((g) => (g.role === 'audience' ? g.screens.map((s) => s.id) : [])),
  );
  const shown = (screens?.status ?? []).flatMap((s) => {
    const display = audience.has(s.screenId) && screens?.displays.find((d) => d.id === s.displayId);
    return display ? [{ width: display.pixelWidth, height: display.pixelHeight }] : [];
  });
  const largest = shown.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const { width, height } = shape ?? largest ?? { width: 1920, height: LEAST };
  const lines = Math.max(LEAST, largest?.height ?? 0);
  const k = Math.min(lines / height, MADE_MAX.width / width, MADE_MAX.height / height);
  return { width: Math.round(width * k), height: Math.round(height * k) };
}
