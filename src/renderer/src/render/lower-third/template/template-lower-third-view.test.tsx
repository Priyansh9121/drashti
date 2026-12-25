import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { lowerThirdInputSchema } from '../../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from '../LowerThirdView';
import { loadTemplateDesigns29 } from './template-designs';
import { templateFrameAt29, templatePhase29 } from './template-lower-third';
import {
  animationById,
  LOWER_THIRD_ANIMATIONS,
} from '../../../../../shared/lower-thirds/designs/lower-third-animations';
import { LOWER_THIRD_MOTIONS } from '../../../../../shared/lower-thirds/templates/lower-third-styles';
import { resolveLowerThirdTier } from '../../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { lowerThirdLiveLength } from '../../../../../shared/lower-thirds/lifecycle/lower-third-live';
import { templateSceneFrame29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

const layer = (index: number): LowerThirdLayer => {
  const design = TEMPLATE_DESIGNS_29[index];
  if (!design) throw new Error('Expected a template design');
  const input = lowerThirdInputSchema.parse(design.template.input);
  return {
    ...input,
    id: `template-${String(index)}`,
    lines: ['શ્રી સ્વામિનારાયણ', 'Placeholder role'],
    shownAt: 0,
    logo: { media: 'placeholder-logo' },
  };
};
const draw = (shown: LowerThirdLayer, frozenAt: number) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: shown,
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt,
    }),
  );

describe('an alpha.29 template on the screens: its own authored scene', () => {
  beforeAll(async () => {
    await loadTemplateDesigns29();
  });

  it.each(TEMPLATE_DESIGNS_29.map((design, index) => [design.id, index] as const))(
    '%s: its scene, its words and the logo, never the band and words of the older lower thirds',
    (id, index) => {
      const html = draw(layer(index), 5000);
      expect(html).toContain(`data-lt-template="${id}"`);
      expect(html).toContain(`data-lt-authored-scene="${id}"`);
      expect(html).toContain('data-lt-phase="still"');
      expect(html).toContain('data-lt-template-phase="hold"');
      // Never the older band (its words are always inside it, LowerThirdView.tsx). The template's own words carry
      // data-lt-line, as every lower third's do (lt-logo-qa.test.tsx).
      expect(html).not.toContain('data-lt-band=');
      expect(html.match(/data-lt-line=/gu)?.length ?? 0).toBeGreaterThan(0);
      const text = html.replace(/<[^>]*>/gu, '');
      expect(text).toContain('શ્રી સ્વામિનારાયણ');
      expect(text).toContain('Placeholder role');
      expect(html).toContain('drashti-media://media/placeholder-logo');
    },
  );

  it('is in its in at the start, and held once it is up', () => {
    expect(draw(layer(30), 100)).toContain('data-lt-phase="in"');
    expect(draw(layer(30), 5000)).toContain('data-lt-phase="still"');
    expect(draw(layer(30), 5000)).toContain('data-lt-template-phase="hold"');
  });
});

describe('each later frame of an alpha.29 template, from the screen frame loop', () => {
  const pro = { movement: 'bold', tier: 'pro', reduced: false, drawing: 'tiered' } as const;

  it('is held while still, or its takeover while it replaces another', () => {
    expect(templatePhase29('in', false)).toBe('in');
    expect(templatePhase29('out', true)).toBe('out');
    expect(templatePhase29('still', false)).toBe('hold');
    expect(templatePhase29('still', true)).toBe('takeover');
  });

  it('has none for a style that is not a template', async () => {
    await loadTemplateDesigns29();
    expect(templateFrameAt29('box', 'in', 100, pro)).toBeNull();
    expect(templateFrameAt29(undefined, 'hold', 100, pro)).toBeNull();
  });

  it.each(TEMPLATE_DESIGNS_29.map((design) => [design.id, design] as const))(
    '%s: its in ends just as the screen ends it, and holds still where the screen is told to stop',
    async (_id, design) => {
      await loadTemplateDesigns29();
      const style = design.template.input.look.style;
      const length = lowerThirdLiveLength(animationById(design.template.input.animation), 'in', 3, pro);
      expect(templateFrameAt29(style, 'in', length, pro)?.clock.progress).toBe(1);
      expect(templateFrameAt29(style, 'in', length / 2, pro)?.clock.progress).toBeLessThan(1);
      expect(templateFrameAt29(style, 'in', 100, pro)).toEqual(templateSceneFrame29(design, 'in', 100, pro));
    },
  );
});

describe('a template never left undrawn on a screen', () => {
  it('keeps its own drawing with any offered animation in or out, and any background motion', () => {
    for (const design of TEMPLATE_DESIGNS_29) {
      const input = design.template.input;
      expect(resolveLowerThirdTier(input).drawing, design.id).toBe('tiered');
    }
    const input = TEMPLATE_DESIGNS_29[0]?.template.input;
    if (!input) throw new Error('Expected a template design');
    for (const animation of LOWER_THIRD_ANIMATIONS) {
      const saved = { ...input, animation: animation.id, outAnimation: animation.id };
      expect(resolveLowerThirdTier(saved).drawing, animation.id).toBe('tiered');
    }
    for (const motion of LOWER_THIRD_MOTIONS)
      expect(resolveLowerThirdTier({ ...input, look: { ...input.look, motion } }).drawing, motion).toBe(
        'tiered',
      );
  });
});
