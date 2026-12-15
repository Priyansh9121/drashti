import { describe, expect, it } from 'vitest';
import {
  morphPoints29,
  morphRect29,
  morphRects29,
  paintBlockErase29,
  paintBranch29,
  paintCellToDot29,
  paintDashDetach29,
  paintDotToCell29,
  paintDraw29,
  paintHighlight29,
  paintJointSplit29,
  paintPress29,
  paintRelay29,
} from './lower-third-rework-painters-29-rw3';

const A = { x: 0, y: 0, width: 100, height: 20 },
  B = { x: 50, y: 10, width: 200, height: 40 };

describe('rework channel painters rw3 (start / mid / end)', () => {
  it('drawProgress', () => {
    expect(paintDraw29(0).strokeDashoffset).toBe(1);
    expect(paintDraw29(0.5).strokeDashoffset).toBe(0.5);
    expect(paintDraw29(1).strokeDashoffset).toBe(0);
  });
  it('dashDetach', () => {
    expect(paintDashDetach29(0)).toMatchObject({
      strokeDasharray: '0.2 0',
      transform: 'translate(0px, 0px)',
    });
    expect(paintDashDetach29(0.5).strokeDasharray).toBe('0.14 0.06');
    expect(paintDashDetach29(1)).toMatchObject({
      strokeDasharray: '0.08 0.12',
      transform: 'translate(0px, 6px)',
    });
  });
  it('dotToCell / cellToDot', () => {
    const dot = { x: 10, y: 10 };
    expect(paintDotToCell29(0, dot, 4, A, 6)).toEqual({ x: 6, y: 6, width: 8, height: 8, rx: 4 });
    expect(paintDotToCell29(1, dot, 4, A, 6)).toEqual({ x: 0, y: 0, width: 100, height: 20, rx: 6 });
    expect(paintDotToCell29(0.5, dot, 4, A, 6)).toEqual({ x: 3, y: 3, width: 54, height: 14, rx: 5 });
    expect(paintCellToDot29(0, dot, 4, A, 6)).toEqual(paintDotToCell29(1, dot, 4, A, 6));
    expect(paintCellToDot29(1, dot, 4, A, 6)).toEqual(paintDotToCell29(0, dot, 4, A, 6));
  });
  it('pressProgress', () => {
    expect(paintPress29(0)).toMatchObject({ opacity: 0, shadowOpacity: 0.35 });
    expect(paintPress29(0.7).opacity).toBe(0.7);
    expect(paintPress29(1)).toEqual({
      transform: 'translate(0px, 0px) scale(1)',
      opacity: 1,
      shadowOpacity: 0,
    });
  });
  it('blockErase', () => {
    expect(paintBlockErase29(0)).toEqual({ clipPath: 'inset(0 0 0 0%)', blocksGone: 0 });
    expect(paintBlockErase29(0.5)).toEqual({ clipPath: 'inset(0 0 0 50%)', blocksGone: 2 });
    expect(paintBlockErase29(1)).toEqual({ clipPath: 'inset(0 0 0 100%)', blocksGone: 4 });
  });
  it('jointSplit', () => {
    const c = { x: 50, y: 50 };
    expect(paintJointSplit29(0, c, 10, 20)).toEqual([
      { x1: 45, y1: 50, x2: 55, y2: 50 },
      { x1: 50, y1: 45, x2: 50, y2: 55 },
    ]);
    expect(paintJointSplit29(0.5, c, 10, 20)[0]).toEqual({ x1: 55, y1: 50, x2: 65, y2: 50 });
    expect(paintJointSplit29(1, c, 10, 20)[1]).toEqual({ x1: 50, y1: 65, x2: 50, y2: 75 });
  });
  it('boundsMorph / wordBoundsMorph / graphemeContourMorph', () => {
    expect(morphRect29(0, A, B)).toEqual(A);
    expect(morphRect29(0.5, A, B)).toEqual({ x: 25, y: 5, width: 150, height: 30 });
    expect(morphRect29(1, A, B)).toEqual(B);
    expect(morphRects29(0, [A], [A, B])).toEqual([A, { x: 50, y: 0, width: 0, height: 20 }]);
    expect(morphRects29(1, [A], [A, B])).toEqual([A, B]);
    expect(morphRects29(0.5, [A, B], [A])).toHaveLength(2);
  });
  it('endpointMorph', () => {
    const from = [{ x: 0, y: 0 }],
      to = [
        { x: 10, y: 20 },
        { x: 30, y: 40 },
      ];
    expect(morphPoints29(0, from, to)).toEqual([from[0], from[0]]);
    expect(morphPoints29(0.5, from, to)[0]).toEqual({ x: 5, y: 10 });
    expect(morphPoints29(1, from, to)).toEqual(to);
  });
  it('contourHighlight / highlightProgress', () => {
    expect(paintHighlight29(0).opacity).toBe(0);
    expect(paintHighlight29(0.5)).toEqual({ opacity: 0.85, strokeDashoffset: -0.43 });
    expect(paintHighlight29(1).opacity).toBe(0);
  });
  it('relayProgress hands the light cell to cell', () => {
    expect(paintRelay29(0, 3).map((c) => c.opacity)).toEqual([0, 0, 0]);
    const mid = paintRelay29(0.5, 2);
    expect(mid[0]?.opacity).toBe(0);
    expect(mid[1]?.opacity).toBe(0);
    const third = paintRelay29(1 / 6, 3);
    expect(third[0]?.opacity).toBeCloseTo(0.85);
    expect(third[1]?.opacity).toBe(0);
    expect(paintRelay29(1, 3).map((c) => c.opacity)).toEqual([0, 0, 0]);
  });
  it('branchProgress alternates a then b', () => {
    expect(paintBranch29(0)).toEqual({ a: paintHighlight29(0), b: paintHighlight29(0) });
    expect(paintBranch29(0.25).a.opacity).toBeCloseTo(0.85);
    expect(paintBranch29(0.25).b.opacity).toBe(0);
    expect(paintBranch29(0.75).b.opacity).toBeCloseTo(0.85);
    expect(paintBranch29(1).b.opacity).toBe(0);
  });
});
