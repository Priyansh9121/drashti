import { describe, expect, it, vi } from 'vitest';
import { ltBandVolumes29, ltVolumeReplacedNodes29 } from '../../../shared/lt-max-volumes-29';
import { ltMotion29 } from '../../../shared/lt-motion-29';
import { sampleLtContext29 } from '../../../shared/lt-motion-29/conformance';
import type { LtMotionTargets29 } from './lt-motion-overlay-29';
import { createLtVolumeLayer29 } from './lt-motion-volume-29';
import type { MaxOrnamentGPUFrame } from './max-ornament-surface';
import type { OutputEffectBackend } from './output-effect-session';

vi.mock('./max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * sc-pout (alpha.29, A183): while a Max item's volumes draw, the flat-twin nodes they stand in for are hidden, and the
 * frame loop need not paint them (particles-gl's 56 point nodes alone were written in full every frame, unseen). The
 * layer says which it hides at this moment; none once it no longer draws (a phase it does not own, a failure, leaving).
 */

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

const ctx = sampleLtContext29();

describe.each(['particles-gl', 'gold-sparks'])('%s: the nodes its volumes stand in for', (id) => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: not registered`);
  const band = ltBandVolumes29(motion, ctx.box);
  if (!band) throw new Error(`${id}: no volumes`);
  const scene = motion.scene(ctx);
  const replaced = ltVolumeReplacedNodes29(scene, band.volumes);
  const canvas = () =>
    ({
      ownerDocument: {},
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      style: { opacity: '0', transform: '' },
    }) as unknown as HTMLCanvasElement;
  const layerWith = (draw: () => boolean) => {
    const made: OutputEffectBackend<MaxOrnamentGPUFrame> = { draw: vi.fn(draw), dispose: vi.fn() };
    const layer = createLtVolumeLayer29(
      {
        scope: 'output',
        visible: true,
        gpu: true,
        motion,
        band,
        size: { width: ctx.box.width, height: ctx.box.height },
        replaced,
        accent: '#c8a24a',
        movement: 'bold',
        reduced: false,
        canvas: canvas(),
      },
      () => made,
    );
    if (!layer) throw new Error('Expected a layer');
    return layer;
  };
  const overlay = (): LtMotionTargets29 => ({
    svg: { style: { opacity: '', transform: '' } } as never,
    nodes: new Map(scene.map((node) => [node.id, new Part()])),
  });

  it('says it hides exactly them while it draws, and none when it does not', () => {
    expect(replaced.length).toBeGreaterThan(0);
    const layer = layerWith(() => true);
    const o = overlay();
    expect([...layer.hiding]).toEqual([]);
    layer.paint({ owned: { phase: 'still', ms: 2000 }, overlay: o, alpha: 1, transform: '' });
    expect([...layer.hiding].sort()).toEqual([...replaced].sort());
    // Each one it says it hides is hidden on the page.
    for (const node of layer.hiding) expect(o.nodes.get(node)?.getAttribute('visibility')).toBe('hidden');
    layer.paint({ owned: null, overlay: o, alpha: 0, transform: '' });
    expect([...layer.hiding]).toEqual([]);
    layer.paint({ owned: { phase: 'still', ms: 2100 }, overlay: o, alpha: 1, transform: '' });
    expect(layer.hiding.size).toBe(replaced.length);
    layer.leave();
    expect([...layer.hiding]).toEqual([]);
    layer.dispose();
  });

  it('hides none once it cannot draw (Pro)', () => {
    const layer = layerWith(() => false);
    const o = overlay();
    expect(layer.paint({ owned: { phase: 'still', ms: 2000 }, overlay: o, alpha: 1, transform: '' })).toBe(
      'pro',
    );
    expect([...layer.hiding]).toEqual([]);
    layer.dispose();
  });
});
