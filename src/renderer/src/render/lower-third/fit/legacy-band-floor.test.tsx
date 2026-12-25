import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import {
  bandFloor29,
  blendFloor29,
  lookFill29,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { hexAlpha } from '../../../../../shared/lower-thirds/templates/lower-third-styles';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  type LowerThirdLook,
} from '../../../../../shared/lower-thirds/lower-thirds';
import { ltMotionIds29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { LowerThirdView } from '../LowerThirdView';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * The band floor where the older lower thirds are drawn (the lead's ruling, 16 Dec): their style's band, the sweep that
 * is their band, and the reading grounds of the 48 alpha.29 motions (--lt29-ground) follow "How solid the band is",
 * never under the floor their words read at over any picture, and at 100% are drawn exactly as before. On the screens
 * and in the Studio's preview alike. Placeholder words only.
 */

const layer = (look: Partial<LowerThirdLook>, animation = 'slide-left-steady'): LowerThirdLayer => ({
  id: 'band-floor',
  lines: ['Placeholder name', 'Placeholder role'],
  look: { ...DEFAULT_LOWER_THIRD_LOOK, ...look },
  where: 'both',
  animation,
  shownAt: 0,
});
const draw = (shown: LowerThirdLayer, preview = false) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: shown,
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt: 5000,
      preview,
    }),
  );
/** The alpha.29 motion's reading ground, as the lower third sets it. */
const ground = (html: string) => /--lt29-ground:(#[\da-f]{8})/u.exec(html)?.[1];
const alphaOf = (fill: string | undefined) => parseInt(fill?.slice(7) ?? '', 16) / 255;

describe('the band floor, where the older lower thirds are drawn', () => {
  it.each([false, true])(
    'an older style’s band follows the slider, never under its floor (preview %s)',
    (preview) => {
      const outline = { style: 'outline' as const, band: '#000000', accent: '#ffffff', text: '#ffffff' };
      expect(bandFloor29(['#ffffff'], '#000000')).toBe(0.54);
      // At 100% exactly as before; at 80% as the slider says; at its own 35% and at 0%, at the floor.
      expect(draw(layer({ ...outline, bandOpacity: 1 }), preview)).toContain(
        `background:${hexAlpha('#000000', 1)}`,
      );
      expect(draw(layer({ ...outline, bandOpacity: 0.8 }), preview)).toContain(
        `background:${hexAlpha('#000000', 0.8)}`,
      );
      for (const bandOpacity of [0.35, 0])
        expect(draw(layer({ ...outline, bandOpacity }), preview)).toContain('background:#0000008a');
      // The words keep their own colour.
      expect(draw(layer({ ...outline, bandOpacity: 0 }), preview)).toContain('color:#ffffff');
    },
  );

  it('the sweep, which is the band, takes the floor of its two colours', () => {
    const sweep = {
      style: 'pill' as const,
      band: '#7c2d12',
      accent: '#b45309',
      text: '#fffaf0',
      motion: 'sweep' as const,
    };
    expect(draw(layer({ ...sweep, bandOpacity: 1 }))).toContain('#7c2d12ff 0%, #b45309ff 25%');
    const floor = blendFloor29('#fffaf0', '#7c2d12', '#b45309');
    const stops = /linear-gradient\(90deg, (#[\da-f]{8}) 0%, (#[\da-f]{8}) 25%/u.exec(
      draw(layer({ ...sweep, bandOpacity: 0 })),
    );
    expect(stops).not.toBeNull();
    for (const fill of stops?.slice(1) ?? []) expect(alphaOf(fill)).toBeGreaterThanOrEqual(floor);
  });

  it('each of the 48 alpha.29 motions lays its reading ground at the slider, never under the floor, as before at 100%', () => {
    expect(ltMotionIds29()).toHaveLength(48);
    const colours = [
      { band: DEFAULT_LOWER_THIRD_LOOK.band, text: DEFAULT_LOWER_THIRD_LOOK.text },
      { band: '#fef3c7', text: '#1f2937' },
    ];
    const drawn: string[] = [];
    for (const id of ltMotionIds29()) {
      const at = (bandOpacity: number, look: { band: string; text: string }, preview = false) =>
        draw(layer({ ...look, bandOpacity }, id), preview);
      if (!at(1, colours[0] ?? DEFAULT_LOWER_THIRD_LOOK).includes(`data-lt-motion29="${id}"`)) continue;
      drawn.push(id);
      for (const look of colours) {
        const floor = bandFloor29([look.text], look.band);
        expect(floor, id).toBeGreaterThan(0.3);
        expect(ground(at(1, look)), id).toBe(hexAlpha(look.band, 1));
        expect(ground(at(0.95, look)), id).toBe(hexAlpha(look.band, 0.95));
        for (const preview of [false, true]) {
          const low = ground(at(0, look, preview));
          expect(low, id).toBe(lookFill29(look.band, 0, look.text));
          expect(alphaOf(low), id).toBeGreaterThanOrEqual(floor);
          expect(alphaOf(low), id).toBeLessThan(floor + 1 / 255 + 0.001);
        }
      }
    }
    expect(drawn).toEqual(ltMotionIds29());
  });
});
