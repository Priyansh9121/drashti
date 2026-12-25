import { describe, expect, it, vi } from 'vitest';
import {
  CircleGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Quaternion,
  ShaderLib,
  Vector3,
} from 'three';
import {
  isOrnamentFrame,
  readMaxOrnament,
  type MaxOrnamentSpec,
  type OrnamentBead,
  type OrnamentFrame,
  type OrnamentPose,
} from '../../../../../shared/lower-thirds/volumes/max-ornament';
import { BEAD_OPACITY, beadOpacityShader, buildMaxOrnamentGraph } from './max-ornament-three';

type PointsNode = Extract<MaxOrnamentSpec['nodes'][number], { kind: 'points' }>;
const node = (more: Partial<PointsNode> = {}): PointsNode => ({
  id: 'sparks',
  kind: 'points',
  bead: 'rounded-rail',
  anchor: [640, 360],
  box: [
    [-100, -100, -100],
    [100, 100, 100],
  ],
  section: 8,
  count: 16,
  roughness: 0.3,
  metalness: 0.6,
  fill: '#c9a227',
  stroke: 'none',
  strokeWidth: 0,
  opacity: 1,
  ...more,
});
const spec = (points: Partial<PointsNode> = {}, more: Partial<MaxOrnamentSpec> = {}): MaxOrnamentSpec => ({
  id: 'points-sample',
  seed: 29,
  motion: 'gold-sparks',
  material: 'metal',
  bounds: { x: 0, y: 0, width: 1280, height: 720 },
  camera: 'fixed-orthographic',
  nodes: [node(points)],
  ...more,
});
const frame = (beads: readonly OrnamentBead[], pose: Partial<OrnamentPose> = {}): OrnamentFrame => ({
  nodes: [{ id: 'sparks', x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1, opacity: 1, beads, ...pose }],
  camera: [0, 0, 4],
  light: [1.4, 1.8, 3, 2.2],
});
const meshOf = (graph: NonNullable<ReturnType<typeof buildMaxOrnamentGraph>>) => {
  const mesh = graph.root.children[0]?.children[0];
  if (!(mesh instanceof InstancedMesh)) throw new Error('Expected the instanced beads');
  return mesh;
};
const placeOf = (mesh: InstancedMesh, i: number) => {
  const [position, turn, scale] = [new Vector3(), new Quaternion(), new Vector3()];
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  matrix.decompose(position, turn, scale);
  return { position, turn, scale };
};

describe('a point field in the kernel: instanced beads, placed every frame', () => {
  it('builds one instanced mesh of `count` beads (an icosphere), none drawn before a frame', () => {
    const graph = buildMaxOrnamentGraph(spec());
    if (!graph) throw new Error('Expected a graph');
    const mesh = meshOf(graph);
    expect(mesh.geometry).toBeInstanceOf(IcosahedronGeometry);
    expect(mesh.instanceMatrix.count).toBe(16);
    expect(mesh.count).toBe(0);
    expect(graph.triangles).toBe(80 * 16);
    graph.dispose();
  });

  it('places each bead at its place, its diameter across, with its own opacity', () => {
    const graph = buildMaxOrnamentGraph(spec());
    if (!graph) throw new Error('Expected a graph');
    const mesh = meshOf(graph);
    graph.apply(
      frame([
        [0.1, 0.05, -0.02, 0.01, 1],
        [-0.2, 0, 0.03, 0.02, 0.25],
      ]),
    );
    expect(mesh.count).toBe(2);
    // The instance matrices are float32.
    const first = placeOf(mesh, 0);
    expect(first.position.x).toBeCloseTo(0.1, 6);
    expect(first.position.y).toBeCloseTo(0.05, 6);
    expect(first.position.z).toBeCloseTo(-0.02, 6);
    expect(first.scale.x).toBeCloseTo(0.01, 6);
    expect(first.turn.angleTo(new Quaternion())).toBeCloseTo(0, 4);
    const alpha = mesh.geometry.getAttribute(BEAD_OPACITY);
    expect(alpha.getX(1)).toBe(0.25);
    // A turned and scaled pose turns and scales the places (about the anchor); a bead keeps facing the viewer.
    graph.apply(frame([[0.1, 0, 0, 0.01, 1]], { rz: Math.PI / 2, scale: 2 }));
    const turned = placeOf(mesh, 0);
    expect(turned.position.x).toBeCloseTo(0, 6);
    expect(turned.position.y).toBeCloseTo(0.2, 6);
    expect(turned.scale.x).toBeCloseTo(0.02, 6);
    expect(turned.turn.angleTo(new Quaternion())).toBeCloseTo(0, 4);
    // The group only moves (to its anchor plus the pose's move).
    expect(graph.root.children[0]?.rotation.z).toBe(0);
    // Fewer beads next frame: only those are drawn; opacity 0 hides the field.
    graph.apply(frame([], { opacity: 0 }));
    expect(mesh.count).toBe(0);
    expect(graph.root.children[0]?.visible).toBe(false);
    graph.dispose();
  });

  it('draws a flat bead as a disc, and refuses a field over the triangle budget', () => {
    const flat = buildMaxOrnamentGraph(spec({ bead: 'flat-ribbon' }));
    if (!flat) throw new Error('Expected a graph');
    expect(meshOf(flat).geometry).toBeInstanceOf(CircleGeometry);
    expect(flat.triangles).toBe(12 * 16);
    flat.dispose();
    expect(buildMaxOrnamentGraph(spec({}, { triangleBudget: 80 * 16 }))).not.toBeNull();
    expect(buildMaxOrnamentGraph(spec({}, { triangleBudget: 80 * 16 - 1 }))).toBeNull();
  });

  it('frees its beads with the graph', () => {
    const graph = buildMaxOrnamentGraph(spec());
    if (!graph) throw new Error('Expected a graph');
    const mesh = meshOf(graph);
    const freed = vi.fn();
    const geometry = vi.fn();
    mesh.addEventListener('dispose', freed);
    mesh.geometry.addEventListener('dispose', geometry);
    graph.dispose();
    expect(freed).toHaveBeenCalledTimes(1);
    expect(geometry).toHaveBeenCalledTimes(1);
  });

  it('reads only a sound point field', () => {
    expect(readMaxOrnament(spec())).not.toBeNull();
    for (const bad of [
      { count: 0 },
      { count: 513 },
      { count: 1.5 },
      { section: 0.4 },
      { fill: 'none' },
      { anchor: [1300, 360] as const },
      {
        box: [
          [-100, -100, 0],
          [700, 100, 0],
        ] as const,
      },
      {
        box: [
          [0, 0, 9000],
          [1, 1, 0],
        ] as const,
      },
    ] as const)
      expect(readMaxOrnament(spec(bad as Partial<PointsNode>)), JSON.stringify(bad)).toBeNull();
    const channel = { ...node(), bead: 'open-rectangular-channel' };
    expect(readMaxOrnament({ ...spec(), nodes: [channel] })).toBeNull();
  });

  it('accepts beads only on a points node, at most its count, each a finite bead', () => {
    const own = readMaxOrnament(spec());
    if (!own) throw new Error('Expected a spec');
    expect(isOrnamentFrame(own, frame([[0, 0, 0, 0.01, 1]]))).toBe(true);
    expect(isOrnamentFrame(own, frame(Array.from({ length: 17 }, () => [0, 0, 0, 0.01, 1] as const)))).toBe(
      false,
    );
    expect(isOrnamentFrame(own, frame([[0, 0, 0, 0.01, 2]]))).toBe(false);
    expect(isOrnamentFrame(own, frame([[0, 0, 0, -1, 1]]))).toBe(false);
    expect(isOrnamentFrame(own, frame([[0, 0, Number.NaN, 0.01, 1]]))).toBe(false);
    expect(isOrnamentFrame(own, frame([[0, 0, 0, 0.01] as unknown as OrnamentBead]))).toBe(false);
    const rail = readMaxOrnament({
      ...spec(),
      nodes: [
        {
          id: 'sparks',
          kind: 'volume',
          geometry: 'swept-profile',
          profile: 'rounded-rail',
          anchor: [640, 360],
          path: [
            [0, 0, 0],
            [100, 0, 0],
          ],
          section: 8,
          segments: 4,
          roughness: 0.3,
          metalness: 0.6,
          fill: '#c9a227',
          stroke: 'none',
          strokeWidth: 0,
          opacity: 1,
        },
      ],
    });
    if (!rail) throw new Error('Expected a rail');
    expect(isOrnamentFrame(rail, frame([[0, 0, 0, 0.01, 1]]))).toBe(false);
  });

  it('multiplies each bead’s opacity into the standard material’s alpha with three’s own chunks', () => {
    const shader = {
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };
    beadOpacityShader(shader);
    const once = (text: string, part: string) => text.split(part).length - 1;
    expect(once(shader.vertexShader, `attribute float ${BEAD_OPACITY};`)).toBe(1);
    expect(once(shader.vertexShader, `vBeadOpacity = ${BEAD_OPACITY};`)).toBe(1);
    expect(once(shader.fragmentShader, 'varying float vBeadOpacity;')).toBe(1);
    expect(once(shader.fragmentShader, 'diffuseColor.a *= vBeadOpacity;')).toBe(1);
    // After the colour chunk, so it scales the final alpha.
    expect(shader.fragmentShader.indexOf('diffuseColor.a *= vBeadOpacity;')).toBeGreaterThan(
      shader.fragmentShader.indexOf('#include <color_fragment>'),
    );
  });
});
