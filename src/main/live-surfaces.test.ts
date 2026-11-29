import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const renderer = join(__dirname, '..', 'renderer', 'src');
const read = (path: string) => {
  const file = join(renderer, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

describe('operator live surfaces have bounded compositor work', () => {
  it('uses browser Web Animations without an animation-library import', () => {
    const touches = read('appearance/LookMotion.tsx');
    expect(touches).not.toMatch(/animejs|gsap|three\b/u);
    expect(touches).toContain('.animate(');
    expect(touches).toContain('.cancel()');
  });

  it('loads the surface sheet only in the operator window, with no audience entry point', () => {
    expect(read('operator/Header.tsx')).toContain('<LiveSurfaces');
    expect(read('appearance/LiveSurfaces.tsx')).toContain("'../styles/live-surfaces.css'");
    for (const entry of ['output/main.tsx', 'program/main.tsx', 'web/stage/main.tsx'])
      expect(read(entry)).not.toMatch(/LiveSurfaces|live-surfaces/u);
  });

  it('moves only a decorative pseudo-element by transform, with system-colour and motion guards', () => {
    const css = read('styles/live-surfaces.css');
    expect(css).toContain('@keyframes live-surface-drift');
    expect(css).toContain('(prefers-reduced-motion: no-preference)');
    expect(css).toContain('(forced-colors: none)');
    expect(css).toContain("[data-chip='yes']");
    expect(css).toContain("[data-live-surfaces='paused']");
    expect(css).toMatch(/animation-play-state:\s*paused/u);
    expect(css).toMatch(/pointer-events:\s*none/u);
    expect(css).not.toMatch(
      /filter:|backdrop|mask|clip-path|background-position|data-zone='right'|data-show-control/u,
    );
    const frames = /@keyframes live-surface-drift\s*\{([\s\S]*)$/u.exec(css)?.[1] ?? '';
    expect(frames.match(/transform:/gu)?.length).toBe(2);
    expect(frames).not.toMatch(/opacity:|background|height:|width:|left:|top:/u);
  });
});
