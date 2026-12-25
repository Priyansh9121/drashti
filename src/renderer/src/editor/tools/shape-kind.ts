import type { ShapeElement, ShapeKind } from '../../../../shared/slides/model';
import { DEFAULT_DRAWING } from '../../../../shared/slides/shape-path';

/*
 * A shape made another kind in the inspector's Kind (Inspector.tsx's ShapeSection). A drawing starts unfilled with an
 * outline, a line is an outline across the shape's middle, and a box kind keeps the shape's fill (a line's black).
 * A drawing and a line leave an imported gradient behind with the fill (Session 58, ED-6), as Fill's "not filled"
 * does (ops.ts's setShapeFill): kept, it painted the new drawing, and a line carried it unseen into a later box kind.
 */

/** The shape as this kind. */
export function withShapeKind(el: ShapeElement, next: ShapeKind): ShapeElement {
  const kind = el.shape ?? 'rectangle';
  const outline = el.outline ?? null;
  if (next === 'path' || next === 'line') {
    const { gradient: _gradient, ...shape } = el;
    if (next === 'path')
      return {
        ...shape,
        shape: 'path',
        path: el.path ?? structuredClone(DEFAULT_DRAWING),
        fill: null,
        outline: outline ?? { color: '#ffffff', width: 3 },
      };
    return {
      ...shape,
      shape: 'line',
      path: undefined,
      fill: null,
      // The fill's colour without its alpha ("#rrggbbaa" → "#rrggbb"), else white.
      outline: outline ?? { color: /^#[0-9a-f]{6}/iu.exec(el.fill ?? '')?.[0] ?? '#ffffff', width: 6 },
      frame: { ...el.frame, y: el.frame.y + el.frame.height / 2 - 10, height: 20 },
    };
  }
  return { ...el, shape: next, path: undefined, fill: el.fill ?? (kind === 'line' ? '#000000' : null) };
}
