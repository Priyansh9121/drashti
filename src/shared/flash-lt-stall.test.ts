import { describe, expect, it } from 'vitest';
import { LT_GONE_MS, LT_GONE_NO_CHIP_MS, ltGoneWaitMs, ltStallLine } from '../../tests/e2e/flash-lt-stall';

describe('how long a flash-29 lower third may take to be gone after its out (the lead’s ruling, 17 Dec)', () => {
  it('waits up to Main’s warming allowance with no graphics chip, and 10 s everywhere else', () => {
    expect(LT_GONE_MS).toBe(10_000);
    // Main's warming allowance, 30 s today.
    expect(LT_GONE_NO_CHIP_MS).toBe(30_000);
    expect(ltGoneWaitMs('no')).toBe(LT_GONE_NO_CHIP_MS);
    for (const chip of ['yes', 'unknown', undefined] as const) expect(ltGoneWaitMs(chip)).toBe(LT_GONE_MS);
  });

  it('says a wait past 10 s, and nothing for one within it', () => {
    // A renderer frozen 13.4 s on a software GPU: the wait passes there, and says so.
    expect(ltStallLine('flash-29-lower-thirds.spec.ts:14', 'slide-left-steady', 'hall', 'no', 13_412)).toBe(
      'P_EVIDENCE_V1 LT-STALL flash-29-lower-thirds.spec.ts:14 slide-left-steady on the hall: gone 13412 ms after its out (over 10000), chip no',
    );
    expect(ltStallLine('flash-29-calm.spec.ts:21', 'tier 1', 'stream', 'no', LT_GONE_MS)).toBeNull();
    expect(ltStallLine('flash-29-calm.spec.ts:21', 'tier 1', 'stream', 'yes', 0)).toBeNull();
  });
});
