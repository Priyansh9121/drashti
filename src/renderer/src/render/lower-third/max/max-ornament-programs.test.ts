import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Material } from 'three';
import type { Camera, Object3D, Scene } from 'three';
import type * as ThreeRuntime from 'three';
import {
  ltBandVolumes29,
  ltPreviousVolumes29,
} from '../../../../../shared/lower-thirds/volumes/lt-max-volumes';
import { ltMotion29, ltMotionIds29 } from '../../../../../shared/lower-thirds/motion/kit';
import type { LtBox29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { sampleLtBox29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import {
  ORNAMENT_BEADS,
  ORNAMENT_VOLUME_PROFILES,
  type MaxOrnamentSpec,
  type OrnamentLiveParts,
  type OrnamentNode,
} from '../../../../../shared/lower-thirds/volumes/max-ornament';
import { isOrnamentFrame, type OrnamentFrame } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import {
  maxVolumeFrame29,
  maxVolumeSpec29,
  type MaxVolumeAt29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { MAX_ORNAMENT_PROGRAM_FAMILY, ornamentProgramKeys } from './max-ornament-programs';
import { buildMaxOrnamentGraph } from './max-ornament-three';
import { loadedTemplateDesign29, loadTemplateDesigns29 } from '../template/template-designs';
import { WARM_MAX_TEMPLATE_29 } from '../../warm-up/WarmUp';

/*
 * The Max kernel's program family (sc-maxint, lead-approved): the warm-up's Max template's backend compiles, besides
 * its own scene, a node of every kind the kernel draws, so every program a reviewed Max item asks for is linked once
 * before any is on air (beam-gl's first entrance held the screen ~530 ms once for its live sweep's back face and its
 * light's glow, on a cold shader cache). Program keys are read from the built objects by three's program parameters.
 */

interface Compiled {
  root: Object3D;
  camera: Camera;
  target: Scene | null | undefined;
}
const seen = vi.hoisted(
  (): { compiled: Compiled[]; async: boolean; sync: boolean; settle: (() => void)[] } => ({
    compiled: [],
    async: true,
    sync: true,
    settle: [],
  }),
);
vi.mock('three', async (original) => {
  const real = await original<typeof ThreeRuntime>();
  class Double {
    debug = { checkShaderErrors: false, onShaderError: null as (() => void) | null };
    constructor() {
      if (seen.async)
        Object.assign(this, {
          compileAsync: (root: Object3D, camera: Camera, target?: Scene | null) => {
            seen.compiled.push({ root, camera, target });
            return new Promise<Object3D>((resolve) => seen.settle.push(() => resolve(root)));
          },
        });
      if (seen.sync)
        Object.assign(this, {
          compile: (root: Object3D, camera: Camera, target?: Scene | null) => {
            seen.compiled.push({ root, camera, target });
            return new Set();
          },
        });
    }
    setPixelRatio() {
      /* one logical output pixel */
    }
    setSize() {
      /* sized per frame */
    }
    setClearColor() {
      /* transparent */
    }
    render() {
      /* nothing drawn here */
    }
    getContext() {
      return { isContextLost: () => false };
    }
    dispose() {
      /* released */
    }
    forceContextLoss() {
      /* released */
    }
  }
  return { ...real, WebGLRenderer: Double };
});

beforeEach(() => {
  seen.compiled = [];
  seen.async = true;
  seen.sync = true;
  seen.settle = [];
  vi.restoreAllMocks();
  // Each test is a page of its own: the family is compiled once a page.
  vi.resetModules();
});

const canvas = { width: 0, height: 0 } as HTMLCanvasElement;
const page = async () => ({
  backend: await import('./max-ornament-backend'),
  programs: await import('./max-ornament-programs'),
});

const BANDS: readonly LtBox29[] = [
  sampleLtBox29(),
  { ...sampleLtBox29(), width: 2200, height: 416, px: 2 },
  { ...sampleLtBox29(), width: 1500, height: 160, px: 1 },
];

/** The reviewed Max items' kernel specs on each band, as the mount builds them (colours, anchored at depth). */
const itemSpecs = (): { at: string; spec: MaxOrnamentSpec }[] =>
  ltMotionIds29().flatMap((id) => {
    const motion = ltMotion29(id);
    if (!motion || (motion.gpuFor === undefined && (motion.gpu?.length ?? 0) === 0)) return [];
    return BANDS.map((box) => {
      const at = `${id} on ${String(box.width)}x${String(box.height)}`;
      const band = ltBandVolumes29(motion, box);
      const spec = band
        ? maxVolumeSpec29(id, band.volumes, {
            reference: band.reference,
            accent: '#c8a24a',
            colours: { text: '#ffffff', ground: '#101828' },
            anchorDepth: true,
            seed: 29,
            triangleBudget: 18000,
          })
        : null;
      if (!spec) throw new Error(`${at}: the kernel refuses its volumes`);
      return { at, spec };
    });
  });

const warmSpec = async (): Promise<MaxOrnamentSpec> => {
  await loadTemplateDesigns29();
  const design = loadedTemplateDesign29(WARM_MAX_TEMPLATE_29);
  if (!design?.gpu) throw new Error('the warm Max template has no GPU volumes');
  const spec = maxVolumeSpec29(design.id, design.gpu.sceneGraph, {
    reference: { width: design.scene.width, height: design.scene.height },
    accent: '#c9a227',
    seed: design.gpu.fixedSeed,
    triangleBudget: design.gpu.triangleBudget,
  });
  if (!spec) throw new Error('the kernel refuses the warm Max template');
  return spec;
};

const keysOf = (spec: MaxOrnamentSpec) => {
  const graph = buildMaxOrnamentGraph(spec);
  if (!graph) throw new Error(`${spec.id}: not built`);
  const keys = ornamentProgramKeys(graph.root);
  graph.dispose();
  return keys;
};

describe('the Max kernel’s program family', () => {
  it('is a node of every kind and live part the kernel draws, and the kernel builds it', () => {
    // Exhaustive by type: a new node kind, live part, bead or light edge fails to compile until it is listed here, and
    // then this test until the family has it.
    const kinds: Record<OrnamentNode['kind'], true> = {
      polygon: true,
      polyline: true,
      rect: true,
      ellipse: true,
      volume: true,
      points: true,
    };
    const parts: Record<keyof OrnamentLiveParts, true> = {
      thickness: true,
      contour: true,
      light: true,
      fold: true,
      view: true,
      live: true,
    };
    const edges: Record<NonNullable<OrnamentLiveParts['light']>['edge'], true> = { hard: true, soft: true };
    const nodes = MAX_ORNAMENT_PROGRAM_FAMILY.nodes;
    expect(new Set(nodes.map((node) => node.kind))).toEqual(new Set(Object.keys(kinds)));
    const volumes = nodes.flatMap((node) => (node.kind === 'volume' ? [node] : []));
    for (const part of Object.keys(parts) as (keyof OrnamentLiveParts)[])
      expect(
        volumes.some((node) => node[part] !== undefined),
        part,
      ).toBe(true);
    expect(new Set(volumes.map((node) => node.geometry))).toEqual(
      new Set(['swept-profile', 'chamfered-solid']),
    );
    expect(new Set(volumes.map((node) => node.profile))).toEqual(new Set(ORNAMENT_VOLUME_PROFILES));
    expect(new Set(volumes.flatMap((node) => (node.light ? [node.light.edge] : [])))).toEqual(
      new Set(Object.keys(edges)),
    );
    // A live solid (a chamfered solid with a view) and a static one.
    expect(volumes.some((node) => node.geometry === 'chamfered-solid' && node.view !== undefined)).toBe(true);
    expect(volumes.some((node) => node.geometry === 'chamfered-solid' && node.view === undefined)).toBe(true);
    const beads = nodes.flatMap((node) => (node.kind === 'points' ? [node.bead] : []));
    expect(new Set(beads)).toEqual(new Set(ORNAMENT_BEADS));
    expect(buildMaxOrnamentGraph(MAX_ORNAMENT_PROGRAM_FAMILY)).not.toBeNull();
  });

  it('pins its programs: a material the kernel grows fails here until it is reviewed', () => {
    const keys = [...keysOf(MAX_ORNAMENT_PROGRAM_FAMILY)].sort();
    expect(keys).toEqual([
      'MeshBasicMaterial | side 2 | colours alpha | transparent | blending 1 | fog | tone-mapped',
      'MeshStandardMaterial | instanced | side 0 | transparent | blending 1 | fog | tone-mapped | key max-ornament-bead',
      'MeshStandardMaterial | side 0 | transparent | blending 1 | fog | tone-mapped',
      'MeshStandardMaterial | side 2 | transparent | blending 1 | fog | tone-mapped',
    ]);
  });

  it('the warm template’s backend compiles every program any reviewed Max item’s spec asks for', async () => {
    const { backend } = await page();
    const warm = await warmSpec();
    const made = backend.createMaxOrnamentBackend(canvas, warm);
    // Compiled once, right after its renderer is made, against its own scene (its lights) and camera.
    expect(seen.compiled).toHaveLength(1);
    const call = seen.compiled[0];
    if (!call) throw new Error('nothing compiled');
    expect(call.target?.children.some((child) => child.name === 'max-current')).toBe(true);
    // The family is never put in the scene: compiled as the scene would draw it, never drawn.
    expect(call.target?.children).not.toContain(call.root);
    const template = keysOf(warm);
    const compiled = new Set([...template, ...ornamentProgramKeys(call.root)]);
    const lacking = itemSpecs().flatMap(({ at, spec }) =>
      [...keysOf(spec)].filter((key) => !compiled.has(key)).map((key) => `${at}: ${key}`),
    );
    expect(lacking).toEqual([]);
    // What the template alone lacks (beam-gl's live sweep's back face and its light's glow) is what the family adds:
    // a transparent double-sided material is compiled for both passes, back then front, by three's compile.
    const beam = itemSpecs().find(({ at }) => at.startsWith('beam-gl'));
    if (!beam) throw new Error('beam-gl');
    const added = [...keysOf(beam.spec)].filter((key) => !template.has(key)).sort();
    expect(added).toEqual([
      'MeshBasicMaterial | side 2 | colours alpha | transparent | blending 1 | fog | tone-mapped',
      'MeshStandardMaterial | side 2 | transparent | blending 1 | fog | tone-mapped',
    ]);
    made.dispose();
  });

  it('is exactly the programs the six reviewed items can link: every band and phase, takeover or not, inked or not', () => {
    // Enumerated from the items' own definitions, as the mount draws them: each item's graph on each band, posed through
    // in, hold, out and its takeover (from no outgoing volumes and from each item's own, remapped), each pose plain and
    // in the outgoing look's inks (sc-ltv2's fromInk: a surface colour and a light colour), the programs read after
    // every pose. A variant a pose can make that the family lacks, or one the family compiles that no item links, fails.
    const ids = ltMotionIds29().filter((id) => {
      const motion = ltMotion29(id);
      return motion !== undefined && (motion.gpuFor !== undefined || (motion.gpu?.length ?? 0) > 0);
    });
    expect(ids.sort()).toEqual([
      'beam-gl',
      'gold-sparks',
      'gold-thread',
      'particles-gl',
      'ribbon-gl',
      'ribbon-wave',
    ]);
    const linked = new Set<string>();
    let inked = 0;
    for (const id of ids) {
      const motion = ltMotion29(id);
      if (!motion) throw new Error(id);
      for (const box of BANDS) {
        const band = ltBandVolumes29(motion, box);
        const spec = band
          ? maxVolumeSpec29(id, band.volumes, {
              reference: band.reference,
              accent: '#c8a24a',
              colours: { text: '#ffffff', ground: '#101828' },
              anchorDepth: true,
              seed: 29,
              triangleBudget: 18000,
            })
          : null;
        if (!band || !spec) throw new Error(`${id}: the kernel refuses its volumes`);
        const graph = buildMaxOrnamentGraph(spec);
        if (!graph) throw new Error(`${id}: not built`);
        const read = () => {
          for (const key of ornamentProgramKeys(graph.root)) linked.add(key);
        };
        read();
        const pose = (at: MaxVolumeAt29) => {
          const frame = maxVolumeFrame29(spec, band.volumes, at);
          const ink: OrnamentFrame = {
            ...frame,
            nodes: frame.nodes.map((node) => ({ ...node, fill: '#2050e0', glow: '#123456' })),
          };
          for (const each of [frame, ink]) {
            expect(isOrnamentFrame(spec, each), `${id} ${at.phase} ${String(at.p)}`).toBe(true);
            graph.apply(each);
            read();
          }
          inked += 1;
        };
        const outgoing = [
          undefined,
          ...ids.map((from) => {
            const other = ltMotion29(from);
            return other ? (ltPreviousVolumes29(other, box, box) ?? undefined) : undefined;
          }),
        ];
        for (const p of [0, 0.5, 1]) {
          pose({ phase: 'in', p, ms: p * motion.inMs });
          pose({ phase: 'hold', p, loopMs: p * motion.loopMs });
          pose({ phase: 'out', p, ms: p * motion.outMs });
          for (const previous of outgoing)
            pose({ phase: 'takeover', p, ms: p * motion.takeoverMs, ...(previous ? { previous } : {}) });
        }
        graph.dispose();
      }
    }
    expect(inked).toBeGreaterThan(0);
    expect([...linked].sort()).toEqual([...keysOf(MAX_ORNAMENT_PROGRAM_FAMILY)].sort());
  });

  it('once a page: compileAsync first, compile where there is none, nothing for a renderer that compiles nothing', async () => {
    const material = vi.spyOn(Material.prototype, 'dispose');
    const { backend } = await page();
    const spec = MAX_ORNAMENT_PROGRAM_FAMILY;
    const first = backend.createMaxOrnamentBackend(canvas, spec);
    const second = backend.createMaxOrnamentBackend(canvas, spec);
    expect(seen.compiled).toHaveLength(1);
    for (const settle of seen.settle) settle();
    await new Promise((go) => setTimeout(go, 0));
    second.dispose();
    const before = material.mock.calls.length;
    first.dispose();
    // The first backend's release frees its family too (its own scene's materials and the family's).
    expect(material.mock.calls.length - before).toBe(2 * keysCount());
    const third = backend.createMaxOrnamentBackend(canvas, spec);
    expect(seen.compiled).toHaveLength(1);
    third.dispose();

    vi.resetModules();
    seen.async = false;
    const sync = await page();
    sync.backend.createMaxOrnamentBackend(canvas, spec).dispose();
    expect(seen.compiled).toHaveLength(2);

    vi.resetModules();
    seen.sync = false;
    const none = await page();
    none.backend.createMaxOrnamentBackend(canvas, spec).dispose();
    expect(seen.compiled).toHaveLength(2);
  });

  it('a backend released before its family is ready leaves the page to ask again', async () => {
    const { backend } = await page();
    const spec = MAX_ORNAMENT_PROGRAM_FAMILY;
    backend.createMaxOrnamentBackend(canvas, spec).dispose();
    for (const settle of seen.settle) settle();
    await new Promise((go) => setTimeout(go, 0));
    backend.createMaxOrnamentBackend(canvas, spec).dispose();
    expect(seen.compiled).toHaveLength(2);
  });
});

/** The family's materials: one per drawn object's material (a volume's surface, a light's glow, a field's beads). */
function keysCount(): number {
  const graph = buildMaxOrnamentGraph(MAX_ORNAMENT_PROGRAM_FAMILY);
  if (!graph) throw new Error('family');
  const materials = new Set<unknown>();
  graph.root.traverse((object) => {
    const material = (object as unknown as { material?: unknown }).material;
    if (material) materials.add(material);
  });
  graph.dispose();
  return materials.size;
}
