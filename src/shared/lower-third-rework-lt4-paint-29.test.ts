import { describe, expect, it } from 'vitest';
import * as P from './lower-third-rework-lt4-paint-29';

describe('rework paint channels (start, mid, end)', () => {
  it('unzipProgress', () => {
    expect(P.paintUnzip29(0).strokeDasharray).toBe('0.5 0 0.5 0');
    expect(P.paintUnzip29(0.5).strokeDasharray).toBe('0.25 0.5 0.25 0');
    expect(P.paintUnzip29(1).strokeDasharray).toBe('0 1 0 0');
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
});
