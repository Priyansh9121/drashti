import { describe, expect, it } from 'vitest';
import { ltEase29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { tickerFlapPoints, tickerIn29 as m, TICKER_FLAP_PERSPECTIVE_PX } from './ticker-in';

const ctx = sampleLtContext29();
const calm = sampleLtContext29({ movement: 'calm' });
const mid = (a: number, b: number) => a + (b - a) * ltEase29(0.5);
const node = (phase: 'in' | 'out' | 'still' | 'takeover', ms: number, id: string, c = ctx) =>
  m.frame(phase, ms, c).nodes?.find((n) => n.id === id);
const flat = (id: 'p0' | 'p1') => m.scene(ctx).find((n) => n.id === `${id}-0`)?.rest.points;

describe('ticker-in', () => {
  it('conforms to the contract', () => {
    expect(ltMotionProblems29(m)).toEqual([]);
    expect(ltMotionProblems29(m, calm)).toEqual([]);
    expect(ltMotionProblems29(m, sampleLtContext29({ reduced: true }))).toEqual([]);
  });

  it('has one flap pair per role word and a seam', () => {
    const ids = m.scene(ctx).map((n) => n.id);
    expect(ids).toEqual(['p0-0', 'p1-0', 'p0-1', 'p1-1', 'p2', 'p2-h']);
    expect(sampleLtBox29().lines[1]?.words).toHaveLength(2);
  });

  it('in: flap rotations -70->0 (0..220) and 70->0 (100..380); words, seam per keys', () => {
    expect(node('in', 0, 'p0-0')?.points).toBe(
      tickerFlapPoints(48, 218, 0.73 * 208, 0.6 * 208, -70, TICKER_FLAP_PERSPECTIVE_PX),
    );
    expect(node('in', 0, 'p0-0')?.points).not.toBe(flat('p0'));
    expect(node('in', 220, 'p0-0')?.points).toBe(flat('p0'));
    expect(node('in', 700, 'p1-0')?.points).toBe(flat('p1'));
    expect(node('in', 100, 'p1-0')?.points).not.toBe(flat('p1'));
    expect(node('in', 380, 'p1-0')?.points).toBe(flat('p1'));
    expect(node('in', 110, 'p0-0')?.points).toBe(
      tickerFlapPoints(
        48,
        218,
        0.73 * 208,
        0.6 * 208,
        -70 + 70 * ltEase29(110 / 220),
        TICKER_FLAP_PERSPECTIVE_PX,
      ),
    );
    expect(node('in', 0, 'p2')?.opacity).toBe(0);
    expect(node('in', 150, 'p2')?.opacity).toBeCloseTo(mid(0, 1), 12);
    expect(node('in', 300, 'p2')?.opacity).toBe(1);
    const n = (ms: number) => m.frame('in', ms, ctx).native;
    expect(n(0)?.name?.op).toBe(0);
    expect(n(240)?.name?.op).toBe(0);
    expect(n(370)?.name?.op).toBeCloseTo(mid(0, 1), 12);
    expect(n(500)?.name?.op).toBe(1);
    expect(n(300)?.role?.op).toBe(0);
    expect(n(430)?.role?.op).toBeCloseTo(mid(0, 1), 12);
    expect(n(560)?.role?.op).toBe(1);
    expect(n(0)?.accent?.op).toBe(0);
    expect(n(0)?.flare?.op).toBe(0);
  });

  it('out: p0 scaleY 1->0 (80..300), p1 down 10px (80..300), seam scaleX 1->0 (180..420)', () => {
    const h = (ms: number) => {
      const p = node('out', ms, 'p0-0')?.points ?? '';
      const ys = p.split(' ').map((c) => Number(c.split(',')[1]));
      return (ys[2] ?? 0) - (ys[0] ?? 0);
    };
    expect(h(80)).toBeCloseTo(0.13 * 208, 3);
    expect(h(300)).toBeCloseTo(0, 3);
    expect(h(190)).toBeCloseTo(0.13 * 208 * mid(1, 0), 1);
    const ly = (ms: number) => Number((node('out', ms, 'p1-0')?.points ?? '').split(' ')[3]?.split(',')[1]);
    expect(ly(80)).toBeCloseTo(0.73 * 208, 3);
    expect(ly(300)).toBeCloseTo(0.73 * 208 + 10, 3);
    const w = (ms: number) => {
      const p = node('out', ms, 'p2');
      return (p?.x2 ?? 0) - (p?.x1 ?? 0);
    };
    expect(w(180)).toBeCloseTo(1100, 6);
    expect(w(420)).toBeCloseTo(0, 6);
    expect(w(300)).toBeCloseTo(1100 * mid(1, 0), 6);
    const n = (ms: number) => m.frame('out', ms, ctx).native;
    expect(n(0)?.name?.op).toBe(1);
    expect(n(140)?.name?.op).toBe(0);
    expect(n(160)?.role?.op).toBe(0);
    expect(n(70)?.name?.op).toBeCloseTo(mid(1, 0), 12);
  });

  it('still: highlight travels the seam 0->1->0 over 12000, opacity 0.1..0.2; Reduced holds', () => {
    expect(node('still', 0, 'p2-h')?.opacity).toBe(0.1);
    expect(node('still', 6000, 'p2-h')?.opacity).toBe(0.2);
    expect(node('still', 12000, 'p2-h')?.opacity).toBe(0.1);
    expect(node('still', 3000, 'p2-h')?.opacity).toBeCloseTo(mid(0.1, 0.2), 12);
    expect(node('still', 12000, 'p2-h')?.dashOffset).toBe(node('still', 0, 'p2-h')?.dashOffset);
    expect(node('still', 0, 'p2-h')?.dashOffset).toBeCloseTo(0, 12);
    expect(node('still', 6000, 'p2-h')?.dashOffset).toBeCloseTo(-0.86, 12);
    const r = sampleLtContext29({ reduced: true });
    expect(node('still', 0, 'p2-h', r)?.opacity).toBe(0);
    expect(JSON.stringify(m.frame('still', 3000, r))).toBe(JSON.stringify(m.frame('still', 0, r)));
    expect(m.frame('in', 0, r).native?.name?.op).toBe(1);
    expect(node('in', 0, 'p0-0', r)?.points).toBe(flat('p0'));
  });

  it('takeover: seam bounds morph from ctx.from words, to-flaps -40/40 -> 0, words cross at 300..600', () => {
    const from = {
      ...sampleLtBox29(),
      lines: [
        ...sampleLtBox29().lines.slice(0, 1),
        {
          rect: { x: 100, y: 128, width: 100, height: 56 },
          words: [{ x: 100, y: 128, width: 100, height: 56 }],
          graphemes: [],
        },
      ],
    };
    const c = sampleLtContext29({ from });
    const t = (ms: number, id: string) => m.frame('takeover', ms, c).nodes?.find((x) => x.id === id);
    expect(t(0, 'p0-0')?.points).toBe(
      tickerFlapPoints(100, 200, 0.73 * 208, 0.6 * 208, -40, TICKER_FLAP_PERSPECTIVE_PX),
    );
    expect(t(300, 'p0-0')?.points).toBe(flat('p0'));
    expect(t(600, 'p1-0')?.points).toBe(flat('p1'));
    const e = ltEase29(80 / 300);
    expect(t(80, 'p1-0')?.points).toBe(
      tickerFlapPoints(
        100 + (48 - 100) * e,
        100 + (48 - 100) * e + (100 + (170 - 100) * e),
        0.73 * 208,
        0.86 * 208,
        40,
        TICKER_FLAP_PERSPECTIVE_PX,
      ),
    );
    const f = (ms: number) => m.frame('takeover', ms, c);
    expect(f(0).fromWords).toBe(1);
    expect(f(300).fromWords).toBe(1);
    expect(f(600).fromWords).toBe(0);
    expect(f(450).fromWords).toBeCloseTo(mid(1, 0), 12);
    expect(f(0).native?.name?.op).toBe(0);
    expect(f(300).native?.name?.op).toBe(0);
    expect(f(560).native?.name?.op).toBe(1);
    expect(m.frame('takeover', 100, sampleLtContext29({ reduced: true })).fromWords).toBe(0);
  });

  it('calm: crossfade 250 in / 180 out, ornament at most 0.1, no highlight above 0.1', () => {
    const nIn = (ms: number) => m.frame('in', ms, calm);
    expect(nIn(0).native?.name?.op).toBe(0);
    expect(nIn(250).native?.name?.op).toBe(1);
    expect(m.frame('out', 180, calm).native?.role?.op).toBe(0);
    expect(node('in', 250, 'p2', calm)?.opacity).toBe(0.1);
    expect(node('in', 250, 'p0-0', calm)?.points).toBe(flat('p0'));
    expect(node('still', 12000, 'p2-h', calm)?.opacity).toBeCloseTo(0.1, 12);
    expect(m.frame('takeover', 250, calm).fromWords).toBe(0);
  });
});
