import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOutputEffectBackend } from './output-effect-three';
import { GPU_RELEASE_AFTER_MS } from '../../lower-third/max/gpu-release';

const observed = vi.hoisted(() => ({
  rendererOptions: [] as unknown[],
  textures: [] as { image?: CanvasImageSource; disposed: number; needsUpdate: boolean; colour?: string }[],
  materials: [] as {
    disposed: number;
    fragmentShader: string;
    uniforms: Record<string, { value: unknown }>;
  }[],
  geometryDisposed: 0,
  rendererDisposed: 0,
  contextReleased: 0,
  drawCount: 0,
  size: [0, 0],
  failShader: false,
  made: false,
  compiled: 0,
}));

vi.mock('three', () => {
  class Texture {
    image?: CanvasImageSource;
    disposed = 0;
    needsUpdate = false;
    constructor(image?: CanvasImageSource) {
      this.image = image;
      observed.textures.push(this);
    }
    dispose() {
      this.disposed++;
    }
  }
  class ShaderMaterial {
    disposed = 0;
    fragmentShader: string;
    uniforms: Record<string, { value: unknown }>;
    constructor(options: { fragmentShader: string; uniforms: Record<string, { value: unknown }> }) {
      this.fragmentShader = options.fragmentShader;
      this.uniforms = options.uniforms;
      observed.materials.push(this);
    }
    dispose() {
      this.disposed++;
    }
  }
  class WebGLRenderer {
    debug = { checkShaderErrors: false, onShaderError: undefined as (() => void) | undefined };
    info = { programs: [{ isReady: () => observed.made }] };
    compile() {
      observed.compiled++;
    }
    constructor(options: unknown) {
      observed.rendererOptions.push(options);
    }
    setSize(w: number, h: number) {
      observed.size = [w, h];
    }
    setClearColor() {
      /* transparent backing */
    }
    render() {
      observed.drawCount++;
      if (observed.failShader) this.debug.onShaderError?.();
    }
    getContext() {
      return { isContextLost: () => false };
    }
    dispose() {
      observed.rendererDisposed++;
    }
    forceContextLoss() {
      observed.contextReleased++;
    }
  }
  return {
    WebGLRenderer,
    ShaderMaterial,
    CanvasTexture: Texture,
    DataTexture: Texture,
    Scene: class {
      add() {
        /* explicit scene ownership */
      }
      remove() {
        /* explicit disposal */
      }
    },
    OrthographicCamera: class {
      readonly isOrthographicCamera = true;
    },
    PlaneGeometry: class {
      dispose() {
        observed.geometryDisposed++;
      }
    },
    Mesh: class {
      constructor(
        public geometry: unknown,
        public material: unknown,
      ) {}
    },
    Vector2: class {
      constructor(
        public x: number,
        public y: number,
      ) {}
      set(x: number, y: number) {
        this.x = x;
        this.y = y;
      }
    },
    SRGBColorSpace: 'srgb',
    NoColorSpace: '',
    LinearFilter: 1006,
  };
});

beforeEach(() => {
  vi.useFakeTimers();
  observed.rendererOptions.length = 0;
  observed.textures.length = 0;
  observed.materials.length = 0;
  observed.geometryDisposed = observed.rendererDisposed = observed.contextReleased = observed.drawCount = 0;
  observed.size = [0, 0];
  observed.failShader = false;
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});
const canvas = { style: { display: '' } } as HTMLCanvasElement;
const a = {} as HTMLCanvasElement;
const b = {} as HTMLCanvasElement;
const c = {} as HTMLCanvasElement;
const frame = { progress: 0.25, size: { width: 1280, height: 720 }, outgoing: a, incoming: b };

describe('the bundled three output adapter (resource contract, not a GPU/performance verdict)', () => {
  it('preserves native canvas display colours without an unpaired sRGB texture decode', () => {
    const backend = createOutputEffectBackend(canvas);
    expect(backend.draw('ripple', frame)).toBe(true);
    for (const source of [a, b])
      expect(observed.textures.find((texture) => texture.image === source)).toHaveProperty('colorSpace', '');
    backend.dispose();
  });

  it('uses supplied part textures, fixed progress, real output size and the approved shader source', () => {
    const backend = createOutputEffectBackend(canvas);
    expect(backend.draw('ripple', frame)).toBe(true);
    expect(observed.rendererOptions).toHaveLength(1);
    expect(observed.rendererOptions[0]).toMatchObject({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'low-power',
    });
    expect(observed.size).toEqual([1280, 720]);
    const material = observed.materials[0];
    expect(material?.fragmentShader).toContain('float front = p * 1.25');
    expect(material?.uniforms['p']?.value).toBe(0.25);
    expect(observed.textures.some((texture) => texture.image === a)).toBe(true);
    expect(observed.textures.some((texture) => texture.image === b)).toBe(true);
    backend.dispose();
  });

  it('has a program made before it is wanted, asked for once, and draws nothing meanwhile', () => {
    observed.made = false;
    observed.compiled = 0;
    const backend = createOutputEffectBackend(canvas);
    expect([backend.ready?.('ripple'), backend.ready?.('ripple')]).toEqual([false, false]);
    observed.made = true;
    expect(backend.ready?.('ripple')).toBe(true);
    expect([observed.compiled, observed.materials.length, observed.drawCount]).toEqual([1, 1, 0]);
    // The one that was made is the one that draws.
    expect(backend.draw('ripple', frame)).toBe(true);
    expect(observed.materials).toHaveLength(1);
    expect(backend.ready?.('no such drawing')).toBe(true);
    backend.dispose();
  });

  it('reuses unchanged textures, disposes replaced inputs and releases every resource once', () => {
    const backend = createOutputEffectBackend(canvas);
    expect(backend.draw('page', frame)).toBe(true);
    const count = observed.textures.length;
    backend.draw('page', { ...frame, progress: 0.45 });
    expect(observed.textures).toHaveLength(count);
    backend.draw('page', { ...frame, incoming: c, progress: 0.55 });
    expect(observed.textures.find((texture) => texture.image === b)?.disposed).toBe(1);
    backend.dispose();
    backend.dispose();
    expect(canvas.style.display).toBe('none');
    expect(backend.draw('page', frame)).toBe(false);
    vi.advanceTimersByTime(GPU_RELEASE_AFTER_MS - 1);
    expect(observed.contextReleased).toBe(0);
    expect(observed.rendererDisposed).toBe(0);
    vi.advanceTimersByTime(1);
    expect(observed.textures.every((texture) => texture.disposed === 1)).toBe(true);
    expect(observed.materials.every((material) => material.disposed === 1)).toBe(true);
    expect(observed.geometryDisposed).toBe(1);
    expect(observed.rendererDisposed).toBe(1);
    expect(observed.contextReleased).toBe(1);
    expect(backend.draw('page', frame)).toBe(false);
  });

  it('returns failure for unknown shaders, missing transition textures and actual shader errors', () => {
    const backend = createOutputEffectBackend(canvas);
    expect(backend.draw('unknown', frame)).toBe(false);
    expect(backend.draw('page', { progress: 0.5, size: frame.size })).toBe(false);
    observed.failShader = true;
    expect(backend.draw('page', frame)).toBe(false);
    expect(observed.drawCount).toBe(1);
    backend.dispose();
  });
});
