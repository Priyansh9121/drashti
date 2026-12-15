import { LT_REWORK_CORNER_CLOSE_29 as design } from './lt-rework-corner-close-29';
import {
  H29,
  W29,
  partOf,
  pathNode,
  readingNodes,
  rectNode,
  refsFor,
  type ReworkItem29,
} from './lt-rework-scene-29';

/** Dual aperture: two opaque outer-edge planes (p0 left, p1 right) over a nested open rectangle (p2, open at the top-right corner). */
const [p0, p1, p2] = [partOf(design, 'p0'), partOf(design, 'p1'), partOf(design, 'p2')];
const L = p2.x * W29,
  T = p2.y * H29,
  R = (p2.x + p2.width) * W29,
  B = (p2.y + p2.height) * H29;
const nodes = [
  rectNode('p0', p0.x * W29, p0.y * H29, p0.width * W29, p0.height * H29),
  rectNode('p1', p1.x * W29, p1.y * H29, p1.width * W29, p1.height * H29),
  pathNode(
    'p2',
    [
      [R, T],
      [L, T],
      [L, B],
      [R, B],
      [R, B - 0.25 * (B - T)],
    ],
    3,
  ),
  ...readingNodes(),
];
export const LT_REWORK_CORNER_CLOSE_ITEM_29: ReworkItem29 = {
  design,
  scene: { width: W29, height: H29, nodes },
  refs: refsFor(nodes, {
    p0: { part: 'p0', index: 0, count: 1 },
    p1: { part: 'p1', index: 0, count: 1 },
    p2: { part: 'p2', index: 0, count: 1 },
  }),
  geometry: { origins: { p0: 'left', p1: 'right' } },
};
