import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { selectorsOf, windowStyleRules } from '../../../src/main/testing/style-rules/window-style-rules';

/*
 * sc-panim (alpha.29): Chromium keeps one :has() invalidation for the whole page. A selector with a `*` after a
 * :has() (`.a:has(.b) *`) makes it "every element under the :has() element", for every :has() on the page: each
 * element added inside an open sheet restyled the whole sheet (about 330 elements, two or three times as it opened),
 * and pointing in or out of a playlist item restyled the whole item (about 180). Measured in the built app with
 * Chromium's invalidation tracking (N/reports/ui29/build/SC-PANIM-REPORT.md, round 2).
 */

const renderer = join(__dirname, '..', '..', '..', 'src', 'renderer', 'src');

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
    expect(bareAfterHas('.today-card:has(> .card-fan[data-beside]) p')).toBe('p');
    expect(bareAfterHas(".today-tile:has(> .card-fan[data-card-fan='open']) > .today-thumb + span")).toBe(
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
  const css = readFileSync(join(renderer, 'ui', 'movement', 'transient-motion.css'), 'utf8').replace(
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

/** What stands in the brackets of a selector's own :is(), :where() and :not(): selectors too. :has() has a list of its own. */
function insides(selector: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = -1;
  for (let at = 0; at < selector.length; at += 1) {
    if (selector[at] === '(') {
      if (depth === 0 && /:(?:is|where|not)$/u.test(selector.slice(0, at))) from = at + 1;
      depth += 1;
    } else if (selector[at] === ')') {
      depth -= 1;
      if (depth === 0 && from >= 0) {
        out.push(...selectorsOf(selector.slice(from, at)));
        from = -1;
      }
    }
  }
  return out;
}
/** Each part of a selector that comes after another (`a + b`, `a ~ b`), with that other, inside its brackets too. */
function besides(selector: string): [before: string, after: string][] {
  const found = insides(selector).flatMap(besides);
  let depth = 0;
  let before = '';
  let part = '';
  let sibling = false;
  for (const ch of `${selector.trim()} `) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    if (depth > 0 || !/[\s>+~]/u.test(ch)) part += ch;
    else {
      if (part !== '') {
        if (sibling) found.push([before, part]);
        before = part;
        sibling = false;
        part = '';
      }
      if (ch === '+' || ch === '~') sibling = true;
    }
  }
  return found;
}
/** Whether a selector styles any element at all that comes after another (`.a > * + *`, `.a ~ *`). */
const anyoneAfter = (selector: string): boolean => besides(selector).some(([, after]) => bare(after) === '*');

/*
 * alpha.31's `[data-testid='sound-levels'] > * + *`, for 4 px between two rows: an element put in anywhere in the window
 * may then be the second of two, whatever they are, so Chromium restyled all of what it was put into. A long playlist
 * draws its rows a few at a time (ui/lists/rows-drawn.ts): each few restyled every row there was, 440 to 880 ms eleven times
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
    // In brackets it is the same rule: a dialog that closed had the whole window restyled, 22 to 40 ms, for this one.
    expect(anyoneAfter("svg.arrow:is([aria-haspopup='menu'] *, select + *)")).toBe(true);
    expect(anyoneAfter("svg:is([aria-haspopup='menu'] .arrow, select + .arrow)")).toBe(false);
  });

  it('in every stylesheet of the window', () => {
    const found = windowStyleRules().flatMap(({ file, selectors }) =>
      selectors.filter(anyoneAfter).map((selector) => `${file}: ${selector}`),
    );
    expect(found).toEqual([]);
  });
});

/** Whether a selector styles every element of a kind that comes after a bare tag (`.a > p + p`, `path ~ path`). */
const tagAfterTag = (selector: string): boolean =>
  besides(selector).some(([before, after]) => bare(before) !== null && bare(after) !== null);

/*
 * The same fault by two tags (alpha.31): what comes before is looked up by its class, id or attribute, and a tag has none,
 * so such a rule is asked of everything that goes. For `path + path` in one small picture every path of the window was
 * restyled as a dialog closed. The second and later ones are `path:not(:first-child)`.
 */
describe('no rule is for a tag that follows a tag', () => {
  it('reads the selectors this guard is about', () => {
    expect(tagAfterTag('[data-sheet] > svg > path + path')).toBe(true);
    expect(tagAfterTag('.a li:not(.b) ~ li:not(.b)')).toBe(true);
    expect(tagAfterTag('.a :is(p + p, .b)')).toBe(true);
    expect(tagAfterTag('.a > path:not(:first-child)')).toBe(false);
    expect(tagAfterTag('.a + p')).toBe(false);
    expect(tagAfterTag('span:has(> .a:active) + [data-row-backing]')).toBe(false);
    expect(tagAfterTag(":is([data-zone='left'], [data-zone='middle']) + hr")).toBe(false);
    expect(tagAfterTag('.a:has(p + p)')).toBe(false);
  });

  it('in every stylesheet of the window', () => {
    const found = windowStyleRules().flatMap(({ file, selectors }) =>
      selectors.filter(tagAfterTag).map((selector) => `${file}: ${selector}`),
    );
    expect(found).toEqual([]);
  });
});

/** Whether a selector waits for the mouse or the keys on the whole window, and then names no class, id or attribute. */
const bareForHand = (selector: string): boolean => {
  const before = selector.replace(/[^\s>+~]*$/u, '');
  if (!before.includes('[data-by-key]')) return false;
  // A tag whose :is() asks for what stands round it (`svg:is(.a .b)`) is looked up by its tag alone.
  const last = lastPart(selector)
    .replace(/::?(?:before|after)$/u, '')
    .replace(
      /^([a-z][\w-]*):(?:is|where)\((.*\S[\s>+~]+[^\s,].*)\)$/su,
      (whole, tag: string, list: string) =>
        selectorsOf(list).some((one) => /\S[\s>+~]+\S/u.test(one.trim())) ? tag : whole,
    );
  const tag = bare(last);
  return tag !== null && !FEW_FOR_HAND.includes(tag);
};
/** The last part of a selector, its brackets whole. */
function lastPart(selector: string): string {
  let depth = 0;
  let part = '';
  for (const ch of selector.trim()) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    part = depth === 0 && /[\s>+~]/u.test(ch) ? '' : part + ch;
  }
  return part;
}
/** A dialog's header, and the window's few whole paragraphs. */
const FEW_FOR_HAND = [...FEW, 'p'];

/*
 * The same fault from the window's own mark of a hand on the keys (alpha.33): <body data-by-key> changes as a hand goes
 * from the mouse to the keys and back. `body:not([data-by-key]) [data-hold] svg > path` had every line of every icon
 * styled again each time: 12,000 in a playlist of 2,000 rows, a tenth of a second on an older Mac before the key did
 * anything.
 */
describe('a hand that goes from the mouse to the keys has no tag of the window styled again', () => {
  it('reads the selectors this guard is about', () => {
    expect(bareForHand('body:not([data-by-key]) [data-hold] svg > path:nth-child(n + 4)')).toBe(true);
    expect(bareForHand('body:not([data-by-key]) svg:is([aria-haspopup] .a, select + .a)')).toBe(true);
    expect(bareForHand('body:not([data-by-key]) :is([aria-haspopup] svg.a, select + svg.a)')).toBe(false);
    expect(bareForHand('body:not([data-by-key]) [data-hold]')).toBe(false);
    expect(bareForHand('body[data-by-key]')).toBe(false);
  });

  it('in every stylesheet of the window', () => {
    const found = windowStyleRules().flatMap(({ file, selectors }) =>
      selectors.filter(bareForHand).map((selector) => `${file}: ${selector}`),
    );
    expect(found).toEqual([]);
  });
});
