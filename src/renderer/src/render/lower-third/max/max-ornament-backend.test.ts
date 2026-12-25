import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BufferGeometry, Material, Scene } from 'three';
import type * as ThreeRuntime from 'three';
import { ornamentFrame, type MaxOrnamentSpec } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import { createMaxOrnamentBackend } from './max-ornament-backend';

const observed = vi.hoisted(
  (): {
    made: number;
    rendered: number;
    disposed: number;
    lost: number;
    failConstruction: boolean;
    failShader: boolean;
    contextLost: boolean;
    scene: unknown;
    size: number[];
  } => ({
    made: 0,
    rendered: 0,
    disposed: 0,
    lost: 0,
    failConstruction: false,
    failShader: false,
    contextLost: false,
    scene: null,
    size: [0, 0],
  }),
);
vi.mock('three', async (original) => {
  const real = await original<typeof ThreeRuntime>();
  return {
    ...real,
    WebGLRenderer: class {
      debug = { checkShaderErrors: false, onShaderError: null as (() => void) | null };
      constructor() {
        observed.made++;
        if (observed.failConstruction) throw new Error('GPU unavailable');
      }
      setPixelRatio() {
        /* one logical output pixel */
      }
      setSize(w: number, h: number) {
        observed.size = [w, h];
      }
      setClearColor() {
        /* transparent ornament backing */
      }
      render(scene: unknown) {
        observed.scene = scene;
        observed.rendered++;
        if (observed.failShader) this.debug.onShaderError?.();
      }
      getContext() {
        return { isContextLost: () => observed.contextLost };
      }
      dispose() {
        observed.disposed++;
      }
      forceContextLoss() {
        observed.lost++;
      }
    },
  };
});
const spec: MaxOrnamentSpec = {
  id: 'lt29-abstract-depth',
  seed: 2970,
  material: 'paper',
  motion: 'particles-gl',
  bounds: { x: 0, y: 0, width: 128, height: 128 },
  nodes: [
    {
      id: 'face',
      kind: 'polygon',
      points: [
        [8, 8],
        [120, 8],
        [96, 120],
        [16, 104],
      ],
      fill: '#dec2af',
      stroke: '#1f2937',
      strokeWidth: 2,
      opacity: 1,
    },
  ],
};
const canvas = { width: 0, height: 0 } as HTMLCanvasElement;
const frame = {
  progress: 0.5,
  size: { width: 128, height: 128 },
  current: ornamentFrame(spec, { phase: 'hold', elapsedMs: 731, lengthMs: 900, movement: 'bold' }),
};
beforeEach(() => {
  Object.assign(observed, {
    made: 0,
    rendered: 0,
    disposed: 0,
    lost: 0,
    failConstruction: false,
    failShader: false,
    contextLost: false,
    scene: null,
    size: [0, 0],
  });
  vi.restoreAllMocks();
});

describe('Max renderer lifecycle with real scene geometry and a renderer double', () => {
  it.each([
    { width: NaN, height: 128 },
    { width: 128, height: 0 },
    { width: 9000, height: 128 },
  ])('refuses invalid/oversized targets before resize/draw %j', (size) => {
    const backend = createMaxOrnamentBackend(canvas, spec);
    expect(backend.draw('max-ornament', { ...frame, size })).toBe(false);
    expect(observed.rendered).toBe(0);
    expect(observed.size).toEqual([0, 0]);
    backend.dispose();
  });

  it('renders overlapping roots once on one context, then releases all resources once', () => {
    const geometry = vi.spyOn(BufferGeometry.prototype, 'dispose');
    const material = vi.spyOn(Material.prototype, 'dispose');
    const backend = createMaxOrnamentBackend(canvas, spec, {
      ...spec,
      id: 'lt29-abstract-previous',
      seed: 2971,
    });
    expect(backend.draw('max-ornament', { ...frame, previous: frame.current })).toBe(true);
    expect(observed.made).toBe(1);
    expect(observed.rendered).toBe(1);
    expect(observed.scene).toBeInstanceOf(Scene);
    const scene = observed.scene as Scene;
    expect(
      scene.children.filter((object) => object.name === 'max-current' || object.name === 'max-previous'),
    ).toHaveLength(2);
    backend.dispose();
    backend.dispose();
    expect(observed.disposed).toBe(1);
    expect(observed.lost).toBe(1);
    expect(geometry).toHaveBeenCalledTimes(4);
    expect(material).toHaveBeenCalledTimes(4);
    expect(backend.draw('max-ornament', frame)).toBe(false);
  });

  it('releases the prepared scene if the GPU constructor throws, and reports shader/context failure', () => {
    const geometry = vi.spyOn(BufferGeometry.prototype, 'dispose');
    observed.failConstruction = true;
    expect(() => createMaxOrnamentBackend(canvas, spec)).toThrow('GPU unavailable');
    expect(geometry).toHaveBeenCalledTimes(2);
    observed.failConstruction = false;
    for (const failure of ['failShader', 'contextLost'] as const) {
      const backend = createMaxOrnamentBackend(canvas, spec);
      observed[failure] = true;
      expect(backend.draw('max-ornament', frame)).toBe(false);
      observed[failure] = false;
      backend.dispose();
    }
  });
});
