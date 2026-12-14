import {
  AmbientLight,
  CurvePath,
  ExtrudeGeometry,
  Group,
  LineCurve3,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  Shape,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import {
  readMaxOrnament,
  type MaxOrnamentSpec,
  type OrnamentFrame,
  type OrnamentNode,
} from '../../../shared/max-ornament';

export interface MaxOrnamentGraph {
  scene: Scene;
  camera: PerspectiveCamera;
  root: Group;
  apply(frame: OrnamentFrame): void;
  resize(width: number, height: number): void;
  dispose(): void;
}
interface Volume {
  group: Group;
  centre: readonly [number, number];
  materials: Material[];
}

/** CPU scene construction is separate from the explicitly gated WebGL renderer. No texture, font or network asset. */
export function buildMaxOrnamentGraph(input: MaxOrnamentSpec): MaxOrnamentGraph | null {
  const spec = readMaxOrnament(input);
  if (!spec) return null;
  const scene = new Scene();
  const root = new Group();
  scene.add(root);
  const camera = new PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 4);
  const ambient = new AmbientLight(0xffffff, 1.5);
  const key = new PointLight(0xffffff, 18, 20, 2);
  key.position.set(1.4, 1.8, 3);
  scene.add(ambient, key);
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const volumes = new Map<string, Volume>();
  const unit = 1.6 / Math.max(spec.bounds.width, spec.bounds.height);
  const origin = [spec.bounds.x + spec.bounds.width / 2, spec.bounds.y + spec.bounds.height / 2] as const;
  const materialDepth = { metal: 0.12, paper: 0.035, ceramic: 0.1, glass: 0.19 }[spec.material];
  const finish = { metal: [0.5, 0.32], paper: [0, 0.88], ceramic: [0.06, 0.38], glass: [0.18, 0.16] }[
    spec.material
  ];
  let disposed = false;
  let distance = 1;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    geometries.clear();
    materials.clear();
    volumes.clear();
    scene.remove(root, ambient, key);
  };
  const material = (colour: string, target: Volume) => {
    const made = new MeshStandardMaterial({
      color: colour,
      metalness: finish[0] ?? 0,
      roughness: finish[1] ?? 0.5,
      transparent: true,
      opacity: 1,
      depthWrite: true,
    });
    materials.add(made);
    target.materials.push(made);
    return made;
  };
  const add = (geometry: BufferGeometry, colour: string, target: Volume) => {
    geometries.add(geometry);
    target.group.add(new Mesh(geometry, material(colour, target)));
  };
  const centreOf = (node: OrnamentNode): readonly [number, number] => {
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
        materials: [],
      };
      volume.group.name = node.id;
      volume.group.position.set(volume.centre[0], volume.centre[1], 0);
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
  return {
    scene,
    camera,
    root,
    apply(frame) {
      if (disposed) return;
      for (const pose of frame.nodes) {
        const volume = volumes.get(pose.id);
        if (!volume) continue;
        volume.group.position.set(volume.centre[0] + pose.x, volume.centre[1] + pose.y, pose.z);
        volume.group.rotation.set(pose.rx, pose.ry, pose.rz);
        volume.group.scale.setScalar(pose.scale);
        volume.group.visible = pose.opacity > 0;
        for (const material of volume.materials) material.opacity = pose.opacity;
      }
      camera.position.set(frame.camera[0], frame.camera[1], frame.camera[2] * distance);
      camera.lookAt(0, 0, 0);
      key.position.set(frame.light[0], frame.light[1], frame.light[2]);
      key.intensity = frame.light[3] * 8;
    },
    resize(width, height) {
      camera.aspect = width / height;
      distance = 1 / Math.min(1, camera.aspect);
      // Maintain the entire separate ornament for narrow as well as wide responsive slots.
      camera.position.z = 4 * distance;
      camera.updateProjectionMatrix();
    },
    dispose,
  };
}
