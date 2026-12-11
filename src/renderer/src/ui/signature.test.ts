import { describe, expect, it } from 'vitest';
import { LIVE_CORNERS, LIVE_CORNERS_BOX, liveCornerClass } from './signature';

/*
 * Signature 3's drawn details (alpha.28, P12; the owner's "viewfinder corners on LIVE", "a NEXT colour for next", the
 * brand's gold), pinned by their class names and by where they are drawn. a28-sig4.spec.ts measures them in the window.
 */

const classes = (s: string) => s.split(/\s+/u).filter((c) => c !== '');
// The files that draw them (a renderer test reads no files: Vite hands them over).
const sources = import.meta.glob<string>(
  [
    '../operator/LivePreview.tsx',
    '../operator/NextBack.tsx',
    '../operator/StatusBar.tsx',
    '../operator/ToolRail.tsx',
    '../playlists/OpenPlaylist.tsx',
    '../playlists/PlaylistPanel.tsx',
    '../wallpapers/WallpapersPanel.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);
const source = (path: string): string => {
  const text = sources[`../${path}`];
  if (text === undefined) throw new Error(`Not read: ${path}`);
  return text;
};

describe('LIVE’s viewfinder corners (alpha.28, Signature 3)', () => {
  it('are four, one at each corner of the frame', () => {
    expect(LIVE_CORNERS).toEqual(['top-left', 'top-right', 'bottom-right', 'bottom-left']);
    expect(classes(LIVE_CORNERS_BOX)).toEqual(['pointer-events-none', 'absolute', 'inset-0']);
  });

  it.each(LIVE_CORNERS)(
    '%s: an L 14 px each way, 2 px thick, just outside the frame’s edge, never over the picture',
    (corner) => {
      const [v, h] = corner.split('-') as ['top' | 'bottom', 'left' | 'right'];
      for (const lit of [true, false]) {
        const c = classes(liveCornerClass(corner, lit));
        expect(c).toEqual(
          expect.arrayContaining(['pointer-events-none', 'absolute', 'size-3.5', 'forced-colors:hidden']),
        );
        // 4 px out from the frame's box: its 2 px border is the frame's, the corner's 2 px lie outside it.
        expect(c).toEqual(
          expect.arrayContaining([`-${v}-1`, `-${h}-1`, `border-${v[0] ?? ''}-2`, `border-${h[0] ?? ''}-2`]),
        );
        expect(c.filter((x) => /^border-[trbl]-2$/u.test(x))).toHaveLength(2);
      }
    },
  );

  it('LIVE’s frame’s red while something is on the screens, its quiet edge while nothing is; nothing moves', () => {
    for (const corner of LIVE_CORNERS) {
      expect(classes(liveCornerClass(corner, true))).toContain('border-live-edge');
      expect(classes(liveCornerClass(corner, false))).toContain('border-line-strong');
      for (const lit of [true, false])
        expect(liveCornerClass(corner, lit)).not.toMatch(/transition|animate|duration/u);
    }
  });

  it('LivePreview draws them round its frame, hidden from screen readers, lit as the frame is', () => {
    const live = source('operator/LivePreview.tsx');
    expect(live).toContain('data-testid="live-corners"');
    expect(live).toMatch(/aria-hidden="true"\s+data-testid="live-corners"/u);
    expect(live).toContain('liveCornerClass(corner, lit)');
    expect(live).toContain("lit ? 'border-live-edge shadow-live' : 'border-line-strong shadow-card'");
    expect(live).toContain("import './live-corners.css';");
  });
});
