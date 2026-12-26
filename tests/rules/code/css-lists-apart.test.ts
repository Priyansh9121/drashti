import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listsApart } from '../../../src/main/styles-build/css-lists-apart';

const apart = (selector: string) => listsApart(`${selector}{color:red}`).css.replace('{color:red}', '');

describe('a rule whose last part is a list, in the built stylesheets', () => {
  it('is one selector for each thing in it, as heavy as the list was', () => {
    // A tag is lighter than the attribute beside it: in the list it weighed as much.
    expect(apart('.panel :is(button,[data-key]):hover')).toBe(
      '.panel :where(button):not(._):hover,.panel :where([data-key]):not(._):hover',
    );
    expect(apart('.panel>:is(#one,.two.three)')).toBe(
      '.panel>:where(#one):not(#_),.panel>:where(.two.three):not(#_)',
    );
    expect(apart(':is(p,.a b)::before')).toBe(':where(p):not(_._):before,:where(.a b):not(_._):before');
  });

  it('weighs nothing where the list weighed nothing', () => {
    expect(apart('.panel :where(button,[data-key])')).toBe('.panel :where(button),.panel :where([data-key])');
  });

  it('takes a list at the end of what stands in it apart too', () => {
    expect(apart(':is(.a :is(.b,.c),.d)')).toBe(
      ':where(.a :where(.b):not(._)):not(._._),:where(.a :where(.c):not(._)):not(._._),:where(.d):not(._._)',
    );
  });

  it('leaves what already names something, or would name nothing still, and what it cannot weigh', () => {
    for (const as of [
      '.a:is(.b,.c)',
      '.panel :is(.b,:hover)',
      '.panel *',
      '.panel :not(.b,.c)',
      '.panel :is(.b,:nth-child(2 of .c))',
    ])
      expect(listsApart(`${as}{color:red}`)).toEqual({ css: `${as}{color:red}`, taken: 0 });
  });

  it('keeps every declaration, in its place and its layer', () => {
    const { css } = listsApart('@layer base{.p :is(.a,.b){top:0}.c{top:1px}}@media print{.d{top:2px}}');
    expect(css).toBe(
      '@layer base{.p :where(.a):not(._),.p :where(.b):not(._){top:0}.c{top:1px}}@media print{.d{top:2px}}',
    );
  });

  it('is the build’s last step for every stylesheet', () => {
    const config = readFileSync(join(__dirname, '..', '..', '..', 'electron.vite.config.ts'), 'utf8');
    expect(config).toContain('listsApart(busyAsDisabled(groupHasAsSubject(file.source).css)).css');
  });
});
