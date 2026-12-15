import { LT_REWORK_UNDERLINE_DUAL_29 as design } from './lt-rework-underline-dual-29';
import type { Point2D29 } from './lower-third-template-types-29';
import {
  H29,
  W29,
  ellipseNode,
  partOf,
  pathNode,
  readingNodes,
  refsFor,
  type ReworkItem29,
} from './lt-rework-scene-29';

/** Continuous meander: one open curve (p0) through two point constraints (p1, p2), sampled every 0.08 of the band width. */
const [p0, p1, p2] = [partOf(design, 'p0'), partOf(design, 'p1'), partOf(design, 'p2')];
const baseline = p1.y; // the dots sit on the baseline the curve settles to
const curve: Point2D29[] = Array.from({ length: 13 }, (_, i): Point2D29 => {
  const x = p0.x + (i / 12) * p0.width;
  return [x * W29, (baseline + 0.08 * Math.sin((2 * Math.PI * (x - p1.x)) / (p2.x - p1.x))) * H29];
});
const dot = (id: string, p: typeof p1) =>
  ellipseNode(id, p.x * W29, p.y * H29, (p.width * W29) / 2, (p.width * W29) / 2, true);
const nodes = [pathNode('p0', curve, 3), dot('p1', p1), dot('p2', p2), ...readingNodes()];
export const LT_REWORK_UNDERLINE_DUAL_ITEM_29: ReworkItem29 = {
  design,
  scene: { width: W29, height: H29, nodes },
  refs: refsFor(nodes, {
    p0: { part: 'p0', index: 0, count: 1 },
    p1: { part: 'p1', index: 0, count: 1 },
    p2: { part: 'p2', index: 0, count: 1 },
  }),
  geometry: { baselineY: baseline * H29 },
};
