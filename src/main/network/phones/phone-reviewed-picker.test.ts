import { describe, expect, it } from 'vitest';
import type { EngineMessage } from '../../../shared/engine/protocol';
import { type EngineState, initialEngineState, type LowerThirdLayer } from '../../../shared/engine/state';
import { LOWER_THIRD_29_IDS } from '../../../shared/lower-thirds/lower-third';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { engineForAlpha17Phone, engineForAlpha18Phone } from './phone-lower-third-motion';

/*
 * sc-picker (15 Dec 2026): a lower third an operator made with one of the 48 reviewed alpha.29 animations, on a phone
 * or tablet page still running older code. The ruling (3c5d36643, 2d257bbf6, ca72e1e2c): every one of the 48 goes to
 * both older pages as the whole-box Fade ('fade-steady'), coming in and going out, up and going, in a snapshot and in
 * a patch; its words, look and logo go as they are.
 */

const layer = (animation: string, outAnimation?: string): LowerThirdLayer => ({
  id: 'picked',
  lines: ['Placeholder name', 'નમૂના ભૂમિકા'],
  look: { ...DEFAULT_LOWER_THIRD_LOOK, accent: '#c8a24a' },
  where: 'both',
  animation,
  ...(outAnimation === undefined ? {} : { outAnimation }),
  logo: { media: 'placeholder-logo' },
  shownAt: 1000,
});
const stateOf = (up: LowerThirdLayer | null, off: LowerThirdLayer | null): EngineState => {
  const base = initialEngineState();
  return {
    ...base,
    layers: { ...base.layers, lowerThird: up },
    lowerThirdOff: off ? { layer: off, at: 2000 } : null,
  };
};
const PAGES = [
  ['alpha.17', engineForAlpha17Phone],
  ['alpha.18', engineForAlpha18Phone],
] as const;

describe('the 48 reviewed animations on an older phone page', () => {
  it.each([...LOWER_THIRD_29_IDS])(
    '%s: the whole-box Fade in and out, up and going, snapshot and patch',
    (id) => {
      for (const [page, project] of PAGES) {
        for (const [made, expected] of [
          [layer(id), layer('fade-steady')],
          [layer(id, id), layer('fade-steady', 'fade-steady')],
          [layer('slide-left-steady', id), layer('slide-left-steady', 'fade-steady')],
        ] as const) {
          const state = stateOf(made, made);
          const snapshot: EngineMessage = { kind: 'snapshot', version: 1, rev: 3, sentAt: 0, state };
          const sent = project(snapshot, state);
          if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
          expect(sent.state.layers.lowerThird, `${page} up`).toEqual(expected);
          expect(sent.state.lowerThirdOff, `${page} going`).toEqual({ layer: expected, at: 2000 });
          const patch: EngineMessage = {
            kind: 'patch',
            version: 1,
            baseRev: 2,
            rev: 3,
            sentAt: 0,
            ops: [
              { path: ['layers', 'lowerThird'], value: made },
              { path: ['lowerThirdOff'], value: state.lowerThirdOff },
            ],
          };
          expect(project(patch, state), `${page} patch`).toEqual({
            ...patch,
            ops: [
              { path: ['layers', 'lowerThird'], value: expected },
              { path: ['lowerThirdOff'], value: { layer: expected, at: 2000 } },
            ],
          });
          // What the operator made is unchanged: only what goes to that page is.
          expect(made.lines).toEqual(['Placeholder name', 'નમૂના ભૂમિકા']);
        }
      }
    },
  );
});
