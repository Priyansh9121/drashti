import { Material, type Camera, type Object3D, type Scene, type WebGLRenderer } from 'three';
import type { MaxOrnamentSpec, OrnamentNode } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import { buildMaxOrnamentGraph, type MaxOrnamentGraph } from './max-ornament-three';

/*
 * The Max kernel's whole program family, compiled once a page (sc-maxint, lead-approved).
 *
 * Every Max host draws on a renderer of its own, so a shader program is linked again on each; what makes the second
 * link fast is the GPU process's own program cache. The warm-up's one Max scene (its Max template, static volumes
 * only) never linked the programs of a live sweep (its double-sided surface) or of a volume's light (its glow), so the
 * first Max item to use them (beam-gl, gold-thread) could hold the screen once for about half a second, on a cold
 * shader cache. So the first Max backend on a page (the warm-up's) also compiles, right after its renderer is made, a
 * node of every kind the kernel draws, built by the kernel itself, against that backend's own scene (the same lights:
 * the same program keys), with compileAsync so the warm-up does not wait for it either. Nothing is drawn; it is
 * released with that backend.
 */

const PAINT = { stroke: 'none', strokeWidth: 0, opacity: 1 } as const;
const FINISH = { roughness: 0.42, metalness: 0.35 } as const;
const PATH = [
  [-40, 0, 0],
  [0, -4, 2],
  [40, 0, 0],
] as const;

const volume = (
  id: string,
  more: Partial<Extract<OrnamentNode, { kind: 'volume' }>> = {},
): Extract<OrnamentNode, { kind: 'volume' }> => ({
  id,
  fill: '#c8a24a',
  ...PAINT,
  ...FINISH,
  kind: 'volume',
  geometry: 'swept-profile',
  profile: 'flat-ribbon',
  anchor: [50, 20],
  path: PATH,
  section: 4,
  segments: 8,
  ...more,
});

const VIEW = { kind: 'perspective', focal: 400, vanish: [50, 20] } as const;

/**
 * One node of every kind and part the kernel draws with a material or object of its own: shapes (filled, stroked),
 * both volume geometries and all three profiles, a live sweep with and without its light (hard and soft), a contour,
 * a fold and a view, a live solid, and both bead fields. A new kind or live part must be added here (the test says so).
 */
export const MAX_ORNAMENT_PROGRAM_FAMILY: MaxOrnamentSpec = {
  id: 'max-ornament-program-family',
  seed: 1,
  bounds: { x: 0, y: 0, width: 100, height: 40 },
  motion: 'beam-gl',
  material: 'metal',
  camera: 'fixed-orthographic',
  zReach: 40,
  nodes: [
    {
      id: 'polygon',
      kind: 'polygon',
      points: [
        [10, 10],
        [30, 10],
        [20, 30],
      ],
      fill: '#c8a24a',
      stroke: '#ffffff',
      strokeWidth: 1,
      opacity: 1,
    },
    {
      id: 'polyline',
      kind: 'polyline',
      points: [
        [40, 10],
        [60, 30],
      ],
      fill: 'none',
      stroke: '#ffffff',
      strokeWidth: 1,
      opacity: 1,
    },
    { id: 'rect', kind: 'rect', x: 60, y: 5, width: 20, height: 10, radius: 2, fill: '#101828', ...PAINT },
    { id: 'ellipse', kind: 'ellipse', cx: 90, cy: 30, rx: 6, ry: 4, fill: '#c8a24a', ...PAINT },
    volume('static-ribbon'),
    volume('static-channel', { profile: 'open-rectangular-channel' }),
    volume('static-rail', { profile: 'rounded-rail' }),
    volume('static-solid', { geometry: 'chamfered-solid' }),
    volume('live-sweep', { live: true, thickness: 2 }),
    volume('live-light-hard', { live: true, light: { colour: '#ffffff', edge: 'hard' }, view: VIEW }),
    volume('live-light-soft', {
      live: true,
      light: { colour: '#ffffff', edge: 'soft', facing: 0.4 },
      contour: { span: [0, 0.5], closed: true },
    }),
    volume('live-fold', {
      live: true,
      path: [
        [-40, 0, 0],
        [-20, 0, 0],
        [0, 0, 0],
        [20, 0, 0],
        [40, 0, 0],
      ],
      fold: { panels: 4, panelsPerFold: 2, sections: 2 },
    }),
    volume('live-solid', { geometry: 'chamfered-solid', view: VIEW }),
    {
      id: 'beads-round',
      kind: 'points',
      bead: 'rounded-rail',
      anchor: [50, 20],
      box: [
        [-40, -10, -5],
        [40, 10, 5],
      ],
      section: 3,
      count: 4,
      fill: '#c8a24a',
      ...PAINT,
      ...FINISH,
    },
    {
      id: 'beads-flat',
      kind: 'points',
      bead: 'flat-ribbon',
      anchor: [50, 20],
      box: [
        [-40, -10, -5],
        [40, 10, 5],
      ],
      section: 3,
      count: 4,
      fill: '#c8a24a',
      ...PAINT,
      ...FINISH,
      view: VIEW,
    },
  ],
};

/** The parts of an object and its material that choose its program (three's program parameters), read loosely. */
interface ProgramObject {
  readonly isMesh?: boolean;
  readonly isPoints?: boolean;
  readonly isLine?: boolean;
  readonly isSprite?: boolean;
  readonly isInstancedMesh?: boolean;
  readonly isBatchedMesh?: boolean;
  readonly isSkinnedMesh?: boolean;
  readonly instanceColor?: unknown;
  readonly material?: Material | readonly Material[];
  readonly geometry?: {
    readonly attributes: Readonly<Record<string, { readonly itemSize: number } | undefined>>;
    readonly morphAttributes: Readonly<Record<string, unknown>>;
  };
}
interface ProgramMaterial {
  readonly type: string;
  readonly side: number;
  /** A transparent double-sided material is drawn (and compiled) in two passes, back then front, unless forced. */
  readonly forceSinglePass: boolean;
  readonly vertexColors: boolean;
  readonly transparent: boolean;
  readonly blending: number;
  readonly alphaToCoverage: boolean;
  readonly premultipliedAlpha: boolean;
  readonly flatShading?: boolean;
  readonly fog?: boolean;
  readonly toneMapped: boolean;
  readonly dithering: boolean;
  readonly alphaTest: number;
  readonly alphaHash: boolean;
  readonly wireframe?: boolean;
  customProgramCacheKey(): string;
}

/** three's own key for a material that adds none (its onBeforeCompile's source). */
const DEFAULT_PROGRAM_KEY = new Material().customProgramCacheKey();

/** One object's program, by everything of the object, its geometry and material three chooses a program by. */
function programKey(object: ProgramObject, raw: Material): string {
  const material = raw as unknown as ProgramMaterial;
  const colour = object.geometry?.attributes['color'];
  return [
    material.type,
    object.isInstancedMesh === true ? 'instanced' : '',
    object.isInstancedMesh === true && object.instanceColor ? 'instance-colour' : '',
    object.isBatchedMesh === true ? 'batched' : '',
    object.isSkinnedMesh === true ? 'skinned' : '',
    object.isPoints === true ? 'points' : '',
    object.isLine === true ? 'line' : '',
    Object.keys(object.geometry?.morphAttributes ?? {}).join('+'),
    `side ${String(material.side)}${material.forceSinglePass ? ' single-pass' : ''}`,
    material.vertexColors ? `colours ${colour?.itemSize === 4 ? 'alpha' : 'rgb'}` : '',
    material.transparent ? 'transparent' : 'opaque',
    `blending ${String(material.blending)}`,
    material.alphaToCoverage ? 'coverage' : '',
    material.premultipliedAlpha ? 'premultiplied' : '',
    material.flatShading === true ? 'flat' : '',
    material.fog === true ? 'fog' : '',
    material.toneMapped ? 'tone-mapped' : '',
    material.dithering ? 'dithering' : '',
    material.alphaTest > 0 ? 'alpha-test' : '',
    material.alphaHash ? 'alpha-hash' : '',
    material.wireframe === true ? 'wireframe' : '',
    material.customProgramCacheKey() === DEFAULT_PROGRAM_KEY ? '' : `key ${material.customProgramCacheKey()}`,
  ]
    .filter((part) => part !== '')
    .join(' | ');
}

/** The programs a built ornament draws with: one key per drawn object's material. */
export function ornamentProgramKeys(root: Object3D): Set<string> {
  const keys = new Set<string>();
  root.traverse((each) => {
    const object = each as unknown as ProgramObject;
    if (!(
      object.isMesh === true ||
      object.isPoints === true ||
      object.isLine === true ||
      object.isSprite === true
    ))
      return;
    const { material } = object;
    if (!material) return;
    for (const one of Array.isArray(material) ? (material as readonly Material[]) : [material as Material])
      keys.add(programKey(object, one));
  });
  return keys;
}

/** The part of a renderer this asks for: three's compile, and its compileAsync where it has it (r158 on). */
type Compiling = Pick<WebGLRenderer, 'compile' | 'compileAsync'>;

/** Asked once a page; a backend released before its family was ready asks again on the next. */
let asked = false;

/**
 * Compiles the kernel's whole program family against this backend's scene and camera, once a page (see above). Its
 * release (call it when the backend is disposed) frees the family's geometries and materials; a no-op when this page
 * asked before, or when the renderer compiles nothing (a test's double).
 */
export function compileOrnamentPrograms(
  renderer: Compiling,
  target: { scene: Scene; camera: Camera },
): () => void {
  const { compile, compileAsync } = renderer;
  if (asked || (compileAsync === undefined && compile === undefined)) return () => undefined;
  // A family that cannot be built warms nothing, and never costs the backend its own scene.
  const built = ((): MaxOrnamentGraph | null => {
    try {
      return buildMaxOrnamentGraph(MAX_ORNAMENT_PROGRAM_FAMILY);
    } catch {
      return null;
    }
  })();
  if (!built) return () => undefined;
  asked = true;
  let ready = false;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (!ready) asked = false;
    built.dispose();
  };
  try {
    if (compileAsync) {
      void compileAsync.call(renderer, built.root, target.camera, target.scene).then(
        () => {
          ready = !released;
        },
        () => {
          release();
        },
      );
    } else if (compile) {
      compile.call(renderer, built.root, target.camera, target.scene);
      ready = true;
    }
  } catch {
    release();
  }
  return release;
}
