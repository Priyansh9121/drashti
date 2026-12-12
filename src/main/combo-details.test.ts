import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMBO_DETAILS } from '../renderer/src/appearance/combo-details';
import { COMBOS } from '../shared/appearance/combos';

/*
 * The colour combos' small pictures draw each combo's one detail (alpha.28 UI pass, P6; reports/ui29/audit/tools.md
 * AP1). The window draws it with styles/looks-combos.css; the picture (appearance/AppearancePreview.tsx) draws it from
 * appearance/combo-details.ts. Here the two are held equal, read from the sheet itself, so neither can change alone.
 */

const sheet = readFileSync(
  join(__dirname, '..', 'renderer', 'src', 'styles', 'looks-combos.css'),
  'utf8',
).replace(/\/\*[\s\S]*?\*\//gu, '');

/** A combo's own block in the sheet (`:root[data-window-look='depth'][data-appearance='<id>'] { … }`), nested rules too. */
function blockOf(id: string): string {
  const head = `:root[data-window-look='depth'][data-appearance='${id}'] {`;
  const at = sheet.indexOf(head);
  if (at < 0) return '';
  let depth = 0;
  for (let i = at + head.length - 1; i < sheet.length; i += 1) {
    if (sheet[i] === '{') depth += 1;
    if (sheet[i] === '}') depth -= 1;
    if (depth === 0) return sheet.slice(at, i + 1);
  }
  return '';
}

/** The detail the sheet draws for a combo, in combo-details.ts's words. */
function touchIn(block: string): string[] {
  const touches: string[] = [];
  const rule = /--k-rule:\s*\d+px (double|dotted) /u.exec(block)?.[1];
  if (rule) touches.push(`${rule}-rule`);
  if (/\[data-testid='show-next'\]\s*\{\s*border-radius:\s*9999px;/u.test(block)) touches.push('pill-next');
  const row = /--radius-row:\s*(\d+)px;/u.exec(block)?.[1];
  if (row !== undefined) touches.push(Number(row) === 0 ? 'square-corners' : 'round-corners');
  if (/box-shadow:\s*inset 0 0 0 2px var\(--color-second\)/u.test(block)) touches.push('chosen-frame');
  if (/box-shadow:\s*inset 0 -3px 0 var\(--color-second\)/u.test(block)) touches.push('chosen-underline');
  if (/svg\.lucide\s*\{\s*stroke-width:\s*2\.5;/u.test(block)) touches.push('bold-icons');
  return touches;
}

describe('the colour combos’ small pictures draw what the window draws (AP1)', () => {
  it('every combo has one detail, and nothing else has one', () => {
    expect(Object.keys(COMBO_DETAILS).sort()).toEqual(COMBOS.map((a) => a.id).sort());
  });

  for (const combo of COMBOS)
    it(`${combo.name}: its line under the top bar and its one detail`, () => {
      const block = blockOf(combo.id);
      expect(block, 'its block in looks-combos.css').not.toBe('');
      const detail = COMBO_DETAILS[combo.id];
      expect(/--k-line:\s*(#[0-9a-f]{6});/u.exec(block)?.[1]).toBe(detail?.line);
      expect(touchIn(block)).toEqual([detail?.touch]);
    });
});
