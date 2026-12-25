import { describe, expect, it } from 'vitest';
import { initialEngineState, type LowerThirdLayer } from '../../../shared/engine/state';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { engineForAlpha17Phone } from './phone-lower-third-motion';

describe('reviewed exits on an older phone', () => {
  it('projects a new exit independently of a recognized entry, retaining saved words and the own logo', () => {
    const layer: LowerThirdLayer = {
      id: 'saved',
      animation: 'slide-left-steady',
      outAnimation: 'ribbon-gl',
      shownAt: 1000,
      lines: ['User words', 'મારા શબ્દો'],
      logo: { media: 'user-picture' },
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'both',
    };
    const base = initialEngineState();
    const state = {
      ...base,
      layers: { ...base.layers, lowerThird: layer },
      lowerThirdOff: { layer, at: 2000 },
    };
    const snapshot: EngineMessage = { kind: 'snapshot', version: 1, rev: 3, sentAt: 2020, state };
    const sent = engineForAlpha17Phone(snapshot, state);
    if (sent.kind !== 'snapshot') throw new Error('Expected snapshot');
    const expected = { ...layer, outAnimation: 'fade-steady' };
    expect(sent.state.layers.lowerThird).toEqual(expected);
    expect(sent.state.lowerThirdOff).toEqual({ layer: expected, at: 2000 });
    const patch: EngineMessage = {
      kind: 'patch',
      version: 1,
      baseRev: 2,
      rev: 3,
      sentAt: 2020,
      ops: [
        { path: ['layers', 'lowerThird'], value: layer },
        { path: ['lowerThirdOff'], value: state.lowerThirdOff },
      ],
    };
    expect(engineForAlpha17Phone(patch, state)).toEqual({
      ...patch,
      ops: [
        { path: ['layers', 'lowerThird'], value: expected },
        { path: ['lowerThirdOff'], value: { layer: expected, at: 2000 } },
      ],
    });
    expect(layer.outAnimation).toBe('ribbon-gl');
    expect(layer.lines).toEqual(['User words', 'મારા શબ્દો']);
  });
});
