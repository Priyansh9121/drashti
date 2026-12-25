import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Mesh, OrthographicCamera, Quaternion, type BufferGeometry } from 'three';
import {
  isOrnamentFrame,
  ornamentUnit,
  type MaxOrnamentSpec,
  type OrnamentFrame,
  type OrnamentPose,
} from '../../../../../shared/lower-thirds/volumes/max-ornament';
import { buildMaxOrnamentGraph } from './max-ornament-three';

/*
 * The fixed orthographic camera and the frames the kernel accepts agree (B157): whatever an accepted frame turns,
 * scales, skews, morphs or lifts toward the viewer, every vertex it draws lies between the camera's near and far
 * planes, past the old camera's 3.9 included. Measured through three's own group and instance matrices.
 */
type Graph = NonNullable<ReturnType<typeof buildMaxOrnamentGraph>>;
type V3 = readonly [number, number, number];
type SpecNode = MaxOrnamentSpec['nodes'][number];

const times = (e: readonly number[], [x, y, z]: V3): V3 => [
  (e[0] ?? 0) * x + (e[4] ?? 0) * y + (e[8] ?? 0) * z + (e[12] ?? 0),
  (e[1] ?? 0) * x + (e[5] ?? 0) * y + (e[9] ?? 0) * z + (e[13] ?? 0),
  (e[2] ?? 0) * x + (e[6] ?? 0) * y + (e[10] ?? 0) * z + (e[14] ?? 0),
];
/** A geometry's drawn vertices: each index (or vertex) in its draw range. */
const drawnVertices = (geometry: BufferGeometry): V3[] => {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const count = Math.min(geometry.drawRange.count, index ? index.count : position.count);
  return Array.from({ length: count }, (_, i): V3 => {
    const v = index ? index.getX(i) : i;
    return [position.getX(v), position.getY(v), position.getZ(v)];
  });
};
/** The lowest and highest world z the graph draws (each visible node's group, each bead's instance). */
function drawnDepth(graph: Graph): readonly [number, number] {
  let [low, high] = [Infinity, -Infinity];
  for (const group of graph.root.children) {
    if (!group.visible) continue;
    const placed = new Matrix4().compose(
      group.position,
      new Quaternion().setFromEuler(group.rotation),
      group.scale,
    ).elements;
    for (const mesh of group.children) {
      if (!(mesh instanceof Mesh)) continue;
      const instances =
        mesh instanceof InstancedMesh
          ? Array.from({ length: mesh.count }, (_, i) => {
              const each = new Matrix4();
              mesh.getMatrixAt(i, each);
              return each.elements;
            })
          : [undefined];
      for (const instance of instances)
        for (const vertex of drawnVertices(mesh.geometry)) {
          const z = times(placed, instance ? times(instance, vertex) : vertex)[2];
          low = Math.min(low, z);
          high = Math.max(high, z);
        }
    }
  }
  return [low, high];
}
/** Every drawn vertex is between the camera's near and far planes; the depth drawn. */
function drawnWhole(graph: Graph): readonly [number, number] {
  const camera = graph.camera;
  if (!(camera instanceof OrthographicCamera)) throw new Error('Expected the fixed camera');
  const [low, high] = drawnDepth(graph);
  expect(high).toBeGreaterThan(low);
  // It looks down -z from its own z.
  expect(high).toBeLessThan(camera.position.z - camera.near);
  expect(low).toBeGreaterThan(camera.position.z - camera.far);
  return [low, high];
}

const ribbon = (more: Partial<Extract<SpecNode, { kind: 'volume' }>> = {}): SpecNode => ({
  id: 'beam',
  kind: 'volume',
  geometry: 'swept-profile',
  profile: 'flat-ribbon',
  anchor: [150, 100],
  path: [
    [-140, 0, 0],
    [140, 0, 0],
  ],
  section: 20,
  thickness: 2,
  segments: 16,
  roughness: 0.3,
  metalness: 0.6,
  fill: '#c9a227',
  stroke: 'none',
  strokeWidth: 0,
  opacity: 1,
  ...more,
});
const spec = (node: SpecNode, more: Partial<MaxOrnamentSpec> = {}): MaxOrnamentSpec => ({
  id: 'depth-sample',
  seed: 29,
  motion: 'beam-gl',
  material: 'metal',
  bounds: { x: 0, y: 0, width: 300, height: 200 },
  camera: 'fixed-orthographic',
  nodes: [node],
  ...more,
});
const pose = (id: string, more: Partial<OrnamentPose> = {}): OrnamentPose => ({
  id,
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  scale: 1,
  opacity: 1,
  ...more,
});
const frame = (one: OrnamentPose): OrnamentFrame => ({
  nodes: [one],
  camera: [0, 0, 4],
  light: [1.4, 1.8, 3, 2.2],
});
/** Built, with an accepted frame applied: past the old camera's near plane (z 3.9), and drawn whole. */
function drawsPast(own: MaxOrnamentSpec, at: OrnamentFrame): Graph {
  expect(isOrnamentFrame(own, at)).toBe(true);
  const graph = buildMaxOrnamentGraph(own);
  if (!graph) throw new Error('Expected a graph');
  graph.apply(at);
  const [, high] = drawnWhole(graph);
  expect(high).toBeGreaterThan(3.9);
  return graph;
}

describe('the fixed camera draws whole every frame the kernel accepts (B157)', () => {
  it('a static volume turned edge-on and scaled: its width becomes depth', () => {
    // 280 px on a 300 px frame is 1.49 world units; turned a quarter about y at 4x across, plus z 2: 5 units deep.
    const graph = drawsPast(spec(ribbon()), frame(pose('beam', { ry: -Math.PI / 2, scale: 2, sx: 2, z: 2 })));
    // Back at rest, the camera stands where it stood (the templates' camera never moves).
    graph.apply(frame(pose('beam')));
    drawnWhole(graph);
    expect(graph.camera.position.z).toBe(4);
    expect((graph.camera as OrthographicCamera).far).toBe(100);
    graph.dispose();
  });

  it('a static volume whose path reaches the validator’s 8192 px, scaled 4x in depth', () => {
    const deep = ribbon({
      anchor: [640, 360],
      path: [
        [-100, 0, 0],
        [100, 0, 8192],
      ],
    });
    const own = spec(deep, { bounds: { x: 0, y: 0, width: 1280, height: 720 } });
    const resting = buildMaxOrnamentGraph(own);
    if (!resting) throw new Error('Expected a graph');
    // At rest the camera already stood back for the path's own depth.
    const [, rest] = drawnWhole(resting);
    expect(rest).toBeCloseTo(8192 * ornamentUnit(own.bounds), 2);
    const stood = resting.camera.position.z;
    resting.dispose();
    const graph = drawsPast(own, frame(pose('beam', { scale: 2, sz: 2, z: 2 })));
    expect(graph.camera.position.z).toBeGreaterThan(stood);
    graph.dispose();
  });

  it('a live sweep: its morph path, skew and turns', () => {
    const graph = drawsPast(
      spec(ribbon({ live: true })),
      frame(
        pose('beam', {
          path: [
            [-0.7, 0.1, 3],
            [0.7, -0.1, 3],
          ],
          skewX: 1,
          rx: 0.3,
          scale: 2,
          sz: 2,
          z: 2,
        }),
      ),
    );
    graph.dispose();
  });

  it('a point field: each bead’s place and its own size', () => {
    const sparks: SpecNode = {
      id: 'sparks',
      kind: 'points',
      bead: 'rounded-rail',
      anchor: [150, 100],
      box: [
        [-100, -100, -100],
        [100, 100, 100],
      ],
      section: 8,
      count: 4,
      roughness: 0.3,
      metalness: 0.6,
      fill: '#c9a227',
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
    };
    // A bead 6 units out, 2 across: its near side at 7.
    const graph = drawsPast(
      spec(sparks, { motion: 'gold-sparks' }),
      frame(
        pose('sparks', {
          beads: [
            [0, 0, 6, 2, 1],
            [0.2, 0, -6, 1, 1],
          ],
        }),
      ),
    );
    expect(drawnDepth(graph)[1]).toBeCloseTo(7, 5);
    graph.dispose();
  });

  it('accepts a pose z as deep as the spec’s own reach (the Max adapter’s clamp), never under 2', () => {
    const narrow = spec(ribbon({ live: true }), { zReach: 800 });
    // 800 px on a 300 px frame: 4.27 world units, past the old 2.
    const reach = 800 * ornamentUnit(narrow.bounds);
    expect(isOrnamentFrame(narrow, frame(pose('beam', { z: reach })))).toBe(true);
    expect(isOrnamentFrame(narrow, frame(pose('beam', { z: -reach })))).toBe(true);
    expect(isOrnamentFrame(narrow, frame(pose('beam', { z: reach + 0.01 })))).toBe(false);
    const graph = drawsPast(narrow, frame(pose('beam', { z: reach })));
    graph.dispose();
    const wide = spec(ribbon({ live: true }), {
      bounds: { x: 0, y: 0, width: 1280, height: 720 },
      zReach: 800,
    });
    expect(isOrnamentFrame(wide, frame(pose('beam', { z: 2 })))).toBe(true);
    expect(isOrnamentFrame(wide, frame(pose('beam', { z: 2.01 })))).toBe(false);
    expect(isOrnamentFrame(spec(ribbon()), frame(pose('beam', { z: 2.01 })))).toBe(false);
  });
});
