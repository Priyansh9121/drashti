import { describe, expect, it } from 'vitest';
import { initialEngineState, type LowerThirdLayer } from '../../../shared/engine/state';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { engineForAlpha17Phone } from './phone-lower-third-motion';

const prior: LowerThirdLayer = {
  id: 'prior',
  animation: 'ribbon-gl',
  shownAt: 1000,
  lines: ['Saved previous words', 'નમૂના ભૂમિકા'],
  logo: { media: 'user-logo' },
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
};
const base = initialEngineState();
const state = { ...base, lowerThirdTakeover: { from: prior, at: 2000, toId: 'next' } };

describe('LOW-1: alpha.17 does not receive the new runtime handover field', () => {
  it('strips the predecessor from snapshots without altering the canonical source state', () => {
    const message: EngineMessage = { kind: 'snapshot', version: 1, rev: 7, sentAt: 2020, state };
    const sent = engineForAlpha17Phone(message, state);
    expect(sent.kind).toBe('snapshot');
    if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
    expect(sent.state).not.toHaveProperty('lowerThirdTakeover');
    expect(sent.state.layers).toBe(state.layers);
    expect(sent).toMatchObject({ version: 1, rev: 7, sentAt: 2020 });
    expect(state.lowerThirdTakeover).toEqual({ from: prior, at: 2000, toId: 'next' });
    expect(message.state).toBe(state);
  });

  it('strips takeover and clear ops while retaining unrelated ops and the original revision', () => {
    for (const value of [state.lowerThirdTakeover, null]) {
      const unrelated = { path: ['blackout'], value: true };
      const message: EngineMessage = {
        kind: 'patch',
        version: 1,
        baseRev: 7,
        rev: 8,
        sentAt: 2030,
        ops: [{ path: ['lowerThirdTakeover'], value }, unrelated],
      };
      const sent = engineForAlpha17Phone(message, state);
      expect(sent).toEqual({ ...message, ops: [unrelated] });
      expect(message.ops).toHaveLength(2);
      if (sent.kind !== 'patch') throw new Error('Expected a patch');
      expect(sent.ops[0]).toBe(unrelated);
    }
  });
});
