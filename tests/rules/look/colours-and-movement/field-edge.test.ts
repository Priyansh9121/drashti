import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  approvedAppearance30,
  fieldEdge31,
} from '../../../../src/shared/appearance/colours/approved-appearance';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
} from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import {
  declarationsOf,
  windowStyleRules,
} from '../../../../src/main/testing/style-rules/window-style-rules';
import { COLOUR_COUNT } from '../../../../src/shared/appearance/colours/colour-count.fixture';

/*
 * alpha.31's fields (styles/fields.css): let into the panel, on the window's own ground, with an edge that is seen
 * and does not shout. Worked out for every approved colour.
 */
const rules = windowStyleRules().filter((r) => r.file === 'styles/fields.css');

it('a field’s edge is just over 3:1 on every ground, in every colour', () => {
  expect(APPROVED_COLOURS_30).toHaveLength(COLOUR_COUNT);
  for (const entry of APPROVED_COLOURS_30) {
    const { id, t } = entry;
    const edge = fieldEdge31(t);
    const on = (ground: string) => contrastRatio(edge, ground);
    for (const ground of [t.bg, t.s1, t.s2, t.s3]) expect(on(ground), id).toBeGreaterThanOrEqual(3.2);
    // Where the colour's moving light is strongest.
    for (const ground of [t.w1, t.wbg]) expect(on(ground), id).toBeGreaterThanOrEqual(3);
    // Just over: on the ground nearest to it, no louder than it needs to be.
    expect(Math.min(...[t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg].map(on)), id).toBeLessThan(3.5);
    const { colours, zones } = approvedAppearance30(entry);
    for (const one of [colours, ...Object.values(zones)]) {
      expect(one.field, id).toBe(edge);
      expect(one['line-strong'], id).toBe(edge);
    }
    // Under the pointer it takes the quiet words' colour (hover:border-muted), so it still answers.
    expect(contrastRatio(colours.muted, t.bg), id).toBeGreaterThan(on(t.bg));
  }
});

it('what is written in a field, and what asks for it, reads at 7:1 on its floor, in every colour', () => {
  expect(rules).toHaveLength(1);
  const floor = declarationsOf(rules[0]?.body ?? '').find((d) => d.property === 'background-color');
  expect(floor?.value).toBe('var(--console-bg)');
  for (const entry of APPROVED_COLOURS_30) {
    const ground = approvedConsoleVars30(entry.t)['--console-bg'] ?? '';
    const { colours } = approvedAppearance30(entry);
    expect(contrastRatio(colours.fg, ground), entry.id).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(colours.faint, ground), entry.id).toBeGreaterThanOrEqual(7);
  }
});

it('is paint alone, never heavier than what answers a field, and drawn in every window of the operator’s', () => {
  for (const { property } of declarationsOf(rules[0]?.body ?? ''))
    expect(property).toMatch(/^(?:background-color|box-shadow)$/u);
  for (const selector of rules[0]?.selectors ?? ['']) expect(selector).toMatch(/^(?::where\(.+\)\s*)+$/u);
  const src = (path: string) =>
    readFileSync(new URL(`../../../../src/renderer/src/${path}`, import.meta.url), 'utf8');
  expect(src('operator/main.tsx')).toContain("import '../styles/fields.css';");
  expect(src('styles/windows.css')).toContain("@import './fields.css';");
});
