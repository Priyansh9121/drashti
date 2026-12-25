import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  approvedAppearance30,
  fieldEdge31,
} from '../../../../src/shared/appearance/colours/approved-appearance';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio, over } from '../../../../src/shared/words/contrast';
import { windowStyleRules } from '../../../../src/main/testing/style-rules/window-style-rules';

/* alpha.31's ticks and round choices (styles/ticks.css): the browser's own inputs, drawn as the keys' metal. */
const rules = windowStyleRules().filter((r) => r.file === 'styles/ticks.css');
const DRAWN = '@media (forced-colors: none) and (prefers-contrast: no-preference)';

it('what is chosen is told from what is not, and its tick is seen, in all 55 colours', () => {
  for (const entry of APPROVED_COLOURS_30) {
    const { t, id } = entry;
    const { accent } = approvedAppearance30(entry).colours;
    // The fill at its lightest (the light on its top) and as it is, beside the empty well and the panels.
    const fills = [accent, over('#ffffff', 0.14, accent)];
    for (const fill of fills)
      expect(contrastRatio(fill, t.bg), `${id}: the tick, and the well`).toBeGreaterThanOrEqual(3);
    for (const ground of [t.bg, t.s1, t.s2, t.s3]) {
      expect(contrastRatio(accent, ground), id).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(fieldEdge31(t), ground), id).toBeGreaterThanOrEqual(3);
    }
  }
});

it('the browser’s own drawing stays in forced colours and more contrast; one’s own colours have ours', () => {
  const drawn = rules.filter((r) => r.body.includes('appearance: none'));
  expect(drawn).toHaveLength(1);
  expect(drawn[0]?.media).toEqual([DRAWN]);
  expect(drawn[0]?.selectors.join()).toContain('[data-appearance]');
  expect(drawn[0]?.selectors.join()).not.toContain('own-');
  // Their boxes, 13 px where nobody says otherwise, weigh less than any size a place gives them.
  const boxes = rules.filter((r) => /(?:^|; )width:/u.test(r.body));
  expect(boxes.map((r) => [r.media, r.body])).toEqual([
    [['@layer base'], 'position: relative; width: 13px; height: 13px;'],
  ]);
});

it('is still by itself: the answer to a press moves it (motion/answers/answers.ts), and both parts end as they are drawn', () => {
  expect(rules.filter((r) => /transition|animation/u.test(r.body))).toEqual([]);
  const said = (part: string) =>
    rules.filter((r) => r.selectors.some((s) => s.endsWith(part))).map((r) => r.body);
  // The shut and the open of each part, as the movement plays them (motion/showpieces/ticks.test.ts holds its side).
  for (const [radio, shut, open] of [
    [false, 'transparent 50%) 100% 0 / 200% 100%', 'mask-position: 0 0;'],
    [true, 'scale: 0;', 'scale: 1;'],
  ] as const) {
    const of = radio ? "[type='radio']" : "[type='checkbox']";
    expect(said(`${of}::after`).join()).toContain(shut);
    expect(said(`${of}:checked::after`)).toEqual([open]);
    expect(said('::before').join()).toContain('clip-path: circle(0% at 50% 50%);');
    expect(said(':checked::before')).toEqual(['clip-path: circle(75% at 50% 50%);']);
  }
});

it('is drawn in every window of the operator’s', () => {
  for (const sheet of ['operator/main.tsx', 'styles/windows.css'])
    expect(readFileSync(new URL(`../../../../src/renderer/src/${sheet}`, import.meta.url), 'utf8')).toContain(
      'ticks.css',
    );
});
