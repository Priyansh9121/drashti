import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
  type Texture,
} from 'three';
import type { OutputEffectBackend } from './output-effect-session';
import { leaveThenRelease } from '../../lower-third/max/gpu-release';
import { OUTPUT_EFFECT_VERTEX, outputEffectFragment } from './output-effect-shaders';

/** Explicit factory only. The session gate runs before this module constructs any GPU resource. */
export function createOutputEffectBackend(canvas: HTMLCanvasElement): OutputEffectBackend {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  });
  let disposed = false;
  let shaderFailed = false;
  const shaderReady = () => !shaderFailed;
  const textures = new Map<CanvasImageSource, Texture>();
  const materials = new Map<string, ShaderMaterial>();
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new PlaneGeometry(2, 2);
  let mesh: Mesh | undefined;
  const blank = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  blank.needsUpdate = true;
  const uniforms = {
    tA: { value: blank },
    tB: { value: blank },
    p: { value: 0 },
    turn: { value: -1 },
    res: { value: new Vector2(1, 1) },
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    // Hide before releasing: the compositor can still hold the last GL frame.
    canvas.style.display = 'none';
    leaveThenRelease(null, () => {
      for (const texture of textures.values()) texture.dispose();
      textures.clear();
      for (const material of materials.values()) material.dispose();
      materials.clear();
      blank.dispose();
      geometry.dispose();
      if (mesh) scene.remove(mesh);
      renderer.dispose();
      renderer.forceContextLoss();
    });
  };
  try {
    // Its pixel ratio is 1 already: setting it would set the canvas's size again.
    renderer.setClearColor(0x000000, 0);
    renderer.debug.checkShaderErrors = true;
    renderer.debug.onShaderError = () => {
      shaderFailed = true;
    };
  } catch (error) {
    dispose();
    throw error;
  }
  const texture = (source: CanvasImageSource | undefined) => {
    if (!source) return blank;
    const cached = textures.get(source);
    if (cached) return cached;
    const created = new CanvasTexture(source);
    // These custom programs exchange native canvas display values directly (including their colour literals).
    // They do not append three's output-transfer chunk: an sRGB upload would decode without re-encoding.
    created.colorSpace = NoColorSpace;
    created.minFilter = LinearFilter;
    textures.set(source, created);
    return created;
  };
  /** The scene, drawn by this one's program. */
  const show = (shader: string, fragmentShader: string) => {
    let material = materials.get(shader);
    if (!material) {
      material = new ShaderMaterial({
        vertexShader: OUTPUT_EFFECT_VERTEX,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms,
      });
      materials.set(shader, material);
    }
    if (mesh) mesh.material = material;
    else {
      mesh = new Mesh(geometry, material);
      scene.add(mesh);
    }
  };
  return {
    ready(shader) {
      const fragmentShader = outputEffectFragment(shader);
      if (disposed || !fragmentShader) return true;
      if (!materials.has(shader)) {
        show(shader, fragmentShader);
        renderer.compile?.(scene, camera);
      }
      return renderer.info.programs?.every((program) => program.isReady()) ?? true;
    },
    draw(shader, frame) {
      if (disposed || !shaderReady()) return false;
      const fragmentShader = outputEffectFragment(shader);
      if (!fragmentShader || (!shader.startsWith('lt-') && (!frame.outgoing || !frame.incoming)))
        return false;
      const width = Math.max(1, Math.round(frame.size.width));
      const height = Math.max(1, Math.round(frame.size.height));
      if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
      for (const [source, old] of textures) {
        if (source !== frame.outgoing && source !== frame.incoming) {
          old.dispose();
          textures.delete(source);
        }
      }
      uniforms.tA.value = texture(frame.outgoing);
      uniforms.tB.value = texture(frame.incoming);
      uniforms.p.value = Math.min(1, Math.max(0, frame.progress));
      uniforms.turn.value = frame.turn ?? -1;
      uniforms.res.value.set(width, height);
      show(shader, fragmentShader);
      renderer.render(scene, camera);
      return shaderReady() && !renderer.getContext().isContextLost();
    },
    dispose,
  };
}
