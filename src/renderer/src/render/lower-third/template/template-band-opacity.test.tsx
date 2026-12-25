import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import {
  bandFloor29,
  templateBandFill29,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { templateReadingLayout29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-reading';
import { resolveLowerThirdTier } from '../../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { lowerThirdInputSchema } from '../../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from '../LowerThirdView';
import { loadTemplateDesigns29 } from './template-designs';
import { TemplateReadingPlane29 } from './template-reading-plane';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * The Studio's "How solid the band is" on the 200 alpha.29 templates (SC-SCOPE row 3): the reading grounds follow it,
 * never under the floor their words read at over anything (shared/lower-thirds/lifecycle/lower-third-band-floor.ts). Standard, Pro and Max
 * templates alike, on the screens and in the preview. Placeholder words only.
 */

type Design = (typeof TEMPLATE_DESIGNS_29)[number];
const ofTier = (tier: 'standard' | 'pro' | 'max'): Design => {
  const design = TEMPLATE_DESIGNS_29.find((d) => resolveLowerThirdTier(d.template.input).tier === tier);
  if (!design) throw new Error(`Expected a ${tier} template`);
  return design;
};
const layer = (design: Design, bandOpacity: number, look: { band?: string; text?: string } = {}) => {
  const input = lowerThirdInputSchema.parse(design.template.input);
  return {
    ...input,
    look: { ...input.look, ...look, bandOpacity },
    id: `band-${design.id}`,
    lines: ['Placeholder name', 'Placeholder role'],
    shownAt: 0,
  } satisfies LowerThirdLayer;
};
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
/** Each reading ground drawn: its id and its background, as the markup has them. */
const grounds = (html: string) =>
  [
    ...html.matchAll(/<div [^>]*data-lt29-target="([^"]+)" data-lt29-role="ground"[^>]*style="([^"]*)"/gu),
  ].map(([, id, style]) => ({
    id: id ?? '',
    background: /background:([^;]+)/u.exec(style ?? '')?.[1] ?? '',
  }));
/** What each ground of the first two lines is drawn as, at `bandOpacity`, from the design's own colours. */
const expected = (design: Design, bandOpacity: number, look: { band?: string; text?: string } = {}) => {
  const layout = templateReadingLayout29(design.scene, ['Placeholder name', 'Placeholder role']);
  if (!layout) throw new Error('Expected a reading layout');
  return layout.grounds.map(({ source }) => {
    const colour = look.band ?? source.fill;
    const words = layout.words
      .filter((word) => word.source.ground === source.id)
      .map((word) => look.text ?? word.source.fill);
    expect(words.length, source.id).toBeGreaterThan(0);
    return {
      id: source.id,
      background: templateBandFill29(colour, Math.max(bandOpacity, bandFloor29(words, colour))),
    };
  });
};

describe('how solid the band is, on a template', () => {
  beforeAll(async () => {
    await loadTemplateDesigns29();
  });

  it.each(['standard', 'pro', 'max'] as const)(
    'a %s template: solid as designed at 100%, lighter as the slider goes down, and never under its floor',
    (tier) => {
      const design = ofTier(tier);
      for (const preview of [false, true]) {
        const at = (value: number) => grounds(draw(layer(design, value), preview));
        const solid = at(1);
        expect(draw(layer(design, 1), preview)).toContain(`data-lt-live-tier="${tier}"`);
        expect(solid.length).toBeGreaterThan(0);
        // At 100%, every ground is its own colour, solid: as the 200 designs are drawn today.
        expect(solid).toEqual(expected(design, 1));
        for (const { background } of solid) expect(background).toMatch(/^#[\da-f]{6}$/u);
        // Lower, it follows the slider; at 0% it stops at the floor.
        for (const value of [0.9, 0.5, 0]) expect(at(value), String(value)).toEqual(expected(design, value));
        const floor = at(0);
        for (const { background } of floor) expect(background).toMatch(/^#[\da-f]{8}$/u);
        expect(at(0.9)).not.toEqual(solid);
        expect(floor).not.toEqual(at(0.9));
        // Under the floor, the slider changes nothing more.
        expect(at(0.1)).toEqual(floor);
      }
    },
  );

  it('follows the colours chosen in the Studio: dark words on a light band keep a floor of their own', () => {
    const design = ofTier('pro');
    const look = { band: '#fef3c7', text: '#1f2937' };
    expect(grounds(draw(layer(design, 0, look)))).toEqual(expected(design, 0, look));
    expect(grounds(draw(layer(design, 0, look)))).not.toEqual(grounds(draw(layer(design, 0))));
  });

  it('leaves the words fully drawn whatever the slider says', () => {
    const design = ofTier('max');
    const words = (html: string) =>
      [...html.matchAll(/data-lt29-role="words"[^>]*style="([^"]*)"/gu)].map(([, style]) => style);
    expect(words(draw(layer(design, 0)))).toEqual(words(draw(layer(design, 1))));
  });
});

describe('the reading plane says how solid each ground is drawn under 100%', () => {
  it('data-lt29-solid on a lighter ground, none on a solid one', () => {
    const design = ofTier('standard');
    const layout = templateReadingLayout29(design.scene, ['Placeholder name']);
    if (!layout) throw new Error('Expected a reading layout');
    const look = design.template.input.look;
    const plane = (bandOpacity: number) =>
      renderToStaticMarkup(
        createElement(TemplateReadingPlane29, {
          layout,
          look: { ...look, bandOpacity },
          originalLook: look,
          canvas: { width: 1280, height: 720 },
          reference: { width: 1280, height: 720 },
        }),
      );
    expect(plane(1)).not.toContain('data-lt29-solid');
    expect(plane(0.95)).toContain('data-lt29-solid="0.95"');
    const floor = /data-lt29-solid="([\d.]+)"/u.exec(plane(0))?.[1];
    expect(Number(floor)).toBeGreaterThan(0);
    expect(Number(floor)).toBeLessThan(0.95);
  });
});
