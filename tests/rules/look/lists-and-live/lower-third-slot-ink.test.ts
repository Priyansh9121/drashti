import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * sc-ltv2, sweep B107: an incoming item's native accent and flare can stand for the outgoing band's in its colour. The
 * stylesheet is read as a file here (a renderer test's raw import of a .css gives vitest no text).
 */
describe('a native face standing for the outgoing band is drawn in the outgoing look (B107)', () => {
  it('the CSS draws every native accent and flare in its slot ink, else the accent', () => {
    const css = readFileSync(
      join(
        __dirname,
        '..',
        '..',
        '..',
        '..',
        'src',
        'renderer',
        'src',
        'render',
        'lower-third',
        'lower-third.css',
      ),
      'utf8',
    );
    expect(css).not.toMatch(/:\s*var\(--lt29-accent\)/u);
    expect(css.match(/var\(--lt29-slot-ink, var\(--lt29-accent\)\)/gu)).toHaveLength(5);
  });
});
