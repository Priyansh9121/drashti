/**
 * Cross-item decisions the lead took for the owner (overnight delegation, 15 Dec) on the alpha.29 lifecycles
 * (M29-OWNER-LOOK.md, Part 1). Item tests pin each item; this file pins each shared decision across the items.
 */
import { describe, expect, it } from 'vitest';
import '../kit/index';
import {
  ltEase29,
  ltMotion29,
  ltMotionIds29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
} from '../kit/contract';
import { sampleLtContext29 } from '../kit/conformance';
import { WORD_CROSSFADE_29 } from '../../lifecycle/lower-third-lifecycle-core';
import { DOUBLE_HAIRLINE_OUT } from '../lines/double-hairline';
import { HAIRLINE_CENTRE_OUT } from '../lines/hairline-centre';
import { LCA_OUT_WORD_FADE_MS } from '../kit/lca-common';
import { SPLIT_MEET_OUT } from '../plates/split-meet';
import { TAB_POP_SLIDE_OUT } from '../plates/tab-pop-slide';
import { TICKER_BAND_MOTION, TICKER_BAND_ROLE_CLEAR, tickerBandRect } from '../letters/ticker-band';
import { UNDERLINE_INK_OUT_KEYS, UNDERLINE_INK_OUT_WORD_FADE_MS } from '../letters/underline-ink';

const lifecycles = (): LtMotion29[] =>
  ltMotionIds29()
    .map((id) => ltMotion29(id))
    .filter((m): m is LtMotion29 => m?.kind === 'lifecycle');

/** The bold loop's moving nodes: the peak opacity of every node whose opacity changes during the loop. */
function boldLoopPeak(motion: LtMotion29): number {
  const ctx = sampleLtContext29();
  const seen = new Map<string, number[]>();
  for (let ms = 0; ms <= motion.loopMs; ms += 25) {
    for (const n of motion.frame('still', ms, ctx).nodes ?? []) {
      const list = seen.get(n.id) ?? [];
      list.push(n.opacity ?? 1);
      seen.set(n.id, list);
    }
  }
  let peak = 0;
  for (const ops of seen.values()) {
    if (ops.every((op) => op === ops[0])) continue; // a static part, not a loop highlight
    peak = Math.max(peak, ...ops);
  }
  return peak;
}

describe('D1: one bold loop peak (0.1) for all 23 lifecycles', () => {
  it('the shared number is the JSON loopOpacityMax', () => {
    expect(WORD_CROSSFADE_29.loopOpacityMax).toBe(0.1);
  });

  it('there are 23 lifecycles and no moving loop node in any of them rises above 0.1', () => {
    const all = lifecycles();
    expect(all).toHaveLength(23);
    for (const motion of all) {
      expect({ id: motion.id, over: boldLoopPeak(motion) > 0.1 + 1e-12 }).toEqual({
        id: motion.id,
        over: false,
      });
    }
  });

  it.each([
    'hairline-centre',
    'double-hairline',
    'tab-pop-slide',
    'split-meet',
    'sidebar-rise',
    'corner-brackets',
    'ribbon-left',
    'ribbon-unfold',
  ])('%s (was 0.35 / 0.3) now peaks at exactly 0.1', (id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`not registered: ${id}`);
    expect(boldLoopPeak(motion)).toBeCloseTo(0.1, 12);
  });
});

describe("D2: the lca out words fade over the out track's first key (189 ms, was 420)", () => {
  const LCA: readonly (readonly [string, readonly LtKey29[]])[] = [
    ['hairline-centre', HAIRLINE_CENTRE_OUT],
    ['double-hairline', DOUBLE_HAIRLINE_OUT],
    ['tab-pop-slide', TAB_POP_SLIDE_OUT],
    ['split-meet', SPLIT_MEET_OUT],
  ];
  /** A 1 -> 0 track halfway through its span. */
  const half = 1 - ltEase29(0.5);
  const words = (id: string, ms: number, ctx: LtMotionContext29) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`not registered: ${id}`);
    const native = motion.frame('out', ms, ctx).native;
    return [native?.name?.op, native?.role?.op];
  };

  it.each(LCA)("%s: 189 ms is the out track's first key", (_id, outKeys) => {
    expect(LCA_OUT_WORD_FADE_MS).toBe(189);
    expect(outKeys[1]?.atMs).toBe(LCA_OUT_WORD_FADE_MS);
  });

  it.each(LCA)('%s: bold words fade 1 -> 0 over 0..189 ms, then stay clear', (id) => {
    const ctx = sampleLtContext29();
    expect(words(id, 0, ctx)).toEqual([1, 1]);
    const [name, role] = words(id, 94.5, ctx);
    expect(name).toBeCloseTo(half, 12);
    expect(role).toBeCloseTo(half, 12);
    expect(words(id, 189, ctx)).toEqual([0, 0]);
    expect(words(id, 300, ctx)).toEqual([0, 0]);
    expect(words(id, 420, ctx)).toEqual([0, 0]);
  });

  it.each(LCA)('%s: calm and reduced keep the whole-out fade (unchanged)', (id) => {
    const calm = sampleLtContext29({ movement: 'calm' });
    const [calmName] = words(id, 90, calm);
    expect(calmName).toBeCloseTo(half, 12);
    expect(words(id, 180, calm)).toEqual([0, 0]);
    const reduced = sampleLtContext29({ reduced: true });
    const [reducedName] = words(id, 210, reduced);
    expect(reducedName).toBeCloseTo(half, 12);
    expect(words(id, 420, reduced)).toEqual([0, 0]);
  });
});

describe('ticker-band: the role clears at out value 0.7 (about 63 ms; 0.5 cleared it in about 33 ms)', () => {
  const ctx = sampleLtContext29();
  const at = (ms: number) => {
    const f = TICKER_BAND_MOTION.frame('out', ms, ctx);
    const band = f.nodes?.find((n) => n.id === 'p0');
    return { role: f.native?.role?.op, name: f.native?.name?.op, height: band?.height };
  };

  it('the role fades over the first ~63 ms, then the band narrows into its seam by 189 ms while the name holds', () => {
    expect(TICKER_BAND_ROLE_CLEAR).toBe(0.7);
    const full = tickerBandRect(ctx.box).height;
    expect(at(0)).toEqual({ role: 1, name: 1, height: full });
    // The eased out track reaches 0.7 where ltEase29 is 0.875, at 0.33125 of the first 189 ms span: 62.60625 ms.
    expect(at(33).role).toBeGreaterThan(0);
    expect(at(62).role).toBeGreaterThan(0);
    expect(at(62)).toMatchObject({ name: 1, height: full });
    expect(at(63)).toMatchObject({ role: 0, name: 1 });
    const narrowing = at(120).height ?? NaN;
    expect(narrowing).toBeLessThan(full);
    expect(narrowing).toBeGreaterThan(3);
    expect(at(189)).toEqual({ role: 0, name: 1, height: 3 });
  });
});

describe("D2: underline-ink's out words fade over the out track's first key (189 ms, was 420)", () => {
  const words = (ms: number, ctx: LtMotionContext29) => {
    const motion = ltMotion29('underline-ink');
    if (!motion) throw new Error('not registered: underline-ink');
    const native = motion.frame('out', ms, ctx).native;
    return [native?.name?.op, native?.role?.op];
  };

  it("189 ms is the out track's first key", () => {
    expect(UNDERLINE_INK_OUT_WORD_FADE_MS).toBe(189);
    expect(UNDERLINE_INK_OUT_KEYS[1]?.atMs).toBe(UNDERLINE_INK_OUT_WORD_FADE_MS);
  });

  it('bold words fade 1 -> 0 over 0..189 ms, then stay clear', () => {
    const ctx = sampleLtContext29();
    const half = 1 - ltEase29(0.5);
    expect(words(0, ctx)).toEqual([1, 1]);
    const [name, role] = words(94.5, ctx);
    expect(name).toBeCloseTo(half, 12);
    expect(role).toBeCloseTo(half, 12);
    expect(words(189, ctx)).toEqual([0, 0]);
    expect(words(300, ctx)).toEqual([0, 0]);
    expect(words(420, ctx)).toEqual([0, 0]);
  });

  it('calm keeps the whole-out word fade inside 180 ms and reduced still cuts (unchanged)', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    // Calm 81 ms plays the bold 189 ms of the track: the authored 0.72.
    const [calmName] = words(81, calm);
    expect(calmName).toBeCloseTo(1 - 0.72, 12);
    expect(words(180, calm)).toEqual([0, 0]);
    expect(words(0, sampleLtContext29({ reduced: true }))).toEqual([0, 0]);
  });
});
