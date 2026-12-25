import { describe, expect, it } from 'vitest';
import { changedBy, ctxFor, IDS, LOOK_NAMES, motionOf, PHASES } from '../ground-once-test-kit';

/*
 * sc-ltv2, sweep A108 (the lead's (B)): the pass changes no opaque look's picture.
 * Every item's Bold in, drawn on the model in ground-once-test-kit.ts with the pass and without,
 * in the square plate look, one test per item. The sweep is one file per plate look and phase
 * (ground-once-identity-<look>-<phase>-ltv2.test.ts, twelve in all), so it runs on every worker: as one
 * file it took 235 s of GitHub's unit step. The same frames, looks and cells.
 */

describe('an opaque look draws exactly what it drew (sweep A108, (B)): the square look, in', () => {
  it('the twelve files sweep every plate look and every phase', () => {
    expect(LOOK_NAMES).toEqual(['square', 'outline', 'glass', 'moving']);
    expect(PHASES).toEqual(['in', 'out', 'takeover']);
  });

  for (const id of IDS.filter((i) => motionOf(i).owns.includes('in')))
    it(`${id}: in, the square look: the same picture with the pass as without`, () => {
      expect(changedBy(id, ctxFor('bold'), ['in'], ['square'])).toEqual([]);
    }, 120_000);
});
