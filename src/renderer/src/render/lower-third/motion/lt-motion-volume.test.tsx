import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import {
  ltBandVolumes29,
  ltVolumeReplacedNodes29,
} from '../../../../../shared/lower-thirds/volumes/lt-max-volumes';
import { ltMotion29 } from '../../../../../shared/lower-thirds/motion/kit';
import type { LtMotion29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import {
  maxVolumeFrame29,
  maxVolumeSpec29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import { LowerThirdView } from '../LowerThirdView';
import type { LtMotionTargets29 } from './lt-motion-overlay-29';
import { GPU_RELEASE_AFTER_MS, leaveThenRelease } from '../max/gpu-release';
import { createLtVolumeLayer29, LT_VOLUME_SOURCE_29 } from './lt-motion-volume';
import { buildMaxOrnamentGraph } from '../max/max-ornament-three';
import type { MaxOrnamentGPUFrame } from '../max/max-ornament-surface';
import type { OutputEffectBackend } from '../../transition/big-moments/output-effect-session';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

const MAX_IDS = [
  'beam-gl',
  'gold-sparks',
  'gold-thread',
  'particles-gl',
  'ribbon-gl',
  'ribbon-wave',
] as const;
const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: not registered`);
  return motion;
};
const ctx = sampleLtContext29();
const bandOf = (id: string) => {
  const band = ltBandVolumes29(motionOf(id), ctx.box);
  if (!band) throw new Error(`${id}: no volumes`);
  return band;
};

describe('the six Max items’ volumes in trans-b’s kernel (CPU only)', () => {
  // D5-A→B update: given the look's text and ground colours and anchors at their own depth, as the mount gives them
  // (beam-gl's and gold-thread's own volumes have text-ink lights and parts).
  it.each(MAX_IDS)('%s: builds within the triangle budget and the two lights', (id) => {
    const band = bandOf(id);
    const spec = maxVolumeSpec29(id, band.volumes, {
      reference: band.reference,
      accent: '#c8a24a',
      colours: { text: '#ffffff', ground: '#101828' },
      anchorDepth: true,
      seed: 29,
    });
    const graph = spec ? buildMaxOrnamentGraph({ ...spec, triangleBudget: 18000 }) : null;
    expect(graph, id).not.toBeNull();
    if (!graph) return;
    expect(graph.triangles).toBeGreaterThan(0);
    expect(graph.triangles).toBeLessThanOrEqual(18000);
    expect(graph.scene.children.filter((object) => 'isLight' in object)).toHaveLength(2);
    graph.dispose();
  });
});

class Part {
  readonly attributes = new Map<string, string>();
  readonly style = {
    opacity: '',
    transform: '',
    transformOrigin: '',
    strokeDasharray: '',
    strokeDashoffset: '',
    clipPath: '',
  };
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

describe('the volume layer: the shared session, the frame loop’s paint, the flat twin it stands in for', () => {
  const motion = motionOf('gold-sparks');
  const band = bandOf('gold-sparks');
  const scene = motion.scene(ctx);
  const replaced = ltVolumeReplacedNodes29(scene, band.volumes);
  const canvas = () =>
    ({
      ownerDocument: {},
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      style: { opacity: '0', transform: '' },
    }) as unknown as HTMLCanvasElement;
  const backend = (draw: () => boolean = () => true) => {
    const made: OutputEffectBackend<MaxOrnamentGPUFrame> = { draw: vi.fn(draw), dispose: vi.fn() };
    return made;
  };
  const overlay = (): LtMotionTargets29 & { parts: Map<string, Part> } => {
    const parts = new Map(scene.map((node) => [node.id, new Part()]));
    return { svg: { style: { opacity: '', transform: '' } } as never, nodes: parts, parts };
  };
  const base = {
    scope: 'output' as const,
    visible: true,
    gpu: true,
    motion,
    band,
    size: { width: ctx.box.width, height: ctx.box.height },
    replaced,
    accent: '#c8a24a',
    movement: 'bold' as const,
    reduced: false,
  };
  const hidden = (o: ReturnType<typeof overlay>) =>
    [...o.parts].filter(([, part]) => part.getAttribute('visibility') === 'hidden').map(([id]) => id);
  /** D5-A→B update: gold-sparks' flat nodes its D5-B volumes stand in for (the rail, the trail, the emitter). */
  const GOLD_SPARKS_D5B = ['p2', 'p1-0', 'p1-1', 'p1-2', 'p1-3', 'p1-4', 'p1-5', 'p0'];

  it('draws each owned moment on the GPU, hides only the nodes it stands in for, and goes with the overlay', () => {
    const made = backend();
    const surface = canvas();
    const layer = createLtVolumeLayer29({ ...base, canvas: surface }, () => made);
    if (!layer) throw new Error('Expected a layer');
    const o = overlay();
    expect(layer.paint({ owned: { phase: 'in', ms: 350 }, overlay: o, alpha: 1, transform: '' })).toBe('max');
    expect(made.draw).toHaveBeenCalledTimes(1);
    // D5-A→B update: the GPU draws the rail, the emitter and its trail (point fields, sc-maxg3): all their flat nodes
    // are hidden while it does.
    expect(hidden(o)).toEqual(GOLD_SPARKS_D5B);
    expect(o.parts.get('p2')?.getAttribute(LT_VOLUME_SOURCE_29)).toBe('');
    expect(surface.style.opacity).toBe('');
    expect(o.parts.get('p0')?.getAttribute('visibility')).toBe('hidden');
    expect(o.parts.get('p0')?.getAttribute(LT_VOLUME_SOURCE_29)).toBe('');
    // The same frame again is not drawn again.
    layer.paint({ owned: { phase: 'in', ms: 350 }, overlay: o, alpha: 1, transform: '' });
    expect(made.draw).toHaveBeenCalledTimes(1);
    expect(layer.drawn).toBe(1);
    // The pose is maxk's own seek of these volumes on this band.
    const spec = maxVolumeSpec29(motion.id, band.volumes, {
      reference: band.reference,
      accent: base.accent,
      seed: 29,
      triangleBudget: 18000,
    });
    if (!spec) throw new Error('spec');
    // D5-A→B update: at the moment the host seeks (its ms too: D5-B's trail is timed in ms, its lag).
    expect(vi.mocked(made.draw).mock.calls[0]?.[1].current).toEqual(
      maxVolumeFrame29(spec, band.volumes, {
        phase: 'in',
        p: 350 / motion.inMs,
        ms: 350,
        lengthMs: motion.inMs,
      }),
    );
    // A takeover's outgoing plate: the canvas fades and moves with the overlay.
    layer.paint({
      owned: { phase: 'still', ms: 2000 },
      overlay: o,
      alpha: 0.4,
      transform: 'translateY(3px)',
    });
    expect(surface.style.opacity).toBe('0.4');
    expect(surface.style.transform).toBe('translateY(3px)');
    // A phase it does not own: nothing of it shows, its flat twin stands (under a hidden overlay).
    layer.paint({ owned: null, overlay: o, alpha: 0, transform: '' });
    expect(surface.style.opacity).toBe('0');
    expect(hidden(o)).toEqual([]);
    layer.paint({ owned: { phase: 'out', ms: 200 }, overlay: o, alpha: 1, transform: '' });
    expect(hidden(o)).toEqual(GOLD_SPARKS_D5B);
    layer.dispose();
    expect(made.dispose).toHaveBeenCalledTimes(1);
    expect(hidden(o)).toEqual([]);
  });

  it('leaving the page: its flat twin back and its canvas gone at once, its GPU context only 250 ms later (sc-orn12)', () => {
    vi.useFakeTimers();
    try {
      const made = backend();
      const layer = createLtVolumeLayer29({ ...base, canvas: canvas() }, () => made);
      if (!layer) throw new Error('Expected a layer');
      const o = overlay();
      expect(layer.paint({ owned: { phase: 'in', ms: 350 }, overlay: o, alpha: 1, transform: '' })).toBe(
        'max',
      );
      expect(hidden(o)).toEqual(GOLD_SPARKS_D5B);
      // As useLtMotionVolume29's cleanup ends it.
      const element = { remove: vi.fn() };
      layer.leave();
      leaveThenRelease(element, () => layer.dispose());
      expect(hidden(o)).toEqual([]);
      expect(element.remove).toHaveBeenCalledTimes(1);
      expect(made.dispose).not.toHaveBeenCalled();
      vi.advanceTimersByTime(GPU_RELEASE_AFTER_MS - 1);
      expect(made.dispose).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(made.dispose).toHaveBeenCalledTimes(1);
      expect(vi.mocked(element.remove).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(made.dispose).mock.invocationCallOrder[0] ?? 0,
      );
      expect(hidden(o)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('on a failure, reports Pro, frees the GPU and shows the flat twin again', () => {
    const made = backend(() => false);
    const onPro = vi.fn();
    const surface = canvas();
    const layer = createLtVolumeLayer29({ ...base, canvas: surface, onPro }, () => made);
    if (!layer) throw new Error('Expected a layer');
    const o = overlay();
    expect(layer.paint({ owned: { phase: 'in', ms: 100 }, overlay: o, alpha: 1, transform: '' })).toBe('pro');
    expect(onPro).toHaveBeenCalledTimes(1);
    expect(hidden(o)).toEqual([]);
    expect(surface.style.opacity).toBe('0');
    expect(layer.paint({ owned: { phase: 'in', ms: 200 }, overlay: o, alpha: 1, transform: '' })).toBe('pro');
    expect(made.draw).toHaveBeenCalledTimes(1);
    layer.dispose();
  });

  it('is never made without a chip, in Calm, reduced, on the operator or hidden (its flat twin, the same words)', () => {
    const factory = vi.fn(() => backend());
    for (const change of [
      { gpu: false },
      { movement: 'calm' as const },
      { reduced: true },
      { scope: 'operator' as const },
      { visible: false },
    ])
      expect(createLtVolumeLayer29({ ...base, ...change, canvas: canvas() }, factory)).toBeNull();
    expect(factory).not.toHaveBeenCalled();
  });
});

describe('the reviewed path in the output renderer', () => {
  const layer = (animation: string): LowerThirdLayer => ({
    id: 'reviewed-max',
    lines: ['શ્રી સ્વામિનારાયણ', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'both',
    animation,
    shownAt: 0,
  });
  const draw = (animation: string) =>
    renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: layer(animation),
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
        frozenAt: 400,
      }),
    );

  it.each(MAX_IDS)(
    '%s: its volume layer sits behind every reading ground, its overlay and its words',
    (id) => {
      const html = draw(id);
      expect(html.match(/data-lt29-max-volume=/gu)).toHaveLength(1);
      const at = (needle: string) => html.indexOf(needle);
      expect(at('data-lt29-max-volume=')).toBeGreaterThan(at('data-lt-band='));
      expect(at('data-lt29-max-volume=')).toBeLessThan(at('data-lt-design-panel='));
      expect(at('data-lt-design-panel=')).toBeLessThan(at(`data-lt-motion29="${id}"`));
      expect(at(`data-lt-motion29="${id}"`)).toBeLessThan(at('data-lt-line='));
      // A thumbnail (a held frame) is a still: its flat twin, no canvas.
      expect(html).toContain('data-lt29-max-volume="pro"');
      expect(html).not.toContain('data-lt29-max-canvas');
      // The old vector ornament is off (its shader's host is never built; the inert canvas a test pins stays).
      expect(html).not.toContain('data-lt-native-vector');
    },
  );

  it('keeps the old ornaments for an item that has no volumes', () => {
    expect(draw('underline-ink')).toContain('data-lt-native-vector="ink"');
    expect(draw('underline-ink')).not.toContain('data-lt29-max-volume');
    expect(draw('plate-shutter')).not.toContain('data-lt29-max-volume');
  });

  it('draws the same words with and without the volume layer', () => {
    for (const id of MAX_IDS) {
      const html = draw(id);
      const words = (markup: string) => markup.replace(/<[^>]*>/gu, '');
      expect(words(html)).toContain('શ્રી સ્વામિનારાયણ');
      expect(words(html)).toContain('Placeholder role');
      const without = html.replace(/<div aria-hidden="true" data-lt29-max-volume="[^"]*"[^>]*><\/div>/u, '');
      expect(without).not.toContain('data-lt29-max-volume');
      expect(words(without)).toBe(words(html));
    }
  });
});
