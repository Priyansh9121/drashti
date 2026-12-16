import { describe, expect, it } from 'vitest';
import { LT_REST_ONCE_29, ltGroundOnceOn29 } from './ground-once';
import { changedBy, ctxFor, IDS, LOOK_NAMES, PHASES, twiceIn } from './ground-once-test-kit';

/*
 * sc-ltv2, sweep A108, the owner's (A): the items whose ground is laid once at rest too (LT_REST_ONCE_29), in every
 * movement and phase they draw, on the model in ground-once-test-kit.ts: nothing laid twice that the pass's rules can
 * lay once, and every opaque look drawn exactly as before.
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
    it(`${id}: its still and every phase, Bold, Calm and Reduced: nothing laid twice that could be once, every opaque look as before`, () => {
      const twice: string[] = [];
      const changed: string[] = [];
      for (const [movement, reduced] of MOVEMENTS) {
        const ctx = ctxFor(movement, reduced);
        const tag = `${movement}${reduced ? ' reduced' : ''}`;
        for (const t of twiceIn(id, ctx, ALL, (phase) => ltGroundOnceOn29(id, phase, movement, reduced)))
          twice.push(`${tag} ${t}`);
        for (const c of changedBy(id, ctx, ALL, LOOK_NAMES)) changed.push(`${tag} ${c}`);
      }
      expect(twice).toEqual([]);
      expect(changed).toEqual([]);
    }, 300_000);
});
