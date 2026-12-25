import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The marks drawn in every zone (styles/app.css, operator/layout/arrangement-bottom.css): LIVE's edge and its ring, a press,
 * the accent's and a warning's words, ON AIR's and LIVE's words on their fills, and the lit Black-out's edge.
 */

const source = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) => text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');

describe('every zone’s marks', () => {
  it('are the window’s own in each zone and outside the columns, and a press is mixed where it is drawn', () => {
    const css = flat(source('styles/app.css'));
    for (const zone of ['left', 'middle', 'right', 'bar', 'top', 'desk', 'side']) {
      const words = zone === 'desk' ? '--window-words' : `--zone-${zone}-text`;
      const at = css.indexOf(`[data-zone='${zone}'] { --zone-words-now: var(${words});`);
      expect(at, zone).toBeGreaterThanOrEqual(0);
      const block = css.slice(at, css.indexOf('}', at));
      for (const line of [
        '--color-live-edge: var(--window-live-edge);',
        '--state-live-ring: var(--window-live-ring);',
      ])
        expect(block, zone).toContain(line);
    }
    expect(css).toContain(
      '--window-live-edge: var(--color-live-edge); --window-live-ring: var(--state-live-ring); }',
    );
    expect(css).toContain(
      'body { --color-heading: var(--window-heading); --color-live-edge: var(--window-live-edge); }',
    );
    expect(css).toContain('body [data-strip] { --color-heading: var(--window-heading); }');
    expect(css).toContain(
      ':not([data-zone] *) { --color-muted: var(--window-words-muted); --color-faint: var(--window-words-faint); }',
    );
    // The press is Depth's own, word for word.
    const depthPress = 'color-mix(in srgb, var(--color-fg) 14%, var(--color-panel-2))';
    expect(flat(source('styles/look-depth.css'))).toContain(`--state-press: ${depthPress};`);
    expect(css).toContain(
      `:root[data-window-look='depth'][data-base='light'] :is(body, [data-zone]):is(body, [data-zone]) { --state-press: ${depthPress}; }`,
    );
    expect(css).toContain(
      '@layer utilities { .text-accent { color: var(--color-accent); } .text-warning { color: var(--color-warning); } }',
    );
    expect(css).toContain('.bg-onair.text-white { color: var(--console-onair-words, #fff); }');
    // Approved Console state words meet 4.5:1 on the unchanged fill; custom/legacy appearances keep white.
    expect(css).toContain('.bg-live.text-white { color: var(--console-live-words, #fff); }');
    expect(flat(source('operator/layout/arrangement-bottom.css'))).toContain(
      "[data-arrangement-bottom='true'] [data-testid='blackout-button'][data-lit] { border-color: var(--color-live-edge);",
    );
  });
});
