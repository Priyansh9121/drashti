import { describe, expect, it } from 'vitest';
import {
  drewAndStill,
  LT_DRAWN_BEFORE_MS,
  LT_GONE_MS,
  LT_GONE_NO_CHIP_MS,
  ltGoneWaitMs,
  ltNoAnswerLine,
  ltStallLine,
} from '../../tests/e2e/flash-lt-stall';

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

describe('before each lower third, each screen has drawn and is still (O72: GA29l’s Windows flash-29-calm:39)', () => {
  it('waits for a first frame, black or not, then 500 ms with no new one, up to 20 s', () => {
    expect(LT_DRAWN_BEFORE_MS).toBe(20_000);
    // Never drew: a renderer stalled from the start.
    expect(drewAndStill(null, 50_000, 500)).toBe(false);
    // Drew, and still drawing.
    expect(drewAndStill(10_000, 10_499, 500)).toBe(false);
    expect(drewAndStill(10_000, 10_500, 500)).toBe(true);
    // A screen at rest sends no new frame: its last, long ago, is what it shows.
    expect(drewAndStill(10_000, 90_000, 500)).toBe(true);
  });
});

describe('a gone wait that ends with no answer from its page (O72, evidence only: GA29l’s flash-29-reduced:68)', () => {
  it('says the page answered nothing, and when its last frame came', () => {
    expect(ltNoAnswerLine('flash-29-reduced.spec.ts:68', 'tier 2', 'hall', 'no', 30_012, 31_870)).toBe(
      'P_EVIDENCE_V1 LT-STALL flash-29-reduced.spec.ts:68 tier 2 on the hall: no answer 30012 ms after its out, its last frame 31870 ms ago, chip no',
    );
    expect(ltNoAnswerLine('flash-29-calm.spec.ts:39', 'tier 1', 'stream', 'no', 30_000, null)).toBe(
      'P_EVIDENCE_V1 LT-STALL flash-29-calm.spec.ts:39 tier 1 on the stream: no answer 30000 ms after its out, no frame ever, chip no',
    );
  });
});
