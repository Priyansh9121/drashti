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
