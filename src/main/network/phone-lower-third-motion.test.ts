import { describe, expect, it } from 'vitest';
import type { EngineMessage } from '../../shared/engine/protocol';
import { type EngineState, initialEngineState, type LowerThirdLayer } from '../../shared/engine/state';
import { CHOREOGRAPHIES, CHOREOGRAPHY_IDS } from '../../shared/lower-third-choreographies';
import { isDesignMotion } from '../../shared/lower-third-design-motions';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../shared/lower-thirds';
import { TEMPLATE_DESIGNS_29 } from '../../shared/lower-third-template-data-29';
import { TEMPLATE_REGISTRATIONS_29 } from '../../shared/lower-third-template-registration-29';
import { engineForAlpha17Phone } from './phone-lower-third-motion';

/*
 * A phone or tablet page still running older code knows neither alpha.18's backgrounds nor alpha.28's choreographies:
 * it is sent the nearest it knows, so it draws a design's move rather than the default slide.
 */

const layer = (animation: string): LowerThirdLayer => ({
  id: 'lt-1',
  lines: ['Placeholder name', 'Placeholder role'],
  look: { ...DEFAULT_LOWER_THIRD_LOOK, motion: 'stars' },
  where: 'both',
  animation,
  shownAt: 1000,
});

function snapshot(
  up: LowerThirdLayer | null,
  off: LowerThirdLayer | null,
): Extract<EngineMessage, { kind: 'snapshot' }> {
  const base = initialEngineState();
  const state: EngineState = {
    ...base,
    layers: { ...base.layers, lowerThird: up },
    lowerThirdOff: off ? { layer: off, at: 2000 } : null,
  };
  return { kind: 'snapshot', version: 1, rev: 1, state, sentAt: 0 };
}

describe('engineForAlpha17Phone', () => {
  it('sends an alpha.28 choreography up or going as the nearest design move an older page knows', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const sent = engineForAlpha17Phone(
        snapshot(layer(id), layer(id)),
        snapshot(layer(id), layer(id)).state,
      );
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      const nearest = CHOREOGRAPHIES[id].nearest;
      expect(isDesignMotion(nearest), id).toBe(true);
      expect(sent.state.layers.lowerThird?.animation, id).toBe(nearest);
      expect(sent.state.lowerThirdOff?.layer.animation, id).toBe(nearest);
      // Its background too, as before.
      expect(sent.state.layers.lowerThird?.look.motion, id).toBe('sparkles');
    }
  });

  it('leaves an animation an older page knows as it is', () => {
    const message = snapshot(layer('design-lift'), null);
    const sent = engineForAlpha17Phone(message, message.state);
    if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
    expect(sent.state.layers.lowerThird?.animation).toBe('design-lift');
  });

  it('sends every alpha.29 template as the whole-box Fade in a plain box, its words, colours and logo unchanged', () => {
    expect(TEMPLATE_REGISTRATIONS_29).toHaveLength(200);
    for (const design of TEMPLATE_DESIGNS_29) {
      const input = lowerThirdInputSchema.parse(design.template.input);
      const up: LowerThirdLayer = {
        id: 'lt-1',
        lines: [...input.lines],
        look: { ...input.look },
        logo: { media: 'media-logo-1' },
        where: input.where,
        animation: input.animation,
        outAnimation: input.animation,
        shownAt: 1000,
      };
      const message = snapshot(up, up);
      const sent = engineForAlpha17Phone(message, message.state);
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      for (const shown of [sent.state.layers.lowerThird, sent.state.lowerThirdOff?.layer]) {
        expect(shown, design.id).toEqual({
          ...up,
          animation: 'fade-steady',
          outAnimation: 'fade-steady',
          look: { ...up.look, style: 'box' },
        });
      }
      // The engine's own state is never changed.
      expect(message.state.layers.lowerThird, design.id).toBe(up);
    }
  });

  it('sends a template lower third changed in an op the same way, keeping every other op and its revision', () => {
    const design = TEMPLATE_DESIGNS_29[30];
    if (!design) throw new Error('Expected a template');
    const input = lowerThirdInputSchema.parse(design.template.input);
    const up: LowerThirdLayer = {
      id: 'lt-1',
      lines: [...input.lines],
      look: { ...input.look },
      where: input.where,
      animation: input.animation,
      shownAt: 1000,
    };
    const base = snapshot(up, null).state;
    const other = { path: ['layers', 'slide'], value: null };
    const message: EngineMessage = {
      kind: 'patch',
      version: 1,
      baseRev: 6,
      rev: 7,
      ops: [other, { path: ['layers', 'lowerThird'], value: up }],
      sentAt: 0,
    };
    const sent = engineForAlpha17Phone(message, base);
    if (sent.kind !== 'patch') throw new Error('Expected a patch');
    expect([sent.baseRev, sent.rev]).toEqual([6, 7]);
    expect(sent.ops[0]).toBe(other);
    expect(sent.ops[1]).toEqual({
      path: ['layers', 'lowerThird'],
      value: { ...up, animation: 'fade-steady', look: { ...up.look, style: 'box' } },
    });
  });
});
