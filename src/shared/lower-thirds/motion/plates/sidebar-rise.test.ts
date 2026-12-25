import { describe, expect, it } from 'vitest';
import { ltEase29, ltSample29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtContext29 } from '../kit/conformance';
import { sidebarRise29 } from './sidebar-rise';

// LT-ANIMATION-LIFECYCLES-29.json, item sidebar-rise
const OUT = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.72 },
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
const node = (frame: ReturnType<typeof sidebarRise29.frame>, id: string) =>
  frame.nodes?.find((n) => n.id === id);

describe('sidebar-rise lifecycle', () => {
  it('conforms and keeps its native in', () => {
    expect(ltMotionProblems29(sidebarRise29)).toEqual([]);
    expect(sidebarRise29.owns).toEqual(['out', 'still', 'takeover']);
    expect(sidebarRise29.inMs).toBe(850);
    expect([sidebarRise29.outMs, sidebarRise29.takeoverMs, sidebarRise29.loopMs]).toEqual([420, 600, 12000]);
  });

  it('out drains the ground into the rule at start, mid and end', () => {
    const a = sidebarRise29.frame('out', 0, ctx).native;
    expect(a?.panel?.sx).toBe(1);
    expect(a?.accent?.sy).toBe(1);
    expect(a?.name?.op).toBe(1);
    const mid = sidebarRise29.frame('out', 94.5, ctx).native;
    const v = ltSample29(OUT, 94.5);
    expect(v).toBeCloseTo(0.72 * ltEase29(0.5), 12);
    expect(mid?.accent?.sy).toBeCloseTo(1 - v, 12);
    expect(mid?.panel?.sx).toBeCloseTo(1 - v / 0.72, 12);
    const key = sidebarRise29.frame('out', 189, ctx).native;
    expect(key?.panel?.sx).toBe(0);
    expect(key?.accent?.sy).toBeCloseTo(0.28, 12);
    expect(key?.name?.op).toBe(0);
    const end = sidebarRise29.frame('out', 420, ctx).native;
    expect(end?.accent?.sy).toBe(0);
  });

  it('keeps an opaque word ground only where the draining panel no longer covers', () => {
    const f = sidebarRise29.frame('out', 94.5, ctx);
    const panelRight = ctx.box.width * (1 - ltSample29(OUT, 94.5) / 0.72);
    const g = node(f, 'nameGround');
    expect(g?.x).toBeGreaterThanOrEqual(panelRight - 1e-9);
    expect(sidebarRise29.frame('out', 0, ctx).nodes?.find((n) => n.id === 'nameGround')?.opacity).toBe(0.9);
  });

  it('takeover grows the rule and ground, then crossfades the words', () => {
    const w = ctx.box.width;
    expect(node(sidebarRise29.frame('takeover', 0, ctx), 'toPanel')?.width).toBe(0);
    expect(node(sidebarRise29.frame('takeover', 270, ctx), 'toPanel')?.width).toBeCloseTo(w * 0.8, 9);
    expect(node(sidebarRise29.frame('takeover', 600, ctx), 'toPanel')?.width).toBe(w);
    const t300 = sidebarRise29.frame('takeover', 300, ctx);
    expect(t300.fromWords).toBe(1);
    expect(t300.native?.name?.op).toBe(0);
    const t560 = sidebarRise29.frame('takeover', 560, ctx);
    expect(t560.native?.name?.op).toBe(1);
    expect(sidebarRise29.frame('takeover', 600, ctx).fromWords).toBe(0);
    // the same samples the JSON gives
    expect(ltSample29(TAKEOVER, 270)).toBe(0.8);
  });

  it('takeover rule height morphs from the outgoing band height (ctx.from)', () => {
    const from = { ...ctx.box, height: ctx.box.height / 2 };
    const f0 = sidebarRise29.frame('takeover', 0, { ...ctx, from });
    expect(f0.native?.accent?.sy).toBeCloseTo(0.5, 12);
    expect(sidebarRise29.frame('takeover', 600, { ...ctx, from }).native?.accent?.sy).toBe(1);
  });

  it('loops a dim dash along the rule and foot, unseen at the ends, within the calm cap', () => {
    expect(node(sidebarRise29.frame('still', 0, ctx), 'trace')?.opacity).toBe(0);
    expect(node(sidebarRise29.frame('still', 12000, ctx), 'trace')?.opacity).toBe(0);
    expect(node(sidebarRise29.frame('still', 6000, ctx), 'trace')?.opacity).toBe(0);
    expect(node(sidebarRise29.frame('still', 9000, ctx), 'trace')?.opacity).toBe(0);
    const v = ltSample29(LOOP, 3000);
    const peak = node(sidebarRise29.frame('still', 3000, ctx), 'trace');
    expect(peak?.opacity).toBeCloseTo(0.1 * Math.min(1, 8 * v, 8 * (1 - v)), 12);
    expect(peak?.dashOffset).toBeCloseTo(-(0.06 + 0.88 * v - 0.06), 12);
    // calm: the same track over 24000 ms, at most 0.1
    const calm = node(sidebarRise29.frame('still', 6000, { ...ctx, movement: 'calm' }), 'trace');
    expect(calm?.opacity).toBeCloseTo(0.1 * Math.min(1, 8 * v, 8 * (1 - v)), 12);
  });

  it('calm takeover is a 250 ms word crossfade; reduced is a cut with no loop', () => {
    const calm = { ...ctx, movement: 'calm' as const };
    expect(sidebarRise29.frame('takeover', 250, calm).native?.name?.op).toBe(1);
    expect(sidebarRise29.frame('takeover', 250, calm).fromWords).toBe(0);
    expect(node(sidebarRise29.frame('takeover', 100, calm), 'toPanel')?.opacity).toBe(0);
    const reduced = { ...ctx, reduced: true };
    const cut = sidebarRise29.frame('takeover', 10, reduced);
    expect(cut.native?.name?.op).toBe(1);
    expect(cut.fromWords).toBe(0);
    expect(JSON.stringify(sidebarRise29.frame('still', 0, reduced))).toBe(
      JSON.stringify(sidebarRise29.frame('still', 6000, reduced)),
    );
  });
});
