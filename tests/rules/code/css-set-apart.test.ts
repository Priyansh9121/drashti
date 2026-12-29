import { describe, expect, it } from 'vitest';
import { linkSetApart, setApart } from '../../../src/main/styles-build/css-group-has';

const FONT = '@font-face{font-family:Placeholder;src:url(./placeholder.woff2)}';
const TURN = '@property --turn{syntax:"<angle>";inherits:false;initial-value:0deg}';
const RULES = '.a{color:red}@media (width<1440px){.a{color:blue}}';
const head = (sheet: string) =>
  `<head><title>P</title><link rel="stylesheet" crossorigin href="./assets/${sheet}"></head>`;

// alpha.33: a window made larger had every element of the page styled and laid out anew, for the fonts' sake.
describe('what a stylesheet says once for the whole page', () => {
  it('is taken out of it, and nothing else', () => {
    expect(setApart(`${FONT}.a{color:red}${TURN}@media (width<1440px){.a{color:blue}}`)).toEqual({
      css: RULES,
      once: FONT + TURN,
    });
  });

  it('is linked first by each page that has the sheet, or may load it later; no other page is touched', () => {
    const chunk = (page: string | null, css: string[], dynamicImports: string[] = []) => ({
      type: 'chunk' as const,
      isEntry: page !== null,
      facadeModuleId: page && `C:\\app\\src\\renderer\\${page}`,
      imports: [],
      dynamicImports,
      viteMetadata: { importedCss: new Set(css) },
    });
    const asset = (source: string) => ({ type: 'asset' as const, source });
    const bundle = {
      'assets/a.css': asset(FONT + RULES),
      'assets/b.css': asset(RULES),
      'one.html': asset(head('a.css')),
      'later.html': asset(head('b.css')),
      'other.html': asset(head('b.css')),
      'one.js': chunk('one.html', ['assets/a.css']),
      'later.js': chunk('later.html', ['assets/b.css'], ['piece.js']),
      'piece.js': chunk(null, ['assets/a.css']),
      'other.js': chunk('other.html', ['assets/b.css']),
    };
    const made: [string, string][] = [];
    linkSetApart(bundle, (name, source) => made.push([name, source]));
    const name = made[0]?.[0] ?? '';
    expect(name).toMatch(/^assets\/once-[0-9a-f]{10}\.css$/u);
    expect(new Set(made.map(([, source]) => source))).toEqual(new Set([FONT]));
    expect(bundle['assets/a.css'].source).toBe(RULES);
    for (const page of ['one.html', 'later.html'] as const) {
      const links = [...bundle[page].source.matchAll(/href="\.\/([^"]+)"/gu)].map((link) => link[1]);
      expect(links).toEqual([name, page === 'one.html' ? 'assets/a.css' : 'assets/b.css']);
    }
    expect(bundle['other.html'].source).toBe(head('b.css'));
  });
});
