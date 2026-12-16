import { describe, expect, it } from 'vitest';
import { changedBy, ctxFor, IDS, LOOK_NAMES, PHASES } from './ground-once-test-kit';

/*
 * sc-ltv2, sweep A108 (the lead's (B)): the pass changes no opaque look's picture. Every item's Bold in, out and
 * takeover, drawn on the model in ground-once-test-kit.ts with the pass and without, in each plate look.
 */

describe('an opaque look draws exactly what it drew (sweep A108, (B))', () => {
  for (const id of IDS)
    it(`${id}: in, out and takeover, in every plate look: the same picture with the pass as without`, () => {
      expect(changedBy(id, ctxFor('bold'), PHASES, LOOK_NAMES)).toEqual([]);
    }, 120_000);
});
