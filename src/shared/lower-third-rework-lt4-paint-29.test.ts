import { describe, expect, it } from 'vitest';
import * as P from './lower-third-rework-lt4-paint-29';

describe('rework paint channels (start, mid, end)', () => {
  it('rotateXdeg', () => {
    expect(P.paintRotateX29(0).transform).toBe('');
    expect(P.paintRotateX29(-65).transform).toBe('perspective(1200px) rotateX(-65deg)');
    expect(P.paintRotateX29(-30, 'top').transformOrigin).toBe('50% 0%');
    expect(P.paintRotateX29(-30, 'centre').transformOrigin).toBe('50% 50%');
  });
  it('facetProgress', () => {
    expect(P.paintFacet29(0).clipPath).toBe('polygon(0% 0%, 0% 0%, -18% 100%, 0% 100%)');
    expect(P.paintFacet29(0.5).clipPath).toBe('polygon(0% 0%, 59% 0%, 41% 100%, 0% 100%)');
    expect(P.paintFacet29(1).clipPath).toBe('');
  });
  it('flattenToEdges', () => {
    expect(P.paintFlatten29(0)).toEqual({ transform: 'scale(1, 1)', fillOpacity: 1, strokeOpacity: 1 });
    expect(P.paintFlatten29(0.5).fillOpacity).toBe(0.5);
    expect(P.paintFlatten29(1).transform).toBe('scale(1, 0)');
  });
  it('unzipProgress', () => {
    expect(P.paintUnzip29(0).strokeDasharray).toBe('0.5 0 0.5 0');
    expect(P.paintUnzip29(0.5).strokeDasharray).toBe('0.25 0.5 0.25 0');
    expect(P.paintUnzip29(1).strokeDasharray).toBe('0 1 0 0');
  });
  it('segmentErase', () => {
    expect(P.paintSegmentErase29(0, 4).strokeDasharray).toBe('0.25 0');
    expect(P.paintSegmentErase29(0.5, 4).strokeDasharray).toBe('0.125 0.125');
    expect(P.paintSegmentErase29(1, 4).strokeDasharray).toBe('0 0.25');
  });
  it('boundsMorph', () => {
    const a = [0, 0, 100, 10] as const,
      b = [20, 4, 200, 30] as const;
    expect(P.paintBoundsMorph29(0, a, b)).toEqual([0, 0, 100, 10]);
    expect(P.paintBoundsMorph29(0.5, a, b)).toEqual([10, 2, 150, 20]);
    expect(P.paintBoundsMorph29(1, a, b)).toEqual([20, 4, 200, 30]);
  });
  it('connectorMorph', () => {
    expect(P.paintConnectorMorph29(0, [0, 10], [10, 30], 0, 5)?.xs).toEqual([0, 10]);
    expect(P.paintConnectorMorph29(0.5, [0, 10], [10, 30], 0, 5)?.xs).toEqual([5, 20]);
    expect(P.paintConnectorMorph29(1, [0, 10], [10, 30], 0, 5)?.d).toBe('M10 0L10 5M30 0L30 5');
    expect(P.paintConnectorMorph29(1, [0], [1, 2], 0, 1)).toBeNull();
  });
  it('polygonMorph', () => {
    const a = [
        [0, 0],
        [10, 0],
        [10, 10],
      ] as const,
      b = [
        [0, 0],
        [20, 0],
        [20, 20],
      ] as const;
    expect(P.paintPolygonMorph29(0, a, b)?.attr).toBe('0,0 10,0 10,10');
    expect(P.paintPolygonMorph29(0.5, a, b)?.attr).toBe('0,0 15,0 15,15');
    expect(P.paintPolygonMorph29(1, a, b)?.attr).toBe('0,0 20,0 20,20');
    expect(
      P.paintPolygonMorph29(0.5, a, [
        [0, 0],
        [1, 1],
      ]),
    ).toBeNull();
  });
  it('pointMorph, pointProgress, pointOpacity', () => {
    expect(P.paintPointMorph29(0, [0, 0], [10, 20])).toEqual([0, 0]);
    expect(P.paintPointMorph29(0.5, [0, 0], [10, 20])).toEqual([5, 10]);
    expect(P.paintPointMorph29(1, [0, 0], [10, 20])).toEqual([10, 20]);
    expect(P.paintPoint29(0.5, 0.18, [0, 0], [10, 20])).toEqual({ x: 5, y: 10, opacity: 0.18 });
    expect(P.paintPoint29(1, 2, [0, 0], [10, 20]).opacity).toBe(1);
  });
  it('branchProgress and jointSplit', () => {
    expect(P.paintBranch29(0).strokeDashoffset).toBe('1');
    expect(P.paintBranch29(0.5).strokeDashoffset).toBe('0.5');
    expect(P.paintBranch29(1).strokeDashoffset).toBe('0');
    expect(P.paintJointSplit29(0, 8)).toEqual({ upperY: -0, lowerY: 0 });
    expect(P.paintJointSplit29(0.5, 8)).toEqual({ upperY: -4, lowerY: 4 });
    expect(P.paintJointSplit29(1, 8)).toEqual({ upperY: -8, lowerY: 8 });
  });
});
