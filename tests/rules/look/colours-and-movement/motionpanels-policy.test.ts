import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('a structural parent cannot move the list being used', () => {
  const css = readFileSync(
    new URL('../../../../src/renderer/src/ui/panels/structure-motion.css', import.meta.url),
    'utf8',
  );
  const stops = [...css.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}@]+)\{([^{}]*)\}/gu)]
    .filter((rule) => /animation:\s*none\s*!important/u.test(rule[2] ?? ''))
    .map((rule) => (rule[1] ?? '').replace(/\s+/gu, ' '));

  it('settles a hovered tab pane before a row can be clicked', () => {
    expect(stops.some((selector) => selector.includes("[role='tabpanel'][data-lively]:hover"))).toBe(true);
  });

  it('settles a tab pane as the keyboard enters it', () => {
    expect(stops.some((selector) => selector.includes("[role='tabpanel'][data-lively]:focus-within"))).toBe(
      true,
    );
  });

  it('also settles the Library sheet around an active pane or search hit', () => {
    expect(
      stops.some(
        (selector) =>
          selector.includes("[data-structure]:has([role='tabpanel']:hover") &&
          selector.includes("[data-testid='search-hit']:focus"),
      ),
    ).toBe(true);
  });
});

describe('the whole Library entrance settles before any hovered control can move', () => {
  const css = readFileSync(
    new URL('../../../../src/renderer/src/ui/panels/structure-motion.css', import.meta.url),
    'utf8',
  );
  const hook = readFileSync(
    new URL('../../../../src/renderer/src/ui/panels/structure-motion.ts', import.meta.url),
    'utf8',
  );

  it('covers the entire hovered sheet, including Close, tabs, search and tools at mount', () => {
    expect(css).toMatch(/\[data-structure\]:hover[^{]*\{\s*animation:\s*none\s*!important/u);
  });

  it('consumes the entrance when the pointer enters any part of the sheet', () => {
    expect(hook).toMatch(/addEventListener\('pointerenter', settle, true\)/u);
    expect(hook).toMatch(/removeEventListener\('pointerenter', settle, true\)/u);
  });
});

describe('structural integration readiness follows conditions', () => {
  const spec = readFileSync(
    new URL('../../../e2e/transitions/motionpanels.spec.ts', import.meta.url),
    'utf8',
  );

  it('has no fixed sleep standing in for opening, quiet-show or warm-up readiness', () => {
    expect(spec).not.toMatch(/letTimePass\(win, 900,/u);
  });

  it('never substitutes elapsed time for structural completion or native GPU paint in the new probes', () => {
    const probe = readFileSync(
      new URL('../../../e2e/transitions/motionpanels-warm-pipelines.spec.ts', import.meta.url),
      'utf8',
    );
    expect(probe).not.toMatch(/\b(?:letTimePass|waitForTimeout)\b/u);
  });

  // Review N4 of s60-motion: a fixed 500 ms before stopping the first-use trace stood in for the last transition's
  // paint. A slower runner could stop the trace before that paint, and a first-use pipeline made in it would be missed.
  it('ends every motionpanels trace on a condition, never on elapsed time', () => {
    const traced = spec
      .split('await startTrace(app);')
      .slice(1)
      .map((after) => after.split('stopTrace(app,')[0] ?? '');
    expect(traced).toHaveLength(2);
    for (const stretch of traced) expect(stretch).not.toMatch(/\b(?:letTimePass|waitForTimeout)\b/u);
  });

  // Review MUST-1 of settle (n-ui3-a27-settle): the warm trace never ran structuralPaint, so the first drawing of the
  // marker and the readback landed in the first-use trace as pipelines made there. Each trace paints the structure as
  // its last step, right before it stops, so what it draws is made in that trace.
  it('paints the structure right before every motionpanels trace stops', () => {
    const traced = spec
      .split('await startTrace(app);')
      .slice(1)
      .map((after) => after.split('stopTrace(app,')[0] ?? '');
    expect(traced).toHaveLength(2);
    for (const stretch of traced) expect(stretch).toMatch(/await structuralPaint\(app, win\);\s*await $/u);
  });
});
