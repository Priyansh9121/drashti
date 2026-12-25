import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A slide's group chip in the middle. Its ground stays a resting row's --d-rest (middle-look.test.ts; styles/layouts.css):
 * the middle's surface with the middle's own words mixed in (styles/app.css). Its words are the middle's own text there
 * (playlists/panel/layout-middle.css), as the secondary words fell short on it (layout-contrast.test.ts).
 */

const css = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) => text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');

describe('a slide’s group chip', () => {
  it('takes the middle’s own text in the middle zone, on a resting row’s ground', () => {
    const middle = flat(css('playlists/panel/layout-middle.css'));
    expect(middle).toContain(
      "[data-zone='middle'] [data-testid='slide-group'] { color: var(--zone-middle-text, var(--color-muted)); }",
    );
    // The ground this measures: a resting row's, said for a dark base and a light one.
    const layouts = flat(css('styles/layouts.css'));
    expect(layouts).toContain(
      '--d-rest: var(--state-row, color-mix(in srgb, var(--color-fg) 3%, var(--color-panel)));',
    );
    expect(layouts).toContain('--d-rest: color-mix(in oklab, var(--color-panel) 94%, var(--color-fg) 6%);');
    expect(flat(css('styles/look-depth.css'))).toContain(
      '--state-row: color-mix(in srgb, var(--color-fg) 3%, var(--color-panel));',
    );
    // The words mixed into that ground in the middle: its own (batch 2).
    expect(flat(css('styles/app.css'))).toContain('--color-fg: var(--middle-words);');
    expect(flat(css('styles/app.css'))).toContain(
      '--middle-words: var(--zone-middle-text, var(--color-fg));',
    );
  });
});
