import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from './lower-third-template-data-29';
import { lowerThirdFadeEase } from './lower-third-29-frame';
import { TEMPLATE_PAINT_REST_29 } from './lower-third-template-frame-29';
import { templateSceneFrame29 } from './lower-third-template-scene-frame-29';
import type { TemplateDesign29 } from './lower-third-template-types-29';

const options = (design: TemplateDesign29) => ({
  tier: design.template.tier,
  drawing: 'tiered' as const,
  movement: 'bold' as const,
});

describe('actual200 authored scene phases without mounting or registering catalogue items', () => {
  it.each(TEMPLATE_DESIGNS_29)('$id words and reading grounds are fully settled by600ms', (design) => {
    const frame = templateSceneFrame29(design, 'in', 600, options(design));
    expect(frame, design.id).not.toBeNull();
    expect(frame?.clock.alpha).toBe(1);
    for (const node of design.scene.nodes) {
      if (node.role === 'integrated-structural-paint') continue;
      expect(frame?.poses.get(node.id), node.id).toEqual(TEMPLATE_PAINT_REST_29);
    }
  });
  it('keeps words and their floors still throughout every live loop and turns Reduced into a cut', () => {
    for (const design of TEMPLATE_DESIGNS_29) {
      for (const elapsed of [0, 123, 999, 10001]) {
        const frame = templateSceneFrame29(design, 'hold', elapsed, options(design));
        expect(frame, design.id).not.toBeNull();
        for (const node of design.scene.nodes)
          if (node.role !== 'integrated-structural-paint')
            expect(frame?.poses.get(node.id), design.id + ':' + node.id).toEqual(TEMPLATE_PAINT_REST_29);
      }
      const reduced = templateSceneFrame29(design, 'out', 0, { ...options(design), reduced: true });
      expect(reduced?.clock).toMatchObject({ alpha: 0, needsFrame: false, loopMode: null });
      if (!reduced) throw new Error('Expected a reduced source frame');
      expect(
        [...reduced.poses.values()].every(
          (pose) => JSON.stringify(pose) === JSON.stringify(TEMPLATE_PAINT_REST_29),
        ),
      ).toBe(true);
    }
  });
  it('uses the original whole fade in Calm and Standard instead of authored geometry tracks', () => {
    for (const design of TEMPLATE_DESIGNS_29) {
      const frame = templateSceneFrame29(design, 'in', 125, { ...options(design), movement: 'calm' });
      expect(frame?.clock.alpha, design.id).toBe(lowerThirdFadeEase(0.5));
      if (!frame) throw new Error('Expected a calm source frame');
      expect(
        [...frame.poses.values()].every(
          (pose) => JSON.stringify(pose) === JSON.stringify(TEMPLATE_PAINT_REST_29),
        ),
      ).toBe(true);
    }
  });
  it('releases the predecessor words by the end of every own takeover and hides by its independent exit', () => {
    for (const design of TEMPLATE_DESIGNS_29) {
      const end = design.motion.plan.takeover?.ms ?? 0;
      const takeover = templateSceneFrame29(design, 'takeover', end, options(design));
      expect(takeover?.clock.oldWordOpacity, design.id).toBe(0);
      expect(takeover?.clock.needsFrame, design.id).toBe(false);
      const exit = templateSceneFrame29(design, 'out', design.motion.plan.out.ms, options(design));
      expect(exit?.clock.alpha, design.id).toBe(0);
    }
  });
  it('does not manufacture a default scene for invalid targets, invalid time or an alpha28 route', () => {
    const design = TEMPLATE_DESIGNS_29.find((item) => item.template.tier === 'pro');
    if (!design) throw new Error('Pro source fixture missing');
    const original = design.motion.plan.in;
    if (original.kind !== 'custom-tracks') throw new Error('Pro source tracks missing');
    const track = original.tracks[0];
    if (!track) throw new Error('Paint track missing');
    const invalid = {
      ...design,
      motion: {
        ...design.motion,
        plan: {
          ...design.motion.plan,
          in: { ...original, tracks: [{ ...track, target: 'not-a-scene-node' }] },
        },
      },
    };
    expect(templateSceneFrame29(invalid, 'in', 100, options(design))).toBeNull();
    expect(templateSceneFrame29(design, 'in', Number.NaN, options(design))).toBeNull();
    expect(templateSceneFrame29(design, 'in', 100, { ...options(design), drawing: 'alpha28' })).toBeNull();
  });
});
