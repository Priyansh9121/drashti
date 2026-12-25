import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * The Library sheet's exit, as the operator page declares it (tests/e2e/buttons-and-movement/transient-motion.spec.ts, safeExit: every
 * exit copy within 120 ms). In Calm it leaves as a fold's fade (ui/panels/structure-motion.ts; motionpanels.spec.ts pins the
 * kind), but it is still a sheet: its copy takes the operator's sheet exit, never a section's longer fold exit. Only
 * where Chromium draws with a graphics chip does it move at all (fold.ts, foldMove), so a chipless runner never sees it.
 * The hook says so as it leaves (its place's pace, which motion.ts marks the copy with, data-leaving-pace), so any
 * sheet that leaves through it keeps a sheet's pace, with no rule naming it.
 *
 * Read from the source as the page applies it: the rules whose selector is only attributes, that match the copy
 * motion.ts makes (data-leaving, its pace as data-leaving-pace, and its test id as data-copy-testid), by specificity and
 * then order, with app.css's tokens under the operator page's own (transient-motion.css).
 */

const read = (path: string) =>
  readFileSync(new URL(`../../../../src/renderer/src/${path}`, import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\//gu,
    '',
  );

// The order the page has them: app.css, then motion.ts's imports (structure-motion.css first), then the operator's.
const SHEETS = [
  'styles/app.css',
  'ui/panels/structure-motion.css',
  'ui/movement/motion.css',
  'ui/movement/transient-motion.css',
].map(read);

/** Each innermost rule: its selectors (split at the top level only) and its declarations. */
function rules(css: string): { selectors: string[]; body: string }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((rule) => {
    const selectors: string[] = [];
    let depth = 0;
    let part = '';
    for (const ch of rule[1] ?? '') {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (ch === ',' && depth === 0) {
        selectors.push(part.trim());
        part = '';
      } else part += ch;
    }
    selectors.push(part.trim());
    return { selectors, body: rule[2] ?? '' };
  });
}

function tokens(selector: string, css: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const rule of rules(css))
    if (rule.selectors.includes(selector))
      for (const [, name, value] of rule.body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/gu))
        found.set(name ?? '', (value ?? '').trim());
  return found;
}

// The operator page: app.css's :root, then the operator's own exits over them.
const OPERATOR = new Map([
  ...tokens(':root', SHEETS[0] ?? ''),
  ...tokens(':root:has(> body.operator)', SHEETS[3] ?? ''),
]);

function ms(value: string): number {
  const v = value.trim();
  const variable = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/u.exec(v);
  if (variable) {
    const known = OPERATOR.get(variable[1] ?? '');
    if (known !== undefined) return ms(known);
    if (variable[2] === undefined) throw new Error(`${variable[1] ?? ''} is not declared`);
    return ms(variable[2]);
  }
  const time = /^([\d.]+)(ms|s)$/u.exec(v);
  if (!time) throw new Error(`Not a duration this check reads: ${v}`);
  return Number(time[1]) * (time[2] === 's' ? 1000 : 1);
}

/** The first top-level token of an animation shorthand that is a duration (a time, or a var() standing for one). */
function shorthandDuration(value: string): string {
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of value.trim()) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (/\s/u.test(ch) && depth === 0) {
      if (part) parts.push(part);
      part = '';
    } else part += ch;
  }
  if (part) parts.push(part);
  const found = parts.find((p) => /^[\d.]+m?s$/u.test(p) || p.startsWith('var(--dur'));
  if (!found) throw new Error(`No duration in: ${value}`);
  return found;
}

/** The duration the copy's own animation declares on the operator page. */
function exitMs(copy: Record<string, string>): number {
  let best: { specificity: number; order: number; value: string } | null = null;
  let order = 0;
  for (const css of SHEETS)
    for (const rule of rules(css))
      for (const selector of rule.selectors) {
        order += 1;
        if (!/^(\[[^\]]+\])+$/u.test(selector)) continue;
        const parts = [...selector.matchAll(/\[([\w-]+)(?:=['"]?([^'"\]]*)['"]?)?\]/gu)];
        const matches = parts.every(
          ([, name = '', value]) => name in copy && (value === undefined || copy[name] === value),
        );
        if (!matches) continue;
        const declared = [
          ...rule.body.matchAll(/(?:^|;)\s*(animation-duration|animation)\s*:\s*([^;]+)/gu),
        ].at(-1);
        if (!declared) continue;
        const value =
          declared[1] === 'animation' ? shorthandDuration(declared[2] ?? '') : (declared[2] ?? '');
        if (
          !best ||
          parts.length > best.specificity ||
          (parts.length === best.specificity && order > best.order)
        )
          best = { specificity: parts.length, order, value };
      }
  if (!best) throw new Error(`No exit animation for ${JSON.stringify(copy)}`);
  return ms(best.value);
}

const hook = readFileSync(
  new URL('../../../../src/renderer/src/ui/panels/structure-motion.ts', import.meta.url),
  'utf8',
);
const kinds = /leave\(node, move === 'calm' \? '([\w-]+)' : '([\w-]+)'/u.exec(hook);
// The pace its leave call's place names (that call alone, up to its close).
const call = /leave\(node, move === 'calm' \?[\s\S]*?\n\s*\}\);/u.exec(hook)?.[0] ?? '';
const pace = /\bpace: '([\w-]+)'/u.exec(call)?.[1] ?? '';
const SHEET_EXIT = ms('var(--dur-surface-sheet-exit)');

describe('the Library sheet leaves within the operator sheet exit (alpha.24 motionui budget)', () => {
  it('reads the kinds the hook leaves with, the pace it names, and the sheet exit the operator declares', () => {
    expect(kinds?.slice(1)).toEqual(['fold', 'sheet']);
    expect(pace).toBe('sheet');
    expect(SHEET_EXIT).toBe(120);
  });

  it('in Calm, its fold-kind copy takes the sheet exit, not a section fold exit', () => {
    expect(
      exitMs({
        'data-leaving': kinds?.[1] ?? '',
        'data-leaving-pace': pace,
        'data-copy-testid': 'library-sheet',
      }),
    ).toBe(SHEET_EXIT);
  });

  it('in Lively, its sheet-kind copy takes the same sheet exit', () => {
    expect(
      exitMs({
        'data-leaving': kinds?.[2] ?? '',
        'data-leaving-pace': pace,
        'data-copy-testid': 'library-sheet',
      }),
    ).toBe(SHEET_EXIT);
  });

  it("any sheet leaving as a fold at a sheet's pace takes the sheet exit, by its pace and never its test id", () => {
    expect(
      exitMs({ 'data-leaving': 'fold', 'data-leaving-pace': 'sheet', 'data-copy-testid': 'another-sheet' }),
    ).toBe(SHEET_EXIT);
    expect(exitMs({ 'data-leaving': 'fold', 'data-copy-testid': 'library-sheet' })).toBe(
      ms('var(--dur-exit)'),
    );
  });

  it("a section's folded insides still leave over the fold exit (--dur-exit), unchanged", () => {
    expect(exitMs({ 'data-leaving': 'fold', 'data-copy-testid': 'live-section' })).toBe(
      ms('var(--dur-exit)'),
    );
    expect(ms('var(--dur-exit)')).toBe(150);
  });
});
