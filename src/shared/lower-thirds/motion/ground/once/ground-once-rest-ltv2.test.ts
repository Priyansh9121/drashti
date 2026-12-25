import { describe, expect, it } from 'vitest';
import { LT_REST_ONCE_29, ltGroundOnceOn29 } from '../ground-once';
import {
  drawnDigest,
  IDS,
  REDUCED_ALIKE_29,
  REST_PARTS_29,
  REST_PHASES,
  restCases29,
  restJudged29,
  restKey29,
} from '../ground-once-test-kit';

/*
 * sc-ltv2, sweep A108, the owner's (A): the items whose ground is laid once at rest too (LT_REST_ONCE_29), in every
 * movement and phase they draw, on the model in ground-once-test-kit.ts: nothing laid twice that the pass's rules can
 * lay once, and every opaque look drawn exactly as before (restOnceIn). The check is in parts (REST_PARTS_29), a file
 * each, ground-once-rest-<part>-ltv2.test.ts, one test per item, movement, phase and look: as one file it took 21 min
 * alone in a worker, and an item's four movements in one test rastered past its time (plate-slant, 445 s of 300).
 * Each part is the file of its name: the files are the parts (Vite lists them here) and each part checks its own file
 * name, so a part's file gone, renamed or copied, or a part named twice, fails (the lead, 16 Dec night).
 * Not judged here (the lead, 16 Dec evening): Bold's in, out and takeover, every item's, in ground-once-ltv2.test.ts
 * and ground-once-identity-*-ltv2.test.ts; and Bold reduced for the items that draw there exactly as in Calm reduced
 * (REDUCED_ALIKE_29), which is asserted here, so a divergence fails rather than going unjudged.
 */

describe("laid once at rest too: the owner's (A) items", () => {
  it('are items of the sweep', () => {
    for (const id of LT_REST_ONCE_29) expect(IDS).toContain(id);
  });

  it('every part is a file of its own, ground-once-rest-<part>-ltv2.test.ts, and every such file a part', () => {
    // Vite lists the files (it imports none of them here). import.meta.glob is typed in the renderer's project only,
    // and Vite replaces only a call by its full name: the cast goes on import.meta, inside the call.
    interface Glob {
      glob: (pattern: string) => Record<string, unknown>;
    }
    const files = Object.keys((import.meta as unknown as Glob).glob('./ground-once-rest-*-ltv2.test.ts')).map(
      (f) => f.replace(/^\.\/ground-once-rest-(.+)-ltv2\.test\.ts$/u, '$1'),
    );
    expect(files.sort()).toEqual(Object.keys(REST_PARTS_29).sort());
  });

  it('the parts judge each case once: every (A) item, movement, phase and look, less what is judged elsewhere', () => {
    const judged = Object.keys(REST_PARTS_29).flatMap((part) => restCases29(part).map(restKey29));
    expect(new Set(judged).size).toBe(judged.length);
    expect([...judged].sort()).toEqual(restJudged29().map(restKey29).sort());
  });

  for (const id of REDUCED_ALIKE_29)
    it(`${id}, bold reduced: the same scene, frames and pass as in Calm reduced, which judges its ground`, () => {
      expect(LT_REST_ONCE_29.has(id)).toBe(true);
      expect(drawnDigest(id, 'bold', true)).toBe(drawnDigest(id, 'calm', true));
      for (const phase of REST_PHASES)
        expect(ltGroundOnceOn29(id, phase, 'bold', true)).toBe(ltGroundOnceOn29(id, phase, 'calm', true));
    });
});
