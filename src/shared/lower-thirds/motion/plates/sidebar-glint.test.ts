import { describe, expect, it } from 'vitest';
import { ltSample29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  sidebarGlint,
  sidebarGlintContourAt,
  SIDEBAR_GLINT_KEYS as K,
  SIDEBAR_GLINT_LOOP_MS,
  SIDEBAR_GLINT_PARTS as P,
  SIDEBAR_GLINT_SHA256,
} from './sidebar-glint';

const ctx = sampleLtContext29();
const node = (f: ReturnType<typeof sidebarGlint.frame>, id: string) => f.nodes?.find((n) => n.id === id);

describe('sidebar-glint', () => {
  it('conforms', () => {
    expect(ltMotionProblems29(sidebarGlint)).toEqual([]);
    expect(ltMotionProblems29(sidebarGlint, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(SIDEBAR_GLINT_SHA256.startsWith('2aab5925')).toBe(true);
  });

  it('in: stem, cap, join and words follow the JSON at start/mid/end', () => {
    for (const ms of [0, 120, 240, 340, 480, 700]) {
      const f = sidebarGlint.frame('in', ms, ctx);
      expect(node(f, 'p0')?.transform).toBe(`scale(1, ${String(ltSample29(K.in.p0ScaleY, ms))})`);
      expect(node(f, 'p1')?.transform).toBe(
        `translate(0px, ${String(ltSample29(K.in.p1TranslateYpx, ms))}px)`,
      );
      expect(node(f, 'p2')?.transform).toBe(`scale(${String(ltSample29(K.in.p2ScaleX, ms))}, 1)`);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(K.in.name, ms), 9);
      expect(f.native?.role?.op).toBeCloseTo(ltSample29(K.in.role, ms), 9);
      expect(f.native?.accent?.op).toBe(0);
      expect(f.native?.flare?.op).toBe(0);
    }
    expect(node(sidebarGlint.frame('in', 0, ctx), 'p1')?.opacity).toBe(0);
    expect(node(sidebarGlint.frame('in', 100, ctx), 'p1')?.transform).toBe('translate(0px, -20px)');
    expect(node(sidebarGlint.frame('in', 340, ctx), 'p1')?.transform).toBe('translate(0px, 0px)');
  });

  it('out: join erases, cap and stem dissolve, words fade', () => {
    for (const ms of [0, 80, 110, 160, 220, 320, 420]) {
      const f = sidebarGlint.frame('out', ms, ctx);
      expect(node(f, 'p2')?.transform).toBe(`scale(${String(ltSample29(K.out.p2ScaleX, ms))}, 1)`);
      expect(node(f, 'p1')?.opacity).toBeCloseTo(ltSample29(K.out.p1Opacity, ms), 9);
      expect(node(f, 'p0')?.opacity).toBeCloseTo(ltSample29(K.out.p0Opacity, ms), 9);
      expect(f.native?.name?.op).toBeCloseTo(ltSample29(K.out.name, ms), 9);
    }
    expect(node(sidebarGlint.frame('out', 420, ctx), 'p0')?.opacity).toBe(0);
  });

  it('takeover: cap bounds and stem height morph from ctx.from, join redraws', () => {
    const from = { ...sampleLtBox29(), width: 800, height: 150 };
    const c = sampleLtContext29({ from });
    const f = (ms: number) => sidebarGlint.frame('takeover', ms, c);
    expect(node(f(0), 'p1')?.x).toBeCloseTo(P.p1.x * 800, 9);
    expect(node(f(0), 'p1')?.width).toBeCloseTo(P.p1.width * 800, 9);
    expect(node(f(200), 'p1')?.x).toBeCloseTo(P.p1.x * 1100, 9);
    expect(node(f(0), 'p0')?.height).toBeCloseTo(P.p0.height * 150, 9);
    expect(node(f(320), 'p0')?.height).toBeCloseTo(P.p0.height * 208, 9);
    expect(node(f(0), 'p2')?.transform).toBe('scale(0, 1)');
    expect(node(f(460), 'p2')?.transform).toBe('scale(1, 1)');
    for (const ms of [0, 300, 450, 600]) {
      expect(f(ms).fromWords).toBeCloseTo(ltSample29(K.takeover.fromWords, ms), 9);
      expect(f(ms).native?.role?.op).toBeCloseTo(ltSample29(K.takeover.toWords, ms), 9);
    }
    expect(node(sidebarGlint.frame('takeover', 0, ctx), 'p1')?.x).toBeCloseTo(P.p1.x * 1100, 9);
  });

  it('still: the point travels the contour with the JSON progress and opacity, and loops exactly', () => {
    const box = sampleLtBox29();
    for (const ms of [0, 3000, 6000, 9000]) {
      const f = sidebarGlint.frame('still', ms, ctx);
      const c = node(f, 'contour');
      const at = sidebarGlintContourAt(box, ltSample29(K.loop.contourPathProgress, ms));
      expect(c?.cx).toBeCloseTo(at.cx, 9);
      expect(c?.cy).toBeCloseTo(at.cy, 9);
      expect(c?.opacity).toBeCloseTo(ltSample29(K.loop.contourPointOpacity, ms), 9);
    }
    expect(node(sidebarGlint.frame('still', 0, ctx), 'contour')?.opacity).toBe(0.1);
    expect(node(sidebarGlint.frame('still', 6000, ctx), 'contour')?.opacity).toBe(0.2);
    expect(JSON.stringify(sidebarGlint.frame('still', SIDEBAR_GLINT_LOOP_MS, ctx))).toBe(
      JSON.stringify(sidebarGlint.frame('still', 0, ctx)),
    );
  });

  it('calm caps ornaments at 0.1; reduced is landed, cut, no loop', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    for (const ms of [0, 125, 250])
      for (const n of sidebarGlint.frame('in', ms, calm).nodes ?? [])
        expect(n.opacity ?? 0).toBeLessThanOrEqual(0.1);
    expect(sidebarGlint.frame('in', 250, calm).native?.role?.op).toBe(1);
    const reduced = sampleLtContext29({ reduced: true });
    expect(sidebarGlint.frame('in', 0, reduced).native?.name?.op).toBe(1);
    expect(sidebarGlint.frame('takeover', 0, reduced).fromWords).toBe(0);
  });
});
