import { describe, expect, it } from 'vitest';
import { ltEase29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { tabFlipMotion as motion } from './tab-flip';

// Keyframes are LT-ANIMATION-LIFECYCLES-29.json tab-flip: out 0/189/420 -> 0/0.7/1, takeover 0/270/600 -> 0/0.8/1,
// loop 0/6000/12000 -> 0/1/0, words from 1/1/0 @0/300/600, to 0/0/1 @0/300/560.
const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('tab-flip lifecycle', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(motion.owns).toEqual(['out', 'still', 'takeover']);
    expect([motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([420, 600, 12000]);
  });

  it('out peels then hinges: start, 189 ms key, mid, end', () => {
    const start = motion.frame('out', 0, ctx);
    expect(start.native?.panel?.cl).toBe('inset(0 0.000% 0 0)');
    expect(start.native?.accent?.r).toBeCloseTo(0, 9);
    expect(start.native?.name?.op).toBe(1);
    const key = motion.frame('out', 189, ctx);
    expect(key.native?.panel?.cl).toBe('inset(0 100.000% 0 0)');
    expect(key.native?.accent?.op).toBe(1);
    const mid = motion.frame('out', 94.5, ctx);
    expect(mid.native?.panel?.cl).toBe(`inset(0 ${(100 * ltEase29(0.5)).toFixed(3)}% 0 0)`);
    const end = motion.frame('out', 420, ctx);
    expect(end.native?.accent?.r).toBeCloseTo(-90, 9);
    expect(end.native?.accent?.op).toBeCloseTo(0, 9);
    expect(end.native?.name?.op).toBe(0);
  });

  it('takeover: hinge face exchange and the shared word crossfade', () => {
    const start = motion.frame('takeover', 0, ctx);
    expect(node(start, 'p2')?.opacity).toBe(0);
    expect(node(start, 'p1')?.opacity).toBe(1);
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);
    expect(node(start, 'p0')?.points).toBe('-46,0 -12,0 -12,208 -46,208');
    const key = motion.frame('takeover', 270, ctx);
    expect(node(key, 'p2')?.opacity).toBe(0.8);
    expect(key.fromWords).toBeCloseTo(1, 9);
    const mid = motion.frame('takeover', 300, ctx);
    expect(mid.fromWords).toBe(1);
    expect(mid.native?.name?.op).toBe(0);
    const late = motion.frame('takeover', 560, ctx);
    expect(late.native?.name?.op).toBe(1);
    const end = motion.frame('takeover', 600, ctx);
    expect(node(end, 'p2')?.opacity).toBe(1);
    expect(end.fromWords).toBe(0);
    expect(end.native?.accent?.op).toBe(1);
    expect(node(end, 'p0')?.opacity).toBe(0);
    // morphs from the outgoing plate size
    const small = sampleLtContext29({ from: { ...ctx.box, width: 500, height: 100 } });
    expect(node(motion.frame('takeover', 0, small), 'p2')?.width).toBe(500);
    expect(node(motion.frame('takeover', 600, small), 'p2')?.width).toBe(1100);
  });

  it('loop: under one degree, dim, wraps on 12000; reduced is landed', () => {
    const start = motion.frame('still', 0, ctx);
    expect(start.native?.accent?.r).toBe(0);
    expect(node(start, 'p3')?.opacity).toBe(0);
    const peak = motion.frame('still', 6000, ctx);
    expect(peak.native?.accent?.r).toBeCloseTo(0.8, 9);
    expect(Math.abs(peak.native?.accent?.r ?? 9)).toBeLessThan(1);
    const mid = motion.frame('still', 3000, ctx);
    expect(node(mid, 'p3')?.opacity).toBeGreaterThan(0);
    expect(node(mid, 'p3')?.opacity).toBeLessThanOrEqual(0.1);
    expect(motion.frame('still', 12000, ctx).native?.accent?.r).toBe(0);
    expect(JSON.stringify(motion.frame('still', 15000, ctx))).toBe(
      JSON.stringify(motion.frame('still', 3000, ctx)),
    );
    const reduced = sampleLtContext29({ reduced: true });
    expect(node(motion.frame('still', 3000, reduced), 'p3')?.opacity).toBe(0);
    const cut = motion.frame('takeover', 10, reduced);
    expect(cut.native?.name?.op).toBe(1);
    expect(cut.fromWords).toBe(0);
  });

  it('calm takeover is a 250 ms crossfade of the same word keys', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('takeover', 125, calm).fromWords).toBe(1);
    expect(motion.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(motion.frame('takeover', 250, calm).native?.name?.op).toBe(1);
  });
});
