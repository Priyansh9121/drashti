import { describe, expect, it } from 'vitest';
import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PointLight,
  type BufferGeometry,
} from 'three';
import type { MaxOrnamentSpec, OrnamentPose } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import {
  contourSpans,
  createLiveSweep,
  drawnSpans,
  foldChain,
  twistAt,
  type LivePlace,
  type LiveSweepShape,
} from './max-ornament-live';
import { buildMaxOrnamentGraph } from './max-ornament-three';

const same: LivePlace = (x, y, z) => [x, y, z, 1];
const standard = () =>
  new MeshStandardMaterial({
    color: '#c9a227',
    metalness: 0.6,
    roughness: 0.3,
    transparent: true,
    opacity: 1,
    depthWrite: true,
  });
/** The drawn vertices of a live mesh: [x, y, z] of each index in its draw range. */
const drawn = (geometry: BufferGeometry): [number, number, number][] => {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!index) throw new Error('Expected an index');
  const out: [number, number, number][] = [];
  for (let i = 0; i < geometry.drawRange.count; i++) {
    const v = index.getX(i);
    out.push([position.getX(v), position.getY(v), position.getZ(v)]);
  }
  return out;
};
const ribbon = (more: Partial<LiveSweepShape> = {}): LiveSweepShape => ({
  outline: [
    [-0.05, -0.005],
    [0.05, -0.005],
    [0.05, 0.005],
    [-0.05, 0.005],
  ],
  smooth: false,
  path: [
    [0, 0, 0],
    [1, 0, 0],
  ],
  segments: 20,
  contour: [0, 1],
  closed: false,
  ...more,
});

describe('live sweep maths: spans, fold chain, twist', () => {
  it('maps contour places to path fractions, wrapping a closed contour across its seam', () => {
    const fixed = (spans: readonly (readonly [number, number])[]) =>
      spans.map(([a, b]) => [Number(a.toFixed(9)), Number(b.toFixed(9))]);
    expect(fixed(contourSpans(0.5, 0.2, [0, 1], false))).toEqual([[0.4, 0.6]]);
    // A path covering the contour's [0.5, 1] backwards: place 0.75 is its middle.
    expect(contourSpans(0.75, 0.1, [1, 0.5], false)[0]?.map((f) => Number(f.toFixed(9)))).toEqual([0.4, 0.6]);
    // Closed: a gap centred on the seam (0) cuts both ends of a path covering the whole contour.
    const seam = contourSpans(0, 0.2, [0, 1], true).map(([a, b]) => [
      Number(a.toFixed(9)),
      Number(b.toFixed(9)),
    ]);
    expect(seam).toEqual([
      [0, 0.1],
      [0.9, 1],
    ]);
    // Open: the same gap only cuts its start.
    expect(contourSpans(0, 0.2, [0, 1], false).map(([a, b]) => [a, Number(b.toFixed(9))])).toEqual([
      [0, 0.1],
    ]);
    expect(contourSpans(0.5, 0, [0, 1], true)).toEqual([]);
  });

  it('draws [0, sweep] less the gap', () => {
    expect(drawnSpans(0, [])).toEqual([]);
    expect(drawnSpans(1, [])).toEqual([[0, 1]]);
    expect(drawnSpans(0.6, [[0.25, 0.35]])).toEqual([
      [0, 0.25],
      [0.35, 0.6],
    ]);
    expect(drawnSpans(0.6, [[0, 1]])).toEqual([]);
  });

  it('folds an inextensible chain: flat at depth 0 or flattened, hinges at their depths, fan-stacked onto panel 0', () => {
    const path = [
      [0, 0, 0],
      [8, 0, 0],
    ] as const;
    const fold = { panels: 8, panelsPerFold: 2, sections: 2 };
    const flat = foldChain(path, fold, 0, 0, 0, 0);
    expect(flat.map(([x, , z]) => [Number(x.toFixed(9)), z])).toEqual(
      Array.from({ length: 9 }, (_, j) => [j, 0]),
    );
    // Hinge 0 at d_0 = depth x tri(phase): tri(0.25) = 0.5.
    expect(foldChain(path, fold, 0.4, 0.25, 0, 0)[0]?.[2]).toBeCloseTo(0.2, 12);
    // Every panel stays one panel long.
    const folded = foldChain(path, fold, 0.4, 0, 0, 0);
    for (let j = 1; j < folded.length; j++) {
      const [a, b] = [folded[j - 1] ?? [0, 0, 0], folded[j] ?? [0, 0, 0]];
      expect(Math.hypot(b[0] - a[0], b[2] - a[2])).toBeCloseTo(1, 9);
    }
    // Flattened, every section lies flat whatever the depth.
    expect(foldChain(path, fold, 0.4, 0, 1, 0).every(([, , z]) => Math.abs(z) < 1e-12)).toBe(true);
    // Fully stacked: panel 1 folds back onto panel 0, so hinge 2 returns to hinge 0.
    const stacked = foldChain(path, fold, 0, 0, 0, 1);
    expect(stacked[2]?.[0]).toBeCloseTo(0, 9);
    expect(stacked[1]?.[0]).toBeCloseTo(1, 9);
  });

  it('twists as a helicoid along the drawn part, or as a travelling pulse', () => {
    expect(twistAt(0, 1, 0.5, 0)).toBe(0);
    expect(twistAt(1, 1, 0.5, 0)).toBe(1);
    expect(twistAt(0.5, 2, 0.5, 0.2)).toBe(2);
    expect(twistAt(0.6, 2, 0.5, 0.2)).toBeCloseTo(1, 12);
    expect(twistAt(0.8, 2, 0.5, 0.2)).toBe(0);
  });
});

describe('a live swept profile: rebuilt every frame in fixed buffers', () => {
  it('draws only [0, sweep], less its gap, and capped at every end', () => {
    const sweep = createLiveSweep(ribbon(), standard());
    const body = sweep.meshes[0]?.geometry;
    if (!body) throw new Error('Expected the body');
    sweep.update({}, same);
    expect(Math.max(...drawn(body).map(([x]) => x))).toBeCloseTo(1, 6);
    sweep.update({ sweep: 0.5 }, same);
    expect(Math.max(...drawn(body).map(([x]) => x))).toBeCloseTo(0.5, 6);
    sweep.update({ sweep: 1, gapAt: 0.5, gapLength: 0.2 }, same);
    const xs = drawn(body).map(([x]) => x);
    expect(xs.some((x) => x > 0.41 && x < 0.59)).toBe(false);
    expect(Math.max(...xs)).toBeCloseTo(1, 6);
    sweep.update({ sweep: 0 }, same);
    expect(body.drawRange.count).toBe(0);
    // The buffers never grow: the budget is what they hold.
    expect((body.getIndex()?.count ?? 0) / 3).toBeLessThanOrEqual(sweep.triangles);
  });

  it('twists its section about the path: a positive turn takes the +y edge toward -z', () => {
    const sweep = createLiveSweep(ribbon(), standard());
    const body = sweep.meshes[0]?.geometry;
    if (!body) throw new Error('Expected the body');
    sweep.update({ twist: Math.PI / 2 }, same);
    const end = drawn(body).filter(([x]) => x > 0.999);
    // At the end (s = 1) the ribbon stands on edge: its width runs along z, its +y edge at -z.
    expect(Math.max(...end.map(([, y]) => Math.abs(y)))).toBeLessThan(0.006);
    expect(Math.min(...end.map(([, , z]) => z))).toBeCloseTo(-0.05, 3);
  });

  it('paints its lit slice with a per-vertex alpha, over the drawn part, weighted by facing', () => {
    const light = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1 });
    const sweep = createLiveSweep(
      ribbon({ light: { edge: 'soft', facing: Math.PI / 6 } }),
      standard(),
      light,
    );
    expect(sweep.meshes).toHaveLength(2);
    const over = sweep.meshes[1];
    if (!(over instanceof Mesh)) throw new Error('Expected the light mesh');
    expect(light.vertexColors).toBe(true);
    expect(light.side).toBe(DoubleSide);
    expect(light.depthWrite).toBe(false);
    sweep.update({ lightOpacity: 0.8, lightAt: 0.5, lightWidth: 0.4 }, same);
    const geometry = over.geometry;
    const xs = drawn(geometry).map(([x]) => x);
    expect(Math.min(...xs)).toBeCloseTo(0.3, 6);
    expect(Math.max(...xs)).toBeCloseTo(0.7, 6);
    const alpha = geometry.getAttribute('color');
    const index = geometry.getIndex();
    const weights = Array.from({ length: geometry.drawRange.count }, (_, i) =>
      alpha.getW(index?.getX(i) ?? 0),
    );
    // Soft: brightest mid-slice; untwisted (turn 0), facing 30 degrees lights it at cos(30) / cos(30) = 1.
    expect(Math.max(...weights)).toBeCloseTo(0.8, 6);
    expect(Math.min(...weights)).toBeCloseTo(0, 6);
    // Turned away (a half turn), nothing is lit.
    sweep.update({ lightOpacity: 0.8, lightAt: 0.5, lightWidth: 0.4, twist: Math.PI, twistWidth: 4 }, same);
    const away = Array.from({ length: geometry.drawRange.count }, (_, i) => alpha.getW(index?.getX(i) ?? 0));
    expect(Math.max(...away)).toBeLessThan(0.8);
    sweep.update({ lightOpacity: 0 }, same);
    expect(geometry.drawRange.count).toBe(0);
  });

  it('keeps a fold that heads back the same way across (its width never flips into a half twist)', () => {
    const sweep = createLiveSweep(ribbon({ fold: { panels: 2, panelsPerFold: 2, sections: 1 } }), standard());
    const body = sweep.meshes[0]?.geometry;
    if (!body) throw new Error('Expected the body');
    // Fully stacked: panel 1 folds straight back over panel 0.
    sweep.update({ foldStack: 1 }, same);
    const position = body.getAttribute('position');
    const index = body.getIndex();
    const used = new Set(Array.from({ length: body.drawRange.count }, (_, k) => index?.getX(k) ?? 0));
    // Every ring (8 corners: a flat section's edge pairs) starts at its outline's first corner, u = -0.05.
    const firsts = [...used].filter((v) => v % 8 === 0);
    expect(firsts.length).toBeGreaterThan(4);
    for (const v of firsts) expect(position.getY(v)).toBeCloseTo(-0.05, 6);
    expect(Math.max(...drawn(body).map(([x]) => x))).toBeCloseTo(0.5, 6);
  });

  it('follows a morph path of the same length, and a fold chain', () => {
    const sweep = createLiveSweep(ribbon({ fold: { panels: 4, panelsPerFold: 2, sections: 1 } }), standard());
    const body = sweep.meshes[0]?.geometry;
    if (!body) throw new Error('Expected the body');
    sweep.update({ fold: 0.2 }, same);
    expect(Math.max(...drawn(body).map(([, , z]) => z))).toBeGreaterThan(0.15);
    sweep.update(
      {
        path: [
          [0, 1, 0],
          [1, 1, 0],
        ],
      },
      same,
    );
    expect(Math.min(...drawn(body).map(([, y]) => y))).toBeGreaterThan(0.9);
  });
});

const base: MaxOrnamentSpec = {
  id: 'live-sample',
  seed: 29,
  motion: 'beam-gl',
  material: 'metal',
  bounds: { x: 0, y: 0, width: 1000, height: 200 },
  camera: 'fixed-orthographic',
  nodes: [
    {
      id: 'beam',
      kind: 'volume',
      geometry: 'swept-profile',
      profile: 'flat-ribbon',
      anchor: [500, 100],
      path: [
        [-400, 0, 0],
        [400, 0, 0],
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
      live: true,
    },
  ],
};
const pose = (more: Partial<OrnamentPose> = {}): OrnamentPose => ({
  id: 'beam',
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
const frame = (more: Partial<OrnamentPose> = {}) => ({
  nodes: [pose(more)],
  camera: [0, 0, 4] as const,
  light: [1.4, 1.8, 3, 2.2] as const,
});

describe('live nodes in the kernel graph: skew, view, thickness, the camera’s depth', () => {
  const body = (graph: NonNullable<ReturnType<typeof buildMaxOrnamentGraph>>) => {
    const mesh = graph.root.children[0]?.children[0];
    if (!(mesh instanceof Mesh)) throw new Error('Expected a mesh');
    return mesh;
  };

  it('builds a double-sided live mesh of its own thickness, and skews it before its turns', () => {
    const graph = buildMaxOrnamentGraph(base);
    if (!graph) throw new Error('Expected a graph');
    const mesh = body(graph);
    expect((mesh.material as MeshStandardMaterial).side).toBe(DoubleSide);
    graph.apply(frame());
    const unit = 1.6 / 1000;
    const zs = drawn(mesh.geometry).map(([, , z]) => z);
    expect(Math.max(...zs)).toBeCloseTo(unit, 6);
    // skewX 1: x += y, so the +y edge (y = 10 px) shifts 10 px right.
    graph.apply(frame({ skewX: 1 }));
    const top = drawn(mesh.geometry).filter(([, y]) => y > 9 * unit);
    expect(Math.max(...top.map(([x]) => x))).toBeCloseTo((400 + 10) * unit, 5);
    graph.dispose();
  });

  it('applies a perspective view after every move, and an oblique one by z', () => {
    const unit = 1.6 / 1000;
    const near = buildMaxOrnamentGraph({
      ...base,
      nodes: [{ ...base.nodes[0], view: { kind: 'perspective', focal: 1000, vanish: [500, 100] } } as never],
    });
    if (!near) throw new Error('Expected a graph');
    // 100 px toward the viewer (its front face 101 px): x grows by focal / (focal - z) about the vanishing point.
    near.apply(frame({ z: 100 * unit }));
    const xs = drawn(body(near).geometry).map(([x]) => x);
    expect(Math.max(...xs)).toBeCloseTo(((400 * 1000) / 899) * unit, 5);
    near.dispose();
    const oblique = buildMaxOrnamentGraph({
      ...base,
      nodes: [{ ...base.nodes[0], view: { kind: 'oblique', perZ: [0, -1] } } as never],
    });
    if (!oblique) throw new Error('Expected a graph');
    // perZ y -1 px per px (y down): 50 px toward the viewer draws 50 px higher (its lower back edge: z 49 px).
    oblique.apply(frame({ z: 50 * unit }));
    const ys = drawn(body(oblique).geometry).map(([, y]) => y);
    expect(Math.min(...ys)).toBeCloseTo((49 - 10) * unit, 5);
    oblique.dispose();
  });

  it('stands the fixed camera back to draw its whole reach, and keeps the old camera otherwise', () => {
    const plain = buildMaxOrnamentGraph(base);
    if (!(plain?.camera instanceof OrthographicCamera)) throw new Error('Expected the fixed camera');
    expect(plain.camera.position.z).toBe(4);
    plain.dispose();
    // A narrow frame: 800 px of reach is 4.27 world units, past the old camera's 3.9.
    const narrow: MaxOrnamentSpec = {
      ...base,
      bounds: { x: 0, y: 0, width: 300, height: 200 },
      zReach: 800,
      nodes: [
        {
          ...base.nodes[0],
          anchor: [150, 100],
          path: [
            [-100, 0, 0],
            [100, 0, 0],
          ],
        } as never,
      ],
    };
    const deep = buildMaxOrnamentGraph(narrow);
    if (!(deep?.camera instanceof OrthographicCamera)) throw new Error('Expected the fixed camera');
    const unit = 1.6 / 300;
    const reach = (800 + 10) * unit;
    deep.apply(frame({ z: 800 * unit }));
    expect(deep.camera.position.z - deep.camera.near).toBeGreaterThan(reach);
    expect(deep.camera.position.z + reach).toBeLessThan(deep.camera.far);
    // The key light moves in front of it too; at a template's reach (under its z of 3) it stays where it was.
    const key = (graph: typeof deep) => graph.scene.children.find((child) => child instanceof PointLight);
    expect(key(deep)?.position.z).toBeCloseTo(reach + 1, 12);
    deep.dispose();
    const wide = buildMaxOrnamentGraph({ ...base, zReach: 800 });
    if (!wide) throw new Error('Expected a graph');
    wide.apply(frame());
    expect(key(wide)?.position.z).toBe(3);
    expect(wide.camera.position.z).toBe(4);
    wide.dispose();
  });

  it('rests a node at its own lift (an item’s anchor z), plus its pose’s z', () => {
    const lifted = buildMaxOrnamentGraph({ ...base, nodes: [{ ...base.nodes[0], lift: 50 } as never] });
    if (!lifted) throw new Error('Expected a graph');
    const unit = 1.6 / 1000;
    lifted.apply(frame({ z: 10 * unit }));
    expect(lifted.root.children[0]?.position.z).toBeCloseTo(60 * unit, 12);
    lifted.dispose();
  });
});
