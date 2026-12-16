import {
  AmbientLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  Shape,
  type BufferGeometry,
  type Material,
} from 'three';
import type { TransitionReworkScene } from '../../../shared/transition-reworks-29';
import type { Size } from '../../../shared/scaling';
import type { ReworkCommand } from './transition-rework-types';
import { transitionReworkSnapshot } from './transition-reworks';

export interface ReworkSceneGraph {
  scene: Scene;
  root: Group;
  camera: PerspectiveCamera;
  apply(commands: readonly ReworkCommand[], size: Size): boolean;
  dispose(): void;
}
const numeric = (command: ReworkCommand, key: string): number => {
  const value = command.attributes[key];
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new Error('Invalid transition volume coordinate');
  return value;
};
interface Volume {
  group: Group;
  face: Material;
  side: Material;
}

/** Actual three volumes, not transforms on text or pictures. All time/pose values come from the approved pure sampler. */
export function buildTransitionReworkScene(
  kind: TransitionReworkScene,
  palette: { accent: string; ground: string },
): ReworkSceneGraph | null {
  const nativeKind = kind === 'depth-shutters' ? 'barn-doors-v' : 'zoom-through';
  const reference = transitionReworkSnapshot(nativeKind, 0);
  if (!reference) return null;
  const scene = new Scene();
  const root = new Group();
  root.name = 'transition-' + kind;
  scene.add(root);
  const fov = kind === 'depth-shutters' ? 35 : (Math.atan(360 / 560) * 360) / Math.PI;
  const camera = new PerspectiveCamera(fov, 1280 / 720, 0.1, 10000);
  const ambient = new AmbientLight(0xffffff, 1.4);
  const light = new PointLight(0xffffff, 600000, 10000, 2);
  light.position.set(-360, 480, 840);
  scene.add(ambient, light);
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const volumes = new Map<string, Volume>();
  let closed = false;
  const release = (action: () => void) => {
    try {
      action();
    } catch {
      /* Complete all remaining owned releases after a lost context. */
    }
  };
  const dispose = () => {
    if (closed) return;
    closed = true;
    for (const geometry of geometries) release(() => geometry.dispose());
    for (const material of materials) release(() => material.dispose());
    geometries.clear();
    materials.clear();
    volumes.clear();
    scene.remove(root, ambient, light);
  };
  const mesh = (volume: Volume, points: readonly (readonly number[])[], depth: number) => {
    const shape = new Shape();
    points.forEach((point, index) => {
      const x = point[0] ?? 0,
        y = point[1] ?? 0;
      if (index === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();
    const geometry = new ExtrudeGeometry(shape, {
      depth,
      steps: 1,
      bevelEnabled: true,
      bevelThickness: 1,
      bevelSize: 0.8,
      bevelSegments: 1,
      curveSegments: 8,
    });
    geometry.translate(0, 0, -depth / 2);
    geometries.add(geometry);
    volume.group.add(new Mesh(geometry, [volume.face, volume.side]));
  };
  const rectangle = (volume: Volume, x: number, y: number, width: number, height: number, depth: number) =>
    mesh(
      volume,
      [
        [x, y],
        [x + width, y],
        [x + width, y - height],
        [x, y - height],
      ],
      depth,
    );
  try {
    for (const command of reference.decoration) {
      const group = new Group();
      group.name = command.id;
      const face = new MeshStandardMaterial({
        color: palette.accent,
        metalness: 0.45,
        roughness: 0.45,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const side = new MeshStandardMaterial({
        color: palette.ground,
        metalness: 0.35,
        roughness: 0.5,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      materials.add(face);
      materials.add(side);
      const volume = { group, face, side };
      const depth = numeric(command, 'depth');
      if (command.primitive === 'extruded-quad') {
        const points = command.attributes['points'];
        if (
          typeof points !== 'object' ||
          points.length < 3 ||
          !points.every((point) => point.length >= 2 && point.every(Number.isFinite))
        )
          throw new Error('Missing shutter vertices');
        const xs = points.map((point) => point[0] ?? 0),
          ys = points.map((point) => point[1] ?? 0);
        const hinge = command.attributes['hinge'] === 'right' ? Math.max(...xs) : Math.min(...xs);
        const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        group.position.set(hinge - 640, 360 - cy, 0);
        mesh(
          volume,
          points.map((point) => [(point[0] ?? 0) - hinge, cy - (point[1] ?? 0)]),
          depth,
        );
      } else if (command.primitive === 'extruded-frame') {
        const x = numeric(command, 'x'),
          y = numeric(command, 'y'),
          width = numeric(command, 'width'),
          height = numeric(command, 'height'),
          edge = numeric(command, 'edge');
        group.position.set(x + width / 2 - 640, 360 - y - height / 2, numeric(command, 'z'));
        rectangle(volume, -width / 2, height / 2, width, edge, depth);
        rectangle(volume, -width / 2, -height / 2 + edge, width, edge, depth);
        rectangle(volume, -width / 2, height / 2 - edge, edge, height - edge * 2, depth);
        rectangle(volume, width / 2 - edge, height / 2 - edge, edge, height - edge * 2, depth);
      } else throw new Error('Non-volume in a real3D transition');
      volumes.set(command.id, volume);
      root.add(group);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    scene,
    root,
    camera,
    apply(commands, size) {
      if (
        closed ||
        commands.length !== volumes.size ||
        !Number.isFinite(size.width) ||
        !Number.isFinite(size.height) ||
        size.width <= 0 ||
        size.height <= 0
      )
        return false;
      const sx = size.width / 1280,
        sy = size.height / 720;
      root.scale.set(sx, sy, sy);
      camera.aspect = size.width / size.height;
      let cameraZ = 360 / Math.tan((35 * Math.PI) / 360),
        cameraX = 0;
      try {
        for (const command of commands) {
          const volume = volumes.get(command.id);
          if (!volume || !Number.isFinite(command.opacity)) return false;
          volume.face.opacity = volume.side.opacity = Math.max(0, Math.min(1, command.opacity));
          volume.group.visible = command.opacity > 0;
          if (kind === 'depth-shutters')
            volume.group.rotation.set(0, (numeric(command, 'rotateY') * Math.PI) / 180, 0);
          else {
            cameraZ = numeric(command, 'cameraZ');
            cameraX = numeric(command, 'cameraX');
          }
        }
      } catch {
        return false;
      }
      camera.position.set(cameraX * sx, 0, cameraZ * sy);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      return true;
    },
    dispose,
  };
}
