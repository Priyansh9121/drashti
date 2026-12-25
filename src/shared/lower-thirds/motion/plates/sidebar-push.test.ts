import { describe, expect, it } from 'vitest';
import { ltSample29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  sidebarPush,
  SIDEBAR_PUSH_KEYS as K,
  SIDEBAR_PUSH_LOOP_MS,
  SIDEBAR_PUSH_PARTS,
  SIDEBAR_PUSH_SHA256,
} from './sidebar-push';

const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof sidebarPush.frame>, id: string) => f.nodes?.find((n) => n.id === id);
const pts = (s: string | undefined) =>
  (s ?? '').split(' ').map((p) => p.split(',').map(Number) as [number, number]);

describe('sidebar-push', () => {
  it('conforms', () => {
    expect(ltMotionProblems29(sidebarPush)).toEqual([]);
    expect(ltMotionProblems29(sidebarPush, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(SIDEBAR_PUSH_SHA256.startsWith('68b04dce')).toBe(true);
  });

  it('in: plane turn, depth, spine, words follow the JSON at start/mid/end', () => {
    for (const ms of [0, 190, 380, 540, 700]) {
      const f = sidebarPush.frame('in', ms, ctx);
      expect(node(f, 'p2')?.opacity).toBeCloseTo(ltSample29(K.in.p2Opacity, ms), 9);
      expect(node(f, 'p0')?.transform).toBe(`scale(1, ${String(ltSample29(K.in.p0ScaleY, ms))})`);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(K.in.name, ms), 9);
      expect(f.native?.role?.op).toBeCloseTo(ltSample29(K.in.role, ms), 9);
      expect(f.native?.accent?.op).toBe(0);
      expect(f.native?.flare?.op).toBe(0);
    }
    expect(sidebarPush.frame('in', 0, ctx).native?.name?.op).toBe(0);
    expect(sidebarPush.frame('in', 700, ctx).native?.role?.op).toBe(1);
    const box = sampleLtBox29();
    const hinge = SIDEBAR_PUSH_PARTS.p1.x * box.width;
    const start = pts(node(sidebarPush.frame('in', 0, ctx), 'p1')?.points);
    const end = pts(node(sidebarPush.frame('in', 380, ctx), 'p1')?.points);
    expect(node(sidebarPush.frame('in', 700, ctx), 'p1')?.points).toBe(
      node(sidebarPush.frame('in', 380, ctx), 'p1')?.points,
    );
    // level: the plane's four corners are the authored rect
    expect(end[0]?.[0]).toBeCloseTo(hinge, 6);
    expect(end[1]?.[0]).toBeCloseTo(box.width, 6);
    // turned: hinge edge fixed, far edge nearer the hinge in x than when levelclipped, never past the band
    expect(start[0]?.[0]).toBeCloseTo(hinge, 6);
    for (const [x, y] of start) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(box.width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(box.height);
    }
    expect(start.join()).not.toBe(end.join());
  });

  it('out: narrows to the far edge, spine fades, words fade', () => {
    for (const ms of [0, 100, 210, 320, 420]) {
      const f = sidebarPush.frame('out', ms, ctx);
      expect(node(f, 'p0')?.opacity).toBeCloseTo(ltSample29(K.out.p0Opacity, ms), 9);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(K.out.name, ms), 9);
      expect(f.native?.role?.op).toBeCloseTo(ltSample29(K.out.role, ms), 9);
    }
    const box = sampleLtBox29();
    const at = (ms: number) => pts(node(sidebarPush.frame('out', ms, ctx), 'p1')?.points);
    expect(at(0)[0]?.[0]).toBeCloseTo(SIDEBAR_PUSH_PARTS.p1.x * box.width, 6);
    expect(at(320)[1]?.[0]).toBeCloseTo(box.width, 6);
    const w320 = (at(320)[1]?.[0] ?? 0) - (at(320)[0]?.[0] ?? 0);
    expect(w320).toBeCloseTo(0.04 * SIDEBAR_PUSH_PARTS.p1.width * box.width, 6);
    expect(at(420)[0]?.[0]).toBeCloseTo(box.width, 6);
  });

  it('takeover: edge morphs from ctx.from, plane turns -30 to 0, words cross', () => {
    const from = { ...sampleLtBox29(), width: 800, height: 150 };
    const c = sampleLtContext29({ from });
    const own = SIDEBAR_PUSH_PARTS.p0;
    const p0 = (ms: number) => node(sidebarPush.frame('takeover', ms, c), 'p0');
    expect(p0(0)?.x).toBeCloseTo(own.x * 800, 9);
    expect(p0(0)?.height).toBeCloseTo(own.height * 150, 9);
    expect(p0(300)?.x).toBeCloseTo(own.x * 1100, 9);
    expect(p0(600)?.height).toBeCloseTo(own.height * 208, 9);
    for (const ms of [0, 150, 300, 450, 600]) {
      const f = sidebarPush.frame('takeover', ms, c);
      expect(f.fromWords).toBeCloseTo(ltSample29(K.takeover.fromWords, ms), 9);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(K.takeover.toWords, ms), 9);
    }
    expect(sidebarPush.frame('takeover', 0, c).fromWords).toBe(1);
    expect(sidebarPush.frame('takeover', 600, c).fromWords).toBe(0);
    // no ctx.from: morphs from its own geometry (the edge never moves)
    expect(node(sidebarPush.frame('takeover', 0, ctx), 'p0')?.x).toBeCloseTo(own.x * 1100, 9);
  });

  it('still: loop follows the JSON, wraps, and returns to the first frame', () => {
    for (const ms of [0, 3000, 6000, 9000]) {
      const f = sidebarPush.frame('still', ms, ctx);
      expect(node(f, 'p0')?.opacity).toBeCloseTo(ltSample29(K.loop.p0Opacity, ms), 9);
    }
    expect(JSON.stringify(sidebarPush.frame('still', SIDEBAR_PUSH_LOOP_MS, ctx))).toBe(
      JSON.stringify(sidebarPush.frame('still', 0, ctx)),
    );
    expect(node(sidebarPush.frame('still', 0, ctx), 'p0-sheen')?.opacity).toBe(0);
    expect(node(sidebarPush.frame('still', 6000, ctx), 'p0-sheen')?.opacity).toBeGreaterThan(0);
  });

  it('calm caps ornaments at 0.1 and uses 250/180; reduced is landed, cut, no loop', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    for (const ms of [0, 125, 250]) {
      const f = sidebarPush.frame('in', ms, calm);
      for (const n of f.nodes ?? []) expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    }
    expect(sidebarPush.frame('in', 250, calm).native?.role?.op).toBe(1);
    expect(sidebarPush.frame('out', 180, calm).native?.name?.op).toBe(0);
    const reduced = sampleLtContext29({ reduced: true });
    expect(sidebarPush.frame('in', 0, reduced).native?.name?.op).toBe(1);
    expect(sidebarPush.frame('takeover', 0, reduced).fromWords).toBe(0);
  });
});
