import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import { mergeReviewedNative29, reviewedFrame } from '../../../../../shared/lower-thirds/lower-third-frame';
import { reviewedLowerThird } from '../../../../../shared/lower-thirds/lower-third';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import {
  ltMotion29,
  ltMotionIds29,
  registerLtMotion29,
  unregisterLtMotion29,
  type LtMotion29,
} from '../../../../../shared/lower-thirds/motion/kit/contract';
import { plateShutter29 } from '../../../../../shared/lower-thirds/motion/plates/plate-shutter';
import { LowerThirdView } from '../LowerThirdView';
import { WARM_LT_MOTION_29, warmScenes } from '../../warm-up/WarmUp';
import {
  LtMotionOverlay29,
  createLtTakeoverShare29,
  ltMotionAt29,
  ltTakeoverContext29,
  ltTakeoverFromWords29,
  paintLtFrame29,
  type LtPaintable29,
  type LtPaintStyle29,
} from './lt-motion-overlay-29';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

const ctx = sampleLtContext29();

/** A retained SVG node's stand-in: it records every write. */
function standIn(): LtPaintable29 & { writes: string[]; attributes: Map<string, string> } {
  const attributes = new Map<string, string>();
  const writes: string[] = [];
  const values: Record<string, string> = {};
  const style = new Proxy(values, {
    set(target, key, value: string) {
      writes.push(`style.${String(key)}=${value}`);
      target[String(key)] = value;
      return true;
    },
    get: (target, key) => target[String(key)] ?? '',
  }) as unknown as LtPaintStyle29;
  return {
    style,
    writes,
    attributes,
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => {
      writes.push(`${name}=${value}`);
      attributes.set(name, value);
    },
  };
}

const layer = (animation: string, more: Partial<LowerThirdLayer> = {}): LowerThirdLayer => ({
  id: 'shown',
  lines: ['સાંજની સભા', 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation,
  shownAt: 0,
  logo: { media: 'placeholder-logo' },
  ...more,
});
const draw = (animation: string, at: number, more: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: layer(animation),
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt: at,
      ...more,
    }),
  );

/** Runs `fn` with `id` unregistered (the stack registers all 48 reviewed ids), then puts the stack's own item back. */
function withoutLtMotion29<T>(id: string, fn: () => T): T {
  const own = ltMotion29(id);
  if (own) unregisterLtMotion29(id);
  try {
    return fn();
  } finally {
    if (own) registerLtMotion29(own);
  }
}

describe('the alpha.29 motion overlay (LowerThirdView)', () => {
  it('registers plate-shutter through the one registry the view imports', () => {
    expect(ltMotionIds29()).toContain('plate-shutter');
  });

  it('renders exactly the scene nodes, stroked ones on a unit path length that never scales', () => {
    const scene = plateShutter29.scene(ctx);
    const html = renderToStaticMarkup(
      createElement(LtMotionOverlay29, { id: 'plate-shutter', nodes: scene }),
    );
    expect(html).toMatch(/^<svg data-lt-motion29="plate-shutter" aria-hidden="true"/u);
    expect([...html.matchAll(/data-lt29-node="([^"]+)"/gu)].map((m) => m[1])).toEqual(scene.map((n) => n.id));
    expect(html).toMatch(/<polygon data-lt29-node="p0" data-lt29-part="p0" points="[^"]+"/u);
    expect(html).toMatch(/<line [^>]*path[Ll]ength="1"[^>]*vector-effect="non-scaling-stroke"/u);
    expect(html).toContain('fill:var(--lt29-ground)');
    expect(html).toContain('stroke:var(--lt29-accent)');
    expect(html).toContain('fill:var(--lt29-text)');
    expect(html).toContain('transform-box:fill-box');
    // Not measured yet: the overlay, and no node (never a default box).
    expect(renderToStaticMarkup(createElement(LtMotionOverlay29, { id: 'x', nodes: null }))).not.toContain(
      'data-lt29-node',
    );
  });

  it('a frame paints exactly the item frame() output, and only it', () => {
    const nodes = new Map(plateShutter29.scene(ctx).map((n) => [n.id, standIn()]));
    const frame = plateShutter29.frame('out', 210, ctx);
    paintLtFrame29({ svg: { style: { opacity: '', transform: '' } } as never, nodes }, frame);
    for (const paint of frame.nodes ?? []) {
      const element = nodes.get(paint.id);
      if (!element) throw new Error(paint.id);
      const expected: string[] = [];
      for (const key of ['x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points'] as const)
        if (paint[key] !== undefined) expected.push(`${key}=${String(paint[key])}`);
      if (paint.opacity !== undefined) expected.push(`style.opacity=${String(paint.opacity)}`);
      if (paint.dashArray !== undefined) expected.push(`style.strokeDasharray=${paint.dashArray}`);
      if (paint.dashOffset !== undefined) expected.push(`style.strokeDashoffset=${String(paint.dashOffset)}`);
      expect(element.writes, paint.id).toEqual(expected);
    }
    // The same frame again writes nothing (paint only where it changed).
    const before = [...nodes.values()].map((n) => n.writes.length);
    paintLtFrame29({ svg: { style: { opacity: '', transform: '' } } as never, nodes }, frame);
    expect([...nodes.values()].map((n) => n.writes.length)).toEqual(before);
  });

  it('maps the view moment to the phase the item owns, or to none', () => {
    const lifecycle: LtMotion29 = { ...plateShutter29, owns: ['out', 'still', 'takeover'] };
    expect(ltMotionAt29(plateShutter29, { phase: 'in', t: 120, sinceLanding: -580 })).toEqual({
      phase: 'in',
      ms: 120,
    });
    expect(ltMotionAt29(plateShutter29, { phase: 'still', t: 9000, sinceLanding: 8300 })).toEqual({
      phase: 'still',
      ms: 8300,
    });
    expect(ltMotionAt29(plateShutter29, { phase: 'still', t: 0, sinceLanding: 0, takeover: 40 })).toEqual({
      phase: 'takeover',
      ms: 40,
    });
    expect(ltMotionAt29(plateShutter29, { phase: 'gone', t: 0, sinceLanding: 0 })).toBeNull();
    // A lifecycle keeps its native in.
    expect(ltMotionAt29(lifecycle, { phase: 'in', t: 100, sinceLanding: 0 })).toBeNull();
    expect(ltMotionAt29(lifecycle, { phase: 'out', t: 100, sinceLanding: 0 })).toEqual({
      phase: 'out',
      ms: 100,
    });
  });

  it('merges the item native slots over the reviewed pose; an absent slot keeps the reviewed item own', () => {
    const item = reviewedLowerThird('plate-shutter');
    if (!item) throw new Error('plate-shutter');
    const reviewed = reviewedFrame(item, 'in', 400, 1, 'bold');
    const native = plateShutter29.frame('in', 350, ctx).native;
    const merged = mergeReviewedNative29(reviewed, native);
    expect(merged.panel?.opacity).toBe(0);
    expect(merged.accent?.opacity).toBe(0);
    expect(merged.reviewed?.parts.accent?.kind).toBe('line');
    expect(merged.reviewed?.words(0).opacity).toBe(native?.name?.op);
    expect(merged.reviewed?.words(1).opacity).toBe(native?.role?.op);
    expect(merged.logo?.opacity).toBe(native?.name?.op);
    const own = mergeReviewedNative29(reviewed, { name: { op: 0.5 } });
    expect(own.panel).toEqual(reviewed.panel);
    expect(own.accent).toEqual(reviewed.accent);
    expect(own.reviewed?.words(1)).toEqual(reviewed.reviewed?.words(1));
    expect(mergeReviewedNative29(reviewed, undefined)).toBe(reviewed);
  });

  it('a registered reviewed id draws its overlay above the grounds and below the words and the logo', () => {
    const html = draw('plate-shutter', 300);
    expect(html.match(/<svg data-lt-motion29="plate-shutter"/gu)).toHaveLength(1);
    const svg = /<svg data-lt-motion29="plate-shutter"[^>]*style="([^"]*)"/u.exec(html)?.[1] ?? '';
    expect(svg).toContain('z-index:1');
    // In the band, after the reading ground (the design panel) and before the logo and the words.
    const order = [
      'data-lt-band',
      'data-lt-design-panel',
      'data-lt-motion29',
      'data-lt-logo',
      'data-lt-word-face',
    ].map((a) => html.indexOf(a));
    expect(order.every((n, i) => n >= 0 && (i === 0 || n > (order[i - 1] ?? 0)))).toBe(true);
    expect(/data-lt-logo="" style="[^"]*z-index:2/u.test(html)).toBe(true);
    expect(html.match(/data-lt-word-face="" style="[^"]*z-index:2/gu)).toHaveLength(2);
    expect(html).toContain('--lt29-ground:');
    expect(html).toContain('--lt29-text:');
    // Words stay native text.
    expect(html.replace(/<[^>]*>/gu, '')).toContain('સાંજની સભા');
  });

  it('Calm and Reduced keep the overlay (the item applies its own rule); unregistered ids draw exactly as before', () => {
    expect(draw('plate-shutter', 100, { movement: 'calm' })).toContain('data-lt-motion29="plate-shutter"');
    expect(draw('plate-shutter', 100, { reduced: true })).toContain('data-lt-motion29="plate-shutter"');
    for (const id of ['hairline-type', 'ribbon-left', 'slide-left-steady']) {
      withoutLtMotion29(id, () => {
        const html = draw(id, 300);
        expect(html).not.toContain('data-lt-motion29');
        expect(html).not.toContain('--lt29-ground');
        expect(html).not.toMatch(/z-index:2/u);
      });
    }
  });

  it('an id registered by a test is drawn the same way, and unregistered again draws natively', () => {
    withoutLtMotion29('hairline-type', () => {
      const motion: LtMotion29 = { ...plateShutter29, id: 'hairline-type' };
      registerLtMotion29(motion);
      try {
        expect(draw('hairline-type', 300)).toContain('data-lt-motion29="hairline-type"');
      } finally {
        unregisterLtMotion29('hairline-type');
      }
      expect(draw('hairline-type', 300)).not.toContain('data-lt-motion29');
    });
  });

  it('a takeover to an item that owns one: both pictures, the incoming one with its overlay', () => {
    const from = layer('plate-shutter', { id: 'outgoing', shownAt: 0 });
    const to = layer('plate-shutter', { id: 'incoming', shownAt: 5000 });
    const html = renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: to,
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
        frozenAt: 5300,
        takeover: { from, at: 5000, toId: to.id },
      }),
    );
    expect(html.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
    expect(html.match(/data-lt-replacement-role="to"/gu)).toHaveLength(1);
    const incoming = html.slice(html.indexOf('data-lt-replacement-role="to"'));
    expect(incoming).toContain('data-lt-motion29="plate-shutter"');
    // Its own takeover length (600 ms): over by then, one picture is left.
    const after = renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: to,
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
        frozenAt: 5000 + plateShutter29.takeoverMs,
        takeover: { from, at: 5000, toId: to.id },
      }),
    );
    expect(after).not.toContain('data-lt-replacement-role');
    expect(after.match(/data-testid="lower-third-layer"/gu)).toHaveLength(1);
  });

  it('the warm-up draws one motion part-way through its own in, in a Bold room', () => {
    const scene = warmScenes().find((s) => s.key === `lower-third-motion29/${WARM_LT_MOTION_29}`);
    if (!scene) throw new Error('no warm motion scene');
    expect(scene.look.movement).toBe('bold');
    const lowerThird = scene.state(true, 10_000).layers.lowerThird;
    expect(lowerThird?.animation).toBe(WARM_LT_MOTION_29);
    expect(lowerThird?.shownAt).toBe(10_000 - plateShutter29.inMs * 0.4);
    expect(scene.state(false, 10_000).layers.lowerThird).toBeNull();
  });

  it('the outgoing words follow the incoming item fromWords, with the outgoing band as ctx.from', () => {
    const share = createLtTakeoverShare29(plateShutter29);
    expect(ltTakeoverFromWords29(share, 300)).toBeUndefined();
    share.setCtx(ctx);
    share.setFrom({ ...ctx.box, width: 700 }, { x: 300, y: 820 });
    share.setTo({ x: 100, y: 800 });
    // ctx.from is in the incoming band's pixels: its band and every rect moved by the offset between the bands.
    const from = ltTakeoverContext29(share)?.from;
    expect(from).toMatchObject({ x: 200, y: 20, width: 700 });
    expect(from?.lines[0]?.rect).toEqual({ x: 248, y: 44, width: 420, height: 92 });
    expect(from?.lines[1]?.graphemes[0]).toEqual({ x: 248, y: 148, width: 22.5, height: 56 });
    expect(ltTakeoverFromWords29(share, 0)).toBe(1);
    expect(ltTakeoverFromWords29(share, 600)).toBe(0);
  });
});
