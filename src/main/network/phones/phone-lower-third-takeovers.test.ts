import { describe, expect, it } from 'vitest';
import { initialEngineState, type LowerThirdLayer } from '../../../shared/engine/state';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { engineForAlpha17Phone, engineForAlpha18Phone } from './phone-lower-third-motion';

const layer = (id: string, shownAt: number): LowerThirdLayer => ({
  id,
  animation: 'slide-left-steady',
  shownAt,
  lines: ['Placeholder name', 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
});
const takeovers = [
  { from: layer('second', 1100), at: 1200, toId: 'third' },
  { from: layer('first', 1000), at: 1100, toId: 'second' },
];
const base = initialEngineState();

describe('a page still running older code is sent no list of Takes', () => {
  for (const [name, project] of [
    ['alpha.17', engineForAlpha17Phone],
    ['alpha.18 to 28', engineForAlpha18Phone],
  ] as const) {
    it(`${name}: a snapshot (up, and just hidden) without it, the engine's state unchanged`, () => {
      for (const state of [
        { ...base, lowerThirdTakeovers: takeovers },
        {
          ...base,
          lowerThirdOff: { layer: layer('third', 1200), at: 1300 },
          lowerThirdTakeover: null,
          lowerThirdTakeovers: takeovers,
        },
      ]) {
        const message: EngineMessage = { kind: 'snapshot', version: 1, rev: 7, sentAt: 2020, state };
        const sent = project(message, state);
        if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
        expect(sent.state).not.toHaveProperty('lowerThirdTakeovers');
        expect(sent.state).not.toHaveProperty('lowerThirdTakeover');
        expect(sent).toMatchObject({ version: 1, rev: 7, sentAt: 2020 });
        expect(state.lowerThirdTakeovers).toBe(takeovers);
        expect(message.state).toBe(state);
      }
    });

    it(`${name}: its ops dropped, every other op and the revision kept`, () => {
      const state = { ...base, lowerThirdTakeovers: takeovers };
      for (const value of [takeovers, null]) {
        const unrelated = { path: ['blackout'], value: true };
        const message: EngineMessage = {
          kind: 'patch',
          version: 1,
          baseRev: 7,
          rev: 8,
          sentAt: 2030,
          ops: [{ path: ['lowerThirdTakeovers'], value }, unrelated],
        };
        const sent = project(message, state);
        expect(sent).toEqual({ ...message, ops: [unrelated] });
        expect(message.ops).toHaveLength(2);
      }
    });
  }
});
