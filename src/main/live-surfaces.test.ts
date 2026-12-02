import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const renderer = join(__dirname, '..', 'renderer', 'src');
const read = (path: string) => {
  const file = join(renderer, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

describe('operator live surfaces have bounded compositor work', () => {
  it.each(['container', 'drawing', 'hidden'] as const)(
    'keeps the actual direct middle main in the %s host inventory',
    (phase) => {
      const css = read('styles/live-surfaces.css').replace(/\/\*[\s\S]*?\*\//gu, '');
      const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((match) => ({
        selector: (match[1] ?? '').replace(/\s+/gu, ' '),
        declarations: match[2] ?? '',
      }));
      const actualMiddle = "[data-testid='column-middle'] > main";
      const rule = rules.find(
        ({ selector, declarations }) =>
          selector.includes(actualMiddle) &&
          (phase === 'container'
            ? declarations.includes('isolation: isolate')
            : phase === 'drawing'
              ? declarations.includes('animation: live-surface-drift')
              : declarations.includes('animation-play-state: paused')),
      );
      expect(rule, `UI1's middle has direct main, not a wrapper: ${phase}`).toBeDefined();
      if (phase === 'drawing') expect(rule?.declarations).toContain('pointer-events: none');
      if (phase === 'hidden') expect(rule?.declarations).toContain('paused !important');
    },
  );

  it('lights the middle from its direct main alone, in every look: never the middle column too (no double light)', () => {
    // The middle's light moved from the column itself to its direct main (CI run 46805865714). A flat-only rule that
    // still lit the column would draw a second light under the first wherever Depth draws flat.
    const css = read('styles/live-surfaces.css').replace(/\/\*[\s\S]*?\*\//gu, '');
    const selectors = [...css.matchAll(/([^{}]+)\{[^{}]*\}/gu)].map((match) =>
      (match[1] ?? '').replace(/\s+/gu, ' '),
    );
    const middle = "[data-testid='column-middle']";
    const uses = selectors.flatMap((selector) =>
      [...selector.matchAll(/\[data-testid='column-middle'\]([^,)]*)/gu)].map((m) => (m[1] ?? '').trim()),
    );
    expect(uses.length, `${middle} hosts in container, drawing and hidden rules`).toBeGreaterThan(0);
    for (const rest of uses)
      expect(['> main', '> [data-depth-column-content]', '[data-strip]']).toContain(rest);
    for (const phase of [
      'isolation: isolate',
      'animation: live-surface-drift',
      'animation-play-state: paused',
    ])
      expect(
        [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].some(
          (m) => (m[2] ?? '').includes(phase) && (m[1] ?? '').includes(`${middle} > main`),
        ),
        phase,
      ).toBe(true);
  });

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
