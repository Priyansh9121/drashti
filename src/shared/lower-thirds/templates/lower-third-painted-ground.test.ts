import { describe, expect, it } from 'vitest';
import { layersReadOverAnything29 } from '../lifecycle/lower-third-band-floor';
import { groundUnder, paintedLook29 } from './lower-third-styles';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdLook } from '../lower-thirds';

/*
 * The band's floor as its panel is painted (BAND round 4, after the lead's word). Some alpha.29 items' poses hold their
 * panel under 1 at rest (0.85, 0.9), so the band's floored fill is drawn only that solid. At the slider's minimum the
 * floor alone left their words at 3.75:1 (0.9) and 3.42:1 (0.85) over a white picture, with no ornament at all. The
 * look such an item is drawn in raises its slider to the least 255th at which every line's ground, painted that solid,
 * holds the words over any picture; the stack takes the ground as painted. Placeholder looks only.
 */

const base = DEFAULT_LOWER_THIRD_LOOK;
const AMBER = '#f59e0b';
const LOOKS: readonly (readonly [string, LowerThirdLook])[] = [
  ['default', base],
  ['dark words on a white band', { ...base, band: '#ffffff', text: '#111111' }],
  ['two colours', { ...base, style: 'split', accent: AMBER }],
  [
    'two colours, dark words',
    { ...base, style: 'split', band: '#ffffff', text: '#111111', accent: '#fde68a' },
  ],
  ['pill', { ...base, style: 'pill' }],
  ['band across', { ...base, style: 'band' }],
  ['glass', { ...base, style: 'glass' }],
];
const SLIDER = [0, 0.1, 0.25, 0.5, 0.6, 0.75, 0.85, 1];
const PAINTED = [0.85, 0.9];

/**
 * Whether every line's ground, painted `painted` solid, holds the words over any picture; `step`: with its fill a step
 * of 8-bit paint less solid too (compositing the panel's opacity rounds).
 */
const holds = (look: LowerThirdLook, painted: number, step = false) =>
  [0, 1].every((line) => {
    const ground = groundUnder(look, line, painted);
    return (
      ground === null ||
      layersReadOverAnything29(
        look.text,
        ground.map((layer, i) =>
          step && i === 0 ? { ...layer, alpha: Math.max(0, layer.alpha - 1 / 255) } : layer,
        ),
      )
    );
  });

describe('the band’s floor as its panel is painted at rest', () => {
  it('the red: the floor at the slider’s minimum, its panel painted 0.9 or 0.85, leaves the words under 4.5:1', () => {
    const look = { ...base, bandOpacity: 0 };
    expect(holds(look, 1)).toBe(true);
    expect(holds(look, 0.9)).toBe(false);
    expect(holds(look, 0.85)).toBe(false);
  });

  it('groundUnder as painted: each layer at that share of its alpha; none where nothing is painted', () => {
    for (const [name, look] of LOOKS)
      for (const line of [0, 1]) {
        const whole = groundUnder(look, line);
        expect(groundUnder(look, line, 1), name).toEqual(whole);
        expect(groundUnder(look, line, 0), name).toBeNull();
        expect(groundUnder(look, line, 0.9), name).toEqual(
          whole?.map((layer) => ({ ...layer, alpha: layer.alpha * 0.9 })) ?? null,
        );
      }
    expect(groundUnder({ ...base, style: 'words' }, 0, 0.9)).toBeNull();
  });

  it('raises the slider to the least 255th at which every line’s ground, as painted (its fill a step of paint less), holds the words, or to 100%', () => {
    let raised = 0;
    for (const [name, own] of LOOKS)
      for (const bandOpacity of SLIDER)
        for (const painted of PAINTED) {
          const look = { ...own, bandOpacity };
          const drawn = paintedLook29(look, painted);
          const what = `${name} at ${String(bandOpacity)}, painted ${String(painted)}`;
          // Only how solid the band is changes, and never down.
          expect({ ...drawn, bandOpacity }, what).toEqual(look);
          expect(drawn.bandOpacity, what).toBeGreaterThanOrEqual(bandOpacity);
          if (holds(look, painted, true)) {
            expect(drawn, what).toBe(look);
            continue;
          }
          raised++;
          if (!holds({ ...look, bandOpacity: 1 }, painted, true)) {
            // Glass's light: no band holds light words under it; it is drawn at its most solid.
            expect(drawn.bandOpacity, what).toBe(1);
            continue;
          }
          expect(holds(drawn, painted), what).toBe(true);
          expect(holds(drawn, painted, true), what).toBe(true);
          const less = Math.round(drawn.bandOpacity * 255) - 1;
          expect(Math.abs(drawn.bandOpacity * 255 - Math.round(drawn.bandOpacity * 255)), what).toBeLessThan(
            1e-9,
          );
          if (less / 255 >= bandOpacity)
            expect(holds({ ...look, bandOpacity: less / 255 }, painted, true), what).toBe(false);
        }
    expect(raised, 'looks raised').toBeGreaterThan(20);
  });

  it('the slider’s minimum, the default look: the words at 4.5:1 or more on the panel as painted', () => {
    for (const painted of PAINTED) {
      const drawn = paintedLook29({ ...base, bandOpacity: 0 }, painted);
      expect(drawn.bandOpacity).toBeGreaterThan(0);
      expect(holds(drawn, painted, true)).toBe(true);
    }
  });

  it('keeps the look itself where its panel is whole, not painted, or already holds its words (the default 85%)', () => {
    for (const [, own] of LOOKS) {
      const look = { ...own, bandOpacity: 0 };
      expect(paintedLook29(look, 1)).toBe(look);
      expect(paintedLook29(look, 0)).toBe(look);
    }
    const look = { ...base, bandOpacity: 0.85 };
    expect(paintedLook29(look, 0.9)).toBe(look);
    expect(paintedLook29(look, 0.85)).toBe(look);
  });
});
