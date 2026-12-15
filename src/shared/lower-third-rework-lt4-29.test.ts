import { describe, expect, it } from 'vitest';
import { lowerThirdFadeEase } from './lower-third-29-frame';
import {
  reworkEase29,
  REWORK_LT4_ITEMS_29,
  reworkFrame29,
  reworkItem29,
  reworkPaintPose29,
  reworkRotateXTransform29,
  sampleReworkTrack29,
} from './lower-third-rework-lt4-29';

const N = { movement: 'normal', reduced: false } as const;
const at = (
  id: string,
  phase: 'in' | 'out' | 'takeover' | 'loop',
  ms: number,
  target: string,
  prop: string,
) => {
  const item = reworkItem29(id);
  if (!item) throw new Error(id);
  return reworkFrame29(item, phase, ms, N).get(target)?.[prop];
};

describe('LT rework 4 authored data', () => {
  it('uses the same ease as the alpha28 fade', () => {
    for (const x of [-1, 0, 0.1, 0.37, 0.5, 0.9, 1, 2])
      expect(reworkEase29(x)).toBeCloseTo(lowerThirdFadeEase(x), 12);
  });
  it('holds exactly the four items with their authored parts and durations', () => {
    expect(REWORK_LT4_ITEMS_29.map((i) => i.id)).toEqual([
      'swap-cross',
      'plate-shutter',
      'plate-slant',
      'plate-drop',
    ]);
    expect(reworkItem29('swap-cross')?.parts.map((p) => p.kind)).toEqual([
      'line',
      'line',
      'blank-plane',
      'blank-plane',
    ]);
    expect(reworkItem29('plate-shutter')?.parts.map((p) => p.kind)).toEqual(['blank-plane', 'line', 'rect']);
    expect(reworkItem29('plate-slant')?.parts.map((p) => p.kind)).toEqual([
      'polygon',
      'polygon',
      'polygon',
      'open-path',
    ]);
    expect(reworkItem29('plate-drop')?.parts.map((p) => p.kind)).toEqual(['line', 'blank-plane', 'line']);
    for (const item of REWORK_LT4_ITEMS_29) {
      expect([
        item.phases.in.durationMs,
        item.phases.out.durationMs,
        item.phases.takeover.durationMs,
        item.phases.loop.durationMs,
      ]).toEqual([700, 420, 600, 12000]);
      expect(item.calm).toMatchObject({ inMs: 250, outMs: 180, loopPeriodMs: 24000 });
    }
  });
  it('samples keys exactly, holds outside and eases between', () => {
    const t = {
      target: 'x',
      property: 'p',
      keys: [
        [0, 0],
        [100, 1],
      ] as const,
    };
    expect(sampleReworkTrack29(t, -5)).toBe(0);
    expect(sampleReworkTrack29(t, 100)).toBe(1);
    expect(sampleReworkTrack29(t, 500)).toBe(1);
    const mid = sampleReworkTrack29(t, 50);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(1);
  });
  it('swap-cross: rail draw, hinge settle, words fade, out flatten', () => {
    expect(at('swap-cross', 'in', 0, 'p0', 'scaleX')).toBe(0);
    expect(at('swap-cross', 'in', 180, 'p0', 'scaleX')).toBe(1);
    expect(at('swap-cross', 'in', 80, 'p2', 'rotateZdeg')).toBe(-2);
    expect(at('swap-cross', 'in', 240, 'p2', 'rotateZdeg')).toBeCloseTo(0.6, 9);
    expect(at('swap-cross', 'in', 140, 'p3', 'rotateZdeg')).toBe(2);
    expect(at('swap-cross', 'in', 300, 'p3', 'rotateZdeg')).toBeCloseTo(-0.5, 9);
    expect(at('swap-cross', 'in', 700, 'p2', 'rotateZdeg')).toBe(0);
    expect(at('swap-cross', 'in', 500, 'name', 'opacity')).toBe(1);
    expect(at('swap-cross', 'in', 560, 'role', 'opacity')).toBe(1);
    expect(at('swap-cross', 'out', 180, 'p1', 'scaleY')).toBe(0);
    expect(at('swap-cross', 'out', 320, 'p2', 'scaleY')).toBeCloseTo(0.03, 9);
    expect(at('swap-cross', 'out', 320, 'p3', 'scaleY')).toBeCloseTo(0.03, 9);
    expect(at('swap-cross', 'out', 420, 'p0', 'opacity')).toBe(0);
    expect(at('swap-cross', 'takeover', 220, 'shared.rail', 'boundsMorph')).toBe(1);
    expect(at('swap-cross', 'takeover', 100, 'to.p2', 'rotateZdeg')).toBeCloseTo(1.2, 9);
    expect(at('swap-cross', 'takeover', 380, 'to.p3', 'rotateZdeg')).toBe(0);
    expect(at('swap-cross', 'loop', 0, 'p0', 'opacity')).toBe(0.8);
    expect(at('swap-cross', 'loop', 6000, 'p0', 'highlightProgress')).toBe(1);
    expect(at('swap-cross', 'loop', 12000, 'p0', 'highlightProgress')).toBe(0);
  });
  it('plate-shutter: top-edge hinge, edge erase, seam morph', () => {
    expect(at('plate-shutter', 'in', 0, 'p0', 'rotateXdeg')).toBe(-65);
    expect(at('plate-shutter', 'in', 400, 'p0', 'rotateXdeg')).toBe(0);
    expect(at('plate-shutter', 'in', 180, 'p1', 'opacity')).toBe(1);
    expect(at('plate-shutter', 'in', 0, 'p2', 'opacity')).toBe(0.4);
    expect(at('plate-shutter', 'in', 700, 'p2', 'opacity')).toBe(0.08);
    expect(at('plate-shutter', 'out', 120, 'p0', 'scaleY')).toBe(1);
    expect(at('plate-shutter', 'out', 320, 'p0', 'scaleY')).toBeCloseTo(0.03, 9);
    expect(at('plate-shutter', 'out', 420, 'p0', 'scaleY')).toBe(0);
    expect(at('plate-shutter', 'out', 100, 'p1', 'segmentErase')).toBe(0);
    expect(at('plate-shutter', 'out', 420, 'p1', 'segmentErase')).toBe(1);
    expect(at('plate-shutter', 'takeover', 0, 'to.p0', 'rotateXdeg')).toBe(-30);
    expect(at('plate-shutter', 'takeover', 340, 'to.p0', 'rotateXdeg')).toBe(0);
    expect(at('plate-shutter', 'takeover', 260, 'shared.seam', 'boundsMorph')).toBe(1);
    expect(at('plate-shutter', 'loop', 6000, 'p1', 'opacity')).toBe(0.2);
    expect(at('plate-shutter', 'loop', 12000, 'p1', 'opacity')).toBe(0.1);
  });
  it('plate-slant: facets, joint draw, unzip, flatten', () => {
    expect(at('plate-slant', 'in', 0, 'p0', 'facetProgress')).toBe(0);
    expect(at('plate-slant', 'in', 260, 'p0', 'facetProgress')).toBe(1);
    expect(at('plate-slant', 'in', 340, 'p1', 'facetProgress')).toBe(1);
    expect(at('plate-slant', 'in', 420, 'p2', 'facetProgress')).toBe(1);
    expect(at('plate-slant', 'in', 180, 'p3', 'drawProgress')).toBe(0);
    expect(at('plate-slant', 'in', 480, 'p3', 'drawProgress')).toBe(1);
    expect(at('plate-slant', 'out', 240, 'p3', 'unzipProgress')).toBe(1);
    for (const p of ['p0', 'p1', 'p2']) {
      expect(at('plate-slant', 'out', 100, p, 'flattenToEdges')).toBe(0);
      expect(at('plate-slant', 'out', 420, p, 'flattenToEdges')).toBe(1);
    }
    expect(at('plate-slant', 'takeover', 360, 'shared.junction', 'polygonMorph')).toBe(1);
    expect(at('plate-slant', 'takeover', 440, 'to.p3', 'drawProgress')).toBe(1);
    expect(at('plate-slant', 'loop', 6000, 'p3', 'dashProgress')).toBe(1);
    expect(at('plate-slant', 'loop', 6000, 'p3', 'opacity')).toBe(0.18);
  });
  it('plate-drop: tension line, drop and settle, stop line', () => {
    expect(at('plate-drop', 'in', 160, 'p0', 'drawProgress')).toBe(1);
    expect(at('plate-drop', 'in', 700, 'p0', 'drawProgress')).toBe(0);
    expect(at('plate-drop', 'in', 0, 'p1', 'translateYpx')).toBe(-16);
    expect(at('plate-drop', 'in', 400, 'p1', 'translateYpx')).toBe(0);
    expect(at('plate-drop', 'in', 0, 'p1', 'rotateZdeg')).toBe(3);
    expect(at('plate-drop', 'in', 360, 'p1', 'rotateZdeg')).toBe(0);
    expect(at('plate-drop', 'in', 460, 'p2', 'scaleX')).toBe(1);
    expect(at('plate-drop', 'out', 260, 'p2', 'translateYpx')).toBe(12);
    expect(at('plate-drop', 'out', 320, 'p0', 'scaleY')).toBe(0);
    expect(at('plate-drop', 'out', 420, 'p1', 'opacity')).toBe(0);
    expect(at('plate-drop', 'takeover', 260, 'shared.anchor', 'pointMorph')).toBe(1);
    expect(at('plate-drop', 'takeover', 0, 'to.p1', 'rotateZdeg')).toBe(1.5);
    expect(at('plate-drop', 'takeover', 420, 'to.p2', 'scaleX')).toBe(1);
    expect(at('plate-drop', 'loop', 0, 'p0', 'pointOpacity')).toBe(0.08);
    expect(at('plate-drop', 'loop', 6000, 'p0', 'pointOpacity')).toBe(0.18);
  });
  it('words never move: only name/role/words rows carry opacity, in every item and phase', () => {
    for (const item of REWORK_LT4_ITEMS_29)
      for (const phase of ['in', 'out', 'takeover', 'loop'] as const)
        for (const track of item.phases[phase].tracks)
          if (/(^|\.)(name|role|words)$/.test(track.target)) expect(track.property).toBe('opacity');
  });
  it('reduced paints nothing; calm crossfades words and skips ornament construction', () => {
    const item = reworkItem29('plate-drop');
    if (!item) throw new Error('missing');
    expect(reworkFrame29(item, 'in', 100, { movement: 'normal', reduced: true }).size).toBe(0);
    const calm = { movement: 'calm', reduced: false } as const;
    expect(reworkFrame29(item, 'in', 0, calm).get('name')?.['opacity']).toBe(0);
    expect(reworkFrame29(item, 'in', 250, calm).get('name')?.['opacity']).toBe(1);
    expect(reworkFrame29(item, 'out', 180, calm).get('role')?.['opacity']).toBe(0);
    expect(reworkFrame29(item, 'in', 100, calm).has('p1')).toBe(false);
    expect(reworkFrame29(item, 'takeover', 100, calm).size).toBe(0);
    expect(reworkFrame29(item, 'loop', 12000, calm).get('p0')?.['pointProgress']).toBe(1);
  });
  it('maps mapped channels onto PaintPose29 and returns unpainted ones as extra', () => {
    const { pose, extra } = reworkPaintPose29({
      rotateZdeg: 2,
      translateYpx: -16,
      drawProgress: 1,
      rotateXdeg: -65,
    });
    expect(pose).toEqual({ rotateZ: 2, y: -16, strokeProgress: 1 });
    expect(extra).toEqual({ rotateXdeg: -65 });
    expect(reworkRotateXTransform29(0)).toBe('');
    expect(reworkRotateXTransform29(-65)).toContain('rotateX(-65deg)');
  });
});
