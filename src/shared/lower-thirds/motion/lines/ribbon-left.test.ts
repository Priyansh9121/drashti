import { describe, expect, it } from 'vitest';
import { ltSample29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { ribbonLeft29 } from './ribbon-left';

// LT-ANIMATION-LIFECYCLES-29.json, item ribbon-left
const OUT = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.65 },
  { atMs: 420, value: 1 },
];
const TAKEOVER = [
  { atMs: 0, value: 0 },
  { atMs: 270, value: 0.7 },
  { atMs: 600, value: 1 },
];
const LOOP = [
  { atMs: 0, value: 0 },
  { atMs: 6000, value: 1 },
  { atMs: 12000, value: 0 },
];
const ctx = sampleLtContext29();
type Frame = ReturnType<typeof ribbonLeft29.frame>;
const node = (f: Frame, id: string) => f.nodes?.find((n) => n.id === id);

describe('ribbon-left lifecycle', () => {
  it('conforms and keeps its native in', () => {
    expect(ltMotionProblems29(ribbonLeft29)).toEqual([]);
    expect(ribbonLeft29.owns).toEqual(['out', 'still', 'takeover']);
    expect(ribbonLeft29.inMs).toBe(850);
    expect([ribbonLeft29.outMs, ribbonLeft29.takeoverMs, ribbonLeft29.loopMs]).toEqual([420, 600, 12000]);
  });

  it('out curls the tail back to a strip, which disappears last', () => {
    const start = ribbonLeft29.frame('out', 0, ctx);
    expect(start.native?.panel?.sx).toBe(1);
    expect(start.native?.panel?.op).toBe(1);
    expect(node(start, 'roll')?.opacity).toBe(0);
    const key = ribbonLeft29.frame('out', 189, ctx);
    expect(ltSample29(OUT, 189)).toBe(0.65);
    expect(key.native?.panel?.sx).toBeCloseTo(12 / ctx.box.width, 12);
    expect(key.native?.panel?.op).toBe(1);
    expect(key.native?.name?.op).toBe(0);
    expect(node(key, 'roll')?.opacity).toBe(1);
    const mid = ribbonLeft29.frame('out', 94.5, ctx);
    expect(mid.native?.panel?.sx).toBeGreaterThan(12 / ctx.box.width);
    expect(mid.native?.panel?.sx).toBeLessThan(1);
    const late = ribbonLeft29.frame('out', 300, ctx);
    expect(late.native?.panel?.op).toBeGreaterThan(0);
    expect(late.native?.panel?.op).toBeLessThan(1);
    expect(ribbonLeft29.frame('out', 420, ctx).native?.panel?.op).toBe(0);
  });

  it('out keeps the opaque word ground only past the curling edge', () => {
    const f = ribbonLeft29.frame('out', 94.5, ctx);
    const right = ctx.box.width * (f.native?.panel?.sx ?? 0);
    expect(node(f, 'nameGround')?.x).toBeGreaterThanOrEqual(right - 1e-9);
  });

  it('takeover exchanges the surface across a travelling seam', () => {
    const w = ctx.box.width;
    expect(node(ribbonLeft29.frame('takeover', 0, ctx), 'toPanel')?.width).toBe(0);
    expect(node(ribbonLeft29.frame('takeover', 0, ctx), 'seam')?.opacity).toBe(0);
    const k = ribbonLeft29.frame('takeover', 270, ctx);
    expect(ltSample29(TAKEOVER, 270)).toBe(0.7);
    expect(node(k, 'toPanel')?.width).toBeCloseTo(0.7 * w, 9);
    expect(node(k, 'seam')?.x1).toBeCloseTo(0.7 * w, 9);
    expect(k.native?.panel?.cl).toBe('inset(0 0 0 70.000%)');
    const end = ribbonLeft29.frame('takeover', 600, ctx);
    expect(node(end, 'toPanel')?.width).toBe(w);
    expect(node(end, 'seam')?.opacity).toBe(0);
    expect(ribbonLeft29.frame('takeover', 300, ctx).fromWords).toBe(1);
    expect(ribbonLeft29.frame('takeover', 560, ctx).native?.name?.op).toBe(1);
  });

  it('loops a dim highlight along the ribbon edge, returning unseen', () => {
    expect(node(ribbonLeft29.frame('still', 0, ctx), 'edgeLight')?.opacity).toBe(0);
    expect(node(ribbonLeft29.frame('still', 9000, ctx), 'edgeLight')?.opacity).toBe(0);
    const v = ltSample29(LOOP, 3000);
    const n = node(ribbonLeft29.frame('still', 3000, ctx), 'edgeLight');
    expect(n?.opacity).toBeCloseTo(0.1 * Math.min(1, 8 * v, 8 * (1 - v)), 12);
    expect(n?.dashOffset).toBeCloseTo(-(0.9 * v), 12);
    const calm = node(ribbonLeft29.frame('still', 6000, { ...ctx, movement: 'calm' }), 'edgeLight');
    expect(calm?.opacity).toBeLessThanOrEqual(0.1);
  });

  it('calm takeover crossfades words only; reduced cuts and does not loop', () => {
    const calm = { ...ctx, movement: 'calm' as const };
    expect(ribbonLeft29.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    expect(node(ribbonLeft29.frame('takeover', 100, calm), 'toPanel')?.opacity).toBe(0);
    const reduced = { ...ctx, reduced: true };
    expect(ribbonLeft29.frame('takeover', 5, reduced).fromWords).toBe(0);
    expect(JSON.stringify(ribbonLeft29.frame('still', 1, reduced))).toBe(
      JSON.stringify(ribbonLeft29.frame('still', 4000, reduced)),
    );
  });
});
