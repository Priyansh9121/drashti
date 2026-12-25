import { afterAll, describe, expect, it } from 'vitest';
import { KIT_SAMPLES_29, restCases29, restKey29, restOnceIn } from '../ground-once-test-kit';

/*
 * sc-ltv2, sweep A108, the owner's (A): one part of the rest check (REST_PARTS_29 in ground-once-test-kit.ts). See
 * ground-once-rest-ltv2.test.ts for the whole check and why it is in parts.
 */
const PART = 'bold-outline-moving';

describe(`laid once at rest too: the owner's (A) items, part ${PART}`, () => {
  it('is the part its file names (a copy under another name, or a part named twice, fails here)', () => {
    expect(import.meta.url.split('/').pop()).toBe(`ground-once-rest-${PART}-ltv2.test.ts`);
  });
  for (const c of restCases29(PART))
    it(`${restKey29(c)}: nothing laid twice that could be once, the same opaque picture`, () => {
      const { twice, changed } = restOnceIn(c.id, c.in.movement, c.in.reduced, c.phase, c.look);
      expect(twice).toEqual([]);
      expect(changed).toEqual([]);
    }, 300_000);
  afterAll(() => {
    const { drawn, reused } = KIT_SAMPLES_29;
    console.log(
      `rest part ${PART}: ${String(drawn)} samples drawn, ${String(reused)} reused (identical to an earlier one)`,
    );
  });
});
