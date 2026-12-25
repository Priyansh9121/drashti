import {
  AmbientLight,
  BufferGeometry,
  CircleGeometry,
  CurvePath,
  DynamicDrawUsage,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  LineCurve3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Path,
  PerspectiveCamera,
  PointLight,
  Quaternion,
  Scene,
  Shape,
  ShapeUtils,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import {
  ornamentUnit,
  readMaxOrnament,
  type MaxOrnamentSpec,
  type OrnamentBeadProfile,
  type OrnamentFrame,
  type OrnamentNode,
  type OrnamentPose,
  type OrnamentView,
  type OrnamentVolumeProfile,
} from '../../../../../shared/lower-thirds/volumes/max-ornament';
import { createLiveSolid, createLiveSweep, type LivePlace } from './max-ornament-live';

/*
 * The Max kernel (trans-b): a validated ornament spec (shared/lower-thirds/volumes/max-ornament.ts) built as a three.js scene, CPU only
 * until a backend draws it. Its fixed orthographic camera follows each frame's depth, so nothing an accepted frame
 * draws is clipped (B157). Its limits beyond the contract (B143), none of which the six reviewed Max items or the Max
 * templates reach where it would show (max-ornament-limits.test.ts):
 * - Triangles. A round bead is an 80-triangle icosphere and a flat bead a 12-triangle disc, each drawn as many times as
 *   the field holds beads, beside the meshes. Under an item's 18,000-triangle budget a field holds about 200 round
 *   beads; a scene over its budget is refused, and the item shows its Pro version.
 * - Repeated path points. A swept profile drops a point equal to the one before it, so a morph path for it (a
 *   takeover's, as long as the old path) is not used: only its anchor moves.
 * - Lit faces. A light's `facing` weight follows the twist's turn only, not a fold panel's tilt (as ribbon-gl's flat
 *   twin weights its quads).
 */
type VolumeNode = Extract<OrnamentNode, { kind: 'volume' }>;
/*
 * A profile's shape inside its square section (side 1). Not given by the template data (owner's look): a flat ribbon
 * is a quarter as thick as it is wide; a channel 0.7 deep with 0.2 walls, open towards the viewer; a rail is round.
 */
export const VOLUME_RIBBON_THICKNESS = 0.25;
export const VOLUME_CHANNEL_DEPTH = 0.7;
export const VOLUME_CHANNEL_WALL = 0.2;
export const VOLUME_RAIL_SIDES = 12;
/** A chamfered solid's bevel, as a share of its thickness (owner's look). */
export const VOLUME_CHAMFER = 0.18;
/** A round bead is an icosphere of this detail (80 triangles); a flat bead a disc of this many sides (owner's look). */
export const VOLUME_BEAD_DETAIL = 1;
export const VOLUME_DISC_SIDES = 12;
/** The instanced attribute that carries each bead's own opacity. */
export const BEAD_OPACITY = 'beadOpacity';

/** One bead's mesh, 1 across: a round bead, or a disc facing the viewer (+z). */
function beadGeometry(bead: OrnamentBeadProfile): BufferGeometry {
  return bead === 'rounded-rail'
    ? new IcosahedronGeometry(0.5, VOLUME_BEAD_DETAIL)
    : new CircleGeometry(0.5, VOLUME_DISC_SIDES);
}

/**
 * The standard material, with each bead's own opacity (BEAD_OPACITY) multiplied into its alpha: three.js's own shader
 * chunks, no texture. Used as the bead material's onBeforeCompile.
 */
export function beadOpacityShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>\nattribute float ${BEAD_OPACITY};\nvarying float vBeadOpacity;`,
    )
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBeadOpacity = ${BEAD_OPACITY};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vBeadOpacity;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vBeadOpacity;');
}

type V3 = readonly [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};

/** A profile's corners across its path; `thickness` (world units), when given, is a ribbon's or channel's depth. */
function profileOutline(
  profile: OrnamentVolumeProfile,
  size: number,
  thickness?: number,
): (readonly [number, number])[] {
  const w = size / 2;
  if (profile === 'rounded-rail')
    return Array.from({ length: VOLUME_RAIL_SIDES }, (_, i) => {
      const a = (i / VOLUME_RAIL_SIDES) * Math.PI * 2;
      return [Math.cos(a) * w, Math.sin(a) * w] as const;
    });
  if (profile === 'flat-ribbon') {
    const t = (thickness ?? size * VOLUME_RIBBON_THICKNESS) / 2;
    return [
      [-w, -t],
      [w, -t],
      [w, t],
      [-w, t],
    ];
  }
  const h = (thickness ?? size * VOLUME_CHANNEL_DEPTH) / 2,
    k = size * VOLUME_CHANNEL_WALL;
  return [
    [-w, -h],
    [w, -h],
    [w, h],
    [w - k, h],
    [w - k, -h + k],
    [-w + k, -h + k],
    [-w + k, h],
    [-w, h],
  ];
}

/** At most segments + 1 points: the authored vertices, or equal arc-length samples of a longer path. */
function sweepPoints(path: readonly V3[], segments: number): V3[] {
  if (path.length - 1 <= segments) return [...path];
  const lengths = [0];
  for (let i = 1; i < path.length; i++)
    lengths.push((lengths[i - 1] ?? 0) + Math.hypot(...sub(path[i] ?? [0, 0, 0], path[i - 1] ?? [0, 0, 0])));
  const total = lengths[lengths.length - 1] ?? 0;
  return Array.from({ length: segments + 1 }, (_, n): V3 => {
    const at = (total * n) / segments;
    let i = 1;
    while (i < path.length - 1 && (lengths[i] ?? 0) < at) i++;
    const a = path[i - 1] ?? [0, 0, 0],
      b = path[i] ?? a;
    const span = (lengths[i] ?? 0) - (lengths[i - 1] ?? 0);
    return add(a, sub(b, a), span > 0 ? (at - (lengths[i - 1] ?? 0)) / span : 0);
  });
}

/** The profile swept along the XYZ path, its broad side towards the viewer, mitred at each authored corner. */
function sweptVolume(
  node: VolumeNode,
  path: readonly V3[],
  size: number,
  thickness?: number,
): BufferGeometry {
  const outline = profileOutline(node.profile, size, thickness);
  // A point repeating the one before has no direction of its own: it would flare its ring by the widest mitre, collapse
  // a first ring to a line, or turn a last ring to world x. The validated path keeps at least two distinct points.
  const distinct = path.filter((point, i) => {
    const before = path[i - 1];
    return !before || point.some((value, axis) => value !== before[axis]);
  });
  const rings = sweepPoints(distinct, node.segments);
  const positions: number[] = [];
  const index: number[] = [];
  const directions = rings.slice(1).map((point, i) => norm(sub(point, rings[i] ?? point)));
  rings.forEach((point, i) => {
    const before = directions[i - 1],
      after = directions[i];
    let tangent = norm(before && after ? add(before, after) : (before ?? after ?? [1, 0, 0]));
    if (dot(tangent, tangent) === 0) tangent = after ?? [1, 0, 0];
    // "Up" is the viewer's direction (z) made square to the path; a path straight at the viewer uses y.
    let up = add([0, 0, 1], tangent, -tangent[2]);
    if (dot(up, up) < 1e-9) up = add([0, 1, 0], tangent, -tangent[1]);
    up = norm(up);
    const side = norm(cross(up, tangent));
    const mitre = 1 / Math.max(0.35, dot(tangent, after ?? before ?? tangent));
    for (const [u, v] of outline) positions.push(...add(add(point, side, u * mitre), up, v));
  });
  const n = outline.length;
  for (let r = 0; r + 1 < rings.length; r++)
    for (let c = 0; c < n; c++) {
      const a = r * n + c,
        b = r * n + ((c + 1) % n),
        d = (r + 1) * n + c,
        e = (r + 1) * n + ((c + 1) % n);
      index.push(a, b, e, a, e, d);
    }
  const caps = ShapeUtils.triangulateShape(
    outline.map(([u, v]) => new Vector2(u, v)),
    [],
  );
  const last = (rings.length - 1) * n;
  for (const [a = 0, b = 0, c = 0] of caps) index.push(a, c, b, last + a, last + b, last + c);
  let geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  if (node.profile !== 'rounded-rail') {
    // A ribbon's and a channel's faces stay flat (sharp edges); a rail is smooth.
    const flat = geometry.toNonIndexed();
    geometry.dispose();
    geometry = flat;
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** The path's outline as a chamfered slab, bent to the path's own z at each corner (a channel is left open). */
function chamferedVolume(node: VolumeNode, path: readonly V3[], size: number): BufferGeometry {
  let corners = path.map(([x, y]) => [x, y] as const);
  const [head, tail] = [corners[0], corners[corners.length - 1]];
  if (corners.length > 2 && head?.[0] === tail?.[0] && head?.[1] === tail?.[1])
    corners = corners.slice(0, -1);
  const area = (list: readonly (readonly [number, number])[]) =>
    ShapeUtils.area(list.map(([x, y]) => new Vector2(x, y)));
  if (corners.length < 3 || Math.abs(area(corners)) < 1e-10) {
    // Two points (or a flat line): a bar of the section's width along them.
    const a = corners[0] ?? [0, 0],
      b = corners[corners.length - 1] ?? a;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dy);
    // A path that travels only in z is one point on the page: a post of the section's size there, never no mesh.
    const [px, py] = l > 0 ? [(-dy / l) * (size / 2), (dx / l) * (size / 2)] : [0, size / 2];
    const ex = l > 0 ? 0 : size / 2;
    corners = [
      [a[0] - ex + px, a[1] + py],
      [b[0] + ex + px, b[1] + py],
      [b[0] + ex - px, b[1] - py],
      [a[0] - ex - px, a[1] - py],
    ];
  }
  if (area(corners) < 0) corners = [...corners].reverse();
  const shape = new Shape(corners.map(([x, y]) => new Vector2(x, y)));
  if (node.profile === 'open-rectangular-channel') {
    const xs = corners.map(([x]) => x),
      ys = corners.map(([, y]) => y);
    const small = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const keep = 1 - (2 * size) / Math.max(small, 1e-9);
    if (keep >= 0.2) {
      const cx = xs.reduce((sum, x) => sum + x, 0) / xs.length,
        cy = ys.reduce((sum, y) => sum + y, 0) / ys.length;
      shape.holes.push(
        new Path(
          [...corners].reverse().map(([x, y]) => new Vector2(cx + (x - cx) * keep, cy + (y - cy) * keep)),
        ),
      );
    }
  }
  const bevel = size * VOLUME_CHAMFER;
  const geometry = new ExtrudeGeometry(shape, {
    depth: size - 2 * bevel,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: node.profile === 'rounded-rail' ? 3 : 1,
    curveSegments: 4,
  });
  geometry.translate(0, 0, bevel - size / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i);
    let weight = 0,
      lift = 0;
    for (const [px, py, pz] of path) {
      const w = 1 / ((px - x) ** 2 + (py - y) ** 2 + 1e-9);
      weight += w;
      lift += w * pz;
    }
    position.setZ(i, position.getZ(i) + lift / weight);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const triangles = (geometry: BufferGeometry) =>
  (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;

export interface MaxOrnamentGraph {
  scene: Scene;
  camera: PerspectiveCamera | OrthographicCamera;
  /** Triangles in the built scene (counted at construction). */
  triangles: number;
  root: Group;
  apply(frame: OrnamentFrame): void;
  resize(width: number, height: number): void;
  dispose(): void;
}
interface Volume {
  group: Group;
  centre: readonly [number, number];
  /** The anchor's own z (world units): the group rests there, plus the pose's z. */
  lift: number;
  materials: Material[];
  /** Its surface materials and light (a volume's glow), whose colours a pose may set for the frame. */
  surfaces: MeshStandardMaterial[];
  glow?: MeshBasicMaterial;
  /** Its own fill and light colour, and the pair last set ('fill glow'). */
  fill: string;
  light?: string;
  inked: string;
  /**
   * A live node (a point field, or a volume rebuilt or moved per vertex): its group only moves; this places its parts
   * every frame from the pose, through `place`, and returns how far its drawing reaches past any placed point (a
   * bead's radius; 0 for a mesh, whose vertices are the placed points).
   */
  live?: (pose: OrnamentPose, place: LivePlace) => number;
  /** A static node: the farthest vertex from its group's origin (world units, before its pose's scale and turns). */
  radius: number;
  /** The world z it draws between, as last placed (undefined: nothing drawn). */
  depth?: readonly [number, number];
  /** Its view in world units about the bounds' centre. */
  view?: WorldView;
}
type WorldView =
  | { kind: 'perspective'; focal: number; vanish: readonly [number, number] }
  | { kind: 'oblique'; perZ: readonly [number, number] };

/**
 * Where a live node's local point (world units about its anchor, y up) draws, relative to its group at `origin`: the
 * pose's skew, then scale (scale x sx, sy, sz) and turns (XYZ) about the anchor, as a static node's group would place
 * it; then the view, on the point's place in the frame (z itself is kept, for depth order and light). The fourth value
 * is the view's size factor at that point.
 */
function placement(
  pose: OrnamentPose,
  origin: readonly [number, number, number],
  view?: WorldView,
): LivePlace {
  const e = new Matrix4().compose(
    new Vector3(0, 0, 0),
    new Quaternion().setFromEuler(new Euler(pose.rx, pose.ry, pose.rz)),
    new Vector3(pose.scale * (pose.sx ?? 1), pose.scale * (pose.sy ?? 1), pose.scale * (pose.sz ?? 1)),
  ).elements;
  const [a = 1, b = 0, c = 0, , d = 0, f = 1, g = 0, , h = 0, i = 0, j = 1] = e;
  const [kx, ky] = [pose.skewX ?? 0, pose.skewY ?? 0];
  const [ox, oy, oz] = origin;
  return (x0, y0, z) => {
    const x = x0 + kx * y0,
      y = y0 + ky * x0;
    const rx = a * x + d * y + h * z,
      ry = b * x + f * y + i * z,
      rz = c * x + g * y + j * z;
    if (!view) return [rx, ry, rz, 1];
    const [wx, wy, wz] = [ox + rx, oy + ry, oz + rz];
    if (view.kind === 'oblique') return [rx + view.perZ[0] * wz, ry + view.perZ[1] * wz, rz, 1];
    // Never through the eye: the contract keeps z under the focal; this only guards the division.
    const k = view.focal / Math.max(view.focal * 0.05, view.focal - wz);
    const [vx, vy] = view.vanish;
    return [vx + (wx - vx) * k - ox, vy + (wy - vy) * k - oy, rz, k];
  };
}

/** The farthest vertex of a group's meshes from the group's origin (world units, before the group's own pose). */
function radiusOf(group: Group): number {
  let most = 0;
  for (const child of group.children) {
    if (!(child instanceof Mesh)) continue;
    const p = child.geometry.getAttribute('position').array;
    for (let i = 0; i + 2 < p.length; i += 3)
      most = Math.max(most, Math.hypot(p[i] ?? 0, p[i + 1] ?? 0, p[i + 2] ?? 0));
  }
  return most;
}

/** How far a node's own geometry reaches toward or away from the viewer at rest, in source px. */
function nodeReach(node: OrnamentNode): number {
  if (node.kind === 'volume')
    return (
      Math.abs(node.lift ?? 0) +
      Math.max(...node.path.map(([, , z]) => Math.abs(z))) +
      Math.max(node.section, node.thickness ?? 0) / 2
    );
  if (node.kind === 'points')
    return Math.abs(node.lift ?? 0) + Math.max(...node.box.map(([, , z]) => Math.abs(z))) + node.section / 2;
  return 0;
}

/** CPU scene construction is separate from the explicitly gated WebGL renderer. No texture, font or network asset. */
export function buildMaxOrnamentGraph(input: MaxOrnamentSpec): MaxOrnamentGraph | null {
  const spec = readMaxOrnament(input);
  if (!spec) return null;
  const scene = new Scene();
  const root = new Group();
  scene.add(root);
  const unit = ornamentUnit(spec.bounds);
  const fixed = spec.camera === 'fixed-orthographic';
  const half = [(spec.bounds.width * unit) / 2, (spec.bounds.height * unit) / 2] as const;
  // How deep the fixed camera draws either way (world units): what a pose may add, plus the deepest node's own depth.
  const reach = ((spec.zReach ?? 0) + Math.max(0, ...spec.nodes.map(nodeReach))) * unit;
  // It stands in front of all of it (never nearer than its old 4) and sees as far behind.
  const stand = Math.max(4, reach + 1);
  const far = Math.max(100, stand + reach + 1);
  const camera = fixed
    ? new OrthographicCamera(-half[0], half[0], half[1], -half[1], 0.1, far)
    : new PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, fixed ? stand : 4);
  const ambient = new AmbientLight(0xffffff, 1.5);
  const key = new PointLight(0xffffff, 18, 20, 2);
  key.position.set(1.4, 1.8, 3);
  scene.add(ambient, key);
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const instanced = new Set<InstancedMesh>();
  // Triangles drawn beyond each geometry's own once (a point field draws its bead `count` times).
  let repeated = 0;
  const volumes = new Map<string, Volume>();
  const origin = [spec.bounds.x + spec.bounds.width / 2, spec.bounds.y + spec.bounds.height / 2] as const;
  const worldView = (view: OrnamentView | undefined): WorldView | undefined =>
    view?.kind === 'perspective'
      ? {
          kind: 'perspective',
          focal: view.focal * unit,
          vanish: [(view.vanish[0] - origin[0]) * unit, -(view.vanish[1] - origin[1]) * unit],
        }
      : view?.kind === 'oblique'
        ? { kind: 'oblique', perZ: [view.perZ[0], -view.perZ[1]] }
        : undefined;
  const materialDepth = { metal: 0.12, paper: 0.035, ceramic: 0.1, glass: 0.19 }[spec.material];
  const finish = { metal: [0.5, 0.32], paper: [0, 0.88], ceramic: [0.06, 0.38], glass: [0.18, 0.16] }[
    spec.material
  ];
  let disposed = false;
  let distance = 1;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const mesh of instanced) mesh.dispose();
    instanced.clear();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    geometries.clear();
    materials.clear();
    volumes.clear();
    scene.remove(root, ambient, key);
  };
  const material = (colour: string, target: Volume, own?: { metalness: number; roughness: number }) => {
    const made = new MeshStandardMaterial({
      color: colour,
      metalness: own ? own.metalness : (finish[0] ?? 0),
      roughness: own ? own.roughness : (finish[1] ?? 0.5),
      transparent: true,
      opacity: 1,
      depthWrite: true,
    });
    materials.add(made);
    target.materials.push(made);
    target.surfaces.push(made);
    return made;
  };
  // A pose's colours for the frame (a takeover's outgoing look fading to the node's own), set only when they change.
  const ink = (volume: Volume, pose: OrnamentPose) => {
    const fill = pose.fill ?? volume.fill;
    const light = pose.glow ?? volume.light;
    const inked = `${fill} ${light ?? ''}`;
    if (inked === volume.inked) return;
    volume.inked = inked;
    for (const surface of volume.surfaces) surface.color.set(fill);
    if (volume.glow && light) volume.glow.color.set(light);
  };
  const add = (geometry: BufferGeometry, colour: string, target: Volume, own?: VolumeNode) => {
    geometries.add(geometry);
    target.group.add(new Mesh(geometry, material(colour, target, own)));
  };
  const centreOf = (node: OrnamentNode): readonly [number, number] => {
    if (node.kind === 'volume' || node.kind === 'points') return node.anchor;
    if (node.kind === 'ellipse') return [node.cx, node.cy];
    if (node.kind === 'rect') return [node.x + node.width / 2, node.y + node.height / 2];
    return [
      (Math.min(...node.points.map(([x]) => x)) + Math.max(...node.points.map(([x]) => x))) / 2,
      (Math.min(...node.points.map(([, y]) => y)) + Math.max(...node.points.map(([, y]) => y))) / 2,
    ];
  };
  try {
    for (const node of spec.nodes) {
      const depth = node.depth ?? materialDepth;
      const centre = centreOf(node);
      const volume: Volume = {
        group: new Group(),
        centre: [(centre[0] - origin[0]) * unit, -(centre[1] - origin[1]) * unit],
        lift: (node.kind === 'volume' || node.kind === 'points' ? (node.lift ?? 0) : 0) * unit,
        radius: 0,
        materials: [],
        surfaces: [],
        fill: node.fill,
        inked: `${node.fill} ${node.kind === 'volume' ? (node.light?.colour ?? '') : ''}`,
      };
      if (node.kind === 'volume' && node.light) volume.light = node.light.colour;
      volume.group.name = node.id;
      volume.group.position.set(volume.centre[0], volume.centre[1], 0);
      const view = node.kind === 'volume' || node.kind === 'points' ? worldView(node.view) : undefined;
      if (view) volume.view = view;
      if (node.kind === 'points') {
        const bead = beadGeometry(node.bead);
        geometries.add(bead);
        const alpha = new InstancedBufferAttribute(new Float32Array(node.count), 1);
        alpha.setUsage(DynamicDrawUsage);
        bead.setAttribute(BEAD_OPACITY, alpha);
        const made = material(node.fill, volume, node);
        // Beads overlap their own trail and particles: blended, never cutting each other out of the depth buffer.
        made.depthWrite = false;
        made.onBeforeCompile = beadOpacityShader;
        made.customProgramCacheKey = () => 'max-ornament-bead';
        const mesh = new InstancedMesh(bead, made, node.count);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        // Its places change every frame; the field's box is inside the bounds the camera frames.
        mesh.frustumCulled = false;
        instanced.add(mesh);
        volume.group.add(mesh);
        repeated += triangles(bead) * (node.count - 1);
        const matrix = new Matrix4();
        volume.live = (pose, place) => {
          const beads = (pose.beads ?? []).slice(0, node.count);
          // A bead keeps facing the viewer: the pose turns its place, and scales its size by its own x and y.
          const size = pose.scale * Math.sqrt(Math.max(0, (pose.sx ?? 1) * (pose.sy ?? 1)));
          let widest = 0;
          beads.forEach(([x, y, z, diameter, opacity], i) => {
            const [px, py, pz, k] = place(x, y, z);
            const across = Math.max(0, diameter * size * k);
            widest = Math.max(widest, across);
            mesh.setMatrixAt(i, matrix.makeScale(across, across, across).setPosition(px, py, pz));
            alpha.setX(i, Math.min(1, Math.max(0, opacity)));
          });
          mesh.count = beads.length;
          mesh.instanceMatrix.needsUpdate = true;
          alpha.needsUpdate = true;
          // A bead's geometry spans one unit across at scale 1 (beadGeometry).
          return widest / 2;
        };
        volumes.set(node.id, volume);
        root.add(volume.group);
        continue;
      }
      if (node.kind === 'volume') {
        const path = node.path.map(([x, y, z]) => [x * unit, -y * unit, z * unit] as const);
        const size = node.section * unit;
        const thickness = node.thickness === undefined ? undefined : node.thickness * unit;
        const live =
          node.live === true ||
          node.contour !== undefined ||
          node.light !== undefined ||
          node.fold !== undefined ||
          node.view !== undefined;
        if (live && node.geometry === 'swept-profile') {
          // Rebuilt every frame from its pose: sweep, gap, twist, fold, light and path, then skew, turns and view.
          const glow = node.light
            ? new MeshBasicMaterial({ color: node.light.colour, transparent: true, opacity: 1 })
            : undefined;
          if (glow) {
            materials.add(glow);
            volume.materials.push(glow);
            volume.glow = glow;
          }
          const sweep = createLiveSweep(
            {
              outline: profileOutline(node.profile, size, thickness),
              smooth: node.profile === 'rounded-rail',
              path: path.filter((point, i) => {
                const before = path[i - 1];
                return !before || point.some((value, axis) => value !== before[axis]);
              }),
              segments: node.segments,
              contour: node.contour?.span ?? [0, 1],
              closed: node.contour?.closed ?? false,
              ...(node.fold ? { fold: node.fold } : {}),
              ...(node.light
                ? {
                    light: {
                      edge: node.light.edge,
                      ...(node.light.facing === undefined ? {} : { facing: node.light.facing }),
                    },
                  }
                : {}),
            },
            material(node.fill, volume, node),
            glow,
          );
          // Its buffers are made at their most, so the budget counts all they can hold.
          for (const geometry of sweep.geometries) geometries.add(geometry);
          volume.group.add(...sweep.meshes);
          volume.live = (pose, place) => {
            sweep.update(pose, place);
            return 0;
          };
          volumes.set(node.id, volume);
          root.add(volume.group);
          continue;
        }
        const geometry =
          node.geometry === 'swept-profile'
            ? sweptVolume(node, path, size, thickness)
            : chamferedVolume(node, path, size);
        add(geometry, node.fill, volume, node);
        if (live) {
          // A solid with skew or a view: its resting vertices are placed every frame.
          const solid = createLiveSolid(geometry);
          volume.live = (_pose, place) => {
            solid.update(place);
            return 0;
          };
        }
        volumes.set(node.id, volume);
        root.add(volume.group);
        continue;
      }
      const shape = new Shape();
      let outline: Vector3[];
      if (node.kind === 'polygon' || node.kind === 'polyline') {
        outline = node.points.map(
          ([x, y]) => new Vector3((x - centre[0]) * unit, -(y - centre[1]) * unit, depth / 2),
        );
        const first = outline[0];
        if (!first) throw new Error('No ornament vertices');
        shape.moveTo(first.x, first.y);
        for (const point of outline.slice(1)) shape.lineTo(point.x, point.y);
        if (node.kind === 'polygon') {
          shape.closePath();
          outline.push(new Vector3(first.x, first.y, first.z));
        }
      } else {
        if (node.kind === 'ellipse')
          shape.absellipse(0, 0, node.rx * unit, node.ry * unit, 0, Math.PI * 2, false);
        else {
          const w = (node.width * unit) / 2,
            h = (node.height * unit) / 2,
            r = node.radius * unit;
          shape
            .moveTo(-w + r, -h)
            .lineTo(w - r, -h)
            .quadraticCurveTo(w, -h, w, -h + r)
            .lineTo(w, h - r)
            .quadraticCurveTo(w, h, w - r, h)
            .lineTo(-w + r, h)
            .quadraticCurveTo(-w, h, -w, h - r)
            .lineTo(-w, -h + r)
            .quadraticCurveTo(-w, -h, -w + r, -h)
            .closePath();
        }
        outline = shape.getPoints(12).map((point) => new Vector3(point.x, point.y, depth / 2));
      }
      if (node.fill !== 'none' && node.kind !== 'polyline') {
        const geometry = new ExtrudeGeometry(shape, {
          depth,
          steps: 1,
          bevelEnabled: true,
          bevelThickness: 0.007,
          bevelSize: 0.004,
          bevelSegments: 1,
          curveSegments: 12,
        });
        geometry.translate(0, 0, -depth / 2);
        add(geometry, node.fill, volume);
      }
      if (node.stroke !== 'none' && node.strokeWidth > 0) {
        const path = new CurvePath<Vector3>();
        for (let i = 1; i < outline.length; i++) {
          const a = outline[i - 1],
            b = outline[i];
          if (a && b && (a.x !== b.x || a.y !== b.y)) path.add(new LineCurve3(a, b));
        }
        add(
          new TubeGeometry(
            path,
            Math.max(8, Math.min(512, outline.length * 4)),
            (node.strokeWidth * unit) / 2,
            6,
            false,
          ),
          node.stroke,
          volume,
        );
      }
      volumes.set(node.id, volume);
      root.add(volume.group);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  // A static node's reach about its anchor, and where it draws until its first pose (its group at z 0).
  for (const volume of volumes.values())
    if (!volume.live) {
      volume.radius = radiusOf(volume.group);
      volume.depth = [-volume.radius, volume.radius];
    }
  let count = repeated;
  for (const geometry of geometries) count += triangles(geometry);
  if (spec.triangleBudget !== undefined && count > spec.triangleBudget) {
    dispose();
    return null;
  }
  return {
    scene,
    camera,
    triangles: count,
    root,
    apply(frame) {
      if (disposed) return;
      for (const pose of frame.nodes) {
        const volume = volumes.get(pose.id);
        if (!volume) continue;
        if (volume.live) {
          const at = [volume.centre[0] + pose.x, volume.centre[1] + pose.y, volume.lift + pose.z] as const;
          volume.group.position.set(...at);
          volume.group.rotation.set(0, 0, 0);
          volume.group.scale.set(1, 1, 1);
          volume.group.visible = pose.opacity > 0;
          for (const material of volume.materials) material.opacity = pose.opacity;
          ink(volume, pose);
          // Every point it draws is placed here: their z, plus a bead's radius, is exactly how deep it draws.
          const placed = placement(pose, at, volume.view);
          let [low, high] = [Infinity, -Infinity];
          const margin = volume.live(pose, (x, y, z) => {
            const out = placed(x, y, z);
            low = Math.min(low, out[2]);
            high = Math.max(high, out[2]);
            return out;
          });
          volume.depth =
            pose.opacity > 0 && low <= high ? [at[2] + low - margin, at[2] + high + margin] : undefined;
          continue;
        }
        // Turned any way, a static node reaches no farther from its anchor than its radius times its largest scale.
        const most = pose.scale * Math.max(pose.sx ?? 1, pose.sy ?? 1, pose.sz ?? 1) * volume.radius;
        const z = volume.lift + pose.z;
        volume.depth = pose.opacity > 0 ? [z - most, z + most] : undefined;
        volume.group.position.set(volume.centre[0] + pose.x, volume.centre[1] + pose.y, volume.lift + pose.z);
        volume.group.rotation.set(pose.rx, pose.ry, pose.rz);
        volume.group.scale.set(
          pose.scale * (pose.sx ?? 1),
          pose.scale * (pose.sy ?? 1),
          pose.scale * (pose.sz ?? 1),
        );
        volume.group.visible = pose.opacity > 0;
        for (const material of volume.materials) material.opacity = pose.opacity;
        ink(volume, pose);
      }
      if (camera instanceof OrthographicCamera) {
        // A fixed orthographic camera keeps the volumes in register with the 2D layout: it never moves across, and its
        // distance changes nothing it shows. So it stands in front of all this frame draws and sees past all of it
        // (never nearer than its resting stand): whatever a frame the kernel accepts turns, scales, skews, morphs or
        // lifts toward the viewer is drawn whole.
        let [low, high] = [Infinity, -Infinity];
        for (const { depth } of volumes.values())
          if (depth && Number.isFinite(depth[0]) && Number.isFinite(depth[1])) {
            low = Math.min(low, depth[0]);
            high = Math.max(high, depth[1]);
          }
        const standing = low <= high ? Math.max(stand, high + 1) : stand;
        const seeing = low <= high ? Math.max(far, standing - low + 1) : far;
        camera.position.set(0, 0, standing);
        if (camera.far !== seeing) {
          camera.far = seeing;
          camera.updateProjectionMatrix();
        }
      } else camera.position.set(frame.camera[0], frame.camera[1], frame.camera[2] * distance);
      camera.lookAt(0, 0, 0);
      // The key light stays in front of all a node rests at and a pose may add (moved only when that reaches past it).
      const front = fixed && reach >= frame.light[2] ? reach + 1 : frame.light[2];
      key.position.set(frame.light[0], frame.light[1], front);
      key.intensity = frame.light[3] * 8;
    },
    resize(width, height) {
      if (camera instanceof OrthographicCamera) {
        // The whole bounds, contained: the longer side of the slot gains margin, never a stretch.
        const slot = width / height,
          own = half[0] / half[1];
        const [w, h] = slot > own ? [half[1] * slot, half[1]] : [half[0], half[0] / slot];
        camera.left = -w;
        camera.right = w;
        camera.top = h;
        camera.bottom = -h;
        camera.updateProjectionMatrix();
        return;
      }
      camera.aspect = width / height;
      distance = 1 / Math.min(1, camera.aspect);
      // Maintain the entire separate ornament for narrow as well as wide responsive slots.
      camera.position.z = 4 * distance;
      camera.updateProjectionMatrix();
    },
    dispose,
  };
}
