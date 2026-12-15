import { LT_REWORK_GLINT_TWICE_29 as design } from './lt-rework-glint-twice-29';
import {
  H29,
  W29,
  ellipseNode,
  partOf,
  pathNode,
  readingNodes,
  rectNode,
  refsFor,
  type ReworkItem29,
} from './lt-rework-scene-29';

/** Orbital sheen: cropped ellipse (p0) about the lower-right corner, the plate (p1), a top-edge dash (p2). */
const [p0, p1, p2] = [partOf(design, 'p0'), partOf(design, 'p1'), partOf(design, 'p2')];
const nodes = [
  rectNode('p1', p1.x * W29, p1.y * H29, p1.width * W29, p1.height * H29, 8),
  ellipseNode(
    'p0',
    (p0.x + p0.width) * W29,
    (p0.y + p0.height) * H29,
    p0.width * W29,
    p0.height * H29,
    false,
  ),
  pathNode(
    'p2',
    [
      [p2.x * W29, (p2.y + p2.height / 2) * H29],
      [(p2.x + p2.width) * W29, (p2.y + p2.height / 2) * H29],
    ],
    p2.height * H29,
  ),
  ...readingNodes(),
];
export const LT_REWORK_GLINT_TWICE_ITEM_29: ReworkItem29 = {
  design,
  scene: { width: W29, height: H29, nodes },
  refs: refsFor(nodes, {
    p0: { part: 'p0', index: 0, count: 1 },
    p1: { part: 'p1', index: 0, count: 1 },
    p2: { part: 'p2', index: 0, count: 1 },
  }),
  // The ellipse centre is the lower-right corner; the visible quadrant runs from 180 to 270 degrees.
  geometry: { arc: { startDeg: 180, sweepDeg: 90 } },
};
