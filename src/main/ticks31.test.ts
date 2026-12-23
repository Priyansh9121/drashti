import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { approvedAppearance30, fieldEdge31 } from '../shared/appearance/approved-appearance30';
import { APPROVED_COLOURS_30 } from '../shared/appearance/approved-look30';
import { contrastRatio, over } from '../shared/contrast';
import { declarationsOf, windowStyleRules } from './testing/window-style-rules';

/* alpha.31's ticks and round choices (styles/ticks31.css): the browser's own inputs, drawn as the keys' metal. */
const rules = windowStyleRules().filter((r) => r.file === 'styles/ticks31.css');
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

it('the browser’s own drawing stays in forced colours, more contrast and one’s own colours', () => {
  const drawn = rules.filter((r) => r.body.includes('appearance: none'));
  expect(drawn).toHaveLength(1);
  expect(drawn[0]?.media).toEqual([DRAWN]);
  expect(drawn[0]?.selectors.join()).toContain(":not([data-appearance^='own-'])");
  // Their boxes, 13 px where nobody says otherwise, weigh less than any size a place gives them.
  const boxes = rules.filter((r) => /(?:^|; )width:/u.test(r.body));
  expect(boxes.map((r) => [r.media, r.body])).toEqual([
    [['@layer base'], 'position: relative; width: 13px; height: 13px;'],
  ]);
});

it('moves under the mouse alone, and only paint', () => {
  const moving = rules.filter((r) => r.body.includes('transition'));
  expect(moving).toHaveLength(3);
  for (const r of moving) {
    expect(r.media).toEqual(['@media (prefers-reduced-motion: no-preference) and (forced-colors: none)']);
    for (const s of r.selectors)
      expect(s).toMatch(
        /^html\[data-console-motion30='on'\] body:is\(.+\):not\(\[data-by-key\]\) .+::(?:before|after)$/u,
      );
    for (const { property, value } of declarationsOf(r.body))
      if (property === 'transition')
        expect(value).toMatch(/^(?:(?:clip-path|mask-position|scale) [^,]+(?:, )?)+$/u);
  }
  for (const sheet of ['operator/main.tsx', 'styles/windows31.css'])
    expect(readFileSync(new URL(`../renderer/src/${sheet}`, import.meta.url), 'utf8')).toContain(
      'ticks31.css',
    );
});
