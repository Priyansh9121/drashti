import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  declarationsOf,
  windowStyleRules,
} from '../../../../src/main/testing/style-rules/window-style-rules';

/*
 * alpha.31's icon lines (styles/icons.css): about as thick at every size, never the hair an icon of 24 with a line of 2
 * becomes when it is shrunk. What is drawn is the line on the grid, times the icon's size over 24.
 */
const rules = windowStyleRules().filter((r) => r.file === 'styles/icons.css');
const line = (body: string) => Number(declarationsOf(body).find((d) => d.property === 'stroke-width')?.value);

it('an icon’s line is 1.4 to 1.7 px in the window from 12 px to 20, whatever its size', () => {
  const drawn = new Map<number, number>([[20, (2 * 20) / 24]]);
  for (const r of rules)
    for (const [, size] of r.selectors.join().matchAll(/\[width='(\d+)'\]/gu))
      drawn.set(Number(size), (line(r.body) * Number(size)) / 24);
  expect([...drawn.keys()].sort((a, b) => a - b)).toEqual([10, 11, 12, 13, 14, 15, 16, 18, 20]);
  for (const [size, px] of drawn) {
    expect(px, `${String(size)} px`).toBeLessThanOrEqual(1.75);
    if (size >= 12) expect(px, `${String(size)} px`).toBeGreaterThanOrEqual(1.37);
    // It was thinner before, at every size it changes.
    if (size < 20) expect(px, `${String(size)} px`).toBeGreaterThan((2 * size) / 24);
  }
  const next = rules.find((r) => r.selectors.some((s) => s.startsWith('.arrangement-live-actions ')));
  expect((line(next?.body ?? '') * 14) / 24).toBeCloseTo(1.6, 1);
});

it('leaves an icon with a line of its own, changes no box, and is in every window of the operator’s', () => {
  expect(rules.length).toBeGreaterThan(0);
  for (const r of rules) {
    for (const s of r.selectors) expect(s).toContain("svg.lucide[stroke-width='2']");
    expect(declarationsOf(r.body).map((d) => d.property)).toEqual(['stroke-width']);
  }
  const src = (path: string) =>
    readFileSync(new URL(`../../../../src/renderer/src/${path}`, import.meta.url), 'utf8');
  expect(src('operator/main.tsx')).toContain("import '../styles/icons.css';");
  expect(src('styles/windows.css')).toContain("@import './icons.css';");
});
