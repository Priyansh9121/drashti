import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import { lookFill29 } from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { reviewedLowerThird } from '../../../../../shared/lower-thirds/lower-third';
import { paintedLook29 } from '../../../../../shared/lower-thirds/templates/lower-third-styles';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../../../../shared/lower-thirds/motion/kit';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import { LowerThirdView } from '../LowerThirdView';
import { ltPaintedPanel29 } from './lt-painted-panel';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * How solid an alpha.29 item's panel is painted at rest (BAND round 4, the ground as painted): its own still frame's
 * panel where its motion sets one, else its reviewed pose's. An item that paints no panel reads on its own reading
 * ground where its scene paints one at rest (plate-shutter's plane), and on the picture alone where it paints none
 * (underline-ink, -dual, -sweep, and hairline-centre, whose two grounds are its out's and takeover's halves only): there
 * no band holds its words, so its ornaments keep all their strength. Placeholder words only.
 */

const ctx = sampleLtContext29({ movement: 'bold' });
const painted = (id: string, measured = true) => {
  const motion = ltMotion29(id) ?? null;
  return ltPaintedPanel29(
    reviewedLowerThird(id)?.pose(1),
    motion,
    measured ? ctx : null,
    measured && motion ? motion.scene(ctx) : null,
  );
};

describe('an alpha.29 item’s panel as painted at rest', () => {
  it('is its still frame’s panel, else its reviewed pose’s; with no panel, 1 on a reading ground of its own, else 0', () => {
    const under = Object.fromEntries(
      ltMotionIds29()
        .map((id) => [id, painted(id)] as const)
        .filter(([, panel]) => panel !== 1),
    );
    expect(under).toEqual({
      'corner-brackets': 0.85,
      'corner-close': 0.85,
      'double-hairline': 0.85,
      'gold-sparks': 0.9,
      'gold-thread': 0.9,
      'hairline-centre': 0,
      'hairline-type': 0.9,
      'particles-gl': 0.85,
      'ribbon-gl': 0.85,
      'ribbon-wave': 0.9,
      'sidebar-glint': 0.9,
      'sidebar-rise': 0.9,
      'underline-dual': 0,
      'underline-ink': 0,
      'underline-sweep': 0,
    });
    // plate-shutter's still frame hides the panel, its plane the reading ground at rest. hairline-centre's scene has two
    // grounds, but they are its out's and takeover's halves: at rest they paint nothing, and its words read on the picture.
    expect(painted('plate-shutter')).toBe(1);
    expect(painted('hairline-centre')).toBe(0);
  });

  it('before the band is measured, the reviewed pose alone; an item that is not reviewed, whole', () => {
    expect(painted('gold-sparks', false)).toBe(0.9);
    expect(painted('plate-shutter', false)).toBe(1);
    expect(painted('underline-ink', false)).toBe(0);
    expect(ltPaintedPanel29(undefined, null, null, null)).toBe(1);
  });
});

describe('the view draws an item’s band in the look its panel needs as painted', () => {
  const html = (animation: string, bandOpacity: number) =>
    renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: {
          id: 'painted-floor',
          lines: ['Placeholder name', 'Placeholder role'],
          look: { ...DEFAULT_LOWER_THIRD_LOOK, bandOpacity },
          where: 'both',
          animation,
          shownAt: 0,
        } satisfies LowerThirdLayer,
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
        frozenAt: 5000,
      }),
    );
  const fill = (bandOpacity: number) =>
    lookFill29(DEFAULT_LOWER_THIRD_LOOK.band, bandOpacity, DEFAULT_LOWER_THIRD_LOOK.text);

  it('at the slider’s minimum, a panel resting at 0.9 or 0.85 is filled more solid: the floor as painted', () => {
    for (const [id, panel] of [
      ['gold-sparks', 0.9],
      ['ribbon-gl', 0.85],
    ] as const) {
      const look = { ...DEFAULT_LOWER_THIRD_LOOK, bandOpacity: 0 };
      const lifted = fill(paintedLook29(look, panel).bandOpacity);
      expect(lifted, id).not.toBe(fill(0));
      expect(html(id, 0), id).toContain(`background:${lifted}`);
      expect(html(id, 0), id).not.toContain(`background:${fill(0)}`);
    }
  });

  it('a whole panel, a panel already holding its words (85%), or none, draws exactly as before', () => {
    expect(html('split-cross', 0)).toContain(`background:${fill(0)}`);
    expect(html('gold-sparks', 0.85)).toContain(`background:${fill(0.85)}`);
    // No panel at all: nothing to fill more solid.
    expect(html('underline-ink', 0)).toContain(`background:${fill(0)}`);
  });
});
