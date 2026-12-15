import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * sc-panim (alpha.29): Chromium keeps one :has() invalidation for the whole page. A selector with a `*` after a
 * :has() (`.a:has(.b) *`) makes it "every element under the :has() element", for every :has() on the page: each
 * element added inside an open sheet restyled the whole sheet (about 330 elements, two or three times as it opened),
 * and pointing in or out of a playlist item restyled the whole item (about 180). Measured in the built app with
 * Chromium's invalidation tracking (N/reports/ui29/build/SC-PANIM-REPORT.md, round 2).
 */

const renderer = join(__dirname, '..', 'renderer', 'src');

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

/** Each selector of each style rule (split at its own commas, never at those inside brackets). */
function selectors(css: string): string[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  return [...text.matchAll(/([^{};]+)\{[^{}]*\}/gu)].flatMap((rule) => {
    const list = (rule[1] ?? '').trim();
    if (list.startsWith('@')) return [];
    const out: string[] = [];
    let depth = 0;
    let part = '';
    for (const ch of list) {
      if (ch === '(' || ch === '[') depth += 1;
      else if (ch === ')' || ch === ']') depth -= 1;
      if (ch === ',' && depth === 0) {
        out.push(part.trim());
        part = '';
      } else part += ch;
    }
    out.push(part.trim());
    return out;
  });
}

/** Whether, after any :has(…) in it, the selector ends in a universal (`*`, `> *`, `) *`): the whole subtree. */
function universalAfterHas(selector: string): boolean {
  for (let at = selector.indexOf(':has('); at !== -1; at = selector.indexOf(':has(', at + 1)) {
    let depth = 0;
    let end = at + ':has'.length;
    for (; end < selector.length; end++) {
      if (selector[end] === '(') depth += 1;
      else if (selector[end] === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (/(?:^|[\s>+~)])\*(?:::?[\w-]+)*\s*$/u.test(selector.slice(end + 1))) return true;
  }
  return false;
}

describe('no :has() turns every change under it into a restyle of the whole subtree', () => {
  it('reads the selectors this guard is about', () => {
    expect(universalAfterHas('body.operator [data-motion]:has([data-show-control]) *')).toBe(true);
    expect(
      universalAfterHas(
        '[data-leaving]:is([data-show-control], [data-show-control] *, :has([data-show-control])) *',
      ),
    ).toBe(true);
    expect(universalAfterHas('.a:has(.b) > *::before')).toBe(true);
    expect(universalAfterHas('.a:has(> * > .b)')).toBe(false);
    expect(universalAfterHas('[data-motion]:has([data-show-control]) > div > header::after')).toBe(false);
    expect(universalAfterHas('.desk [data-level]:has([data-muted]) .live-level')).toBe(false);
    expect(universalAfterHas('body.operator [data-motion][data-motion] *')).toBe(false);
  });

  it('in every stylesheet of the renderer', () => {
    const found = cssFiles(renderer).flatMap((file) =>
      selectors(readFileSync(file, 'utf8'))
        .filter(universalAfterHas)
        .map((selector) => `${file.slice(renderer.length + 1)}: ${selector}`),
    );
    expect(found).toEqual([]);
  });
});

describe('a surface holding a show control still keeps all of its children still (transient-motion.css)', () => {
  const css = readFileSync(join(renderer, 'ui', 'transient-motion.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//gu,
    '',
  );
  const flat = css.replace(/\s+/gu, ' ');

  it('an open surface: it marks itself, and every element under it reads the mark, as `:has() *` matched', () => {
    expect(flat).toContain(
      'body.operator [data-motion]:has([data-show-control]) { --show-control-surface: held; }',
    );
    expect(flat).toContain(
      '@container style(--show-control-surface: held) { body.operator [data-motion][data-motion] * { animation: none !important; transition: none !important; } }',
    );
  });

  it('a leaving copy: the same, with the copy itself still kept still', () => {
    expect(flat).toContain(
      '[data-leaving]:is([data-show-control], [data-show-control] *, :has([data-show-control])) { animation: none !important; transition: none !important; --show-control-leaving: held; }',
    );
    expect(flat).toContain(
      '@container style(--show-control-leaving: held) { [data-leaving][data-leaving] * { animation: none !important; transition: none !important; } }',
    );
  });
});
