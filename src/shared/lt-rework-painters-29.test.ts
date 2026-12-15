import { describe, expect, it } from 'vitest';
import * as P from './lt-rework-painters-29';

const R = { x: 0, y: 0, width: 100, height: 40 };
describe('rework channel painters (start, mid, end)', () => {
  it('pathMorph / boundaryMapMorph', () => {
    const a: P.Pt29[] = [
      [0, 0],
      [10, 0],
    ];
    const b: P.Pt29[] = [
      [0, 10],
      [20, 10],
    ];
    expect(P.pathMorph29(a, b, 0)).toBe('M0 0 L10 0');
    expect(P.pathMorph29(a, b, 0.5)).toBe('M0 5 L15 5');
    expect(P.pathMorph29(a, b, 1)).toBe('M0 10 L20 10');
    expect(
      P.boundaryMapMorph29(
        [[0, 0]],
        [
          [0, 0],
          [10, 0],
          [20, 0],
        ],
        1,
      ),
    ).toBe('M0 0 L10 0 L20 0');
  });
  it('curveFlatten', () => {
    const c: P.Pt29[] = [
      [0, 10],
      [5, 0],
    ];
    expect(P.curveFlatten29(c, 10, 0)).toBe('M0 10 L5 0');
    expect(P.curveFlatten29(c, 10, 0.5)).toBe('M0 10 L5 5');
    expect(P.curveFlatten29(c, 10, 1)).toBe('M0 10 L5 10');
  });
  it('dashProgress / dashOpacity / highlightProgress / highlightOpacity / maxOpacity', () => {
    expect(P.dashPaint29(0, 0.1)).toEqual({ strokeDasharray: '0.14 1', strokeDashoffset: '0', opacity: 0.1 });
    expect(P.highlightProgressPaint29(0.5, 0.18).strokeDashoffset).toBe('-0.43');
    expect(P.dashProgressPaint29(1, 0.2).strokeDashoffset).toBe('-0.86');
    expect(P.channelOpacity29(0.12)).toBe(0.12);
    expect(P.channelOpacity29(2)).toBe(1);
  });
  it('relayProgress (chain and travel)', () => {
    expect(P.relayChain29(0, 12, 0)).toBe(0);
    expect(P.relayChain29(5, 12, 0.5)).toBeCloseTo(1, 9);
    expect(P.relayChain29(6, 12, 0.5)).toBeCloseTo(0, 9);
    expect(P.relayChain29(11, 12, 1)).toBe(1);
    expect(P.relayTravel29(0, 12, 0, 0.2)).toBeCloseTo(0.2, 9);
    expect(P.relayTravel29(5, 12, 0.5, 0.2)).toBeCloseTo(0.1, 9);
    expect(P.relayTravel29(11, 12, 1, 0.2)).toBeCloseTo(0.2, 9);
  });
  it('drainToBottom / spacingMorph', () => {
    const rule = { x: 0, y: 39, width: 100, height: 1 };
    expect(P.drainToBottom29(R, rule, 0)).toEqual(R);
    expect(P.drainToBottom29(R, rule, 0.5)).toEqual({ x: 0, y: 19.5, width: 100, height: 20.5 });
    expect(P.drainToBottom29(R, rule, 1)).toEqual(rule);
    expect(P.spacingMorph29([0, 10], [0, 30], 0.5)).toEqual([0, 20]);
    expect(P.spacingMorph29([0], [0, 1], 0.5)).toBeNull();
  });
  it('arcProgress / radiusScale / centreMorph', () => {
    const e = { cx: 0, cy: 0, rx: 10, ry: 5 };
    expect(P.arcPath29(e, 0, 90, 0)).toBe('');
    expect(P.arcPath29(e, 0, 90, 1)).toBe('M10 0 A10 5 0 0 1 0 5');
    expect(P.arcPath29(e, 0, 90, 0.5)).toBe('M10 0 A10 5 0 0 1 7.071 3.536');
    expect(P.radiusScale29(10, 5, 1)).toEqual({ rx: 10, ry: 5 });
    expect(P.radiusScale29(10, 5, 0.05)).toEqual({ rx: 0.5, ry: 0.25 });
    expect(P.radiusScale29(10, 5, 0)).toEqual({ rx: 0, ry: 0 });
    expect(P.centreMorph29([0, 0], [10, 20], 0)).toEqual([0, 0]);
    expect(P.centreMorph29([0, 0], [10, 20], 0.5)).toEqual([5, 10]);
    expect(P.centreMorph29([0, 0], [10, 20], 1)).toEqual([10, 20]);
  });
  it('depositProgress / wordBoundaryProgress / mergeToRibbon', () => {
    expect(P.depositClip29(0)).toBe('inset(0 100% 0 0)');
    expect(P.depositClip29(0.5)).toBe('inset(0 50% 0 0)');
    expect(P.depositClip29(1)).toBe('');
    const xs = [0, 40, 100];
    expect(P.wordBoundaryPoint29(xs, 7, 0)).toEqual([0, 7]);
    expect(P.wordBoundaryPoint29(xs, 7, 0.5)).toEqual([40, 7]);
    expect(P.wordBoundaryPoint29(xs, 7, 1)).toEqual([100, 7]);
    expect(P.wordBoundaryPoint29([], 7, 1)).toBeNull();
    const rib = { y: 20, height: 2 };
    expect(P.mergeToRibbon29(R, rib, 0)).toEqual(R);
    expect(P.mergeToRibbon29(R, rib, 0.5)).toEqual({ x: 0, y: 10, width: 100, height: 21 });
    expect(P.mergeToRibbon29(R, rib, 1)).toEqual({ x: 0, y: 20, width: 100, height: 2 });
  });
});
