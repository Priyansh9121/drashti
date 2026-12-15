import { LT_REWORK_GLINT_EDGE_29 as design } from './lt-rework-glint-edge-29';
import {
  H29,
  W29,
  ellipseNode,
  partOf,
  pathNode,
  readingNodes,
  rectNode,
  refsFor,
  type ReworkNodeRef29,
  type ReworkItem29,
} from './lt-rework-scene-29';

/** Dotted edge: 12 top-edge points (p0), 12 segmented fill columns (p1), one bottom rule (p2). */
const [p0, p1, p2] = [partOf(design, 'p0'), partOf(design, 'p1'), partOf(design, 'p2')];
const N = 12;
const dots = Array.from({ length: N }, (_, i) =>
  ellipseNode(
    `p0-${String(i)}`,
    ((i + 0.5) / N) * p0.width * W29 + p0.x * W29,
    (p0.y + p0.height / 2) * H29,
    (p0.height * H29) / 2,
    (p0.height * H29) / 2,
    true,
  ),
);
const columns = Array.from({ length: N }, (_, i) =>
  rectNode(
    `p1-${String(i)}`,
    (p1.x + (i / N) * p1.width) * W29,
    p1.y * H29,
    (p1.width / N) * W29,
    p1.height * H29,
  ),
);
const rule = pathNode(
  'p2',
  [
    [p2.x * W29, (p2.y + p2.height / 2) * H29],
    [(p2.x + p2.width) * W29, (p2.y + p2.height / 2) * H29],
  ],
  p2.height * H29,
);
const nodes = [...columns, ...dots, rule, ...readingNodes()];
const map: Record<string, ReworkNodeRef29> = { p2: { part: 'p2', index: 0, count: 1 } };
for (let i = 0; i < N; i++) {
  map[`p0-${String(i)}`] = { part: 'p0', index: i, count: N };
  map[`p1-${String(i)}`] = { part: 'p1', index: i, count: N };
}
export const LT_REWORK_GLINT_EDGE_ITEM_29: ReworkItem29 = {
  design,
  scene: { width: W29, height: H29, nodes },
  refs: refsFor(nodes, map),
  geometry: {},
};
