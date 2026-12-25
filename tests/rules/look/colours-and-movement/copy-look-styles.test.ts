import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Lead 2's item 3 for alpha.24 (the release lead's yes): a leaving copy (src/renderer/src/ui/movement/motion.ts, leave) draws in
 * the window's look, not only its colours (src/renderer/src/ui/drawing/copy-look.test.ts has the rest). These guards read the
 * styles and motion.ts's two lists from the source, as motion.test.ts and look-depth.test.ts do (a renderer's tests
 * have no Node): the copy's host carries every attribute of <html> B · Depth keys on and none of the interface
 * motion's, the looks' rules that reach a copy start nothing moving, and the copy's frame (its ancestors, drawing
 * nothing) carries no attribute an arrival keys on.
 */

const renderer = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
/** Every .css file under `dir`. */
function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.css') ? [path] : [];
  });
}
/**
 * Every style sheet of the renderers (src/renderer/src), by its path there: what any window's <html> may key on (the
 * release lead's review of copylook ee108ee50, SHOULD-1: help/help.css's data-keys-hidden was missed by a named list).
 */
const SHEETS: Record<string, string> = Object.fromEntries(
  cssFiles(renderer).map((path) => [
    relative(renderer, path).split('\\').join('/'),
    readFileSync(path, 'utf8'),
  ]),
);
const motionTs = readFileSync(join(renderer, 'ui', 'movement', 'motion.ts'), 'utf8');

/** One of motion.ts's lists of attribute names (`export const NAME: readonly string[] = [ … ]`), as written there. */
const listIn = (name: string) => {
  const list = new RegExp(`export const ${name}: readonly string\\[\\] = \\[([^\\]]*)\\]`, 'u');
  const body = list.exec(motionTs)?.[1] ?? '';
  return [...body.matchAll(/'([^']+)'/gu)].map((m) => m[1] ?? '');
};
const LOOK_KEYS = listIn('LOOK_KEYS');
const FRAME_DROPS = listIn('FRAME_DROPS');

/**
 * The interface motion's attributes on <html> (ui/movement/motion.ts, ui/panels/fold.ts, app.css; alpha.29's operator paint motion and
 * Inspector toggle motion, motion/operator/operator-bindings.ts and motion/operator/editor-toggle-bindings.ts): a copy's host never
 * carries them.
 */
const MOTION_KEYS = [
  'data-interface-motion',
  'data-chip',
  'data-opened',
  'data-window-visible',
  'data-moving',
  'data-operator-motion-layer',
  'data-editor-toggle-motion',
  'data-console-motion30',
  'data-console-pointer30',
];

/** Split at commas outside brackets. */
function topLevel(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(part.trim());
      part = '';
    } else part += ch;
  }
  if (part.trim() !== '') out.push(part.trim());
  return out;
}

/** Every rule of a style sheet, blocks inside an at-rule too: its selectors and its declarations. */
const rules = (text: string) =>
  [...text.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}@;]+)\{([^{}]*)\}/gu)].map((m) => ({
    selectors: topLevel((m[1] ?? '').replace(/\s+/gu, ' ')),
    body: (m[2] ?? '').trim(),
  }));

/** The attributes a selector's own <html> part names (`:root[a][b='c'] …` → a, b), or none. */
const rootKeys = (selector: string) => {
  const root = /^:root((?:\[[^\]]*\])+)/u.exec(selector)?.[1] ?? '';
  return [...root.matchAll(/\[\s*([\w-]+)/gu)].map((m) => m[1] ?? '');
};

/** Every attribute a selector names, anywhere in it. */
const attributes = (selector: string) => [...selector.matchAll(/\[\s*([\w-]+)/gu)].map((m) => m[1] ?? '');

const all = Object.entries(SHEETS).flatMap(([file, text]) => rules(text).map((r) => ({ file, ...r })));

describe('a leaving copy’s host carries what the window’s looks key on', () => {
  it('every attribute of <html> B · Depth keys on', () => {
    const depth = rules(SHEETS['styles/look-depth.css'] ?? '').flatMap((r) => r.selectors.flatMap(rootKeys));
    expect(depth.length).toBeGreaterThan(30);
    expect([...new Set(depth)].filter((k) => !LOOK_KEYS.includes(k))).toEqual([]);
    expect([...LOOK_KEYS].sort()).toEqual([
      'data-appearance',
      'data-arrangement',
      'data-base',
      // Keys of the window's own tone, or of another (alpha.31, styles/glass-material.css).
      'data-key-tone',
      'data-keys-hidden',
      'data-layout',
      // Glass, or metal as before (alpha.31, styles/glass-material.css).
      'data-material',
      'data-window-look',
    ]);
  });

  it('and never the interface motion’s: every attribute of <html> a style keys on is one or the other', () => {
    const keys = new Set(all.flatMap((r) => r.selectors.flatMap(rootKeys)));
    expect([...keys].filter((k) => !LOOK_KEYS.includes(k) && !MOTION_KEYS.includes(k))).toEqual([]);
    expect(MOTION_KEYS.filter((k) => LOOK_KEYS.includes(k))).toEqual([]);
  });

  it('the looks’ rules that reach a copy start nothing moving in it', () => {
    const onLooks = (sel: string) =>
      rootKeys(sel).length > 0 && rootKeys(sel).every((k) => LOOK_KEYS.includes(k));
    const look = all.filter((r) => r.selectors.some(onLooks));
    expect(look.length).toBeGreaterThan(30);
    expect(
      look
        .filter((r) => /(?:^|;)\s*(?:animation|transition)[a-z-]*\s*:/u.test(r.body))
        .map((r) => `${r.file}: ${r.selectors.join(', ')}`),
    ).toEqual([]);
  });
});

describe('a copy’s frame (its ancestors, drawing nothing) starts no arrival in it', () => {
  it('drops every attribute an animation keys on, where a copy can match it', () => {
    const named = all
      .filter((r) => /(?:^|;)\s*animation(?:-name)?\s*:(?!\s*none\b)/u.test(r.body))
      .flatMap((r) => r.selectors)
      // A rule keyed on the interface motion's attributes of <html> never matches in a copy (its host has none).
      .filter((sel) => !rootKeys(sel).some((k) => MOTION_KEYS.includes(k)))
      .flatMap(attributes)
      // The copy's own (app.css, ui/movement/motion.css: its exit), never a frame's.
      .filter((a) => a !== 'data-leaving');
    expect(named.length).toBeGreaterThan(3);
    expect([...new Set(named)].filter((a) => !FRAME_DROPS.includes(a))).toEqual([]);
  });
});

describe('a copy draws by the styles as the browser gives them back (cssText), every declaration whole', () => {
  /** Every block's own declarations, nested ones apart. */
  function blocks(text: string): { name: string; own: [name: string, value: string][] }[] {
    const all: ReturnType<typeof blocks> = [];
    const open = [{ name: '', own: [] as [string, string][] }];
    const parts = text.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/((?:[^{};"']|"[^"]*"|'[^']*')*)([{};])/gu);
    for (const [, words = '', end] of parts) {
      if (end === '{') {
        open.push({ name: words.trim().replace(/\s+/gu, ' '), own: [] });
        continue;
      }
      const [, name, value] = /^\s*([\w-]+)\s*:([\s\S]+)$/u.exec(words) ?? [];
      if (name !== undefined && value !== undefined) open.at(-1)?.own.push([name, value]);
      const done = end === '}' ? open.pop() : undefined;
      if (done) all.push(done);
    }
    return all;
  }
  /** Whether `whole` sets `part` too (`background`, `background-repeat`; `border-color`, `border-left-color`). */
  const sets = (whole: string, part: string) =>
    /^border-(?:color|style|width)$/u.test(whole)
      ? new RegExp(`^border-[a-z-]+-${whole.slice('border-'.length)}$`, 'u').test(part)
      : part.startsWith(`${whole}-`) &&
        !/^(?:--|outline-offset$|border-(?:radius|collapse|spacing)$)/u.test(part);

  it('none sets a whole with a var() in it and then a part of it: the whole comes back empty', () => {
    const lost = Object.entries(SHEETS).flatMap(([file, text]) =>
      blocks(text).flatMap(({ name, own }) =>
        own.flatMap(([whole, value], i) =>
          value.includes('var(')
            ? own
                .slice(i + 1)
                .flatMap(([part]) => (sets(whole, part) ? [`${file}: ${name}: ${whole}, ${part}`] : []))
            : [],
        ),
      ),
    );
    expect(lost).toEqual([]);
    expect(sets('background', 'background-repeat') && sets('border-color', 'border-left-color')).toBe(true);
  });

  it('the window as it was lies still under the sun switch’s light, by a rule nothing outside a layer outdoes', () => {
    // Pro and Simple come in with an !important of their own (buttons.css): in the copy they were gone for a frame.
    expect(SHEETS['motion/showpieces/window-change.css']).toMatch(
      /@layer base \{\s*\[data-day-first\] \*,[^{]*\{[^}]*transition: none !important/u,
    );
  });
});
