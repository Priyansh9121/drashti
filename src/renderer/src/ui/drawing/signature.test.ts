import { describe, expect, it } from 'vitest';
import {
  GOLD_BAR,
  GOLD_EDGE,
  GOLD_LINE_BG,
  GOLD_SIGN,
  GOLD_TICK,
  LIVE_CORNERS,
  LIVE_CORNERS_BOX,
  liveCornerClass,
  NEXT_FLAME_INSIDE,
  NEXT_FLAME_UNDER,
  UP_NEXT_DOT,
} from './signature';

/*
 * Signature 3's drawn details (alpha.28, P12; the owner's "viewfinder corners on LIVE", "a NEXT colour for next", the
 * brand's gold), pinned by their class names and by where they are drawn. sig4.spec.ts measures them in the window.
 */

const classes = (s: string) => s.split(/\s+/u).filter((c) => c !== '');
// The files that draw them (a renderer test reads no files: Vite hands them over).
const sources = import.meta.glob<string>(
  [
    '../../operator/live/LivePreview.tsx',
    '../../operator/keys/NextBack.tsx',
    '../../operator/live/LayerBar.tsx',
    '../../operator/tools/ToolRail.tsx',
    '../../playlists/panel/OpenPlaylist.tsx',
    '../../playlists/panel/PlaylistPanel.tsx',
    '../../wallpapers/WallpapersPanel.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
);
const source = (path: string): string => {
  const text = sources[`../../${path}`];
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
    const live = source('operator/live/LivePreview.tsx');
    expect(live).toContain('data-testid="live-corners"');
    expect(live).toMatch(/aria-hidden="true"\s+data-testid="live-corners"/u);
    expect(live).toContain('liveCornerClass(corner, lit)');
    expect(live).toContain("lit ? 'border-live-edge shadow-live' : 'border-line-strong shadow-card'");
    expect(live).toContain("import './live-corners.css';");
  });
});

describe('Next’s flame and Up next’s dot (alpha.28, Signature 3)', () => {
  it('the flame: 3 px of bhagwa along Next’s foot, inside it or just under it, taking no room and never moving', () => {
    for (const flame of [NEXT_FLAME_INSIDE, NEXT_FLAME_UNDER]) {
      const c = classes(flame);
      expect(c).toEqual(
        expect.arrayContaining(['pointer-events-none', 'absolute', 'h-[3px]', 'forced-colors:hidden']),
      );
      expect(flame).not.toMatch(/transition|animate|duration/u);
    }
    expect(classes(NEXT_FLAME_INSIDE)).toEqual(expect.arrayContaining(['bottom-0.5', 'bg-(--next-flame)']));
    // Under it: 1 to 4 px below Next's edge, inside the 6 px before Up next's line.
    expect(classes(NEXT_FLAME_UNDER)).toEqual(
      expect.arrayContaining(['-bottom-[5px]', 'bg-(--next-flame-under)']),
    );
  });

  it('the dot: 6 px, round, in next’s colour, before Up next’s words', () => {
    expect(classes(UP_NEXT_DOT)).toEqual(
      expect.arrayContaining(['inline-block', 'size-1.5', 'rounded-full', 'bg-next', 'forced-colors:hidden']),
    );
  });

  it('NextBack draws both flames in Next only while something goes next, and the dot in Up next’s words', () => {
    const nb = source('operator/keys/NextBack.tsx');
    expect(nb).toContain("className={cx('relative', NEXT_CENTRED)}");
    expect(nb).toMatch(
      /\{next !== null && \(\s*<>\s*<span aria-hidden="true" data-next-flame="inside" className=\{NEXT_FLAME_INSIDE\} \/>\s*<span aria-hidden="true" data-next-flame="under" className=\{NEXT_FLAME_UNDER\} \/>/u,
    );
    expect(nb).toMatch(
      /<span className=\{UP_NEXT_DOT\} data-testid="up-next-dot" \/>\s*<span className="font-semibold tracking-wide text-faint uppercase">Up next<\/span>/u,
    );
  });
});

describe('the brand’s gold (alpha.28, Signature 3)', () => {
  it('ticks, the open tool’s bar, the wallpaper’s edge and ✓, and the hairlines take brand.ts’s colours', () => {
    expect(GOLD_TICK).toBe('shadow-[inset_3px_0_0_var(--brand-gold)]');
    expect(classes(GOLD_BAR)).toEqual(['bg-(--brand-gold)', 'forced-colors:bg-[Highlight]']);
    expect(GOLD_EDGE).toBe('border-(--brand-gold)');
    expect(classes(GOLD_SIGN)).toEqual(['bg-(--brand-gold)', 'text-(--brand-gold-on)']);
    expect(GOLD_LINE_BG).toBe('bg-(--brand-gold-line)');
  });

  it('are drawn on the chosen playlist, the open tool, the chosen wallpaper and the groups (the status bar’s top edge too, until the bar went in alpha.28.1)', () => {
    expect(source('playlists/panel/PlaylistPanel.tsx')).toContain('selectedNodeId === node.id && GOLD_TICK,');
    const rail = source('operator/tools/ToolRail.tsx');
    expect(rail).toContain('${GOLD_BAR}');
    expect(rail).not.toContain('bg-accent forced-colors:bg-[Highlight]');
    const wall = source('wallpapers/WallpapersPanel.tsx');
    expect(wall).toContain("cx(GOLD_EDGE, 'bg-panel-3')");
    expect(wall).toContain('GOLD_SIGN,');
    expect(wall).not.toContain('bg-accent text-white');
    expect(source('playlists/panel/OpenPlaylist.tsx')).toContain(
      `<span aria-hidden="true" data-group-line="" className={cx('h-px min-w-4 flex-1', GOLD_LINE_BG)} />`,
    );
    // The strip of show controls, the window's last row since the status bar went (alpha.28.1), keeps its Layout's own
    // top edge (operator/top-bar/layout-topbar.css, the alpha.28 UI pass's P1), not the bar's gold.
    const bar = source('operator/live/LayerBar.tsx');
    expect(bar).toContain('border-t border-line bg-panel');
    expect(bar).not.toContain('GOLD_LINE');
  });
});
