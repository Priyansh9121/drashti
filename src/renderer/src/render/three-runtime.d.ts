/** The used surface of the sole installer’s pinned three0.187.0 (which ships no declarations).
 * Constructor and member signatures follow the installed src/ files. No extra package or broad any-module shim. */
declare module 'three' {
  export class Vector2 {
    constructor(x?: number, y?: number);
    set(x: number, y: number): this;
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
  export class PlaneGeometry {
    constructor(width: number, height: number);
    dispose(): void;
  }
  export class ShaderMaterial {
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
  export class Mesh {
    constructor(geometry: PlaneGeometry, material: ShaderMaterial);
    material: ShaderMaterial;
  }
  export class Scene {
    add(mesh: Mesh): this;
    remove(mesh: Mesh): this;
  }
  export class OrthographicCamera {
    readonly isOrthographicCamera: true;
    constructor(left: number, right: number, top: number, bottom: number, near: number, far: number);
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
    render(scene: Scene, camera: OrthographicCamera): void;
    getContext(): WebGL2RenderingContext;
    dispose(): void;
    forceContextLoss(): void;
  }
  export const SRGBColorSpace: string;
  export const LinearFilter: number;
}
