import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { windowStyleRules } from './testing/window-style-rules';

/*
 * Where two of alpha.31's pieces meet on one control (crew/clash.md, 23 Dec): each was right by itself, and together
 * they drew a thing twice or stopped each other. Read from the sheets; what a window shows is measured in tests/e2e.
 */
const RULES = windowStyleRules();
const saying = (file: string, mark: RegExp, body: RegExp) =>
  RULES.filter((r) => r.file === file && r.selectors.some((s) => mark.test(s)) && body.test(r.body));

it('one band of light crosses a key drawn toward the pointer: the one in its own face, never the older one too', () => {
  // The band in the face that is drawn aside.
  expect(
    saying(
      'styles/buttons31.css',
      /\[data-console-magnetic-face30\]\s*> \[data-console-band31\]$/u,
      /^display: block;$/u,
    ),
  ).toHaveLength(1);
  // The older one stays in the key's place: it is not seen there, on every key the pointer draws.
  const older = saying('motion/console-pointer30.css', /\[data-console-shine30\]$/u, /visibility/u);
  expect(older.map((r) => [r.media, r.selectors, r.body])).toEqual([
    [[], ['[data-console-magnetic-active30] > [data-console-shine30]'], 'visibility: hidden;'],
  ]);
  expect(
    RULES.filter(
      (r) => r.selectors.some((s) => s.includes('shine30')) && /visibility: visible/u.test(r.body),
    ),
  ).toEqual([]);
});

it('the window’s name wears its metal on the very words a press moves: on what is round them, they would leave it', () => {
  const name = RULES.filter(
    (r) => r.selectors.some((s) => s.includes('[data-header] h1')) && /background-clip: text/u.test(r.body),
  );
  expect(name.map((r) => r.selectors.map((s) => s.slice(s.indexOf('[data-header]'))))).toEqual([
    // A name with nothing in it that moves (Simple Mode's), and the words that do (operator/Header.tsx).
    ['[data-header] h1:not(:has([data-press31]))', '[data-header] h1 [data-press31]'],
  ]);
  const header = readFileSync(join(import.meta.dirname, '../renderer/src/operator/Header.tsx'), 'utf8');
  expect(header).toMatch(/<h1\b[^>]*>\s*<button\b[\s\S]*?<span data-press31=""[^>]*>\s*Drashti\s*<\/span>/u);
});
