import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filedByName } from './css-filed';

const now = (selector: string): string =>
  filedByName(`${selector}{color:red}`).css.replace('{color:red}', '');

describe('a rule for any of several is filed under each of their names (old computers)', () => {
  it('says each by itself, with all that stands round it, in the rule’s own place', () => {
    expect(now('html[data-a] :is([data-variant=secondary],[data-variant=strong]):not(:disabled):hover')).toBe(
      'html[data-a] [data-variant=secondary]:not(:disabled):hover,html[data-a] [data-variant=strong]:not(:disabled):hover',
    );
    expect(now('.a>:not(.x):is(.b,.c)::before')).toBe('.a>.b:not(.x)::before,.a>.c:not(.x)::before');
    // A tag is always first in its part.
    expect(now('.a :not(.x):is(svg,kbd)')).toBe('.a svg:not(.x),.a kbd:not(.x)');
    expect(now('.d,.a :is(.b,.c)')).toBe('.d,.a .b,.a .c');
    expect(now(':is(:is(.a,.b),.c)')).toBe(':is(.a),:is(.b),.c');
    const css = '@layer x{.k{top:0}:is(.a,.b){top:1px}.l{top:2px}}';
    expect(filedByName(css)).toEqual({ css: '@layer x{.k{top:0}.a,.b{top:1px}.l{top:2px}}', rewritten: 1 });
  });

  it('keeps how strong it is: a :where() stays nothing, an unequal :is() as strong as its strongest', () => {
    expect(now(':where(.a,#b):hover')).toBe(':where(.a):hover,:where(#b):hover');
    expect(now(':is(.a,.b .c)')).toBe(':where(.a):is(*,.b .c),:is(.b .c)');
    expect(now(':is([a],[b]:not(.c))')).toBe(':where([a]):is(*,[b]:not(.c)),:is([b]:not(.c))');
    // One that a browser may not know would take the others with it, alone in the list.
    expect(now(':is(.a,:-moz-focusring)')).toBe('.a,:is(:-moz-focusring)');
  });

  it('leaves what has a name of its own, and what no name can be given', () => {
    for (const as of [
      '.a :is(.b,.c).d',
      'button:is(.b,.c)',
      '.a :is(.b,.c) .d',
      ':is(.a,.b):focus-visible',
      ':is(input,textarea)::placeholder',
      '.a :not(.b,.c)',
      '.a>*',
      ':where(.a>:not(:last-child))',
      String.raw`.has-\[\:is\(a\,b\)\]\:x`,
      '[title=":is(.a,.b)"]',
    ])
      expect(now(as)).toBe(as);
  });

  it('touches nothing but the selectors of rules', () => {
    for (const css of [
      '@keyframes a{0%,50%{top:0}to{top:1px}}',
      '@supports selector(:is(.a,.b)){.c{top:0}}',
      '@media (width>1px){.a{background:url("data:image/svg+xml,{:is(.a,.b){")}}',
      '.a{--x:1;--y:"}"}',
    ])
      expect(filedByName(css)).toEqual({ css, rewritten: 0 });
  });

  it('is done to the built stylesheets of every page', () => {
    const config = readFileSync(join(__dirname, '..', '..', 'electron.vite.config.ts'), 'utf8');
    expect(config).toMatch(/file\.source = filedByName\(groupHasAsSubject\(file\.source\)\.css\)\.css;/u);
  });
});
