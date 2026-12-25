import { describe, expect, it } from 'vitest';
import { ltSample29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { cornerBrackets29 } from './corner-brackets';

// LT-ANIMATION-LIFECYCLES-29.json, item corner-brackets
const OUT = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.8 },
  { atMs: 420, value: 1 },
];
const LOOP = [
  { atMs: 0, value: 0 },
  { atMs: 6000, value: 1 },
  { atMs: 12000, value: 0 },
];
const ctx = sampleLtContext29();
type Frame = ReturnType<typeof cornerBrackets29.frame>;
const node = (f: Frame, id: string) => f.nodes?.find((n) => n.id === id);
const FULL_TL =
  'polygon(0.000px 0.000px, 58.000px 0.000px, 58.000px 5.000px, 5.000px 5.000px, 5.000px 58.000px, 0.000px 58.000px)';

describe('corner-brackets lifecycle', () => {
  it('conforms and keeps its native in', () => {
    expect(ltMotionProblems29(cornerBrackets29)).toEqual([]);
    expect(cornerBrackets29.owns).toEqual(['out', 'still', 'takeover']);
    expect(cornerBrackets29.inMs).toBe(850);
    expect([cornerBrackets29.outMs, cornerBrackets29.takeoverMs, cornerBrackets29.loopMs]).toEqual([
      420, 600, 12000,
    ]);
  });

  it('out erases the strokes back to the corners, end points last', () => {
    const a = cornerBrackets29.frame('out', 0, ctx);
    expect(a.native?.accent?.cl).toBe(FULL_TL);
    expect(a.native?.accent?.kind).toBe('bracket-tl');
    expect(a.native?.flare?.kind).toBe('bracket-br');
    expect(node(a, 'tipTlX')?.opacity).toBe(0);
    const k = cornerBrackets29.frame('out', 189, ctx);
    expect(ltSample29(OUT, 189)).toBe(0.8);
    // erase complete at the 0.8 key: arms are gone, the detached end points remain
    expect(k.native?.accent?.cl).toContain('polygon(0.000px 0.000px, 0.000px 0.000px');
    expect(node(k, 'tipTlX')?.opacity).toBe(1);
    expect(k.native?.name?.op).toBe(0);
    const m = cornerBrackets29.frame('out', 94.5, ctx);
    expect(m.native?.accent?.cl).not.toBe(FULL_TL);
    expect(node(m, 'tipBrY')?.opacity).toBe(1);
    const end = cornerBrackets29.frame('out', 420, ctx);
    expect(node(end, 'tipTlX')?.opacity).toBe(0);
    expect(node(end, 'tipBrX')?.opacity).toBe(0);
  });

  it('takeover keeps the corners anchored and interpolates arm lengths', () => {
    const small = { ...ctx.box, width: 80, height: 60 };
    const withFrom = { ...ctx, from: small };
    // from arms: min(58, 0.45 * 80) = 36 x, min(58, 0.45 * 60) = 27 y; to arms 58 (sample band)
    const t0 = cornerBrackets29.frame('takeover', 0, withFrom).native?.accent?.cl;
    expect(t0).toContain('36.000px 0.000px');
    expect(t0).toContain('0.000px 27.000px');
    expect(cornerBrackets29.frame('takeover', 600, withFrom).native?.accent?.cl).toBe(FULL_TL);
    // no outgoing geometry: morph from its own, i.e. stay put
    expect(cornerBrackets29.frame('takeover', 0, ctx).native?.accent?.cl).toBe(FULL_TL);
    expect(cornerBrackets29.frame('takeover', 300, ctx).fromWords).toBe(1);
    expect(cornerBrackets29.frame('takeover', 560, ctx).native?.name?.op).toBe(1);
    expect(cornerBrackets29.frame('takeover', 600, ctx).fromWords).toBe(0);
  });

  it('loops a dim dash round the open contours, returning unseen', () => {
    expect(node(cornerBrackets29.frame('still', 0, ctx), 'traceTl')?.opacity).toBe(0);
    expect(node(cornerBrackets29.frame('still', 8000, ctx), 'traceBr')?.opacity).toBe(0);
    const v = ltSample29(LOOP, 3000);
    const f = cornerBrackets29.frame('still', 3000, ctx);
    const o = 0.1 * Math.min(1, 8 * v, 8 * (1 - v));
    expect(node(f, 'traceTl')?.opacity).toBeCloseTo(o, 12);
    expect(node(f, 'traceBr')?.opacity).toBeCloseTo(o, 12);
    expect(node(f, 'traceTl')?.dashOffset).toBeCloseTo(-0.86 * v, 12);
    const calm = node(cornerBrackets29.frame('still', 3000, { ...ctx, movement: 'calm' }), 'traceTl');
    expect(calm?.opacity).toBeLessThanOrEqual(0.1);
  });

  it('calm takeover crossfades words only; reduced cuts and does not loop', () => {
    const calm = { ...ctx, movement: 'calm' as const };
    expect(cornerBrackets29.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    const reduced = { ...ctx, reduced: true };
    expect(cornerBrackets29.frame('takeover', 5, reduced).fromWords).toBe(0);
    expect(JSON.stringify(cornerBrackets29.frame('still', 1, reduced))).toBe(
      JSON.stringify(cornerBrackets29.frame('still', 4000, reduced)),
    );
  });
});
