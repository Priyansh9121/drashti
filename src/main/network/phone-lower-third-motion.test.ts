import { describe, expect, it } from 'vitest';
import type { EngineMessage } from '../../shared/engine/protocol';
import { type EngineState, initialEngineState, type LowerThirdLayer } from '../../shared/engine/state';
import { CHOREOGRAPHIES, CHOREOGRAPHY_IDS } from '../../shared/lower-third-choreographies';
import { isDesignMotion } from '../../shared/lower-third-design-motions';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../shared/lower-thirds';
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
});
