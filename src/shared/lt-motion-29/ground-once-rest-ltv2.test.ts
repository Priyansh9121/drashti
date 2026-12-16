import { describe, expect, it } from 'vitest';
import { LT_REST_ONCE_29, ltGroundOnceOn29 } from './ground-once';
import { changedBy, ctxFor, IDS, LOOK_NAMES, PHASES, twiceIn } from './ground-once-test-kit';

/*
 * sc-ltv2, sweep A108, the owner's (A): the items whose ground is laid once at rest too (LT_REST_ONCE_29), in every
 * movement and phase they draw, on the model in ground-once-test-kit.ts: nothing laid twice that the pass's rules can
 * lay once, and every opaque look drawn exactly as before. One test per item and movement: an item's four movements
 * in one test rastered past its time on a busy machine (plate-slant, 445 s of 300).
 */

const MOVEMENTS = [
  ['bold', false],
  ['calm', false],
  ['bold', true],
  ['calm', true],
] as const;
const ALL = ['still', ...PHASES] as const;

describe("laid once at rest too: the owner's (A) items, in every movement", () => {
  it('are items of the sweep', () => {
    for (const id of LT_REST_ONCE_29) expect(IDS).toContain(id);
  });
  for (const id of LT_REST_ONCE_29)
    for (const [movement, reduced] of MOVEMENTS) {
      const tag = `${movement}${reduced ? ' reduced' : ''}`;
      it(`${id}, ${tag}: its still and every phase: nothing laid twice that could be once, every opaque look as before`, () => {
        const ctx = ctxFor(movement, reduced);
        const twice = twiceIn(id, ctx, ALL, (phase) => ltGroundOnceOn29(id, phase, movement, reduced));
        const changed = changedBy(id, ctx, ALL, LOOK_NAMES);
        expect(twice.map((t) => `${tag} ${t}`)).toEqual([]);
        expect(changed.map((c) => `${tag} ${c}`)).toEqual([]);
      }, 300_000);
    }
});
