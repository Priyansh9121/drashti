import { LT_REWORK_WORD_CASCADE_FADE_29 as design } from './lt-rework-word-cascade-fade-29';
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

/** Light relay: one opaque cell per measured word (p0, two placeholder words), a relay point (p1), the boundary path (p2). */
const [p0, p1, p2] = [partOf(design, 'p0'), partOf(design, 'p1'), partOf(design, 'p2')];
/** Sample measured word extents, normalised x/width; the real ones come from layout commit. */
const WORDS = [
  [0.04, 0.3],
  [0.36, 0.26],
] as const;
const cells = WORDS.map(([x, w], i) =>
  rectNode(`p0-${String(i)}`, x * W29, p0.y * H29, w * W29, p0.height * H29, 6),
);
const boundaries = WORDS.flatMap(([x, w]) => [x * W29, (x + w) * W29]);
const y = (p2.y + p2.height / 2) * H29;
const nodes = [
  ...cells,
  pathNode(
    'p2',
    boundaries.map((x): [number, number] => [x, y]),
    3,
  ),
  ellipseNode(
    'p1',
    (p1.x + p1.width / 2) * W29,
    p1.y * H29 + (p1.height * H29) / 2,
    (p1.width * W29) / 2,
    (p1.width * W29) / 2,
    true,
  ),
  ...readingNodes(),
];
export const LT_REWORK_WORD_CASCADE_FADE_ITEM_29: ReworkItem29 = {
  design,
  scene: { width: W29, height: H29, nodes },
  refs: refsFor(nodes, {
    'p0-0': { part: 'p0', index: 0, count: 2 },
    'p0-1': { part: 'p0', index: 1, count: 2 },
    p1: { part: 'p1', index: 0, count: 1 },
    p2: { part: 'p2', index: 0, count: 1 },
  }),
  // The ribbon the cells merge into: a 4px strip on the boundary path.
  geometry: { ribbon: { y: y - 2, height: 4 } },
};
