import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { selectorsOf, windowStyleRules } from './testing/window-style-rules';

/*
 * sc-panim (alpha.29): Chromium keeps one :has() invalidation for the whole page. A selector with a `*` after a
 * :has() (`.a:has(.b) *`) makes it "every element under the :has() element", for every :has() on the page: each
 * element added inside an open sheet restyled the whole sheet (about 330 elements, two or three times as it opened),
 * and pointing in or out of a playlist item restyled the whole item (about 180). Measured in the built app with
 * Chromium's invalidation tracking (N/reports/ui29/build/SC-PANIM-REPORT.md, round 2).
 */

const renderer = join(__dirname, '..', 'renderer', 'src');

function files(dir: string, kind: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, kind);
    return kind.test(name) ? [path] : [];
  });
}
const cssFiles = (dir: string): string[] => files(dir, /\.css$/u);
const sources = (dir: string): string[] => files(dir, /(?<!\.test)\.tsx?$/u);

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

/**
 * What a selector styles, where a :has() stands before it on another element: the bare tag (or `*`) of its last part,
 * or null where that names a class, an id or an attribute, or is the :has() element itself.
 */
function bareAfterHas(selector: string): string | null {
  const last = afterHas(selector);
  return last === null ? null : bare(last);
}
/** The last part of a selector where a :has() stands before it on another element, or null. */
function afterHas(selector: string): string | null {
  const own: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of `${selector} `) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    if (depth > 0 || !/[\s>+~]/u.test(ch)) part += ch;
    else if (part !== '') {
      own.push(part);
      part = '';
    }
  }
  const last = own.pop() ?? '';
  return own.some((one) => one.includes(':has(')) ? last : null;
}
function bare(part: string): string | null {
  // Any one of an :is() list is enough: Chromium keeps each of them.
  const list = /^:(?:is|where)\((.*)\)$/su.exec(part)?.[1];
  if (list !== undefined)
    return (
      selectorsOf(list)
        .map((one) => bare(one.split(/[\s>+~]+/u).at(-1) ?? ''))
        .find((tag) => tag !== null) ?? null
    );
  const tag = /^(?:[a-z][\w-]*|\*)?/iu.exec(part)?.[0] ?? '';
  const named = /[.#[]/u.test(part.slice(tag.length).replace(/:(?:not|has)\(.*\)/su, ''));
  return named ? null : tag === '' ? '*' : tag.toLowerCase();
}
/** Tags so few in a window that restyling each costs nothing: a dialog's one header. */
const FEW = ['header'];

/*
 * The same fault by a tag (alpha.31): `.today-card:has(…) p`, `.today-tile:has(…) > .today-thumb + span` and
 * `[data-strip]:has(…) > svg:first-child` put every p, span and svg into the page's one :has() list, so pointing in or
 * out of a playlist item restyled each of those in all its open slides, live too. The mark goes on the element that is
 * asked for (a data attribute, or :has() on the styled element itself).
 */
describe('no :has() turns every p, span or svg under it into a restyle', () => {
  it('reads the selectors this guard is about', () => {
    expect(bareAfterHas('.today-card:has(> .card-fan31[data-beside31]) p')).toBe('p');
    expect(bareAfterHas(".today-tile:has(> .card-fan31[data-card-fan31='open']) > .today-thumb + span")).toBe(
      'span',
    );
    expect(bareAfterHas("[data-strip]:has(> [data-testid='playlist-title']) > svg:first-child")).toBe('svg');
    expect(bareAfterHas('.a:has(.b) > :is(.c, .d span)')).toBe('span');
    expect(bareAfterHas('.a:has(.b) p:not(.c)::before')).toBe('p');
    expect(bareAfterHas('.a:has(.b) > *')).toBe('*');
    expect(bareAfterHas('.a:has(.b) > :first-child')).toBe('*');
    expect(bareAfterHas(".a > svg:first-child:has(~ [data-testid='playlist-title'])")).toBeNull();
    expect(bareAfterHas('.a:has(.b) p.c')).toBeNull();
    expect(bareAfterHas('.a:has(.b) span[data-c]')).toBeNull();
    expect(bareAfterHas('.a[data-b] p')).toBeNull();
  });

  it('in every stylesheet of the renderer, through its nesting', () => {
    const rules = windowStyleRules();
    expect(rules.length).toBeGreaterThan(1000);
    const found = rules.flatMap(({ file, selectors }) =>
      selectors.flatMap((selector) => {
        const tag = bareAfterHas(selector);
        return tag === null || FEW.includes(tag) ? [] : [`${file}: ${selector}`];
      }),
    );
    expect([...new Set(found)]).toEqual([]);
  });

  it('nor by a class of the kind `has-[…]:[&_svg]:…`, which Tailwind writes as such a rule', () => {
    const variant =
      /(?:has-\[|:has\()[^\s'"`]*\]:(?:\*{1,2}:|(?:[^\s'"`]*:)?\[&[^\]]*[_>+~](?:[a-z]\w*|\*)\]:)/u;
    expect(variant.test('group-has-[:focus-visible]:[&_svg]:size-4')).toBe(true);
    expect(variant.test('has-[:checked]:*:opacity-100')).toBe(true);
    expect(variant.test('group-has-[>span:hover]:visible')).toBe(false);
    const found = sources(renderer).filter((file) => variant.test(readFileSync(file, 'utf8')));
    expect(found.map((file) => file.slice(renderer.length + 1))).toEqual([]);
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

/** Whether what a selector styles under a :has() is found by its test's name alone. */
function testNameAfterHas(selector: string): boolean {
  const last = afterHas(selector)?.replace(/:(?:not|has)\([^)]*\)/gu, '') ?? '';
  return last.includes('[data-testid') && !/[.#]/u.test(last.replace(/\[[^\]]*\]/gu, ''));
}

/*
 * The same fault by a test's name (alpha.31): of `[data-testid='presentation-row']` Chromium keeps for its :has() list
 * that the element has a data-testid, not which, and nearly every part of the window has one. As a tool opened, all of
 * them round it were restyled at each thing put in it.
 */
describe('no :has() turns everything with a test’s name into a restyle', () => {
  it('reads the selectors this guard is about', () => {
    expect(testNameAfterHas(".row:has(> [data-testid='a']) > [data-testid='a']:not(:active)")).toBe(true);
    expect(testNameAfterHas(".row:has(.b) [data-testid^='a']")).toBe(true);
    expect(testNameAfterHas(".row > [data-testid='a']:not(:active)")).toBe(false);
    expect(testNameAfterHas(".row:has(.b) .c[data-testid='a']")).toBe(false);
    expect(testNameAfterHas(".row:has(> [data-testid='a'])::before")).toBe(false);
  });

  it('in every stylesheet of the window', () => {
    const found = windowStyleRules().flatMap(({ file, selectors }) =>
      selectors.filter(testNameAfterHas).map((selector) => `${file}: ${selector}`),
    );
    expect(found).toEqual([]);
  });
});

/** Whether a selector styles any element at all that comes after another (`.a > * + *`, `.a ~ *`). */
function anyoneAfter(selector: string): boolean {
  let depth = 0;
  let part = '';
  let sibling = false;
  let found = false;
  for (const ch of `${selector.trim()} `) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    if (depth > 0 || !/[\s>+~]/u.test(ch)) part += ch;
    else {
      if (part !== '') {
        found = sibling && bare(part) === '*';
        sibling = false;
        part = '';
      }
      if (ch === '+' || ch === '~') sibling = true;
    }
  }
  return found;
}

/*
 * alpha.31's `[data-testid='sound-levels'] > * + *`, for 4 px between two rows: an element put in anywhere in the window
 * may then be the second of two, whatever they are, so Chromium restyled all of what it was put into. A long playlist
 * draws its rows a few at a time (ui/rows-drawn.ts): each few restyled every row there was, 440 to 880 ms eleven times
 * over on an old computer, Next waiting behind them.
 */
describe('no rule is for any element at all that follows another', () => {
  it('reads the selectors this guard is about', () => {
    expect(anyoneAfter(".a [data-testid='sound-levels'] > * + *")).toBe(true);
    expect(anyoneAfter('.a ~ *')).toBe(true);
    expect(anyoneAfter('.a + :not(.b)')).toBe(true);
    expect(anyoneAfter('.a > * + .b')).toBe(false);
    expect(anyoneAfter('.a + .b *')).toBe(false);
    expect(anyoneAfter('.a > p + p')).toBe(false);
    expect(anyoneAfter('.a:not(* + .b) > *')).toBe(false);
  });

  it('in every stylesheet of the window', () => {
    const found = windowStyleRules().flatMap(({ file, selectors }) =>
      selectors.filter(anyoneAfter).map((selector) => `${file}: ${selector}`),
    );
    expect(found).toEqual([]);
  });
});

/** Whether a part of a selector is a :has() that hangs on nothing (`.a :has(> .b)`, `.a :is(.c, :has(> .b))`). */
function hangsOnNothing(selector: string): boolean {
  let depth = 0;
  let part = '';
  for (const ch of `${selector} `) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    if (depth > 0 || !/[\s>+~]/u.test(ch)) part += ch;
    else {
      if (/^\*?(?::(?!is|where|has|root)[\w-]+(?:\([^)]*\))?)*:has\(/u.test(part)) return true;
      // One such list and nothing else: brackets in it, two deep.
      const list = /^:(?:is|where)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)$/u.exec(part)?.[1];
      if (list !== undefined && selectorsOf(list).some(hangsOnNothing)) return true;
      part = '';
    }
  }
  return false;
}

/*
 * alpha.31's `:root[data-window-look='depth'] :has(> [data-header])` and five like it: Chromium asked every element of
 * the window whether it has one, and kept of each that its look hangs on what is in it, so at each thing put in
 * anywhere all that it stood in was restyled up to the page itself: a third of what opening a tool cost on an old
 * computer.
 */
describe('no :has() is asked of every element there is', () => {
  it('reads the selectors this guard is about', () => {
    expect(hangsOnNothing('.a :has(> .b)')).toBe(true);
    expect(hangsOnNothing('.a > *:has(> .b) .c')).toBe(true);
    expect(hangsOnNothing('.a :not(.d):has(> .b)')).toBe(true);
    expect(hangsOnNothing('.a > :is(.c, :has(> .b))')).toBe(true);
    expect(hangsOnNothing('.a > :is(.c, .d:has(> .b))')).toBe(false);
    expect(hangsOnNothing('.a:has(> .b)')).toBe(false);
    expect(hangsOnNothing(':where(.a *):has(> .b)')).toBe(false);
    expect(hangsOnNothing('div:has(> .b)')).toBe(false);
    expect(hangsOnNothing(':root:has(> .b)')).toBe(false);
    expect(hangsOnNothing('.a :is(.b, .c):is(.d, :has(.e))')).toBe(false);
  });

  it('in every stylesheet of the window', () => {
    const found = windowStyleRules().flatMap(({ file, selectors }) =>
      selectors.filter(hangsOnNothing).map((selector) => `${file}: ${selector}`),
    );
    expect(found).toEqual([]);
  });
});
