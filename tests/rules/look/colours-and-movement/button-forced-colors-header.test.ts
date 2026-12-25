import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A source guard for the cascade a disabled Button meets in forced colours (alpha.27, splitter's L1 on
 * s60-a27-fcdisabled). Its GrayText words and edge (ui/buttons/Button.tsx's base, ui/buttons/button-forced-colors.test.ts) are
 * Tailwind utilities, and every utility is in a layer. An unlayered rule beats every layered one whatever its
 * specificity, so where an unlayered rule colours a Button's words or edge, the utility's GrayText loses, and in forced
 * colours that rule's own colour (not a system colour) goes back to the browser's: full-strength words on a button
 * that can't be pressed. The header's are such rules (styles/app.css), and its Audience and Stage are ghost Buttons
 * while on, disabled until the main process has said which are on (operator/top-bar/ScreenSwitches.test.ts). An important
 * declaration in a layer beats an unlayered one that isn't, so those utilities are important; still only for a
 * disabled Button in forced colours. Read here from the sources, as focus-ring.test.ts reads its kept ring;
 * tests/e2e/access-for-all/a11y-gaps.spec.ts reads what the window draws.
 */

const RENDERER = join(__dirname, '../../../../src/renderer/src');
const read = (path: string): string => readFileSync(join(RENDERER, path), 'utf8');

/** Every stylesheet of the renderer's, by its path there, with forward slashes on every system (Windows lists `\`). */
const SHEETS = (readdirSync(RENDERER, { recursive: true }) as string[])
  .filter((path) => path.endsWith('.css'))
  .map((path) => path.split(sep).join('/'))
  .sort();

interface Rule {
  sheet: string;
  selector: string;
  decls: [string, string][];
}

/** The style rules of a sheet that are in no layer, that apply in forced colours and that never move. */
function unlayeredRules(sheet: string): Rule[] {
  const css = read(sheet).replace(/\/\*[\s\S]*?\*\//gu, '');
  const rules: Rule[] = [];
  const heads: string[] = [];
  let text = '';
  for (const ch of css) {
    if (ch === '{') {
      heads.push(text.trim());
      text = '';
    } else if (ch === '}') {
      const head = heads.pop() ?? '';
      const kept = (h: string) =>
        !h.startsWith('@layer') &&
        !h.startsWith('@keyframes') &&
        !/not\s*\(\s*forced-colors:\s*active\s*\)|\(\s*forced-colors:\s*none\s*\)/u.test(h);
      if (!head.startsWith('@') && heads.every(kept))
        rules.push({
          sheet,
          selector: head.replace(/\s+/gu, ' '),
          decls: text
            .split(';')
            .map((d) => d.trim())
            .filter((d) => d.includes(':'))
            .map((d): [string, string] => [
              d.slice(0, d.indexOf(':')).trim(),
              d.slice(d.indexOf(':') + 1).trim(),
            ]),
        });
      text = '';
    } else if (ch === ';' && heads.length === 0) text = '';
    else text += ch;
  }
  return rules;
}

/** A selector list's selectors, split at its own commas (not those inside :is() or :not()). */
function selectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let one = '';
  for (const ch of list) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(one.trim());
      one = '';
    } else one += ch;
  }
  return [...out, one.trim()];
}

/** What a disabled Button's GrayText look would lose to: the property, each by the rules that set it unimportant. */
const WHAT = { words: /^color$/u, edge: /^border(-[a-z]+)*$/u, strength: /^opacity$/u };
function beatenBy(): Record<keyof typeof WHAT, string[]> {
  const found: Record<keyof typeof WHAT, string[]> = { words: [], edge: [], strength: [] };
  for (const sheet of SHEETS)
    for (const rule of unlayeredRules(sheet))
      for (const selector of selectors(rule.selector)) {
        // A Button or an IconButton says its variant (data-variant); none of these rules reaches one by anything else.
        if (!selector.includes('[data-variant') || selector.includes(':not(:disabled)')) continue;
        for (const [property, value] of rule.decls)
          for (const [what, pattern] of Object.entries(WHAT) as [keyof typeof WHAT, RegExp][])
            if (pattern.test(property) && !value.endsWith('!important'))
              found[what].push(`${sheet}: ${selector} { ${property}: ${value} }`);
      }
  return found;
}

const BASE = /const base =\s*'([^']*)'/u.exec(read('ui/buttons/Button.tsx'))?.[1]?.split(/\s+/u) ?? [];

describe('a disabled Button’s GrayText in forced colours holds over the unlayered rules', () => {
  it('meets the header’s: its ghost words and its secondary edge, unlayered', () => {
    const beaten = beatenBy();
    expect(beaten.words).toContain(
      "styles/app.css: [data-header] [data-variant='ghost']:not(:hover) { color: var(--color-on-header-muted) }",
    );
    expect(beaten.edge).toContain(
      "styles/app.css: [data-header] [data-variant='secondary']:not(:hover) { border-color: var(--color-header-field) }",
    );
  });

  it('so its words and edge are important, and only for a disabled Button in forced colours', () => {
    const beaten = beatenBy();
    if (beaten.words.length > 0)
      expect(BASE, beaten.words.join('\n')).toContain('forced-colors:disabled:text-[GrayText]!');
    if (beaten.edge.length > 0)
      expect(BASE, beaten.edge.join('\n')).toContain('forced-colors:disabled:border-[GrayText]!');
    expect(BASE.filter((c) => c.endsWith('!'))).toEqual([
      'forced-colors:disabled:text-[GrayText]!',
      'forced-colors:disabled:border-[GrayText]!',
    ]);
  });

  it('and no unlayered rule sets a disabled Button’s strength, so its full strength needs no important', () => {
    expect(beatenBy().strength).toEqual([]);
    expect(BASE).toContain('forced-colors:disabled:opacity-100');
  });
});
