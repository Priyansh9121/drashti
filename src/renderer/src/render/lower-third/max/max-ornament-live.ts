/**
 * Live Max volumes: a swept profile rebuilt every frame from its pose (the Max GPU contract's sweep, gap, twist, fold,
 * light and path morph), and a solid moved per vertex (skew, view). CPU geometry into fixed-size buffers made once,
 * so the triangle budget is known at construction and nothing is allocated per frame. No texture, no shader of its
 * own: three's standard and basic materials.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  ShapeUtils,
  Vector2,
  type Material,
  type MeshBasicMaterial,
} from 'three';

export type LiveV3 = readonly [number, number, number];
export type LiveSpan = readonly [number, number];
/** A local point (world units about the anchor, y up) -> [x, y, z] relative to the volume's group, and a size factor. */
export type LivePlace = (x: number, y: number, z: number) => readonly [number, number, number, number];

/** The fold chain's shape (VolumeFold29). */
export interface LiveFold {
  readonly panels: number;
  readonly panelsPerFold: number;
  readonly sections: number;
}

/** A live swept profile's own parts, in world units about its anchor (y up, z toward the viewer). */
export interface LiveSweepShape {
  /** The cross-section, [across, toward the viewer] per corner. */
  readonly outline: readonly (readonly [number, number])[];
  /** A round rail: smooth around its section. Otherwise each face of the section is flat. */
  readonly smooth: boolean;
  readonly path: readonly LiveV3[];
  /** The most path segments its rings sample (besides its own corners and the drawn part's ends). */
  readonly segments: number;
  /** The contour stretch its path covers (gap and light places). */
  readonly contour: LiveSpan;
  readonly closed: boolean;
  readonly fold?: LiveFold;
  /** Its lit slice: soft or hard edge, and the facing turn (radians) its lit faces favour. */
  readonly light?: { readonly edge: 'hard' | 'soft'; readonly facing?: number };
}

/** A live swept profile's channels now (at rest when absent). Turns in radians; fold depth and path in world units. */
export interface LiveSweepPose {
  readonly sweep?: number;
  readonly twist?: number;
  readonly twistAt?: number;
  readonly twistWidth?: number;
  readonly fold?: number;
  readonly foldPhase?: number;
  readonly foldFlatten?: number;
  readonly foldStack?: number;
  readonly gapAt?: number;
  readonly gapLength?: number;
  readonly lightOpacity?: number;
  readonly lightAt?: number;
  readonly lightWidth?: number;
  /** The path now (a takeover's morph), as many points as its own. */
  readonly path?: readonly LiveV3[];
}

const EPS = 1e-9;
/** A path corner sharper than this keeps a crease (its two sides shade apart); gentler ones are smoothed. */
const CREASE = Math.cos(Math.PI / 6);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const sub = (a: LiveV3, b: LiveV3): LiveV3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addTo = (a: LiveV3, b: LiveV3, k = 1): LiveV3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: LiveV3, b: LiveV3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: LiveV3, b: LiveV3): LiveV3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: LiveV3): LiveV3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
const lengthsOf = (path: readonly LiveV3[]) => {
  const out = [0];
  for (let i = 1; i < path.length; i++)
    out.push((out[i - 1] ?? 0) + Math.hypot(...sub(path[i] ?? [0, 0, 0], path[i - 1] ?? [0, 0, 0])));
  return out;
};
/** The point at arc length `at` along a path (held at its ends). */
const pointAt = (path: readonly LiveV3[], lengths: readonly number[], at: number): LiveV3 => {
  let i = 1;
  while (i < path.length - 1 && (lengths[i] ?? 0) < at) i++;
  const a = path[i - 1] ?? [0, 0, 0],
    b = path[i] ?? a;
  const span = (lengths[i] ?? 0) - (lengths[i - 1] ?? 0);
  return addTo(a, sub(b, a), span > 0 ? clamp((at - (lengths[i - 1] ?? 0)) / span, 0, 1) : 0);
};

/** `s` turned with the least turn that takes direction `from` to `to` (none when they are in line, or opposite). */
function turnWith(s: LiveV3, from: LiveV3, to: LiveV3): LiveV3 {
  const axis = cross(from, to);
  const sin = Math.hypot(axis[0], axis[1], axis[2]);
  // In line, or straight back: a half turn about the side itself keeps it.
  if (sin < 1e-9) return s;
  const a: LiveV3 = [axis[0] / sin, axis[1] / sin, axis[2] / sin];
  const cos = dot(from, to);
  return addTo(addTo(addTo([0, 0, 0], s, cos), cross(a, s), sin), a, dot(a, s) * (1 - cos));
}

/**
 * Each run's "across" (side), path[i - 1] -> path[i] at [i]: square to the path's first sideways run (its sideways
 * direction in the frame), then carried along by the least turn at every corner. A path in the frame's plane turns it
 * with itself (as the static sweep does); a fold that heads back keeps its width on the same side, never a half twist.
 */
function sidesOf(path: readonly LiveV3[]): LiveV3[] {
  let side: LiveV3 = [0, 1, 0];
  for (let i = 1; i < path.length; i++) {
    const d = sub(path[i] ?? [0, 0, 0], path[i - 1] ?? [0, 0, 0]);
    if (Math.hypot(d[0], d[1]) > EPS) {
      const flat = norm([d[0], d[1], 0]);
      side = [-flat[1], flat[0], 0];
      break;
    }
  }
  const out: LiveV3[] = [side];
  let before: LiveV3 | undefined;
  for (let i = 1; i < path.length; i++) {
    const t = norm(sub(path[i] ?? [0, 0, 0], path[i - 1] ?? [0, 0, 0]));
    if (dot(t, t) > 0) {
      if (before) side = turnWith(side, before, t);
      const square = norm(addTo(side, t, -dot(side, t)));
      if (dot(square, square) > 0) side = square;
      before = t;
    }
    out.push(side);
  }
  return out;
}

/** Sorted, merged spans. */
function merge(spans: readonly LiveSpan[]): LiveSpan[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * A stretch of the contour, centred at `at` and `length` long (contour units), as spans of the path's own fractions
 * (0..1 from path[0]). A closed contour wraps: places past its ends continue across the seam.
 */
export function contourSpans(at: number, length: number, contour: LiveSpan, closed: boolean): LiveSpan[] {
  const [c0, c1] = contour;
  if (!(length > 0) || c0 === c1 || !Number.isFinite(at)) return [];
  const out: LiveSpan[] = [];
  for (const shift of closed ? [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6] : [0]) {
    const fa = (at - length / 2 + shift - c0) / (c1 - c0);
    const fb = (at + length / 2 + shift - c0) / (c1 - c0);
    const low = clamp(Math.min(fa, fb), 0, 1),
      high = clamp(Math.max(fa, fb), 0, 1);
    if (high - low > EPS) out.push([low, high]);
  }
  return merge(out);
}

/** The drawn part: [0, sweep] of the path, less its gap. */
export function drawnSpans(sweep: number, gap: readonly LiveSpan[]): LiveSpan[] {
  let parts: LiveSpan[] = sweep > EPS ? [[0, clamp(sweep, 0, 1)]] : [];
  for (const [a, b] of gap)
    parts = parts.flatMap(([x, y]): LiveSpan[] =>
      (
        [
          [x, Math.min(y, a)],
          [Math.max(x, b), y],
        ] as const
      ).filter(([p, q]) => q - p > EPS),
    );
  return parts;
}

const intersect = (as: readonly LiveSpan[], bs: readonly LiveSpan[]): LiveSpan[] =>
  as.flatMap(([a0, a1]) =>
    bs.map(([b0, b1]): LiveSpan => [Math.max(a0, b0), Math.min(a1, b1)]).filter(([p, q]) => q - p > EPS),
  );

/**
 * The fold chain (VolumeFold29): panels + 1 hinges along the path. Hinge j sits at depth d_j = depth x share x tri;
 * panel j turns out of the plane by asin((d_{j+1} - d_j) / L) and, for the fan, by 0, +pi x stack or -pi x stack
 * (j even, j % 4 = 1, j % 4 = 3); it runs L cos(turn) along the path and L sin(turn) toward the viewer.
 */
export function foldChain(
  path: readonly LiveV3[],
  fold: LiveFold,
  depth: number,
  phase: number,
  flatten: number,
  stack: number,
): LiveV3[] {
  const lengths = lengthsOf(path);
  const total = lengths[lengths.length - 1] ?? 0;
  const { panels, panelsPerFold, sections } = fold;
  if (!(total > 0) || panels < 1) return [...path];
  const L = total / panels;
  const share = (k: number) => 1 - clamp(sections * flatten - k, 0, 1);
  const tri = (t: number) => 1 - Math.abs(2 * (t - Math.floor(t)) - 1);
  const d = (j: number) =>
    depth *
    share(Math.min(sections - 1, Math.floor((j * sections) / panels))) *
    tri(j / panelsPerFold + phase);
  let a = 0,
    z = d(0);
  const out: LiveV3[] = [addTo(pointAt(path, lengths, 0), [0, 0, z])];
  for (let j = 0; j < panels; j++) {
    const fan = j % 2 === 0 ? 0 : j % 4 === 1 ? Math.PI * stack : -Math.PI * stack;
    const turn = Math.asin(clamp((d(j + 1) - d(j)) / L, -1, 1)) + fan;
    a += L * Math.cos(turn);
    z += L * Math.sin(turn);
    out.push(addTo(pointAt(path, lengths, clamp(a, 0, total)), [0, 0, z]));
  }
  return out;
}

/** The twist at place s of the drawn part: a travelling pulse (width > 0) or a helicoid. */
export function twistAt(s: number, twist: number, at: number, width: number): number {
  if (width > 0) {
    const v = (s - at) / width;
    return Math.abs(v) < 1 ? (twist * (1 + Math.cos(Math.PI * v))) / 2 : 0;
  }
  return twist * s;
}

/** The lit slice's weight at contour place c (0 outside it). */
function lightWeight(
  c: number,
  at: number,
  width: number,
  closed: boolean,
  edge: 'hard' | 'soft',
  turn: number,
  facing: number | undefined,
): number {
  let d = Math.abs(c - at);
  if (closed) d = Math.abs(d - Math.round(d));
  const half = width / 2;
  if (!(half > 0) || d > half + EPS) return 0;
  const shape = edge === 'hard' ? 1 : (1 + Math.cos((Math.PI * Math.min(d, half)) / half)) / 2;
  const face = facing === undefined ? 1 : Math.max(0, Math.cos(turn - facing)) / Math.cos(facing);
  return shape * face;
}

interface Ring {
  /** Its place: a fraction of the path's own arc length. */
  f: number;
  /** The run it is on (path[run - 1] -> path[run]); a corner joins this run and the next. */
  run: number;
  position: LiveV3;
  tangent: LiveV3;
  /** A corner: the turn's direction and the mitre's stretch along it. */
  turn?: { k: LiveV3; m: number };
  /** The strip breaks here (a crease): its next ring starts a new strip at the same place. */
  crease: boolean;
}

/** Rings over one span: its ends, the path's corners inside it, and `segments` even samples. */
function ringsOf(
  path: readonly LiveV3[],
  lengths: readonly number[],
  [f0, f1]: LiveSpan,
  segments: number,
): Ring[] {
  const total = lengths[lengths.length - 1] ?? 0;
  const places = new Map<number, number | undefined>();
  const put = (f: number, corner?: number) => {
    for (const known of places.keys())
      if (Math.abs(known - f) < 1e-7) {
        if (corner !== undefined) places.set(known, corner);
        return;
      }
    places.set(f, corner);
  };
  put(f0);
  put(f1);
  for (let i = 1; i < path.length - 1; i++) {
    const f = (lengths[i] ?? 0) / total;
    if (f > f0 + EPS && f < f1 - EPS) put(f, i);
  }
  for (let n = 1; n < segments; n++) {
    const f = n / segments;
    if (f > f0 + EPS && f < f1 - EPS) put(f);
  }
  return [...places.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([f, corner]): Ring => {
      const at = f * total;
      let i = 1;
      while (i < path.length - 1 && (lengths[i] ?? 0) < at) i++;
      const a = path[i - 1] ?? [0, 0, 0],
        b = path[i] ?? a;
      const along = norm(sub(b, a));
      if (corner === undefined)
        return { f, run: i, position: pointAt(path, lengths, at), tangent: along, crease: false };
      const before = norm(sub(path[corner] ?? a, path[corner - 1] ?? a));
      const after = norm(sub(path[corner + 1] ?? b, path[corner] ?? b));
      const both = addTo(before, after);
      // Straight back (a fold stacked flat): the section at the hinge is the next run's.
      const tangent = Math.hypot(both[0], both[1], both[2]) < 1e-6 ? after : norm(both);
      const k = norm(sub(after, before));
      return {
        f,
        run: corner,
        position: path[corner] ?? a,
        tangent,
        turn: { k, m: 1 / Math.max(0.35, dot(tangent, after)) },
        crease: dot(before, after) < CREASE,
      };
    });
}

/** Fixed-size buffers for one live mesh, and the count of indices drawn now. */
interface Buffers {
  geometry: BufferGeometry;
  position: BufferAttribute;
  normal: BufferAttribute;
  colour?: BufferAttribute;
  index: BufferAttribute;
  vertices: number;
  indices: number;
}
function buffers(vertices: number, indices: number, colours: boolean): Buffers {
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(vertices * 3), 3);
  const normal = new BufferAttribute(new Float32Array(vertices * 3), 3);
  const index = new BufferAttribute(new Uint32Array(indices), 1);
  for (const attribute of [position, normal, index]) attribute.setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setIndex(index);
  let colour: BufferAttribute | undefined;
  if (colours) {
    colour = new BufferAttribute(new Float32Array(vertices * 4).fill(1), 4);
    colour.setUsage(DynamicDrawUsage);
    geometry.setAttribute('color', colour);
  }
  geometry.setDrawRange(0, 0);
  return { geometry, position, normal, index, vertices: 0, indices: 0, ...(colour ? { colour } : {}) };
}

/** Normals from the drawn triangles (each vertex: the sum of its faces'), then the GPU upload. */
function finish(target: Buffers): void {
  const p = target.position.array as Float32Array,
    n = target.normal.array as Float32Array,
    ix = target.index.array as Uint32Array;
  n.fill(0, 0, target.vertices * 3);
  for (let t = 0; t + 2 < target.indices; t += 3) {
    const a = (ix[t] ?? 0) * 3,
      b = (ix[t + 1] ?? 0) * 3,
      c = (ix[t + 2] ?? 0) * 3;
    const u: LiveV3 = [
      (p[b] ?? 0) - (p[a] ?? 0),
      (p[b + 1] ?? 0) - (p[a + 1] ?? 0),
      (p[b + 2] ?? 0) - (p[a + 2] ?? 0),
    ];
    const v: LiveV3 = [
      (p[c] ?? 0) - (p[a] ?? 0),
      (p[c + 1] ?? 0) - (p[a + 1] ?? 0),
      (p[c + 2] ?? 0) - (p[a + 2] ?? 0),
    ];
    const face = cross(u, v);
    for (const at of [a, b, c]) {
      n[at] = (n[at] ?? 0) + face[0];
      n[at + 1] = (n[at + 1] ?? 0) + face[1];
      n[at + 2] = (n[at + 2] ?? 0) + face[2];
    }
  }
  for (let i = 0; i < target.vertices * 3; i += 3) {
    const [x, y, z] = norm([n[i] ?? 0, n[i + 1] ?? 0, n[i + 2] ?? 0]);
    n[i] = x;
    n[i + 1] = y;
    n[i + 2] = z;
  }
  target.geometry.setDrawRange(0, target.indices);
  target.position.needsUpdate = true;
  target.normal.needsUpdate = true;
  target.index.needsUpdate = true;
  if (target.colour) target.colour.needsUpdate = true;
}

export interface LiveSweep {
  readonly meshes: readonly Mesh[];
  readonly geometries: readonly BufferGeometry[];
  /** The most triangles it can draw (its buffers' size), for the scene's triangle budget. */
  readonly triangles: number;
  update(pose: LiveSweepPose, place: LivePlace): void;
}

/**
 * A live swept profile: the main mesh (its material) and, with a light, a lit-slice mesh painted over it (the light's
 * basic material, its alpha per vertex). Both are double-sided: a twist or a fan fold shows a sheet's back.
 */
export function createLiveSweep(shape: LiveSweepShape, main: Material, light?: MeshBasicMaterial): LiveSweep {
  const n = shape.outline.length;
  const block = shape.smooth ? n : 2 * n;
  const hinges = shape.fold ? shape.fold.panels + 1 : shape.path.length;
  // Rings: even samples, every corner twice (a crease), and each span's two ends (a sweep, a gap, a light: 4 spans).
  const most = shape.segments + 1 + 2 * hinges + 16;
  const caps = ShapeUtils.triangulateShape(
    shape.outline.map(([u, v]) => new Vector2(u, v)),
    [],
  );
  // Each drawn span's two caps (a sweep and a gap leave at most 4 spans).
  const spanCaps = 8;
  const body = buffers((most + spanCaps) * block, (most - 1) * n * 6 + spanCaps * caps.length * 3, false);
  const lit = light ? buffers(most * block, (most - 1) * n * 6, true) : undefined;
  main.side = DoubleSide;
  const meshes = [new Mesh(body.geometry, main)];
  if (light && lit) {
    light.side = DoubleSide;
    light.vertexColors = true;
    light.transparent = true;
    light.depthWrite = false;
    // Painted over the same surface: it wins the depth test against it.
    light.polygonOffset = true;
    light.polygonOffsetFactor = -1;
    light.polygonOffsetUnits = -4;
    const over = new Mesh(lit.geometry, light);
    over.renderOrder = 1;
    meshes.push(over);
  }
  for (const mesh of meshes) mesh.frustumCulled = false;
  const triangles = (most - 1) * n * 2 + spanCaps * caps.length + (lit ? (most - 1) * n * 2 : 0);

  const write = (
    target: Buffers,
    path: readonly LiveV3[],
    spans: readonly LiveSpan[],
    turnAt: (f: number) => number,
    place: LivePlace,
    withCaps: boolean,
    alpha?: (f: number, turn: number) => number,
  ) => {
    const p = target.position.array as Float32Array;
    const ix = target.index.array as Uint32Array;
    const colours = target.colour?.array as Float32Array | undefined;
    const lengths = lengthsOf(path);
    target.vertices = 0;
    target.indices = 0;
    const room = (p.length / 3) | 0;
    // The ring frame's "across" (side): its run's, carried along the path (a corner's: between its two runs).
    const sides = sidesOf(path);
    const ringVertices = (ring: Ring): number => {
      if (target.vertices + block > room) return -1;
      const t = ring.tangent;
      const own = sides[ring.run] ?? [0, 1, 0];
      const carried = ring.turn ? addTo(own, sides[ring.run + 1] ?? own) : own;
      let side = norm(addTo(carried, t, -dot(carried, t)));
      if (dot(side, side) === 0) side = norm(addTo(own, t, -dot(own, t)));
      if (dot(side, side) === 0) side = [0, 1, 0];
      const up = cross(t, side);
      const turn = turnAt(ring.f);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const weight = alpha ? clamp(alpha(ring.f, turn), 0, 1) : 1;
      const start = target.vertices;
      const corner = (u: number, v: number) => {
        const across = u * c + v * s,
          toward = -u * s + v * c;
        let offset = addTo(addTo([0, 0, 0], side, across), up, toward);
        if (ring.turn) offset = addTo(offset, ring.turn.k, dot(offset, ring.turn.k) * (ring.turn.m - 1));
        const [x, y, z] = place(...addTo(ring.position, offset));
        const at = target.vertices++;
        p[at * 3] = x;
        p[at * 3 + 1] = y;
        p[at * 3 + 2] = z;
        if (colours) colours[at * 4 + 3] = weight;
      };
      for (let k = 0; k < n; k++) {
        const [u, v] = shape.outline[k] ?? [0, 0];
        corner(u, v);
        if (!shape.smooth) {
          const [u2, v2] = shape.outline[(k + 1) % n] ?? [0, 0];
          corner(u2, v2);
        }
      }
      return start;
    };
    const face = (a: number, b: number, c: number) => {
      if (target.indices + 3 > ix.length) return;
      ix[target.indices++] = a;
      ix[target.indices++] = b;
      ix[target.indices++] = c;
    };
    const cap = (ring: Ring, end: boolean) => {
      if (target.vertices + n > room) return;
      const start = ringVertices(ring);
      if (start < 0) return;
      // A cap's corners: the ring's own outline corners (the first of each edge pair when the section is flat).
      const corners = Array.from({ length: n }, (_, k) => start + (shape.smooth ? k : 2 * k));
      for (const [a = 0, b = 0, c = 0] of caps) {
        const [ca, cb, cc] = [corners[a] ?? start, corners[b] ?? start, corners[c] ?? start];
        if (end) face(ca, cb, cc);
        else face(ca, cc, cb);
      }
    };
    for (const span of spans) {
      const rings = ringsOf(path, lengths, span, shape.segments);
      let previous = -1;
      for (const ring of rings) {
        const here = ringVertices(ring);
        if (here < 0) break;
        if (previous >= 0)
          for (let k = 0; k < n; k++) {
            const [a, b, d, e] = shape.smooth
              ? [previous + k, previous + ((k + 1) % n), here + k, here + ((k + 1) % n)]
              : [previous + 2 * k, previous + 2 * k + 1, here + 2 * k, here + 2 * k + 1];
            face(a, b, e);
            face(a, e, d);
          }
        // A crease starts the next strip on a copy of this ring, so its two sides shade apart.
        previous = ring.crease ? ringVertices(ring) : here;
      }
      const [first, last] = [rings[0], rings[rings.length - 1]];
      if (withCaps && first && last) {
        cap(first, false);
        cap(last, true);
      }
    }
    finish(target);
  };

  return {
    meshes,
    geometries: lit ? [body.geometry, lit.geometry] : [body.geometry],
    triangles,
    update(pose, place) {
      const own = pose.path?.length === shape.path.length ? pose.path : shape.path;
      const path = shape.fold
        ? foldChain(
            own,
            shape.fold,
            pose.fold ?? 0,
            pose.foldPhase ?? 0,
            pose.foldFlatten ?? 0,
            pose.foldStack ?? 0,
          )
        : own;
      const sweep = clamp(pose.sweep ?? 1, 0, 1);
      const gap = contourSpans(pose.gapAt ?? 0.5, pose.gapLength ?? 0, shape.contour, shape.closed);
      const drawn = drawnSpans(sweep, gap);
      const turnAt = (f: number) =>
        twistAt(sweep > 0 ? f / sweep : 0, pose.twist ?? 0, pose.twistAt ?? 0.5, pose.twistWidth ?? 0);
      write(body, path, drawn, turnAt, place, true);
      if (!lit || !shape.light) return;
      const opacity = clamp(pose.lightOpacity ?? 0, 0, 1);
      const at = pose.lightAt ?? 0.5,
        width = pose.lightWidth ?? 1;
      const slice = opacity > 0 ? intersect(drawn, contourSpans(at, width, shape.contour, shape.closed)) : [];
      const { edge, facing } = shape.light;
      const [c0, c1] = shape.contour;
      write(
        lit,
        path,
        slice,
        turnAt,
        place,
        false,
        (f, turn) => opacity * lightWeight(c0 + (c1 - c0) * f, at, width, shape.closed, edge, turn, facing),
      );
    },
  };
}

/**
 * A solid moved per vertex (a chamfered solid with skew or a view): its geometry's resting places, placed every frame.
 * Normals follow the moved faces.
 */
export function createLiveSolid(geometry: BufferGeometry): { update(place: LivePlace): void } {
  const position = geometry.getAttribute('position');
  position.setUsage(DynamicDrawUsage);
  const rest = Float32Array.from(position.array as Float32Array);
  return {
    update(place) {
      const p = position.array as Float32Array;
      for (let i = 0; i < rest.length; i += 3) {
        const [x, y, z] = place(rest[i] ?? 0, rest[i + 1] ?? 0, rest[i + 2] ?? 0);
        p[i] = x;
        p[i + 1] = y;
        p[i + 2] = z;
      }
      position.needsUpdate = true;
      // three reuses the normal attribute (and marks it for upload).
      geometry.computeVertexNormals();
    },
  };
}
