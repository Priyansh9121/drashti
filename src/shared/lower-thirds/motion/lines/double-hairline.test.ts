import { describe, expect, it } from 'vitest';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltMotion29, type LtLineBox29 } from '../kit/contract';

const ZERO = { x: 0, y: 0, width: 0, height: 0 };
import { doubleHairlineMotion as motion } from './double-hairline';

const ctx = sampleLtContext29();
const line0 = (b: { lines: readonly LtLineBox29[] }): LtLineBox29 =>
  b.lines[0] ?? { rect: ZERO, words: [], graphemes: [] };
const line1 = (b: { lines: readonly LtLineBox29[] }): LtLineBox29 => b.lines[1] ?? line0(b);
const node = (f: ReturnType<typeof motion.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('double-hairline lifecycle', () => {
  it('conforms and registers', () => {
    expect(ltMotionProblems29(motion)).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(motion, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('double-hairline')).toBe(motion);
  });

  it('out zipToCorners: 0 -> 0.7 (zip done) -> 1 (caps gone)', () => {
    const f0 = motion.frame('out', 0, ctx);
    expect(f0.native?.accent?.sx).toBe(1);
    expect(f0.native?.flare?.sx).toBe(1);
    expect(node(f0, 'capUpper')?.opacity).toBe(1);
    const f1 = motion.frame('out', 189, ctx);
    expect(f1.native?.accent?.sx).toBeCloseTo(0, 12);
    expect(node(f1, 'capUpper')?.opacity).toBeCloseTo(1, 12);
    const f2 = motion.frame('out', 420, ctx);
    expect(f2.native?.accent?.org).toBe('0% 50%');
    expect(f2.native?.flare?.org).toBe('100% 50%');
    expect(node(f2, 'capLower')?.opacity).toBeCloseTo(0, 12);
    expect(f2.native?.name?.op).toBe(0);
  });

  it('takeover railBoundsMorph carries the outgoing rails to the incoming ones', () => {
    const own = motion.frame('takeover', 600, ctx);
    expect(own.native?.accent?.y).toBeCloseTo(-46, 9);
    expect(own.native?.flare?.y).toBeCloseTo(46, 9);
    const b = sampleLtBox29();
    const nameRect = { x: 48, y: 60, width: 420, height: 92 };
    const from = { ...b, lines: [{ ...line0(b), rect: nameRect }, line1(b)] };
    const f = (ms: number) => motion.frame('takeover', ms, sampleLtContext29({ from }));
    // the outgoing line centre is 36 px lower: the rails start 36 px lower than the landed ones
    expect(f(0).native?.accent?.y).toBeCloseTo(-46 + 36, 9);
    expect(f(270).native?.accent?.y).toBeCloseTo(-46 + 36 * (1 - 0.72), 9);
    expect(f(600).native?.accent?.y).toBeCloseTo(-46, 9);
    expect(f(0).native?.name?.op).toBe(0);
    expect(f(600).native?.name?.op).toBe(1);
  });

  it('loop counterphaseHighlights: opposite directions', () => {
    const at = (ms: number) => motion.frame('still', ms, ctx);
    expect(node(at(0), 'dashUpper')?.dashOffset).toBeCloseTo(-0, 9);
    expect(node(at(0), 'dashUpper')?.opacity).toBe(0);
    expect(node(at(6000), 'dashUpper')?.dashOffset).toBeCloseTo(-(1 - 0.06), 9);
    expect(node(at(6000), 'dashLower')?.dashOffset).toBeCloseTo(0, 9);
    expect(node(at(12000), 'dashUpper')?.dashOffset).toBeCloseTo(0, 9);
    expect(JSON.stringify(at(13000))).toBe(JSON.stringify(at(1000)));
  });

  it('calm crossfades and stays under the loop cap; reduced is a cut with no loop', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    expect(motion.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    const peak = Math.max(
      ...[2000, 6000, 12000, 18000].map((ms) =>
        Math.max(...(motion.frame('still', ms, calm).nodes ?? []).map((n) => n.opacity ?? 0)),
      ),
    );
    expect(peak).toBeLessThanOrEqual(0.1 + 1e-9);
    const red = sampleLtContext29({ reduced: true });
    expect(motion.frame('takeover', 100, red).fromWords).toBe(0);
    expect(JSON.stringify(motion.frame('still', 0, red))).toBe(
      JSON.stringify(motion.frame('still', 5000, red)),
    );
  });
});
