import { describe, expect, it } from 'vitest';
import { ltSample29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { ribbonUnfold29 } from './ribbon-unfold';

// LT-ANIMATION-LIFECYCLES-29.json, item ribbon-unfold
const OUT = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.76 },
  { atMs: 420, value: 1 },
];
const TAKEOVER = [
  { atMs: 0, value: 0 },
  { atMs: 270, value: 0.8 },
  { atMs: 600, value: 1 },
];
const LOOP = [
  { atMs: 0, value: 0 },
  { atMs: 6000, value: 1 },
  { atMs: 12000, value: 0 },
];
const ctx = sampleLtContext29();
type Frame = ReturnType<typeof ribbonUnfold29.frame>;
const node = (f: Frame, id: string) => f.nodes?.find((n) => n.id === id);

describe('ribbon-unfold lifecycle', () => {
  it('conforms and keeps its native in', () => {
    expect(ltMotionProblems29(ribbonUnfold29)).toEqual([]);
    expect(ribbonUnfold29.owns).toEqual(['out', 'still', 'takeover']);
    expect(ribbonUnfold29.inMs).toBe(850);
    expect([ribbonUnfold29.outMs, ribbonUnfold29.takeoverMs, ribbonUnfold29.loopMs]).toEqual([
      420, 600, 12000,
    ]);
  });

  it('out folds to the leading edge, which fades as a low-opacity line', () => {
    const a = ribbonUnfold29.frame('out', 0, ctx).native;
    expect(a?.panel?.sx).toBe(1);
    expect(a?.panel?.op).toBe(1);
    const k = ribbonUnfold29.frame('out', 189, ctx).native;
    expect(ltSample29(OUT, 189)).toBe(0.76);
    expect(k?.panel?.sx).toBeCloseTo(0.06, 12);
    expect(k?.panel?.op).toBeCloseTo(0.3, 12);
    expect(k?.accent?.op).toBeCloseTo(0.3, 12);
    const m = ribbonUnfold29.frame('out', 94.5, ctx).native;
    expect(m?.panel?.sx).toBeGreaterThan(0.06);
    expect(m?.panel?.sx).toBeLessThan(1);
    expect(ribbonUnfold29.frame('out', 420, ctx).native?.panel?.op).toBe(0);
  });

  it('takeover unfolds a new plane from the narrow edge while the leading edge stays', () => {
    const w = ctx.box.width;
    const at = (ms: number) => ribbonUnfold29.frame('takeover', ms, ctx);
    expect(node(at(0), 'toPanel')?.width).toBeCloseTo(0.06 * w, 9);
    expect(ltSample29(TAKEOVER, 270)).toBe(0.8);
    expect(node(at(270), 'toPanel')?.width).toBeCloseTo(w * (0.06 + 0.94 * 0.8), 9);
    expect(node(at(600), 'toPanel')?.width).toBe(w);
    expect(node(at(600), 'edge')?.opacity).toBe(0);
    expect(at(270).native?.accent?.op).toBe(1);
    expect(at(300).fromWords).toBe(1);
    expect(at(560).native?.name?.op).toBe(1);
    expect(at(600).fromWords).toBe(0);
  });

  it('loops a reflection up the thickness edge, returning unseen', () => {
    expect(node(ribbonUnfold29.frame('still', 0, ctx), 'thickness')?.opacity).toBe(0);
    expect(node(ribbonUnfold29.frame('still', 8000, ctx), 'thickness')?.opacity).toBe(0);
    const v = ltSample29(LOOP, 3000);
    const n = node(ribbonUnfold29.frame('still', 3000, ctx), 'thickness');
    expect(n?.opacity).toBeCloseTo(0.1 * Math.min(1, 8 * v, 8 * (1 - v)), 12);
    expect(n?.dashOffset).toBeCloseTo(-0.88 * v, 12);
  });

  it('calm takeover crossfades words only; reduced cuts and does not loop', () => {
    const calm = { ...ctx, movement: 'calm' as const };
    expect(ribbonUnfold29.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    expect(node(ribbonUnfold29.frame('takeover', 100, calm), 'toPanel')?.opacity).toBe(0);
    const reduced = { ...ctx, reduced: true };
    expect(ribbonUnfold29.frame('takeover', 5, reduced).fromWords).toBe(0);
    expect(JSON.stringify(ribbonUnfold29.frame('still', 1, reduced))).toBe(
      JSON.stringify(ribbonUnfold29.frame('still', 4000, reduced)),
    );
  });
});
