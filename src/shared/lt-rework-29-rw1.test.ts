import { describe, expect, it } from 'vitest';
import { lowerThirdFadeEase } from './lower-third-29-frame';
import { reworkPaintTargets29 } from './lt-rework-channels-29-rw1';
import {
  LT_REWORK_IDS_29_RW1,
  ltReworkItem29,
  reworkPhaseLength29,
  sampleReworkPhase29,
  type LtReworkPhaseName29,
} from './lt-rework-sample-29-rw1';
import { LT_REWORK_SOURCE_SHA256_29 } from './lt-rework-data-29-rw1';

const need = (id: string) => {
  const item = ltReworkItem29(id);
  if (!item) throw new Error(`missing ${id}`);
  return item;
};
const at = (id: string, phase: LtReworkPhaseName29, t: number, target: string, property: string) =>
  sampleReworkPhase29(need(id), phase, t).get(target)?.[property];
const mid = (a: number, b: number) => a + (b - a) * lowerThirdFadeEase(0.5);

describe('LT reworks (pinned JSON f3513cf1): shared facts', () => {
  it('pins the source and keeps each item on its authored durations, parts and calm/reduced rules', () => {
    expect(LT_REWORK_SOURCE_SHA256_29).toBe(
      'f3513cf1fffcd9b2c9cd6841e363c8a6493425b7fc32be1c37641aa95727cfcb',
    );
    for (const id of LT_REWORK_IDS_29_RW1) {
      const item = need(id);
      expect([
        item.in.durationMs,
        item.out.durationMs,
        item.takeover.durationMs,
        item.loop.durationMs,
      ]).toEqual([700, 420, 600, 12000]);
      expect(item.parts.map((p) => p.id)).toEqual(['p0', 'p1', 'p2']);
      expect(item.calm).toMatchObject({
        inMs: 250,
        outMs: 180,
        maxOrnamentOpacity: 0.1,
        loopPeriodMs: 24000,
      });
      expect(item.reduced).toEqual({ construct: false, loop: false, handover: 'cut' });
      expect(reworkPhaseLength29(item, 'in', 'calm')).toBe(250);
      // reduced: landed frame, loop at its first frame, nothing animates
      expect(sampleReworkPhase29(item, 'in', 0, 'reduced').get('name')?.['opacity']).toBe(1);
      expect(sampleReworkPhase29(item, 'loop', 6000, 'reduced')).toEqual(
        sampleReworkPhase29(item, 'loop', 0),
      );
      // loop returns to exactly the first ornament frame
      expect(sampleReworkPhase29(item, 'loop', 12000)).toEqual(sampleReworkPhase29(item, 'loop', 0));
      // words never move: no translate/rotate/scale track targets name or role
      for (const phase of ['in', 'out', 'takeover', 'loop'] as const)
        for (const t of item[phase].tracks)
          if (/^(name|role|from\.words|to\.words)$/u.test(t.target)) expect(t.property).toBe('opacity');
      // every property maps to a channel or a declared extra
      for (const phase of ['in', 'out', 'takeover', 'loop'] as const)
        expect(() => reworkPaintTargets29(sampleReworkPhase29(item, phase, 100))).not.toThrow();
    }
  });
});

describe('hairline-type (Cluster shuttle)', () => {
  it('in: baseline scaleX 0 -> 1 by 240; cells reveal 120..560; name/role land', () => {
    expect(at('hairline-type', 'in', 0, 'p0', 'scaleX')).toBe(0);
    expect(at('hairline-type', 'in', 120, 'p0', 'scaleX')).toBeCloseTo(mid(0, 1), 10);
    expect(at('hairline-type', 'in', 240, 'p0', 'scaleX')).toBe(1);
    expect(at('hairline-type', 'in', 120, 'p1[*]', 'cellReveal')).toBe(0);
    expect(at('hairline-type', 'in', 560, 'p1[*]', 'cellReveal')).toBe(1);
    expect(at('hairline-type', 'in', 560, 'p2', 'pathProgress')).toBe(1);
    expect(at('hairline-type', 'in', 700, 'name', 'opacity')).toBe(1);
    expect(at('hairline-type', 'in', 240, 'name', 'opacity')).toBe(0);
    expect(at('hairline-type', 'in', 300, 'role', 'opacity')).toBe(0);
  });
  it('out: cells scaleY 1 -> 0 by 260, rule dashErase 160..420, words fade by 140/160', () => {
    expect(at('hairline-type', 'out', 0, 'p1[*]', 'scaleY')).toBe(1);
    expect(at('hairline-type', 'out', 130, 'p1[*]', 'scaleY')).toBeCloseTo(mid(1, 0), 10);
    expect(at('hairline-type', 'out', 420, 'p1[*]', 'scaleY')).toBe(0);
    expect(at('hairline-type', 'out', 160, 'p0', 'dashErase')).toBe(0);
    expect(at('hairline-type', 'out', 420, 'p0', 'dashErase')).toBe(1);
    expect(at('hairline-type', 'out', 140, 'name', 'opacity')).toBe(0);
    expect(at('hairline-type', 'out', 160, 'role', 'opacity')).toBe(0);
  });
  it('takeover and loop', () => {
    expect(at('hairline-type', 'takeover', 360, 'shared.baseline', 'lengthMorph')).toBe(1);
    expect(at('hairline-type', 'takeover', 140, 'to.p1[*]', 'cellReveal')).toBe(0);
    expect(at('hairline-type', 'takeover', 480, 'to.p1[*]', 'cellReveal')).toBe(1);
    expect(at('hairline-type', 'takeover', 600, 'from.words', 'opacity')).toBe(0);
    expect(at('hairline-type', 'takeover', 560, 'to.words', 'opacity')).toBe(1);
    expect(at('hairline-type', 'loop', 6000, 'p2', 'pathProgress')).toBe(1);
    expect(at('hairline-type', 'loop', 2000, 'p2', 'opacity')).toBe(0.2);
    expect(at('hairline-type', 'loop', 0, 'p2', 'opacity')).toBe(0);
  });
});

describe('tab-stack (recessed slot releases a band)', () => {
  it('in', () => {
    expect(at('tab-stack', 'in', 0, 'p1', 'scaleY')).toBe(0);
    expect(at('tab-stack', 'in', 180, 'p1', 'scaleY')).toBeCloseTo(mid(0, 1), 10);
    expect(at('tab-stack', 'in', 360, 'p1', 'scaleY')).toBe(1);
    expect(at('tab-stack', 'in', 100, 'p0', 'opacity')).toBe(1);
    expect(at('tab-stack', 'in', 200, 'p2', 'scaleX')).toBe(0);
    expect(at('tab-stack', 'in', 480, 'p2', 'scaleX')).toBe(1);
    expect(at('tab-stack', 'in', 500, 'name', 'opacity')).toBe(1);
  });
  it('out', () => {
    expect(at('tab-stack', 'out', 0, 'p1', 'translateYpx')).toBe(0);
    expect(at('tab-stack', 'out', 300, 'p1', 'translateYpx')).toBe(-24);
    expect(at('tab-stack', 'out', 340, 'p1', 'clipBottom')).toBe(1);
    expect(at('tab-stack', 'out', 240, 'p2', 'opacity')).toBe(1);
    expect(at('tab-stack', 'out', 420, 'p2', 'opacity')).toBe(0);
  });
  it('takeover and loop', () => {
    expect(at('tab-stack', 'takeover', 280, 'shared.slot', 'boundsMorph')).toBe(1);
    expect(at('tab-stack', 'takeover', 100, 'to.p1', 'scaleY')).toBe(0);
    expect(at('tab-stack', 'takeover', 380, 'to.p1', 'scaleY')).toBe(1);
    expect(at('tab-stack', 'loop', 0, 'p1.edge', 'opacity')).toBe(0.08);
    expect(at('tab-stack', 'loop', 6000, 'p1.edge', 'opacity')).toBe(0.2);
    expect(at('tab-stack', 'loop', 6000, 'p1.edge', 'highlightProgress')).toBe(1);
  });
});

describe('split-stagger (two offset reading grounds)', () => {
  it('in: scaleY settles 1.02 -> 0.98 -> 1', () => {
    expect(at('split-stagger', 'in', 0, 'p0', 'scaleY')).toBe(1.02);
    expect(at('split-stagger', 'in', 160, 'p0', 'scaleY')).toBe(0.98);
    expect(at('split-stagger', 'in', 380, 'p0', 'scaleY')).toBe(1);
    expect(at('split-stagger', 'in', 100, 'p1', 'scaleY')).toBe(1.02);
    expect(at('split-stagger', 'in', 260, 'p1', 'scaleY')).toBe(0.98);
    expect(at('split-stagger', 'in', 480, 'p1', 'scaleY')).toBe(1);
    expect(at('split-stagger', 'in', 0, 'p2', 'opacity')).toBe(0);
    expect(at('split-stagger', 'in', 420, 'p2', 'opacity')).toBe(1);
  });
  it('out', () => {
    expect(at('split-stagger', 'out', 300, 'p2', 'translateXpx')).toBe(24);
    expect(at('split-stagger', 'out', 150, 'p2', 'translateXpx')).toBeCloseTo(mid(0, 24), 10);
    expect(at('split-stagger', 'out', 420, 'p2', 'opacity')).toBe(0);
    expect(at('split-stagger', 'out', 320, 'p0', 'opacity')).toBe(0);
  });
  it('takeover and loop', () => {
    expect(at('split-stagger', 'takeover', 320, 'shared.overlap', 'edgeProgress')).toBe(1);
    expect(at('split-stagger', 'takeover', 0, 'to.p0', 'scaleY')).toBe(0.98);
    expect(at('split-stagger', 'takeover', 420, 'to.p1', 'scaleY')).toBe(1);
    expect(at('split-stagger', 'loop', 6000, 'p2', 'opacity')).toBe(0.18);
    expect(at('split-stagger', 'loop', 0, 'p2', 'opacity')).toBe(0.08);
  });
});

describe('sidebar-push (blank plane turns about a fixed edge)', () => {
  it('in', () => {
    expect(at('sidebar-push', 'in', 0, 'p1', 'rotateYdeg')).toBe(-58);
    expect(at('sidebar-push', 'in', 190, 'p1', 'rotateYdeg')).toBeCloseTo(mid(-58, 0), 10);
    expect(at('sidebar-push', 'in', 380, 'p1', 'rotateYdeg')).toBe(0);
    expect(at('sidebar-push', 'in', 0, 'p2', 'opacity')).toBe(0.4);
    expect(at('sidebar-push', 'in', 380, 'p2', 'opacity')).toBe(0);
    expect(at('sidebar-push', 'in', 200, 'p0', 'scaleY')).toBe(1);
  });
  it('out', () => {
    expect(at('sidebar-push', 'out', 100, 'p1', 'scaleX')).toBe(1);
    expect(at('sidebar-push', 'out', 320, 'p1', 'scaleX')).toBe(0.04);
    expect(at('sidebar-push', 'out', 420, 'p1', 'scaleX')).toBe(0);
    expect(at('sidebar-push', 'out', 420, 'p0', 'opacity')).toBe(0);
  });
  it('takeover and loop', () => {
    expect(at('sidebar-push', 'takeover', 300, 'shared.edge', 'boundsMorph')).toBe(1);
    expect(at('sidebar-push', 'takeover', 0, 'to.p1', 'rotateYdeg')).toBe(-30);
    expect(at('sidebar-push', 'takeover', 320, 'to.p1', 'rotateYdeg')).toBe(0);
    expect(at('sidebar-push', 'loop', 0, 'p0', 'opacity')).toBe(0.8);
    expect(at('sidebar-push', 'loop', 6000, 'p0', 'opacity')).toBe(1);
  });
});

describe('sidebar-glint (vertical stroke + offset cross-piece)', () => {
  it('in', () => {
    expect(at('sidebar-glint', 'in', 0, 'p0', 'scaleY')).toBe(0);
    expect(at('sidebar-glint', 'in', 240, 'p0', 'scaleY')).toBe(1);
    expect(at('sidebar-glint', 'in', 100, 'p1', 'translateYpx')).toBe(-20);
    expect(at('sidebar-glint', 'in', 340, 'p1', 'translateYpx')).toBe(0);
    expect(at('sidebar-glint', 'in', 260, 'p2', 'scaleX')).toBe(0);
    expect(at('sidebar-glint', 'in', 480, 'p2', 'scaleX')).toBe(1);
  });
  it('out', () => {
    expect(at('sidebar-glint', 'out', 0, 'p2', 'scaleX')).toBe(1);
    expect(at('sidebar-glint', 'out', 220, 'p2', 'scaleX')).toBe(0);
    expect(at('sidebar-glint', 'out', 80, 'p1', 'opacity')).toBe(1);
    expect(at('sidebar-glint', 'out', 320, 'p1', 'opacity')).toBe(0);
    expect(at('sidebar-glint', 'out', 160, 'p0', 'opacity')).toBe(1);
    expect(at('sidebar-glint', 'out', 420, 'p0', 'opacity')).toBe(0);
  });
  it('takeover and loop', () => {
    expect(at('sidebar-glint', 'takeover', 200, 'shared.cap', 'boundsMorph')).toBe(1);
    expect(at('sidebar-glint', 'takeover', 320, 'to.p0', 'heightMorph')).toBe(1);
    expect(at('sidebar-glint', 'takeover', 200, 'to.p2', 'scaleX')).toBe(0);
    expect(at('sidebar-glint', 'takeover', 460, 'to.p2', 'scaleX')).toBe(1);
    expect(at('sidebar-glint', 'loop', 6000, 'contour', 'pathProgress')).toBe(1);
    expect(at('sidebar-glint', 'loop', 0, 'contour', 'pointOpacity')).toBe(0.1);
    expect(at('sidebar-glint', 'loop', 6000, 'contour', 'pointOpacity')).toBe(0.2);
  });
});
