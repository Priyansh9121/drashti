import { describe, expect, it } from 'vitest';
import { wallpaperFrame } from '../../../../shared/wallpapers/wallpapers';
import { nextWallpaperLook, WALLPAPER_PAINT_AHEAD_MS } from './wallpaper-look';

/* A wallpaper on a screen is drawn again only when what it draws changes (sc-pout, alpha.29). */

const two = { pictures: ['a', 'b'], secondsEach: 10, fadeMs: 2000, since: 1000 };

describe('when a wallpaper is next drawn again', () => {
  it('never for one picture', () => {
    expect(nextWallpaperLook({ ...two, pictures: ['a'] }, 5000)).toBeNull();
  });

  it('just before its fade starts, then as its step ends', () => {
    // Step 0 runs 1000..11000; its fade 9000..11000, looked at 100 ms before.
    expect(nextWallpaperLook(two, 1000)).toBe(8900);
    expect(nextWallpaperLook(two, 8899)).toBe(8900);
    expect(nextWallpaperLook(two, 8900)).toBe(11000);
    expect(nextWallpaperLook(two, 10_000)).toBe(11000);
    expect(nextWallpaperLook(two, 11_000)).toBe(18900);
  });

  for (const fadeMs of [0, 20, 100, 2000, 5000])
    it(`draws the same between two looks; a look before a fade sees it coming (fade ${String(fadeMs)} ms)`, () => {
      const w = { ...two, fadeMs };
      for (let now = 0; now < 40_000; now += 37) {
        const look = nextWallpaperLook(w, now);
        if (look === null) throw new Error('no look');
        expect(look).toBeGreaterThan(now);
        const at = wallpaperFrame(w, now);
        const before = wallpaperFrame(w, look - 1);
        // The pictures up are the same until the look.
        expect(before?.index).toBe(at?.index);
        expect(before?.next).toBe(at?.next);
        const stepEnd = w.since + (Math.floor(Math.max(0, now - w.since) / 10_000) + 1) * 10_000;
        if (look < stepEnd) {
          // A look before the fade: none has started by then, and the painting at the look sees it ahead.
          expect(before?.fade).toBe(0);
          if (fadeMs > 0) expect(wallpaperFrame(w, look + WALLPAPER_PAINT_AHEAD_MS)?.fade).toBeGreaterThan(0);
        }
      }
    });
});
