import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BufferGeometry, Material, Scene } from 'three';
import type * as ThreeRuntime from 'three';
import { createTransitionReworkBackend } from './transition-rework-backend';
import { transitionReworkSnapshot } from './transition-reworks';

const seen = vi.hoisted(
  (): {
    made: number;
    drawn: number;
    disposed: number;
    lost: number;
    failConstruction: boolean;
    failShader: boolean;
    contextLost: boolean;
    scene: unknown;
    sizes: number[][];
  } => ({
    made: 0,
    drawn: 0,
    disposed: 0,
    lost: 0,
    failConstruction: false,
    failShader: false,
    contextLost: false,
    scene: null,
    sizes: [],
  }),
);
vi.mock('three', async (original) => {
  const real = await original<typeof ThreeRuntime>();
  return {
    ...real,
    WebGLRenderer: class {
      debug = { checkShaderErrors: false, onShaderError: null as (() => void) | null };
      constructor() {
        seen.made++;
        if (seen.failConstruction) throw new Error('No GPU');
      }
      setPixelRatio() {
        /* The double records resources, not raster resolution. */
      }
      setClearColor() {
        /* Actual transparent GL output is a separately allocated probe. */
      }
      setSize(width: number, height: number) {
        seen.sizes.push([width, height]);
      }
      render(scene: unknown) {
        seen.scene = scene;
        seen.drawn++;
        if (seen.failShader) this.debug.onShaderError?.();
      }
      getContext() {
        return { isContextLost: () => seen.contextLost };
      }
      dispose() {
        seen.disposed++;
      }
      forceContextLoss() {
        seen.lost++;
      }
    },
  };
});
const palette = { accent: '#c2a26c', ground: '#1e2530' };
const frame = {
  progress: 0.3,
  size: { width: 1280, height: 720 },
  commands: transitionReworkSnapshot('barn-doors-v', 0.3)?.decoration ?? [],
};
beforeEach(() => {
  Object.assign(seen, {
    made: 0,
    drawn: 0,
    disposed: 0,
    lost: 0,
    failConstruction: false,
    failShader: false,
    contextLost: false,
    scene: null,
    sizes: [],
  });
  vi.restoreAllMocks();
});
describe('approved transition real3D backend (renderer double, real scene resources)', () => {
  it('draws the actual depth scene and releases its context and every owned volume once', () => {
    const geometry = vi.spyOn(BufferGeometry.prototype, 'dispose');
    const material = vi.spyOn(Material.prototype, 'dispose');
    const backend = createTransitionReworkBackend(
      { width: 0, height: 0 } as HTMLCanvasElement,
      'depth-shutters',
      palette,
    );
    expect(backend.draw('depth-shutters', frame)).toBe(true);
    expect(seen.made).toBe(1);
    expect(seen.scene).toBeInstanceOf(Scene);
    expect(seen.sizes).toEqual([[1280, 720]]);
    backend.dispose();
    backend.dispose();
    expect(geometry).toHaveBeenCalledTimes(2);
    expect(material).toHaveBeenCalledTimes(4);
    expect(seen.disposed).toBe(1);
    expect(seen.lost).toBe(1);
    expect(backend.draw('depth-shutters', frame)).toBe(false);
  });
  it('reports shader/context loss so the caller can switch to Fade', () => {
    for (const failure of ['failShader', 'contextLost'] as const) {
      const backend = createTransitionReworkBackend(
        { width: 0, height: 0 } as HTMLCanvasElement,
        'depth-shutters',
        palette,
      );
      expect(backend.draw('depth-shutters', frame)).toBe(true);
      seen[failure] = true;
      expect(backend.draw('depth-shutters', frame)).toBe(false);
      backend.dispose();
      seen[failure] = false;
    }
  });
  it('cleans prepared geometry if the GPU constructor throws', () => {
    const geometry = vi.spyOn(BufferGeometry.prototype, 'dispose');
    seen.failConstruction = true;
    expect(() => createTransitionReworkBackend({} as HTMLCanvasElement, 'depth-shutters', palette)).toThrow(
      'No GPU',
    );
    expect(geometry).toHaveBeenCalledTimes(2);
  });
  it('rejects invalid targets/poses and other scene keys without submitting a draw', () => {
    const backend = createTransitionReworkBackend({} as HTMLCanvasElement, 'depth-shutters', palette);
    for (const invalid of [
      { ...frame, size: { width: 9000, height: 720 } },
      { ...frame, progress: NaN },
      { ...frame, commands: [] },
    ])
      expect(backend.draw('depth-shutters', invalid)).toBe(false);
    expect(backend.draw('nested-frame-passage', frame)).toBe(false);
    expect(seen.made).toBe(1);
    expect(seen.drawn).toBe(0);
    backend.dispose();
  });
});
