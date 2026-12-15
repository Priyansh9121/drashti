import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../shared/engine/state';
import { animationById, cutIntoUnits } from '../../../shared/lower-third-animations';
import { fontChoice } from '../../../shared/lower-third-fonts';
import { lowerThirdLiveLength } from '../../../shared/lower-third-live';
import { TEMPLATE_DESIGNS_29 } from '../../../shared/lower-third-template-data-29';
import { resolveLowerThirdTier } from '../../../shared/lower-third-tier-29';
import { lowerThirdInputSchema, shownLines } from '../../../shared/lower-thirds';
import { ltMotion29 } from '../../../shared/lt-motion-29/contract';
import { onFontArrival } from './font-arrivals';
import { LowerThirdView } from './LowerThirdView';
import { ltFontArrivals29 } from './lt-motion-overlay-29';
import { loadTemplateDesigns29 } from './template-designs-29';

vi.mock('./max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * The lower-third motion seam's independent review (SC-RVSEAM-REPORT.md): what the motions must leave alone.
 */

const canvas = { width: 1920, height: 1080 };
const phaseOf = (html: string) => /data-lt-phase="([a-z]+)"/u.exec(html)?.[1];

describe('a template lower third saved with a reviewed animation keeps its own drawing and lengths', () => {
  beforeAll(async () => {
    await loadTemplateDesigns29();
  });

  // A template draws its own authored scene, never the motion's overlay, so the motion's own in and out lengths
  // (700/420 against plate-shutter's 800/560) must not move its phase boundaries.
  const design = TEMPLATE_DESIGNS_29[0];
  if (!design) throw new Error('Expected a template design');
  const input = lowerThirdInputSchema.parse(design.template.input);
  const reviewed = 'plate-shutter';
  const shown: LowerThirdLayer = {
    ...input,
    id: 'template-reviewed',
    animation: reviewed,
    outAnimation: reviewed,
    lines: ['સાંજની સભા', 'Placeholder role'],
    shownAt: 0,
  };
  const animation = animationById(reviewed);
  const units = cutIntoUnits(shownLines(shown.lines), animation).units;
  const options = { ...resolveLowerThirdTier(shown), movement: 'bold' as const };
  const inMs = lowerThirdLiveLength(animation, 'in', units, options);
  const outMs = lowerThirdLiveLength(animation, 'out', units, options);
  const draw = (props: Record<string, unknown>) =>
    renderToStaticMarkup(
      createElement(LowerThirdView, { layer: null, off: null, canvas, place: 'hall', ...props }),
    );

  it('the case is real: a Pro tier, a motion of its own with other lengths', () => {
    expect(options.tier).not.toBe('standard');
    expect(options.drawing).toBe('tiered');
    const motion = ltMotion29(reviewed);
    expect(motion?.inMs).toBeLessThan(inMs);
    expect(motion?.outMs).toBeLessThan(outMs);
  });

  it('its in runs to the animation own length, and its out', () => {
    // Past the motion's 700 ms in and 420 ms out, inside the animation's own: still coming in, still going out.
    const coming = draw({ layer: shown, frozenAt: inMs - 50 });
    expect(phaseOf(coming)).toBe('in');
    expect(coming).toContain(`data-lt-template="${design.id}"`);
    expect(coming).not.toContain('data-lt-motion29');
    const going = draw({ off: { layer: shown, at: 5000 }, frozenAt: 5000 + outMs - 50 });
    expect(phaseOf(going)).toBe('out');
    expect(going).toContain(`data-lt-template="${design.id}"`);
  });
});

describe('the motion measures its band again when a face of its font arrives (R03)', () => {
  // A studio face that lands after the commit moves the words; a band across the slide, or words that keep their
  // wrap, resize nothing the ResizeObserver sees, so only the arrival can bring the scene's word rects up to date.
  const takes = (font: string | null, faces?: { family: string }[]) => ltFontArrivals29(font)(faces);

  it('a face of the look font, of a bundled font its list ends in, or one naming none: measured again', () => {
    for (const family of fontChoice('Montserrat').families)
      expect(takes('Montserrat', [{ family }]), family).toBe(true);
    expect(takes('Montserrat', [{ family: 'Noto Sans Gujarati' }])).toBe(true);
    expect(takes('Montserrat', undefined)).toBe(true);
    expect(takes(null, [{ family: 'Noto Sans Devanagari' }])).toBe(true);
  });

  it('a face of another studio font alone: not', () => {
    expect(takes('Montserrat', [{ family: 'Oswald' }])).toBe(false);
    expect(takes(null, [{ family: 'Montserrat' }])).toBe(false);
  });

  it('each arrival it takes measures once, until it is removed', () => {
    const fonts = new EventTarget();
    let measured = 0;
    const unheard = onFontArrival(
      ltFontArrivals29('Montserrat'),
      () => {
        measured += 1;
      },
      fonts,
    );
    const arrive = (family: string) =>
      fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: [{ family }] }));
    arrive('Oswald');
    expect(measured).toBe(0);
    arrive('Montserrat');
    expect(measured).toBe(1);
    unheard();
    arrive('Montserrat');
    expect(measured).toBe(1);
  });
});
