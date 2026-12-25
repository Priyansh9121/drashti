import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Mesh, OrthographicCamera } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { templateSceneFrame29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import type { TemplateDesign29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import { lowerThirdInputSchema } from '../../../../../shared/lower-thirds/lower-thirds';
import {
  MAX_VOLUME_KERNEL_LIGHTS_29,
  maxVolumeFrame29,
  maxVolumeSpec29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import type { MaxOrnamentGPUFrame } from './max-ornament-surface';
import { buildMaxOrnamentGraph } from './max-ornament-three';
import { GPU_RELEASE_AFTER_MS, leaveThenRelease } from './gpu-release';
import {
  createLtMotionVolumeHost29,
  createMaxVolumeHost29,
  MaxTemplateVolumeLayer29,
  templateVolumeAt29,
} from './max-template-volume';
import type { OutputEffectBackend } from '../../transition/big-moments/output-effect-session';
import { TemplateLowerThird29 } from '../template/template-lower-third';
import { loadTemplateDesigns29 } from '../template/template-designs';

type MaxDesign = TemplateDesign29 & { gpu: NonNullable<TemplateDesign29['gpu']> };
const MAX = TEMPLATE_DESIGNS_29.filter((design): design is MaxDesign => design.gpu !== null);
const first = MAX[0];
if (!first) throw new Error('Expected a Max template');
const specOf = (design: MaxDesign) => {
  const spec = maxVolumeSpec29(design.id, design.gpu.sceneGraph, {
    reference: { width: design.scene.width, height: design.scene.height },
    accent: design.template.input.look.accent ?? '#ffffff',
    seed: design.gpu.fixedSeed,
    triangleBudget: design.gpu.triangleBudget,
  });
  if (!spec) throw new Error(`Expected a spec: ${design.id}`);
  return spec;
};
const canvas = () =>
  ({
    ownerDocument: {},
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as HTMLCanvasElement;
const backend = (draw: () => boolean = () => true) => {
  const made: OutputEffectBackend<MaxOrnamentGPUFrame> = { draw: vi.fn(draw), dispose: vi.fn() };
  return made;
};

describe('every Max template builds real volumes inside its budget (three, CPU only)', () => {
  it.each(MAX.map((design) => [design.id, design] as const))(
    '%s: within triangleBudget and lightsMax, every vertex finite, real depth',
    (_id, design) => {
      const graph = buildMaxOrnamentGraph(specOf(design));
      expect(graph).not.toBeNull();
      if (!graph) return;
      expect(graph.triangles).toBeGreaterThan(0);
      expect(graph.triangles).toBeLessThanOrEqual(design.gpu.triangleBudget);
      const lights = graph.scene.children.filter((object) => 'isLight' in object);
      expect(lights.length).toBe(MAX_VOLUME_KERNEL_LIGHTS_29);
      expect(lights.length).toBeLessThanOrEqual(design.gpu.lightsMax);
      let counted = 0;
      expect(graph.root.children.map((group) => group.name)).toEqual(
        design.gpu.sceneGraph.map((volume) => volume.id),
      );
      for (const [i, group] of graph.root.children.entries()) {
        const volume = design.gpu.sceneGraph[i];
        for (const object of group.children) {
          if (!(object instanceof Mesh)) continue;
          const geometry = object.geometry;
          const position = geometry.getAttribute('position');
          counted += (geometry.index ? geometry.index.count : position.count) / 3;
          const values = Array.from(position.array);
          expect(values.every(Number.isFinite)).toBe(true);
          const zs = values.filter((_, n) => n % 3 === 2);
          expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(0);
          const material = object.material as unknown as { roughness: number; metalness: number };
          expect(material.roughness).toBe(volume?.material.roughness);
          expect(material.metalness).toBe(volume?.material.metalness);
        }
      }
      expect(counted).toBe(graph.triangles);
      expect(graph.camera).toBeInstanceOf(OrthographicCamera);
      graph.apply(maxVolumeFrame29(specOf(design), design.gpu.sceneGraph, { phase: 'in', p: 0.5 }));
      graph.dispose();
    },
  );

  it('refuses a scene over its triangle budget (the caller keeps the Pro version)', () => {
    expect(buildMaxOrnamentGraph({ ...specOf(first), triangleBudget: 10 })).toBeNull();
  });
});

describe('the Max volume host: the ONE shared output-effect session, with the automatic Pro fallback', () => {
  const frame = maxVolumeFrame29(specOf(first), first.gpu.sceneGraph, { phase: 'hold', p: 1 });
  const size = { width: 1920, height: 1080 };

  it('draws each changed frame once, through the kernel backend', () => {
    const made = backend();
    const factory = vi.fn(() => made);
    const host = createMaxVolumeHost29(
      { canvas: canvas(), spec: specOf(first), scope: 'output', visible: true, gpu: true },
      factory,
    );
    expect(host.paint(frame, size)).toBe('max');
    expect(host.paint(frame, size)).toBe('max');
    expect(made.draw).toHaveBeenCalledTimes(1);
    expect(made.draw).toHaveBeenCalledWith('max-ornament', { progress: 0, size, current: frame });
    expect(host.drawn).toBe(1);
    host.dispose();
    expect(made.dispose).toHaveBeenCalledTimes(1);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('its canvas has its size before the drawing on it is made', () => {
    let given: number[] = [];
    createMaxVolumeHost29(
      {
        canvas: canvas(),
        spec: specOf(first),
        size: { width: 1280.4, height: 320.6 },
        scope: 'output',
        visible: true,
        gpu: true,
      },
      (on) => {
        given = [on.width, on.height];
        return backend();
      },
    ).dispose();
    expect(given).toEqual([1280, 321]);
  });

  it('constructs nothing without a chip, on the operator, or hidden: Pro at once', () => {
    for (const gate of [{ gpu: false }, { scope: 'operator' as const }, { visible: false }]) {
      const factory = vi.fn(() => backend());
      const onPro = vi.fn();
      const host = createMaxVolumeHost29(
        { canvas: canvas(), spec: specOf(first), scope: 'output', visible: true, gpu: true, onPro, ...gate },
        factory,
      );
      expect(host.paint(frame, size)).toBe('pro');
      expect(factory).not.toHaveBeenCalled();
      expect(onPro).toHaveBeenCalledTimes(1);
    }
  });

  it('falls back to Pro (and frees the GPU) when construction or a draw fails', () => {
    const onPro = vi.fn();
    const broken = createMaxVolumeHost29(
      { canvas: canvas(), spec: specOf(first), scope: 'output', visible: true, gpu: true, onPro },
      () => {
        throw new Error('no context');
      },
    );
    expect(broken.paint(frame, size)).toBe('pro');
    expect(onPro).toHaveBeenCalledTimes(1);
    const made = backend(() => false);
    const failing = createMaxVolumeHost29(
      { canvas: canvas(), spec: specOf(first), scope: 'output', visible: true, gpu: true, onPro },
      () => made,
    );
    expect(failing.paint(frame, size)).toBe('pro');
    expect(made.dispose).toHaveBeenCalledTimes(1);
    expect(failing.paint(frame, size)).toBe('pro');
    expect(made.draw).toHaveBeenCalledTimes(1);
  });

  it('reads the template clock: phase progress, or the loop progress while held', () => {
    const options = { movement: 'bold', tier: 'max', reduced: false, drawing: 'tiered' } as const;
    const inFrame = templateSceneFrame29(first, 'in', 300, options);
    const hold = templateSceneFrame29(first, 'hold', 600, options);
    if (!inFrame || !hold) throw new Error('Expected frames');
    expect(templateVolumeAt29('in', inFrame, false)).toMatchObject({
      phase: 'in',
      p: inFrame.clock.progress,
      alpha: inFrame.clock.alpha,
    });
    expect(templateVolumeAt29('hold', hold, false).p).toBe(hold.clock.loopProgress);
  });
});

describe('a Max volume layer lets its GPU context go only after its canvas has left the page (sc-orn12)', () => {
  it('removes the canvas at once, and disposes the host (so the backend loses its context) only 250 ms later', () => {
    vi.useFakeTimers();
    try {
      const made = backend();
      const host = createMaxVolumeHost29(
        { canvas: canvas(), spec: specOf(first), scope: 'output', visible: true, gpu: true },
        () => made,
      );
      const frame = maxVolumeFrame29(specOf(first), first.gpu.sceneGraph, { phase: 'hold', p: 1 });
      expect(host.paint(frame, { width: 1920, height: 1080 })).toBe('max');
      const element = { remove: vi.fn() };
      // As MaxTemplateVolumeLayer29's cleanup ends it.
      leaveThenRelease(element, () => host.dispose());
      expect(element.remove).toHaveBeenCalledTimes(1);
      expect(made.dispose).not.toHaveBeenCalled();
      vi.advanceTimersByTime(GPU_RELEASE_AFTER_MS - 1);
      expect(made.dispose).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(made.dispose).toHaveBeenCalledTimes(1);
      expect(vi.mocked(element.remove).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(made.dispose).mock.invocationCallOrder[0] ?? 0,
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the reviewed-48 entry: an LtMotion29 item’s own volumes, painted with (phase, ms)', () => {
  const base = {
    canvas: canvas(),
    scope: 'output' as const,
    visible: true,
    gpu: true,
    id: 'gold-sparks',
    volumes: first.gpu.sceneGraph,
    reference: { width: 1280, height: 720 },
    accent: '#e4c28b',
    movement: 'bold' as const,
    reduced: false,
  };

  it('maps each phase to its own keyframes and lengths, and still to each volume’s own loop', () => {
    const made = backend();
    const host = createLtMotionVolumeHost29(base, () => made);
    if (!host) throw new Error('Expected a host');
    const lengths = { inMs: 900, outMs: 520, takeoverMs: 480 };
    const size = { width: 1280, height: 720 };
    host.paint('in', 450, lengths, size);
    host.paint('out', 520, lengths, size);
    host.paint('still', 0, lengths, size);
    const spec = specOf(first);
    const calls = vi.mocked(made.draw).mock.calls.map(([, frame]) => frame.current);
    expect(calls[0]).toEqual(maxVolumeFrame29(spec, first.gpu.sceneGraph, { phase: 'in', p: 0.5 }));
    expect(calls[1]).toEqual(maxVolumeFrame29(spec, first.gpu.sceneGraph, { phase: 'out', p: 1 }));
    expect(calls[2]).toEqual(
      maxVolumeFrame29(spec, first.gpu.sceneGraph, { phase: 'hold', p: 1, loopMs: 0 }),
    );
    host.dispose();
    expect(made.dispose).toHaveBeenCalledTimes(1);
  });

  it('is null (the item shows its Pro flat twin) without a chip, in Calm, reduced, or on the operator', () => {
    const factory = vi.fn(() => backend());
    expect(createLtMotionVolumeHost29({ ...base, gpu: false }, factory)).toBeNull();
    expect(createLtMotionVolumeHost29({ ...base, movement: 'calm' }, factory)).toBeNull();
    expect(createLtMotionVolumeHost29({ ...base, reduced: true }, factory)).toBeNull();
    expect(createLtMotionVolumeHost29({ ...base, scope: 'operator' }, factory)).toBeNull();
    expect(factory).not.toHaveBeenCalled();
  });
});

describe('the template route: a Max template’s GPU layer behind its reading grounds', () => {
  const layer = (design: TemplateDesign29): LowerThirdLayer => ({
    ...lowerThirdInputSchema.parse(design.template.input),
    id: 'max-layer',
    lines: ['શ્રી સ્વામિનારાયણ', 'Placeholder role'],
    shownAt: 0,
  });
  const draw = (design: TemplateDesign29, tier: 'max' | 'pro', movement: 'bold' | 'calm') =>
    renderToStaticMarkup(
      createElement(TemplateLowerThird29, {
        shown: layer(design),
        viewPhase: 'still',
        phase: 'hold',
        elapsedMs: 5000,
        canvas: { width: 1920, height: 1080 },
        options: { movement, tier, reduced: false, drawing: 'tiered' },
      }),
    );

  it('mounts the layer (its Pro vector plane inside it) in the ornaments, under the reading grounds', async () => {
    await loadTemplateDesigns29();
    const html = draw(first, 'max', 'bold');
    const ornaments = html.indexOf('data-lt29-ornaments=""');
    const volume = html.indexOf('data-lt29-max-volume="pro"');
    const plane = html.indexOf('<svg', volume);
    const words = html.indexOf('data-lt-line=');
    expect(ornaments).toBeGreaterThan(-1);
    expect(volume).toBeGreaterThan(ornaments);
    expect(plane).toBeGreaterThan(volume);
    expect(words).toBeGreaterThan(plane);
    expect(html).toContain('data-lt29-max-reason="drawn"');
    expect(html.replace(/<[^>]*>/gu, '')).toContain('શ્રી સ્વામિનારાયણ');
    // Calm: the template's Calm policy moves no volume, so its Pro version.
    expect(draw(first, 'max', 'calm')).toContain('data-lt29-max-reason="calm"');
  });

  it('words are the same with or without the GPU layer (fallbackChangesWords false)', async () => {
    await loadTemplateDesigns29();
    const words = (html: string) => html.match(/<[^>]*data-lt-line=[^>]*>[^<]*/gu)?.join('|');
    expect(words(draw(first, 'max', 'bold'))).toBe(words(draw(first, 'max', 'calm')));
    expect(words(draw(first, 'max', 'bold'))).toBeTruthy();
  });

  it('is never mounted for a template without volumes', async () => {
    await loadTemplateDesigns29();
    const pro = TEMPLATE_DESIGNS_29.find((design) => design.gpu === null);
    if (!pro) throw new Error('Expected a template without volumes');
    expect(draw(pro, 'pro', 'bold')).not.toContain('data-lt29-max-volume');
    expect(
      renderToStaticMarkup(
        createElement(MaxTemplateVolumeLayer29, {
          design: first,
          accent: '#9be0cc',
          options: { movement: 'bold', tier: 'pro', reduced: false, drawing: 'tiered' },
          phase: 'hold',
          frame: templateSceneFrame29(first, 'hold', 0, {
            movement: 'bold',
            tier: 'pro',
            reduced: false,
            drawing: 'tiered',
          }) ?? { clock: {} as never, poses: new Map() },
          canvas: { width: 1920, height: 1080 },
          register: () => undefined,
        }),
      ),
    ).toContain('data-lt29-max-reason="not-max"');
  });
});
