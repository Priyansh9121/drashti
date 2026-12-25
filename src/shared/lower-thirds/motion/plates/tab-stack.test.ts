import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { tabStack29 as motion } from './tab-stack';

const ctx = sampleLtContext29();
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const n = f.nodes?.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};
const at = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, c = ctx) => motion.frame(phase, ms, c);
// Part geometry on the 1100 x 208 sample band: p1 x .72 y .04 w .12 h .52; p0 x .66 y 0 w .24 h .04.
const STRIP = { x: 792, y: 8.32, w: 132, h: 108.16 };

describe('tab-stack', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('tab-stack')).toBe(motion);
    expect([motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs]).toEqual([700, 420, 600, 12000]);
  });

  it('in: strip scaleY 0 -> 1 by 360 from the slot, top edge opacity 0 -> 1 by 100, stop scaleX 200..480', () => {
    expect(node(at('in', 0), 'p1').height).toBe(0);
    expect(node(at('in', 0), 'p1').y).toBeCloseTo(STRIP.y, 9);
    const mid = node(at('in', 180), 'p1').height ?? 0;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(STRIP.h);
    expect(node(at('in', 360), 'p1').height).toBeCloseTo(STRIP.h, 9);
    expect(node(at('in', 700), 'p1').height).toBeCloseTo(STRIP.h, 9);
    expect(node(at('in', 0), 'p0').opacity).toBe(0);
    expect(node(at('in', 100), 'p0').opacity).toBe(1);
    expect(node(at('in', 200), 'p2').x2).toBe(node(at('in', 200), 'p2').x1);
    expect(node(at('in', 480), 'p2').x2).toBeCloseTo(0.55 * 1100 + 0.4 * 1100, 9);
    expect(at('in', 240).native?.name?.op).toBe(0);
    expect(at('in', 500).native?.name?.op).toBe(1);
    expect(at('in', 300).native?.role?.op).toBe(0);
    expect(at('in', 560).native?.role?.op).toBe(1);
    expect(at('in', 0).native?.accent?.op).toBe(0);
  });

  it('out: strip retracts through its slot (translate -24, clip to 1), stop fades 240..420', () => {
    expect(node(at('out', 0), 'p1').height).toBeCloseTo(STRIP.h, 9);
    expect(node(at('out', 340), 'p1').height).toBe(0);
    expect(node(at('out', 420), 'p1').height).toBe(0);
    for (const ms of [60, 120, 200, 300])
      expect(node(at('out', ms), 'p1').y ?? 0).toBeGreaterThanOrEqual(STRIP.y - 1e-9);
    expect(node(at('out', 240), 'p2').opacity).toBe(1);
    expect(node(at('out', 420), 'p2').opacity).toBe(0);
    expect(at('out', 0).native?.name?.op).toBe(1);
    expect(at('out', 140).native?.name?.op).toBe(0);
    expect(at('out', 160).native?.role?.op).toBe(0);
  });

  it('takeover: slot bounds morph from the outgoing, incoming strip scaleY 100..380, words cross', () => {
    const from = { ...sampleLtBox29(), width: 800, height: 150 };
    const c = sampleLtContext29({ from });
    expect(node(at('takeover', 0, c), 'p0').x).toBeCloseTo(0.66 * 800, 9);
    expect(node(at('takeover', 280, c), 'p0').x).toBeCloseTo(0.66 * 1100, 9);
    expect(node(at('takeover', 100, c), 'p1').height).toBe(0);
    expect(node(at('takeover', 380, c), 'p1').height).toBeCloseTo(STRIP.h, 9);
    expect(at('takeover', 300, c).fromWords).toBe(1);
    expect(at('takeover', 600, c).fromWords).toBe(0);
    expect(at('takeover', 560, c).native?.name?.op).toBe(1);
  });

  it('still loop: edge highlight 0 -> 1 -> 0 with opacity 0.08 / 0.2 / 0.08; reduced = landed (no highlight)', () => {
    expect(node(at('still', 0), 'p1-edge').opacity).toBe(0.08);
    expect(node(at('still', 6000), 'p1-edge').opacity).toBeCloseTo(0.2, 12);
    expect(node(at('still', 6000), 'p1-edge').y2).toBeCloseTo(STRIP.y + STRIP.h, 9);
    expect(node(at('still', 0), 'p1-edge').y1).toBeCloseTo(STRIP.y, 9);
    expect(node(at('still', 12000), 'p1-edge').opacity).toBe(0.08);
    const reduced = sampleLtContext29({ reduced: true });
    expect(node(at('still', 6000, reduced), 'p1-edge').opacity).toBe(0);
    expect(node(at('takeover', 50, reduced), 'p1').height).toBeCloseTo(STRIP.h, 9);
  });

  it('calm: ornament opacity capped at 0.1 and on the calm lengths', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    const f = at('in', 250, calm);
    for (const n of f.nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    expect(node(f, 'p1').height).toBeCloseTo(STRIP.h, 9);
    expect(node(at('out', 180, calm), 'p1').height).toBe(0);
    expect(node(at('still', 12000, calm), 'p1-edge').opacity).toBeCloseTo(0.1, 12);
  });
});
