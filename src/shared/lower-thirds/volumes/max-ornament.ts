/** Runtime ornament geometry only. Words, reading floors and saved template data stay with the LT engine. */
export type OrnamentPoint = readonly [number, number];
export type OrnamentPoint3 = readonly [number, number, number];
/** Cross-sections a template volume may sweep (TemplateVolume29.profile). */
export const ORNAMENT_VOLUME_PROFILES = ['flat-ribbon', 'open-rectangular-channel', 'rounded-rail'] as const;
export type OrnamentVolumeProfile = (typeof ORNAMENT_VOLUME_PROFILES)[number];
/** Beads a point field may draw: a round bead ('rounded-rail') or a flat disc facing the viewer ('flat-ribbon'). */
export const ORNAMENT_BEADS = ['rounded-rail', 'flat-ribbon'] as const;
export type OrnamentBeadProfile = (typeof ORNAMENT_BEADS)[number];
/** The most beads one point field may draw at once. */
export const ORNAMENT_BEADS_MAX = 512;
/** One bead now: [x, y, z] in world units about its node's anchor (y up), its diameter (world units), opacity. */
export type OrnamentBead = readonly [x: number, y: number, z: number, diameter: number, opacity: number];
/**
 * How a live node's depth reaches the screen, in source px about the bounds (y down), after every other move: a
 * one-point perspective, (x, y) at vanish + ((x, y) - vanish) x focal / (focal - z); or oblique, (x, y) + perZ x z.
 */
export type OrnamentView =
  { kind: 'perspective'; focal: number; vanish: OrnamentPoint } | { kind: 'oblique'; perZ: OrnamentPoint };
/** A swept volume's live parts (the Max GPU contract's, in the kernel's measures). */
export interface OrnamentLiveParts {
  /** A sheet's thickness toward the viewer (flat ribbon) or a channel's depth, source px. Default: a share of section. */
  thickness?: number;
  /** The contour stretch its path covers, [start, end], for gap and light places; closed: places wrap. */
  contour?: { span: readonly [number, number]; closed: boolean };
  /** Its lit slice's paint: a colour, a hard or soft edge, and the facing turn (radians, under pi / 2) it favours. */
  light?: { colour: string; edge: 'hard' | 'soft'; facing?: number };
  /** Its fold chain (VolumeFold29). */
  fold?: { panels: number; panelsPerFold: number; sections: number };
  view?: OrnamentView;
  /** Rebuilt every frame from its pose (sweep, skew, twist, fold, gap, light, path). */
  live?: boolean;
}
export interface OrnamentBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface OrnamentPaint {
  id: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  /** Optional authored volume depth, in the bounded ornament's scene units. */
  depth?: number;
}
export type OrnamentNode = OrnamentPaint &
  (
    | { kind: 'polygon'; points: readonly OrnamentPoint[] }
    | { kind: 'polyline'; points: readonly OrnamentPoint[] }
    | { kind: 'rect'; x: number; y: number; width: number; height: number; radius: number }
    | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
    | ({
        /** An authored XYZ volume (the Max TemplateVolume contract), lit with its own finish. */
        kind: 'volume';
        geometry: 'swept-profile' | 'chamfered-solid';
        profile: OrnamentVolumeProfile;
        /** Pivot in source px (y down): the volume turns and scales about it. */
        anchor: OrnamentPoint;
        /** The XYZ path relative to the anchor, in source px (y down, z towards the viewer). */
        path: readonly OrnamentPoint3[];
        /** The profile's cross-section (swept) or the solid's thickness, in source px. */
        section: number;
        /** The most path segments the sweep may keep. */
        segments: number;
        roughness: number;
        metalness: number;
        /** The anchor's own z in source px (toward the viewer): the volume rests there, plus its pose's z. Default 0. */
        lift?: number;
      } & OrnamentLiveParts)
    | {
        /**
         * A point field (the Max TemplateVolume contract's 'point-field'): up to `count` beads, each placed every frame
         * by its pose's `beads`. The pose's move, turns and scales act on the bead places; a disc keeps facing the
         * viewer.
         */
        kind: 'points';
        bead: OrnamentBeadProfile;
        /** Pivot in source px (y down). */
        anchor: OrnamentPoint;
        /** Two opposite corners of the box every bead stays in, relative to the anchor, in source px (y down). */
        box: readonly [OrnamentPoint3, OrnamentPoint3];
        /** A bead's diameter at size 1, in source px. */
        section: number;
        /** The most beads drawn at once. */
        count: number;
        roughness: number;
        metalness: number;
        /** The anchor's own z in source px (toward the viewer), as a volume's. Default 0. */
        lift?: number;
        view?: OrnamentView;
      }
  );
export const MAX_ORNAMENT_MOTIONS = [
  'ribbon-wave',
  'beam-gl',
  'gold-sparks',
  'gold-thread',
  'ribbon-gl',
  'particles-gl',
] as const;
export type MaxOrnamentMotion = (typeof MAX_ORNAMENT_MOTIONS)[number];
export interface MaxOrnamentSpec {
  id: string;
  seed: number;
  bounds: OrnamentBounds;
  motion: MaxOrnamentMotion;
  material: 'metal' | 'paper' | 'ceramic' | 'glass';
  nodes: readonly OrnamentNode[];
  /** Default 'orbit' (perspective). 'fixed-orthographic' frames the bounds exactly, in register with 2D layout. */
  camera?: 'orbit' | 'fixed-orthographic';
  /** The most triangles the built scene may hold; a larger one is refused (the caller keeps its fallback). */
  triangleBudget?: number;
  /**
   * How far a pose may move a node toward or away from the viewer, in source px: a frame's pose z may reach this (in
   * world units), or the kernel's old 2 world units if that is more. The fixed orthographic camera stands back and
   * draws at least this deep, plus each node's own depth (its lift, path or box z and half its section), and follows
   * each frame past that (its turns, scale, skew, path and beads), so nothing a frame may draw is clipped. Default 0.
   */
  zReach?: number;
}
export interface OrnamentClock {
  phase: 'in' | 'hold' | 'out' | 'takeover';
  elapsedMs: number;
  lengthMs: number;
  /** Audience/output policy. Never pass the operator's Motion setting here. */
  movement: 'bold' | 'calm' | 'reduced';
}
export interface OrnamentPose {
  id: string;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  opacity: number;
  /** Optional per-axis factors on scale (a volume's scaleX/Y/Z); absent = 1. */
  sx?: number;
  sy?: number;
  sz?: number;
  /** A point field's beads now (at most its count). Absent: none drawn. */
  beads?: readonly OrnamentBead[];
  /** A live node's shear about its anchor before its turns: x += skewX y, y += skewY x. */
  skewX?: number;
  skewY?: number;
  /**
   * A live swept volume's channels (the Max GPU contract's): the drawn part, the twist (radians), the fold (depth in
   * world units), the gap and the lit slice. Absent: at rest.
   */
  sweep?: number;
  twist?: number;
  twistAt?: number;
  twistWidth?: number;
  fold?: number;
  foldPhase?: number;
  foldFlatten?: number;
  foldStack?: number;
  gapAt?: number;
  gapLength?: number;
  lightOpacity?: number;
  lightAt?: number;
  lightWidth?: number;
  /** A live swept volume's path now (a takeover's morph): world units about its anchor, y up, as many points. */
  path?: readonly OrnamentPoint3[];
  /**
   * This frame's colour (#rrggbb) for the node's surface, and for a volume's light: a takeover's parts that start in
   * the outgoing look and fade to their own. Absent: the node's own fill and light colour.
   */
  fill?: string;
  glow?: string;
}
/** The pose's numeric live channels (each finite when present). */
export const ORNAMENT_LIVE_CHANNELS = [
  'skewX',
  'skewY',
  'sweep',
  'twist',
  'twistAt',
  'twistWidth',
  'fold',
  'foldPhase',
  'foldFlatten',
  'foldStack',
  'gapAt',
  'gapLength',
  'lightOpacity',
  'lightAt',
  'lightWidth',
] as const;
export interface OrnamentFrame {
  nodes: readonly OrnamentPose[];
  camera: readonly [number, number, number];
  light: readonly [number, number, number, number];
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const colour = (value: unknown): value is string =>
  typeof value === 'string' && /^(#[0-9a-f]{6}|none)$/i.test(value);
const identity = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,95}$/.test(value);
const unitRange = (value: unknown): value is number => finite(value) && value >= 0 && value <= 1;

/** Kernel world units per source px: the bounds' longer side spans 1.6 units. */
export function ornamentUnit(bounds: OrnamentBounds): number {
  return 1.6 / Math.max(bounds.width, bounds.height);
}

/** A node's view, read (undefined: none; null: unsound). */
function readView(raw: unknown): OrnamentView | undefined | null {
  if (raw === undefined) return undefined;
  if (!record(raw)) return null;
  const pair = (value: unknown): OrnamentPoint | null =>
    Array.isArray(value) && value.length === 2 && finite(value[0]) && finite(value[1])
      ? [value[0], value[1]]
      : null;
  if (raw['kind'] === 'perspective') {
    const vanish = pair(raw['vanish']);
    const focal = raw['focal'];
    return vanish && finite(focal) && focal > 0 && focal <= 1e6
      ? { kind: 'perspective', focal, vanish }
      : null;
  }
  if (raw['kind'] === 'oblique') {
    const perZ = pair(raw['perZ']);
    return perZ && Math.abs(perZ[0]) <= 64 && Math.abs(perZ[1]) <= 64 ? { kind: 'oblique', perZ } : null;
  }
  return null;
}

/** A volume node's live parts, read (null: unsound). Contour, light and fold need a swept profile. */
function readLiveParts(node: Record<string, unknown>, swept: boolean): OrnamentLiveParts | null {
  const out: OrnamentLiveParts = {};
  const { thickness, contour, light, fold, live } = node;
  if (thickness !== undefined) {
    if (!swept || !finite(thickness) || thickness < 0.5 || thickness > 512) return null;
    out.thickness = thickness;
  }
  if (contour !== undefined) {
    if (
      !swept ||
      !record(contour) ||
      !Array.isArray(contour['span']) ||
      typeof contour['closed'] !== 'boolean'
    )
      return null;
    const [a, b] = contour['span'] as unknown[];
    if (
      contour['span'].length !== 2 ||
      !finite(a) ||
      !finite(b) ||
      a === b ||
      Math.abs(a) > 64 ||
      Math.abs(b) > 64
    )
      return null;
    out.contour = { span: [a, b], closed: contour['closed'] };
  }
  if (light !== undefined) {
    if (!swept || !record(light) || !colour(light['colour']) || light['colour'] === 'none') return null;
    const edge = light['edge'];
    const facing = light['facing'];
    if (
      (edge !== 'hard' && edge !== 'soft') ||
      (facing !== undefined && (!finite(facing) || Math.abs(facing) >= Math.PI / 2))
    )
      return null;
    out.light = { colour: light['colour'], edge, ...(facing === undefined ? {} : { facing }) };
  }
  if (fold !== undefined) {
    if (!swept || !record(fold)) return null;
    const [panels, panelsPerFold, sections] = [fold['panels'], fold['panelsPerFold'], fold['sections']];
    if (
      ![panels, panelsPerFold, sections].every((n) => Number.isInteger(n) && (n as number) >= 1) ||
      (panels as number) > 64 ||
      (panels as number) % (sections as number) !== 0
    )
      return null;
    out.fold = {
      panels: panels as number,
      panelsPerFold: panelsPerFold as number,
      sections: sections as number,
    };
  }
  const view = readView(node['view']);
  if (view === null) return null;
  if (view) out.view = view;
  if (live !== undefined) {
    if (typeof live !== 'boolean') return null;
    if (live) out.live = true;
  }
  return out;
}

/** An internal DTO, never a saved-template migration or an IPC schema. No strings become markup/assets. */
export function readMaxOrnament(raw: unknown): MaxOrnamentSpec | null {
  if (!record(raw) || !record(raw['bounds'])) return null;
  const box = raw['bounds'];
  const [x, y, width, height] = [box['x'], box['y'], box['width'], box['height']];
  const seed = raw['seed'];
  const motion = MAX_ORNAMENT_MOTIONS.find((id) => id === raw['motion']);
  const material = (['metal', 'paper', 'ceramic', 'glass'] as const).find((id) => id === raw['material']);
  if (
    !identity(raw['id']) ||
    !finite(seed) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0x7fffffff ||
    !motion ||
    !material ||
    !finite(x) ||
    !finite(y) ||
    !finite(width) ||
    !finite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 8192 ||
    height > 8192 ||
    Math.abs(x) > 8192 ||
    Math.abs(y) > 8192 ||
    !Array.isArray(raw['nodes']) ||
    raw['nodes'].length < 1 ||
    raw['nodes'].length > 64
  )
    return null;
  const camera = raw['camera'];
  const triangleBudget = raw['triangleBudget'];
  const zReach = raw['zReach'];
  if (zReach !== undefined && (!finite(zReach) || zReach < 0 || zReach > 8192)) return null;
  if (
    (camera !== undefined && camera !== 'orbit' && camera !== 'fixed-orthographic') ||
    (triangleBudget !== undefined &&
      (!finite(triangleBudget) ||
        !Number.isInteger(triangleBudget) ||
        triangleBudget < 1 ||
        triangleBudget > 100000))
  )
    return null;
  const bounds = { x, y, width, height };
  const nodes: OrnamentNode[] = [];
  let vertices = 0;
  for (const node of raw['nodes']) {
    if (
      !record(node) ||
      !identity(node['id']) ||
      nodes.some((other) => other.id === node['id']) ||
      (node['role'] !== undefined && node['role'] !== 'original-ornament') ||
      !colour(node['fill']) ||
      !colour(node['stroke']) ||
      !finite(node['opacity']) ||
      node['opacity'] < 0 ||
      node['opacity'] > 1 ||
      !finite(node['strokeWidth']) ||
      node['strokeWidth'] < 0 ||
      node['strokeWidth'] > 8
    )
      return null;
    const paint: OrnamentPaint = {
      id: node['id'],
      fill: node['fill'],
      stroke: node['stroke'],
      strokeWidth: node['strokeWidth'],
      opacity: node['opacity'],
    };
    if (node['depth'] !== undefined) {
      if (!finite(node['depth']) || node['depth'] < 0.02 || node['depth'] > 0.5) return null;
      paint.depth = node['depth'];
    }
    if (paint.fill === 'none' && (paint.stroke === 'none' || paint.strokeWidth === 0)) return null;
    const lift = node['lift'];
    if (
      lift !== undefined &&
      ((node['kind'] !== 'volume' && node['kind'] !== 'points') || !finite(lift) || Math.abs(lift) > 8192)
    )
      return null;
    const lifted = lift === undefined ? {} : { lift };
    const margin = paint.stroke === 'none' ? 0 : paint.strokeWidth / 2;
    const inside = (px: number, py: number) =>
      px - margin >= x && py - margin >= y && px + margin <= x + width && py + margin <= y + height;
    if (node['kind'] === 'polygon' || node['kind'] === 'polyline') {
      const points: OrnamentPoint[] = [];
      if (
        !Array.isArray(node['points']) ||
        node['points'].length < (node['kind'] === 'polygon' ? 3 : 2) ||
        node['points'].length > 256
      )
        return null;
      for (const point of node['points']) {
        if (
          !Array.isArray(point) ||
          point.length !== 2 ||
          !finite(point[0]) ||
          !finite(point[1]) ||
          !inside(point[0], point[1])
        )
          return null;
        points.push([point[0], point[1]]);
      }
      const distinct = new Set(points.map(([px, py]) => `${String(px)},${String(py)}`));
      if (distinct.size < (node['kind'] === 'polygon' ? 3 : 2)) return null;
      if (node['kind'] === 'polygon') {
        let area = 0;
        for (let i = 0; i < points.length; i++) {
          const a = points[i],
            b = points[(i + 1) % points.length];
          if (a && b) area += a[0] * b[1] - b[0] * a[1];
        }
        if (Math.abs(area) < 1e-8) return null;
      }
      if (
        node['kind'] === 'polyline' &&
        (paint.fill !== 'none' || paint.stroke === 'none' || paint.strokeWidth === 0)
      )
        return null;
      nodes.push({ ...paint, kind: node['kind'], points });
      vertices += points.length;
    } else if (node['kind'] === 'rect') {
      const [nx, ny, nw, nh, radius] = [node['x'], node['y'], node['width'], node['height'], node['radius']];
      if (
        !finite(nx) ||
        !finite(ny) ||
        !finite(nw) ||
        !finite(nh) ||
        !finite(radius) ||
        nw <= 0 ||
        nh <= 0 ||
        radius < 0 ||
        radius > Math.min(nw, nh) / 2 ||
        !inside(nx, ny) ||
        !inside(nx + nw, ny + nh)
      )
        return null;
      nodes.push({ ...paint, kind: 'rect', x: nx, y: ny, width: nw, height: nh, radius });
      vertices += 32;
    } else if (node['kind'] === 'ellipse') {
      const [cx, cy, rx, ry] = [node['cx'], node['cy'], node['rx'], node['ry']];
      if (
        !finite(cx) ||
        !finite(cy) ||
        !finite(rx) ||
        !finite(ry) ||
        rx <= 0 ||
        ry <= 0 ||
        !inside(cx - rx, cy - ry) ||
        !inside(cx + rx, cy + ry)
      )
        return null;
      nodes.push({ ...paint, kind: 'ellipse', cx, cy, rx, ry });
      vertices += 32;
    } else if (node['kind'] === 'volume') {
      const geometry = (['swept-profile', 'chamfered-solid'] as const).find((id) => id === node['geometry']);
      const profile = ORNAMENT_VOLUME_PROFILES.find((id) => id === node['profile']);
      const [anchor, section, segments] = [node['anchor'], node['section'], node['segments']];
      const [roughness, metalness] = [node['roughness'], node['metalness']];
      if (
        !geometry ||
        !profile ||
        paint.fill === 'none' ||
        !Array.isArray(anchor) ||
        anchor.length !== 2 ||
        !finite(anchor[0]) ||
        !finite(anchor[1]) ||
        !inside(anchor[0], anchor[1]) ||
        !finite(section) ||
        section < 0.5 ||
        section > 512 ||
        !finite(segments) ||
        !Number.isInteger(segments) ||
        segments < 1 ||
        segments > 64 ||
        !unitRange(roughness) ||
        !unitRange(metalness) ||
        !Array.isArray(node['path']) ||
        node['path'].length < 2 ||
        node['path'].length > 64
      )
        return null;
      const [ax, ay] = [anchor[0], anchor[1]];
      const path: OrnamentPoint3[] = [];
      for (const point of node['path']) {
        if (
          !Array.isArray(point) ||
          point.length !== 3 ||
          !finite(point[0]) ||
          !finite(point[1]) ||
          !finite(point[2]) ||
          Math.abs(point[2]) > 8192 ||
          !inside(ax + point[0], ay + point[1])
        )
          return null;
        path.push([point[0], point[1], point[2]]);
      }
      if (new Set(path.map((point) => point.join(','))).size < 2) return null;
      const parts = readLiveParts(node, geometry === 'swept-profile');
      if (!parts) return null;
      nodes.push({
        ...parts,
        ...paint,
        kind: 'volume',
        geometry,
        profile,
        anchor: [ax, ay],
        path,
        section,
        segments,
        roughness,
        metalness,
        ...lifted,
      });
      vertices += path.length;
    } else if (node['kind'] === 'points') {
      const bead = ORNAMENT_BEADS.find((id) => id === node['bead']);
      const [anchor, section, count, box] = [node['anchor'], node['section'], node['count'], node['box']];
      const [roughness, metalness] = [node['roughness'], node['metalness']];
      if (
        !bead ||
        paint.fill === 'none' ||
        !Array.isArray(anchor) ||
        anchor.length !== 2 ||
        !finite(anchor[0]) ||
        !finite(anchor[1]) ||
        !inside(anchor[0], anchor[1]) ||
        !finite(section) ||
        section < 0.5 ||
        section > 512 ||
        !finite(count) ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > ORNAMENT_BEADS_MAX ||
        !unitRange(roughness) ||
        !unitRange(metalness) ||
        !Array.isArray(box) ||
        box.length !== 2
      )
        return null;
      const [ax, ay] = [anchor[0], anchor[1]];
      const corners: OrnamentPoint3[] = [];
      for (const corner of box) {
        if (
          !Array.isArray(corner) ||
          corner.length !== 3 ||
          !finite(corner[0]) ||
          !finite(corner[1]) ||
          !finite(corner[2]) ||
          Math.abs(corner[2]) > 8192 ||
          !inside(ax + corner[0], ay + corner[1])
        )
          return null;
        corners.push([corner[0], corner[1], corner[2]]);
      }
      const [low, high] = corners;
      const view = readView(node['view']);
      if (!low || !high || view === null) return null;
      nodes.push({
        ...(view ? { view } : {}),
        ...paint,
        kind: 'points',
        bead,
        anchor: [ax, ay],
        box: [low, high],
        section,
        count,
        roughness,
        metalness,
        ...lifted,
      });
      vertices += count;
    } else return null;
    if (vertices > 4096) return null;
  }
  return {
    id: raw['id'],
    seed,
    bounds,
    motion,
    material,
    nodes,
    ...(camera === undefined ? {} : { camera }),
    ...(triangleBudget === undefined ? {} : { triangleBudget }),
    ...(zReach === undefined ? {} : { zReach }),
  };
}

const clamp = (p: number) => Math.max(0, Math.min(1, p));

/** A scene-owner may supply unique per-template tracks; only finite ornament poses enter either renderer. */
export function isOrnamentFrame(spec: MaxOrnamentSpec, raw: unknown): raw is OrnamentFrame {
  if (
    !record(raw) ||
    !Array.isArray(raw['nodes']) ||
    raw['nodes'].length !== spec.nodes.length ||
    !Array.isArray(raw['camera']) ||
    raw['camera'].length !== 3 ||
    !raw['camera'].every(finite) ||
    !Array.isArray(raw['light']) ||
    raw['light'].length !== 4 ||
    !raw['light'].every(finite)
  )
    return false;
  const camera = raw['camera'],
    light = raw['light'];
  if (
    Math.abs(camera[0] ?? Infinity) > 4 ||
    Math.abs(camera[1] ?? Infinity) > 4 ||
    (camera[2] ?? 0) < 1 ||
    (camera[2] ?? Infinity) > 20 ||
    light.some((n) => Math.abs(n) > 20) ||
    (light[3] ?? -1) < 0
  )
    return false;
  // A pose's z (world units): the spec's own reach, as the Max adapter clamps it, never under the kernel's old 2.
  const deepest = Math.max(2, (spec.zReach ?? 0) * ornamentUnit(spec.bounds));
  const seen = new Set<string>();
  for (const pose of raw['nodes']) {
    if (
      !record(pose) ||
      typeof pose['id'] !== 'string' ||
      seen.has(pose['id']) ||
      !spec.nodes.some((node) => node.id === pose['id'])
    )
      return false;
    seen.add(pose['id']);
    for (const key of ['x', 'y', 'z', 'rx', 'ry', 'rz', 'scale', 'opacity'] as const)
      if (!finite(pose[key])) return false;
    for (const key of ['sx', 'sy', 'sz'] as const)
      if (pose[key] !== undefined && (!finite(pose[key]) || pose[key] < 0 || pose[key] > 2)) return false;
    for (const key of ORNAMENT_LIVE_CHANNELS) if (pose[key] !== undefined && !finite(pose[key])) return false;
    for (const key of ['sweep', 'foldFlatten', 'foldStack', 'gapLength', 'lightOpacity'] as const)
      if (pose[key] !== undefined && ((pose[key] as number) < 0 || (pose[key] as number) > 1)) return false;
    const path = pose['path'];
    if (path !== undefined) {
      const node = spec.nodes.find((each) => each.id === pose['id']);
      if (
        node?.kind !== 'volume' ||
        !Array.isArray(path) ||
        path.length !== node.path.length ||
        !path.every((point) => Array.isArray(point) && point.length === 3 && point.every(finite))
      )
        return false;
    }
    for (const key of ['fill', 'glow'] as const)
      if (pose[key] !== undefined && (!colour(pose[key]) || pose[key] === 'none')) return false;
    const beads = pose['beads'];
    if (beads !== undefined) {
      const node = spec.nodes.find((each) => each.id === pose['id']);
      if (node?.kind !== 'points' || !Array.isArray(beads) || beads.length > node.count) return false;
      for (const bead of beads as unknown[]) {
        if (!Array.isArray(bead) || bead.length !== 5 || !bead.every(finite)) return false;
        const [, , , diameter, opacity] = bead;
        if ((diameter ?? -1) < 0 || (opacity ?? -1) < 0 || (opacity ?? 2) > 1) return false;
      }
    }
    if (
      Math.abs(pose['x'] as number) > 1 ||
      Math.abs(pose['y'] as number) > 1 ||
      Math.abs(pose['z'] as number) > deepest ||
      ['rx', 'ry', 'rz'].some((key) => Math.abs(pose[key] as number) > Math.PI) ||
      (pose['scale'] as number) < 0 ||
      (pose['scale'] as number) > 2 ||
      (pose['opacity'] as number) < 0 ||
      (pose['opacity'] as number) > 1
    )
      return false;
  }
  return true;
}
const smooth = (p: number) => {
  const u = clamp(p);
  return u * u * (3 - 2 * u);
};
const segment = (p: number, a: number, b: number) => smooth((p - a) / (b - a));
const seeded = (seed: number, index: number) => {
  let n = (seed ^ Math.imul(index + 1, 0x45d9f3b)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
};

/** Six already approved Max signatures, adapted to actual ornament volumes. No word or floor is an input. */
export function ornamentFrame(spec: MaxOrnamentSpec, clock: OrnamentClock): OrnamentFrame {
  const reduced = clock.movement === 'reduced';
  const calm = clock.movement === 'calm';
  const amount = reduced ? 0 : calm ? 0.2 : 1;
  const elapsed = Number.isFinite(clock.elapsedMs) ? Math.max(0, clock.elapsedMs) : 0;
  const length = Number.isFinite(clock.lengthMs) ? Math.max(1, clock.lengthMs) : 1;
  const p = clamp(elapsed / length);
  const turn =
    clock.phase === 'hold' || clock.phase === 'takeover'
      ? (elapsed / (6000 + (spec.seed % 3000))) * Math.PI * 2
      : 0;
  const theta = ((spec.seed % 251) / 251) * Math.PI * 2;
  const wave = Math.sin(turn + theta);
  const inPhase = clock.phase === 'in' && !reduced;
  const outPhase = clock.phase === 'out';
  const exit = outPhase ? (reduced ? 1 : smooth(p)) : 0;
  const nodes = spec.nodes.map((node, i): OrnamentPose => {
    // Line construction, body assembly and illumination are separate stages; exit peels away instead of reversing them.
    const start = node.kind === 'polyline' ? 0 : 0.12 + (0.14 * i) / spec.nodes.length;
    const landed = inPhase ? segment(p, start, Math.min(0.82, start + 0.48)) : 1;
    const missing = 1 - landed;
    const random = (seeded(spec.seed, i) / 0xffffffff) * 2 - 1;
    const local = Math.sin(turn + theta + i * 0.61);
    const idle = 0.012 * amount * local;
    let x = 0,
      y = 0,
      rx = 0,
      ry = 0;
    switch (spec.motion) {
      case 'ribbon-wave':
        y = -0.2 * missing;
        rx = -0.65 * missing;
        break;
      case 'beam-gl':
        x = -0.12 * missing;
        ry = 0.5 * missing;
        break;
      case 'gold-sparks':
        y = -0.18 * missing * random;
        rx = 0.35 * missing;
        break;
      case 'gold-thread':
        x = 0.14 * missing;
        ry = -0.45 * missing;
        break;
      case 'ribbon-gl':
        y = 0.12 * missing * Math.sin(i);
        ry = 0.65 * missing;
        break;
      case 'particles-gl':
        x = random * 0.25 * missing;
        y = Math.cos(i + theta) * 0.2 * missing;
        rx = -0.45 * missing;
        break;
    }
    return {
      id: node.id,
      x: x * amount + idle + exit * 0.12 * amount,
      y: y * amount + idle * 0.7 + exit * 0.18 * amount,
      z: ((i % 3) - 1) * 0.045 + missing * 0.2 * amount + exit * 0.35 * amount,
      rx: rx * amount + local * 0.025 * amount,
      ry: ry * amount + local * 0.035 * amount + exit * 0.3 * amount,
      rz: local * 0.018 * amount + missing * random * 0.1 * amount,
      scale: (1 - missing * 0.16 * amount) * (1 - exit * 0.12 * amount) + idle * 0.3,
      opacity: node.opacity * landed * (1 - exit),
    };
  });
  return {
    nodes,
    camera: [
      amount * (0.16 * wave + (inPhase ? (1 - smooth(p)) * 0.24 : 0)),
      amount * (0.09 + 0.04 * Math.cos(turn + theta)),
      4,
    ],
    light: [1.4 + amount * wave, 1.8 + amount * Math.cos(turn + theta), 3, 2.2 + 0.12 * amount * wave],
  };
}
