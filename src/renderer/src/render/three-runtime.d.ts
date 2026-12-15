/** The used surface of the sole installer’s pinned three0.187.0 (which ships no declarations).
 * Constructor and member signatures follow the installed src/ files. No extra package or broad any-module shim. */
declare module 'three' {
  export class Vector2 {
    x: number;
    y: number;
    constructor(x?: number, y?: number);
    set(x: number, y: number): this;
  }
  export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
    set(x: number, y: number, z: number): this;
    setScalar(value: number): this;
    toArray(): number[];
  }
  export class Euler {
    set(x: number, y: number, z: number): this;
    toArray(): (number | string)[];
  }
  export class Object3D {
    name: string;
    visible: boolean;
    position: Vector3;
    rotation: Euler;
    scale: Vector3;
    children: Object3D[];
    add(...objects: Object3D[]): this;
    remove(...objects: Object3D[]): this;
    traverse(callback: (object: Object3D) => void): void;
    lookAt(x: number, y: number, z: number): void;
  }
  export class Group extends Object3D {}
  export class Camera extends Object3D {}
  export class PerspectiveCamera extends Camera {
    constructor(fov: number, aspect: number, near: number, far: number);
    aspect: number;
    updateProjectionMatrix(): void;
  }
  export class AmbientLight extends Object3D {
    constructor(colour: number | string, intensity: number);
  }
  export class PointLight extends Object3D {
    constructor(colour: number | string, intensity: number, distance?: number, decay?: number);
    intensity: number;
  }
  export class BufferAttribute {
    array: ArrayLike<number>;
    count: number;
    getX(index: number): number;
    getY(index: number): number;
    getZ(index: number): number;
    setZ(index: number, z: number): this;
  }
  export class Float32BufferAttribute extends BufferAttribute {
    constructor(array: number[], itemSize: number, normalized?: boolean);
  }
  export class BufferGeometry {
    type: string;
    index: BufferAttribute | null;
    getAttribute(name: string): BufferAttribute;
    setAttribute(name: string, attribute: BufferAttribute): this;
    setIndex(index: number[]): this;
    toNonIndexed(): BufferGeometry;
    computeVertexNormals(): void;
    translate(x: number, y: number, z: number): this;
    dispose(): void;
  }
  export class Curve<T> {
    getPoint(t: number, target?: T): T;
  }
  export class CurvePath<T> extends Curve<T> {
    add(curve: Curve<T>): void;
  }
  export class LineCurve3 extends Curve<Vector3> {
    constructor(start: Vector3, end: Vector3);
  }
  export class Path extends CurvePath<Vector2> {
    constructor(points?: Vector2[]);
  }
  export class Shape extends Path {
    constructor(points?: Vector2[]);
    holes: Path[];
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    quadraticCurveTo(cx: number, cy: number, x: number, y: number): this;
    absellipse(
      x: number,
      y: number,
      rx: number,
      ry: number,
      start: number,
      end: number,
      clockwise: boolean,
      rotation?: number,
    ): this;
    closePath(): this;
    getPoints(divisions?: number): Vector2[];
  }
  export class ExtrudeGeometry extends BufferGeometry {
    constructor(
      shape: Shape,
      options: {
        depth: number;
        steps: number;
        bevelEnabled: boolean;
        bevelThickness: number;
        bevelSize: number;
        bevelSegments: number;
        curveSegments: number;
        bevelOffset?: number;
      },
    );
  }
  export const ShapeUtils: {
    area(contour: Vector2[]): number;
    isClockWise(points: Vector2[]): boolean;
    triangulateShape(contour: Vector2[], holes: Vector2[][]): number[][];
  };
  export class TubeGeometry extends BufferGeometry {
    constructor(
      path: Curve<Vector3>,
      tubularSegments: number,
      radius: number,
      radialSegments: number,
      closed: boolean,
    );
  }
  export class Material {
    opacity: number;
    dispose(): void;
  }
  export class MeshStandardMaterial extends Material {
    constructor(options: {
      color: string;
      metalness: number;
      roughness: number;
      transparent: boolean;
      opacity: number;
      depthWrite: boolean;
    });
  }
  export class Texture {
    needsUpdate: boolean;
    colorSpace: string;
    minFilter: number;
    dispose(): void;
  }
  export class CanvasTexture extends Texture {
    constructor(source: CanvasImageSource);
  }
  export class DataTexture extends Texture {
    constructor(data: Uint8Array, width: number, height: number);
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(width: number, height: number);
    dispose(): void;
  }
  export class ShaderMaterial extends Material {
    constructor(options: {
      vertexShader: string;
      fragmentShader: string;
      transparent: boolean;
      depthTest: boolean;
      depthWrite: boolean;
      uniforms: Record<string, { value: unknown }>;
    });
    dispose(): void;
  }
  export class Mesh extends Object3D {
    constructor(geometry: BufferGeometry, material: Material | Material[]);
    geometry: BufferGeometry;
    material: Material | Material[];
  }
  export class Scene extends Object3D {}
  export class OrthographicCamera extends Camera {
    readonly isOrthographicCamera: true;
    constructor(left: number, right: number, top: number, bottom: number, near: number, far: number);
    left: number;
    right: number;
    top: number;
    bottom: number;
    updateProjectionMatrix(): void;
  }
  export class WebGLRenderer {
    constructor(options: {
      canvas: HTMLCanvasElement;
      alpha: boolean;
      antialias: boolean;
      preserveDrawingBuffer: boolean;
      powerPreference: 'low-power';
    });
    debug: { checkShaderErrors: boolean; onShaderError?: (() => void) | null };
    setPixelRatio(ratio: number): void;
    setSize(width: number, height: number, updateStyle: boolean): void;
    setClearColor(colour: number, alpha: number): void;
    render(scene: Scene, camera: Camera): void;
    getContext(): WebGL2RenderingContext;
    dispose(): void;
    forceContextLoss(): void;
  }
  export const SRGBColorSpace: string;
  export const NoColorSpace: string;
  export const LinearFilter: number;
}
