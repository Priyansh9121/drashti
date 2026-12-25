import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29 } from '../kit/contract';
import { tabPopSlideMotion as motion } from './tab-pop-slide';

const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('tab-pop-slide lifecycle', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('tab-pop-slide')).toBe(motion);
  });

  it('out contractIntoTab: 0 -> 0.72 (plate gone) -> 1 (tab gone)', () => {
    const f0 = motion.frame('out', 0, ctx);
    expect(f0.native?.panel?.sx).toBe(1);
    expect(f0.native?.accent?.op).toBe(1);
    expect(f0.native?.accent?.sx).toBe(1);
    const f1 = motion.frame('out', 189, ctx);
    expect(f1.native?.panel?.sx).toBeCloseTo(0, 12);
    expect(f1.native?.accent?.op).toBeCloseTo(1, 12);
    expect(f1.native?.accent?.sx).toBeCloseTo(1, 12);
    expect(motion.frame('out', 100, ctx).native?.accent?.sx).toBeLessThan(1);
    expect(motion.frame('out', 100, ctx).native?.accent?.sx).toBeGreaterThan(0.9);
    const f2 = motion.frame('out', 420, ctx);
    expect(f2.native?.accent?.op).toBeCloseTo(0, 12);
    expect(f2.native?.panel?.org).toBe('0% 50%');
    expect(f2.native?.name?.op).toBe(0);
  });

  it('takeover tabConnectionMorph: the ground opens left to right 0 -> 0.75 -> 1, words after', () => {
    const open = (ms: number) => node(motion.frame('takeover', ms, ctx), 'ground')?.clipPath;
    expect(open(0)).toBe('inset(0 100.000% 0 0)');
    expect(open(270)).toBe('inset(0 25.000% 0 0)');
    expect(open(600)).toBe('inset(0 0.000% 0 0)');
    expect(motion.frame('takeover', 270, ctx).native?.name?.op).toBe(0);
    expect(motion.frame('takeover', 600, ctx).native?.name?.op).toBe(1);
    expect(motion.frame('takeover', 0, ctx).native?.accent?.kind).toBe('tab');
    expect(node(motion.frame('takeover', 0, ctx), 'seam')?.opacity).toBeCloseTo(0, 12);
    expect(node(motion.frame('takeover', 600, ctx), 'seam')?.opacity).toBeCloseTo(0, 9);
  });

  it('loop tabPerimeterRelay: one segment, top at the start, left at the end of the cycle', () => {
    const at = (ms: number) => node(motion.frame('still', ms, ctx), 'perimeter');
    expect(at(0)?.opacity).toBe(0);
    expect(at(0)?.dashOffset).toBeLessThan(0.05);
    // 6000: v = 1, last edge fully travelled, dim fades out
    expect(at(6000)?.opacity).toBeCloseTo(0, 9);
    expect(at(12000)?.opacity).toBe(0);
    const mid = at(750);
    expect(mid?.opacity).toBeGreaterThan(0);
    expect(mid?.opacity).toBeLessThanOrEqual(0.1);
    expect(JSON.stringify(motion.frame('still', 12750, ctx))).toBe(
      JSON.stringify(motion.frame('still', 750, ctx)),
    );
  });

  it('calm and reduced', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('out', 180, calm).native?.accent?.op).toBeCloseTo(0, 12);
    expect(node(motion.frame('takeover', 0, calm), 'ground')?.clipPath).toBe('inset(0 0.000% 0 0)');
    expect(node(motion.frame('takeover', 0, calm), 'ground')?.opacity).toBe(0);
    expect(motion.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    const red = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 50, red).fromWords).toBe(0);
    expect(motion.frame('takeover', 50, red).native?.panel).toBeUndefined();
    expect(JSON.stringify(motion.frame('still', 0, red))).toBe(
      JSON.stringify(motion.frame('still', 4000, red)),
    );
  });
});
