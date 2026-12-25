import { describe, expect, it } from 'vitest';
import { ltEase29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { swapSlide29 as m } from './swap-slide';

const ctx = sampleLtContext29();
const calm = sampleLtContext29({ movement: 'calm' });
const mid = (a: number, b: number) => a + (b - a) * ltEase29(0.5);
const node = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, id: string, c = ctx) =>
  m.frame(phase, ms, c).nodes?.find((n) => n.id === id);
const W = 1100;
const H = 208;
const vLen = (ms: number, phase: 'in' | 'out' = 'in') => {
  const n = node(phase, ms, 'p0');
  return (n?.y2 ?? 0) - (n?.y1 ?? 0);
};
const hLen = (ms: number) => {
  const n = node('in', ms, 'p1');
  return (n?.x2 ?? 0) - (n?.x1 ?? 0);
};

describe('swap-slide', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, calm)).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ reduced: true }))).toEqual([]);
  });

  it('in: p0 scaleY 0->1 (0..240), p1 scaleX 0->1 (120..420), joint opacity (200..460), words', () => {
    expect(vLen(0)).toBe(0);
    expect(vLen(240)).toBeCloseTo(0.94 * H, 9);
    expect(vLen(120)).toBeCloseTo(0.94 * H * mid(0, 1), 9);
    expect(hLen(120)).toBe(0);
    expect(hLen(420)).toBeCloseTo(0.96 * W, 9);
    expect(hLen(270)).toBeCloseTo(0.96 * W * mid(0, 1), 9);
    expect(node('in', 200, 'p2')?.opacity).toBe(0);
    expect(node('in', 330, 'p2')?.opacity).toBeCloseTo(mid(0, 1), 12);
    expect(node('in', 460, 'p2')?.opacity).toBe(1);
    expect(node('in', 700, 'p2')?.x).toBeCloseTo(0.16 * W, 9);
    const n = (ms: number) => m.frame('in', ms, ctx).native;
    expect(n(240)?.name?.op).toBe(0);
    expect(n(500)?.name?.op).toBe(1);
    expect(n(300)?.role?.op).toBe(0);
    expect(n(560)?.role?.op).toBe(1);
    expect(n(370)?.name?.op).toBeCloseTo(mid(0, 1), 12);
    expect(n(0)?.accent?.op).toBe(0);
    expect(n(0)?.flare?.op).toBe(0);
  });

  it('out: joint splits (0..220), p0 erases (100..340), p1 erases (180..420), words fade', () => {
    expect(node('out', 0, 'p2')?.opacity).toBe(1);
    expect(node('out', 0, 'p2-d0')?.opacity).toBe(0);
    const d = (ms: number) => node('out', ms, 'p2-d0');
    const centre = 0.225 * W;
    expect(((d(0)?.x1 ?? 0) + (d(0)?.x2 ?? 0)) / 2).toBeCloseTo(centre, 9);
    expect(((d(220)?.x1 ?? 0) + (d(220)?.x2 ?? 0)) / 2).toBeCloseTo(centre + 24, 9);
    expect(node('out', 220, 'p2')?.opacity).toBe(0);
    expect(node('out', 100, 'p0')?.dashOffset).toBeCloseTo(0, 12);
    expect(node('out', 340, 'p0')?.dashOffset).toBeCloseTo(-1, 12);
    expect(node('out', 340, 'p0')?.opacity).toBe(0);
    expect(node('out', 220, 'p0')?.dashOffset).toBeCloseTo(-mid(0, 1), 12);
    expect(node('out', 180, 'p1')?.dashOffset).toBeCloseTo(0, 12);
    expect(node('out', 420, 'p1')?.dashOffset).toBeCloseTo(-1, 12);
    const n = (ms: number) => m.frame('out', ms, ctx).native;
    expect(n(0)?.name?.op).toBe(1);
    expect(n(140)?.name?.op).toBe(0);
    expect(n(160)?.role?.op).toBe(0);
    expect(n(80)?.role?.op).toBeCloseTo(mid(1, 0), 12);
    expect(vLen(0, 'out')).toBeCloseTo(0.94 * H, 9);
  });

  it('still: branch highlights alternate over 12000, glow 0.1..0.18; Reduced holds', () => {
    expect(node('still', 0, 'p2-glow')?.opacity).toBe(0.1);
    expect(node('still', 6000, 'p2-glow')?.opacity).toBe(0.18);
    expect(node('still', 12000, 'p2-glow')?.opacity).toBe(0.1);
    expect(node('still', 3000, 'p2-glow')?.opacity).toBeCloseTo(mid(0.1, 0.18), 12);
    expect(node('still', 0, 'p0-b')?.opacity).toBe(0);
    expect(node('still', 6000, 'p1-b')?.opacity).toBe(0);
    expect(node('still', 300, 'p0-b')?.opacity ?? 0).toBeGreaterThan(0);
    expect(JSON.stringify(m.frame('still', 12000, ctx))).toBe(JSON.stringify(m.frame('still', 0, ctx)));
    const r = sampleLtContext29({ reduced: true });
    expect(node('still', 3000, 'p2-glow', r)?.opacity).toBe(0);
    expect(node('in', 0, 'p0', r)?.y2).toBeCloseTo(0.96 * H, 9);
  });

  it('takeover: joint boundsMorph from ctx.from (0..280), lines draw (100..420), words cross', () => {
    const from = { ...sampleLtBox29(), width: 800, height: 160 };
    const c = sampleLtContext29({ from });
    const t = (ms: number, id: string) => m.frame('takeover', ms, c).nodes?.find((x) => x.id === id);
    expect(t(0, 'p2')?.x).toBeCloseTo(0.16 * 800, 9);
    expect(t(0, 'p2')?.width).toBeCloseTo(0.13 * 800, 9);
    expect(t(280, 'p2')?.x).toBeCloseTo(0.16 * W, 9);
    expect(t(600, 'p2')?.height).toBeCloseTo(0.16 * H, 9);
    expect(t(140, 'p2')?.x).toBeCloseTo(0.16 * 800 + (0.16 * W - 0.16 * 800) * ltEase29(0.5), 9);
    expect(t(100, 'p0')?.dashOffset).toBe(1);
    expect(t(420, 'p1')?.dashOffset).toBe(0);
    expect(t(260, 'p0')?.dashOffset).toBeCloseTo(1 - mid(0, 1), 12);
    const f = (ms: number) => m.frame('takeover', ms, c);
    expect(f(0).fromWords).toBe(1);
    expect(f(300).fromWords).toBe(1);
    expect(f(600).fromWords).toBe(0);
    expect(f(0).native?.name?.op).toBe(0);
    expect(f(560).native?.name?.op).toBe(1);
    expect(f(430).native?.role?.op).toBeCloseTo(mid(0, 1), 12);
    expect(m.frame('takeover', 100, sampleLtContext29({ reduced: true })).fromWords).toBe(0);
    expect(m.frame('takeover', 0, ctx).nodes?.find((x) => x.id === 'p2')?.x).toBeCloseTo(0.16 * W, 9);
  });

  it('calm: crossfade 250 in / 180 out, ornaments at most 0.1', () => {
    expect(m.frame('in', 0, calm).native?.name?.op).toBe(0);
    expect(m.frame('in', 250, calm).native?.name?.op).toBe(1);
    expect(m.frame('out', 180, calm).native?.role?.op).toBe(0);
    expect(node('in', 250, 'p2', calm)?.opacity).toBe(0.1);
    expect(node('in', 250, 'p0', calm)?.opacity).toBe(0.1);
    expect(m.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(node('still', 6000, 'p2-glow', calm)?.opacity).toBeCloseTo(0.1, 12);
  });
});
