import { MeshBasicMaterial, MeshStandardMaterial, type Mesh, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  ltBandVolumes29,
  ltMixColour29,
  ltPreviousVolumes29,
  ltVolumeInkSources29,
  ltVolumeReplacedNodes29,
  type LtVolumeColours29,
} from '../../../../../shared/lower-thirds/volumes/lt-max-volumes';
import { ltMotion29 } from '../../../../../shared/lower-thirds/motion/kit';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import type { LtMotion29, LtNodeFrame29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import {
  isOrnamentFrame,
  type MaxOrnamentSpec,
  type OrnamentFrame,
} from '../../../../../shared/lower-thirds/volumes/max-ornament';
import {
  maxVolumeFrame29,
  maxVolumeSpec29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import {
  createLtTakeoverShare29,
  ltLookInks29,
  ltTakeoverContext29,
  type LtMotionTargets29,
} from './lt-motion-overlay-29';
import {
  createLtVolumeLayer29,
  ltSayTakeoverOutgoing29,
  ltTakeoverColours29,
  ltTakeoverPrevious29,
} from './lt-motion-volume';
import { buildMaxOrnamentGraph } from '../max/max-ornament-three';
import type { MaxOrnamentGPUFrame } from '../max/max-ornament-surface';
import type { OutputEffectBackend } from '../../transition/big-moments/output-effect-session';

/*
 * The reviewed Max items' mount on the per-band GPU contract (sc-maxint): the layer hands the host the look's text and
 * ground colours (2), a takeover's previous volumes (3), hides the flat lights a light block draws (4), and gives each
 * takeover frame its volumes' colours, which the kernel sets (5). Point 1 (gpuFor first) is
 * shared/lower-thirds/volumes/lt-max-volumes-gpufor.test.ts.
 */

const MAX_IDS = [
  'beam-gl',
  'gold-sparks',
  'gold-thread',
  'particles-gl',
  'ribbon-gl',
  'ribbon-wave',
] as const;
const OWN = { accent: '#c8a24a', text: '#ffffff', ground: '#101828' } as const;
const FROM = { accent: '#2050e0', text: '#000000', ground: '#f0f0f0' } as const;
const ctx = sampleLtContext29();

const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: not registered`);
  return motion;
};
const bandOf = (id: string) => {
  const band = ltBandVolumes29(motionOf(id), ctx.box);
  if (!band) throw new Error(`${id}: no volumes`);
  return band;
};
const specOf = (id: string, colours: LtVolumeColours29 = OWN) => {
  const band = bandOf(id);
  return maxVolumeSpec29(id, band.volumes, {
    reference: band.reference,
    accent: colours.accent ?? OWN.accent,
    colours: {
      ...(colours.text === undefined ? {} : { text: colours.text }),
      ...(colours.ground === undefined ? {} : { ground: colours.ground }),
    },
    anchorDepth: true,
    seed: 29,
    triangleBudget: 18000,
  });
};

class Part {
  readonly attributes = new Map<string, string>();
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
}
const canvas = () =>
  ({
    ownerDocument: {},
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    style: { opacity: '0', transform: '' },
  }) as unknown as HTMLCanvasElement;
/** A backend that keeps every frame it is asked to draw, and the spec it was made with. */
const recorder = () => {
  const frames: OrnamentFrame[] = [];
  const specs: MaxOrnamentSpec[] = [];
  const factory = vi.fn((_canvas: HTMLCanvasElement, spec: MaxOrnamentSpec) => {
    specs.push(spec);
    const backend: OutputEffectBackend<MaxOrnamentGPUFrame> = {
      draw: (_shader, frame) => {
        frames.push(frame.current);
        return true;
      },
      dispose: vi.fn(),
    };
    return backend;
  });
  return { frames, specs, factory };
};
const layerOf = (id: string, more: Partial<Parameters<typeof createLtVolumeLayer29>[0]> = {}) => {
  const motion = motionOf(id);
  const band = bandOf(id);
  const scene = motion.scene(ctx);
  const rec = recorder();
  const layer = createLtVolumeLayer29(
    {
      canvas: canvas(),
      scope: 'output',
      visible: true,
      gpu: true,
      motion,
      band,
      size: { width: ctx.box.width, height: ctx.box.height },
      replaced: ltVolumeReplacedNodes29(scene, band.volumes),
      accent: OWN.accent,
      colours: { text: OWN.text, ground: OWN.ground },
      movement: 'bold',
      reduced: false,
      ...more,
    },
    rec.factory,
  );
  const parts = new Map(scene.map((node) => [node.id, new Part()]));
  const overlay = {
    svg: { style: { opacity: '', transform: '' } },
    nodes: parts,
  } as unknown as LtMotionTargets29;
  return { layer, rec, parts, overlay, band, scene, motion };
};
const poseOf = (frame: OrnamentFrame | undefined, id: string) => frame?.nodes.find((pose) => pose.id === id);

describe('2. the look’s text and ground colours, and anchors at their own depth', () => {
  it.each(['beam-gl', 'gold-thread'])(
    '%s: drawn with them (text-ink parts); without its text colour, Pro',
    (id) => {
      const { layer, rec } = layerOf(id);
      expect(layer).not.toBeNull();
      // The spec the backend is made with: this look's colours, anchorDepth on.
      expect(rec.specs).toEqual([specOf(id)]);
      expect(specOf(id)).not.toBeNull();
      const without = layerOf(id, { colours: { ground: OWN.ground } });
      expect(without.layer).toBeNull();
      expect(without.rec.factory).not.toHaveBeenCalled();
    },
  );

  it.each(MAX_IDS)('%s: builds in the kernel with the look’s colours, within the triangle budget', (id) => {
    const spec = specOf(id);
    const graph = spec ? buildMaxOrnamentGraph(spec) : null;
    expect(graph, id).not.toBeNull();
    if (!graph) return;
    expect(graph.triangles).toBeGreaterThan(0);
    expect(graph.triangles).toBeLessThanOrEqual(18000);
    graph.dispose();
  });
});

describe('3. a takeover remaps from the outgoing item’s volumes, moved into this band', () => {
  it('asks for them at the takeover’s first frame (not before), keeps them, and draws from them', () => {
    const moved = ltPreviousVolumes29(motionOf('beam-gl'), { ...ctx.box, x: 60, y: -30 }, ctx.box);
    const previous = vi.fn(() => moved);
    const taking = layerOf('beam-gl', { previous });
    const plain = layerOf('beam-gl');
    const paint = (one: typeof taking, phase: 'in' | 'still' | 'takeover', ms: number) =>
      one.layer?.paint({ owned: { phase, ms }, overlay: one.overlay, alpha: 1, transform: '' });
    paint(taking, 'in', 120);
    paint(taking, 'still', 400);
    expect(previous).not.toHaveBeenCalled();
    paint(taking, 'takeover', 0);
    paint(plain, 'takeover', 0);
    expect(previous).toHaveBeenCalledTimes(1);
    paint(taking, 'takeover', 90);
    expect(previous).toHaveBeenCalledTimes(1);
    // From the outgoing volumes, 60 px right and 30 px up: the first takeover frame is not this item's own.
    expect(taking.rec.frames[2]).not.toEqual(plain.rec.frames[0]);
  });

  it('a host kept across its picture’s roles asks afresh at a later takeover, never from the one before', () => {
    const near = ltPreviousVolumes29(motionOf('beam-gl'), { ...ctx.box, x: 60, y: -30 }, ctx.box);
    const far = ltPreviousVolumes29(motionOf('beam-gl'), { ...ctx.box, x: -90, y: 40 }, ctx.box);
    const said = [near, far];
    const previous = vi.fn(() => said.shift() ?? null);
    const kept = layerOf('beam-gl', { previous });
    const once = layerOf('beam-gl', { previous: () => far });
    const paint = (one: typeof kept, phase: 'still' | 'takeover', ms: number) =>
      one.layer?.paint({ owned: { phase, ms }, overlay: one.overlay, alpha: 1, transform: '' });
    paint(kept, 'takeover', 0);
    paint(kept, 'still', 400);
    paint(kept, 'takeover', 0);
    paint(once, 'takeover', 0);
    expect(previous).toHaveBeenCalledTimes(2);
    // The second takeover draws from what it was told then, as a host made for it alone does.
    expect(kept.rec.frames.at(-1)).toEqual(once.rec.frames[0]);
    expect(kept.rec.frames.at(-1)).not.toEqual(kept.rec.frames[0]);
  });

  it('the share: the outgoing picture says its item and look; the incoming one reads them with the measured band', () => {
    const share = createLtTakeoverShare29(motionOf('beam-gl'));
    share.setCtx(ctx);
    share.setTo({ x: 0, y: 0 });
    share.setFrom({ ...ctx.box, width: ctx.box.width - 40 }, { x: 30, y: 12 });
    expect(ltTakeoverPrevious29(share)).toBeNull();
    expect(ltTakeoverColours29(share)).toBeNull();
    ltSayTakeoverOutgoing29(share, motionOf('gold-thread'), FROM);
    const taken = ltTakeoverContext29(share);
    if (!taken?.from) throw new Error('the measured outgoing band');
    expect(ltTakeoverPrevious29(share)).toEqual(
      ltPreviousVolumes29(motionOf('gold-thread'), taken.from, taken.box),
    );
    expect(ltTakeoverColours29(share)).toEqual(FROM);
    // An outgoing item without volumes: none to remap from, its look still fades.
    ltSayTakeoverOutgoing29(share, motionOf('plate-shutter'), FROM);
    expect(ltTakeoverPrevious29(share)).toBeNull();
    expect(ltTakeoverColours29(share)).toEqual(FROM);
  });
});

describe('4. the flat light a light block draws is hidden while the volumes draw', () => {
  it.each(['beam-gl', 'gold-thread'])('%s: p0-light hidden with its volume, shown again after', (id) => {
    const { layer, parts, overlay } = layerOf(id);
    layer?.paint({ owned: { phase: 'still', ms: 0 }, overlay, alpha: 1, transform: '' });
    expect(parts.get('p0-light')?.getAttribute('visibility')).toBe('hidden');
    layer?.dispose();
    expect(parts.get('p0-light')?.getAttribute('visibility')).toBeNull();
  });
});

describe('5. a takeover’s volumes fade from the outgoing look, as the flat twin’s nodes do', () => {
  const beam = () => {
    const motion = motionOf('beam-gl');
    const band = bandOf('beam-gl');
    const inks = ltVolumeInkSources29(motion.scene(ctx), band.volumes);
    return layerOf('beam-gl', { outgoing: () => FROM, inks });
  };
  const said = (nodes: readonly { id: string; fromInk: number }[]) => nodes as unknown as LtNodeFrame29[];

  it('the kernel sets a pose’s surface and light colours for the frame, and its own again without them', () => {
    const spec = specOf('beam-gl');
    if (!spec) throw new Error('spec');
    const graph = buildMaxOrnamentGraph(spec);
    if (!graph) throw new Error('graph');
    const frame = maxVolumeFrame29(spec, bandOf('beam-gl').volumes, { phase: 'hold', p: 1, loopMs: 0 });
    const colours = (id: string) => {
      const surface = new Set<string>();
      const light = new Set<string>();
      let group: Object3D | undefined;
      graph.root.traverse((object: Object3D) => {
        if (object.name === id) group = object;
      });
      group?.traverse((object: Object3D) => {
        const material = (object as Partial<Mesh>).material;
        for (const each of Array.isArray(material) ? material : material ? [material] : []) {
          if (each instanceof MeshStandardMaterial) surface.add(each.color.getHexString());
          if (each instanceof MeshBasicMaterial) light.add(each.color.getHexString());
        }
      });
      return { surface: [...surface], light: [...light] };
    };
    const own = colours('beam-gl-p0');
    expect(own.light).toHaveLength(1);
    const inked = {
      ...frame,
      nodes: frame.nodes.map((pose) =>
        pose.id === 'beam-gl-p0' ? { ...pose, fill: '#2050e0', glow: '#123456' } : pose,
      ),
    };
    expect(isOrnamentFrame(spec, inked)).toBe(true);
    graph.apply(inked);
    expect(colours('beam-gl-p0')).toEqual({ surface: ['2050e0'], light: ['123456'] });
    graph.apply(frame);
    expect(colours('beam-gl-p0')).toEqual(own);
    for (const bad of ['none', 'red', '#12345'])
      expect(
        isOrnamentFrame(spec, {
          ...frame,
          nodes: frame.nodes.map((pose) => (pose.id === 'beam-gl-p0' ? { ...pose, fill: bad } : pose)),
        }),
      ).toBe(false);
    graph.dispose();
  });

  it('each takeover frame mixes a volume’s role colour by its part’s share; outside a takeover, its own', () => {
    const { layer, rec, overlay, band } = beam();
    const p0 = band.volumes.find((volume) => volume.id === 'beam-gl-p0');
    if (!p0) throw new Error('p0');
    const role = p0.material.colourRole;
    const paint = (phase: 'still' | 'takeover', ms: number, nodes?: LtNodeFrame29[]) =>
      layer?.paint({ owned: { phase, ms }, overlay, alpha: 1, transform: '', nodes });
    paint('takeover', 0, said([{ id: 'p0-top', fromInk: 1 }]));
    expect(poseOf(rec.frames.at(-1), 'beam-gl-p0')?.fill).toBe(FROM[role]);
    paint('takeover', 120, said([{ id: 'p0-top', fromInk: 0.4 }]));
    expect(poseOf(rec.frames.at(-1), 'beam-gl-p0')?.fill).toBe(ltMixColour29(FROM[role], OWN[role], 0.4));
    // A frame that says nothing for a node keeps its last share (the twin keeps its last paint).
    paint('takeover', 200);
    expect(poseOf(rec.frames.at(-1), 'beam-gl-p0')?.fill).toBe(ltMixColour29(FROM[role], OWN[role], 0.4));
    paint('takeover', 300, said([{ id: 'p0-top', fromInk: 0 }]));
    expect(poseOf(rec.frames.at(-1), 'beam-gl-p0')?.fill).toBeUndefined();
    // The light front is the incoming item's own (its light node says nothing): no glow.
    expect(rec.frames.every((frame) => poseOf(frame, 'beam-gl-p0')?.glow === undefined)).toBe(true);
    // Landed: its own colours, whatever a stale share said.
    paint('takeover', 340, said([{ id: 'p0-top', fromInk: 1 }]));
    paint('still', 0);
    expect(rec.frames.at(-1)?.nodes.every((pose) => pose.fill === undefined && pose.glow === undefined)).toBe(
      true,
    );
  });

  it('draws its own colours where no outgoing look is known, or none is given', () => {
    const unknown = layerOf('beam-gl', {
      outgoing: () => null,
      inks: ltVolumeInkSources29(motionOf('beam-gl').scene(ctx), bandOf('beam-gl').volumes),
    });
    unknown.layer?.paint({
      owned: { phase: 'takeover', ms: 0 },
      overlay: unknown.overlay,
      alpha: 1,
      transform: '',
      nodes: said([{ id: 'p0-top', fromInk: 1 }]),
    });
    expect(unknown.rec.frames.at(-1)?.nodes.every((pose) => pose.fill === undefined)).toBe(true);
  });

  it('fades from the share’s own outgoing look (sc-ltv2’s fromInks), the colours the flat twin fades from', () => {
    const look = {
      ...DEFAULT_LOWER_THIRD_LOOK,
      accent: '#2050e0',
      text: '#000000',
      band: '#f0f0f0',
      bandOpacity: 0.8,
    };
    const share = createLtTakeoverShare29(motionOf('beam-gl'), look);
    expect(share.fromInks).toEqual(ltLookInks29(look));
    // What the outgoing picture says is only for a share made without a look: the share's own wins.
    ltSayTakeoverOutgoing29(share, motionOf('gold-thread'), OWN);
    const from = { accent: '#2050e0', text: '#000000', ground: '#f0f0f0' } as const;
    expect(ltTakeoverColours29(share)).toEqual(from);
    const { layer, rec, overlay, band } = layerOf('beam-gl', {
      outgoing: () => ltTakeoverColours29(share),
      inks: ltVolumeInkSources29(motionOf('beam-gl').scene(ctx), bandOf('beam-gl').volumes),
    });
    const p0 = band.volumes.find((volume) => volume.id === 'beam-gl-p0');
    if (!p0) throw new Error('p0');
    const role = p0.material.colourRole;
    layer?.paint({
      owned: { phase: 'takeover', ms: 40 },
      overlay,
      alpha: 1,
      transform: '',
      nodes: said([{ id: 'p0-top', fromInk: 0.25 }]),
    });
    expect(poseOf(rec.frames.at(-1), 'beam-gl-p0')?.fill).toBe(ltMixColour29(from[role], OWN[role], 0.25));
  });
});
