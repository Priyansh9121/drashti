import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLACK, BUILT_IN, WHITE } from '../shared/appearance/appearances';
import { contrastRatio, over } from '../shared/contrast';

const source = readFileSync(join(__dirname, '../renderer/src/ui/Splitter.tsx'), 'utf8');
const hoverAlpha = source.includes('group-hover:bg-accent/70') ? 0.7 : 1;

describe('splitter resting affordance contrast', () => {
  it('uses the control edge token rather than the decorative divider token', () => {
    expect(source).toMatch(/absolute bg-field transition-colors/u);
  });

  for (const appearance of BUILT_IN) {
    it(`${appearance.name}: the resting and hovered handle meet 3:1 on their native ground`, () => {
      expect(contrastRatio(appearance.colours.field, appearance.colours.ink)).toBeGreaterThanOrEqual(3);
      expect(
        contrastRatio(
          over(appearance.colours.accent, hoverAlpha, appearance.colours.ink),
          appearance.colours.ink,
        ),
      ).toBeGreaterThanOrEqual(3);
    });
  }

  for (const [appearance, ground] of [
    [BLACK, '#030304'],
    [WHITE, '#d6d9dd'],
  ] as const) {
    it(`${appearance.name}: the control edge also meets 3:1 on the legacy Depth ground`, () => {
      expect(contrastRatio(appearance.colours.field, ground)).toBeGreaterThanOrEqual(3);
    });
  }
});
