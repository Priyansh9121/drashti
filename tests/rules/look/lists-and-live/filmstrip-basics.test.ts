import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (file: string) =>
  readFileSync(new URL(`../../../../src/renderer/src/${file}`, import.meta.url), 'utf8');
describe('native arranged filmstrip source boundaries, not runtime basics proof', () => {
  it('reserves the exact fixed strip and paints state frames without any surface ground', () => {
    const compactCss = source('operator/layout/columns/arrangement-playlists.css');
    expect(compactCss).toContain('flex: 0 0 88px;');
    expect(compactCss).toContain('grid-auto-rows: 69px;');
    expect(compactCss).toContain('height: 28px;');
    expect(compactCss).toContain('object-fit: cover;');
    expect(compactCss).toContain('-webkit-line-clamp: 3;');
    expect(compactCss).toContain('[data-compact-card]::after');
    expect(compactCss).toContain('background: none;');
  });

  it('keeps the native list accessible names and applies the same existing-body scroll adapter in both hosts', () => {
    for (const file of ['operator/layout/Middle.tsx', 'playlists/panel/OpenPlaylist.tsx']) {
      const code = source(file);
      expect(code).toContain('filmstripProps(layout.filmstrip)');
      expect(code).toContain('data-playlist-filmstrip={layout.filmstrip ?? undefined}');
      expect(code).toMatch(/aria-label=\{`Slides of /u);
    }
  });
  it('keeps N116 and derives the authorised compact label presentation from geometry', () => {
    const grid = source('operator/layout/ArrangementGrid.tsx');
    expect(grid).toContain("grid.slides === 'filmstrip'");
    expect(grid).toContain('grid.filmstripLabels');
    expect(source('operator/layout/arrangement-grid.ts')).toContain("filmstripLabels: 'compact'");
    expect(source('operator/layout/arrangement-grid.ts')).toContain("rows: [54, 116, '1fr', 36, 42]");
  });
  it('keeps scrollbar clearance, whole-pixel gaps and inside focus rings within the real inner strip', () => {
    const css = source('operator/layout/columns/arrangement-playlists.css');
    expect(css).toContain('scroll-padding-inline: 8px;');
    expect(css).toContain('padding: 4px 8px 16px;');
    expect(css).toContain('gap: 8px;');
    expect(css).toContain('outline-offset: -2px;');
    expect(css).toContain("[data-playlist-filmstrip='compact']");
    expect(css).toContain("[data-testid='slide-group']");
    expect(css).not.toContain('gap: 0.625rem;');
  });
  it('keeps the existing H/O cue rows on32px controls,4px padding/gaps and whole-pixel thumbnail bounds', () => {
    const css = source('operator/layout/columns/arrangement-playlists.css');
    const cue = css.slice(css.indexOf('/* A compact cue'), css.indexOf('@media not (forced-colors: active)'));
    expect(cue).toContain('min-height: 32px;');
    expect(cue).toContain('padding-block: 4px;');
    expect(cue).toContain('height: 20px;');
    expect(cue).not.toContain('gap: 6px;');
  });
});
