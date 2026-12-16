import { describe, expect, it } from 'vitest';
import { changedBy, ctxFor, IDS, LOOK_NAMES, motionOf, PHASES } from './ground-once-test-kit';

/*
 * sc-ltv2, sweep A108 (the lead's (B)): the pass changes no opaque look's picture. Every item's Bold in, out and
 * takeover, drawn on the model in ground-once-test-kit.ts with the pass and without, in each plate look.
 * One test per item, phase it owns and look, each with its own time: one per item (all its phases and looks) ran
 * past 120 s for plate-slant on a loaded Mac, and GitHub's runner is slower. The same frames, looks and cells.
 */

describe('an opaque look draws exactly what it drew (sweep A108, (B))', () => {
  for (const id of IDS)
    for (const phase of PHASES.filter((p) => motionOf(id).owns.includes(p)))
      for (const look of LOOK_NAMES)
        it(`${id}: ${phase}, the ${look} look: the same picture with the pass as without`, () => {
          expect(changedBy(id, ctxFor('bold'), [phase], [look])).toEqual([]);
        }, 120_000);
});
