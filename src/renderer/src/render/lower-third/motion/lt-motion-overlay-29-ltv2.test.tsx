import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import type { LtNode29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import { plateShutter29 } from '../../../../../shared/lower-thirds/motion/plates/plate-shutter';
import { LIFT_GLIDE_MS, liftGlideOffset } from '../../transition/lift-glide';
import { LowerThirdView } from '../LowerThirdView';
import {
  LT_LOGO_CUT_REACH_29,
  LtMotionOverlay29,
  LtMotionOverlayView29,
  createLtTakeoverShare29,
  ltFromInkMix29,
  ltLogoCutPath29,
  ltLogoSquare29,
  ltLookInks29,
  ltReadingGround29,
  ltTakeoverContext29,
  ltTakeoverFromWords29,
  paintLtFrame29,
  paintLtNode29,
  type LtMotionTargets29,
  type LtPaintable29,
  type LtPaintStyle29,
} from './lt-motion-overlay-29';

vi.mock('../max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * sc-ltv2: the three view gaps closed for the 48 lower-third motions (M29-OWNER-LOOK D4, D3, D8.4): the outgoing look's
 * inks in a takeover, the lift glide in ctx.from, and no ornament under the logo.
 */

const ctx = sampleLtContext29();

/** A retained SVG node's stand-in: it records every write. */
function standIn(attributes: Record<string, string> = {}): LtPaintable29 & { writes: string[] } {
  const values: Record<string, string> = {};
  const writes: string[] = [];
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
    getAttribute: (name) => attributes[name] ?? null,
    setAttribute: (name, value) => {
      writes.push(`${name}=${value}`);
      attributes[name] = value;
    },
  };
}

const OUTGOING_LOOK = {
  ...DEFAULT_LOWER_THIRD_LOOK,
  band: '#7a1f3d',
  bandOpacity: 0.6,
  accent: '#22c55e',
  text: '#fde68a',
};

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

const node = (id: string, more: Partial<LtNode29>): LtNode29 => ({
  id,
  part: 'p0',
  kind: 'rect',
  rest: { x: 0, y: 0, width: 10, height: 10 },
  ...more,
});

/** Whether the node with this id is drawn inside a logo-cut group. */
function inCut(html: string, id: string): boolean {
  const before = html.slice(0, html.indexOf(`data-lt29-node="${id}"`));
  return (before.match(/<g /gu)?.length ?? 0) > (before.match(/<\/g>/gu)?.length ?? 0);
}

describe('the outgoing look inks in a takeover (D4)', () => {
  it('a look gives its ground (band at its opacity), accent and text colour', () => {
    const inks = ltLookInks29(OUTGOING_LOOK);
    expect(inks.accent).toBe('#22c55e');
    expect(inks.text).toBe('#fde68a');
    expect(inks.ground.toLowerCase().startsWith('#7a1f3d')).toBe(true);
    expect(ltLookInks29({ ...OUTGOING_LOOK, accent: undefined }).accent).toBe(
      ltLookInks29(DEFAULT_LOWER_THIRD_LOOK).accent,
    );
  });

  it('a node in a from ink draws in the outgoing custom properties, which equal the own look outside a takeover', () => {
    const nodes = [
      node('a', { fill: 'fromGround', stroke: 'fromAccent', strokeWidth: 2 }),
      node('b', { fill: 'fromText' }),
      node('c', { fill: 'ground' }),
    ];
    const html = renderToStaticMarkup(createElement(LtMotionOverlay29, { id: 'x', nodes }));
    expect(html).toContain('fill:var(--lt29-from-ground)');
    expect(html).toContain('stroke:var(--lt29-from-accent)');
    expect(html).toContain('fill:var(--lt29-from-text)');
    // Each node says its colour inks (what a takeover frame's fromInk mixes).
    expect(html).toContain('data-lt29-fill="fromGround" data-lt29-stroke="fromAccent"');
    expect(html).toContain('data-lt29-fill="fromText"');
    expect(html).toContain('data-lt29-fill="ground"');
    expect(html.match(/data-lt29-stroke=/gu)).toHaveLength(1);
    // No takeover: the outgoing inks are the own look's.
    expect(html).toContain('--lt29-from-ground:var(--lt29-ground)');
    expect(html).toContain('--lt29-from-accent:var(--lt29-accent)');
    expect(html).toContain('--lt29-from-text:var(--lt29-text)');
    const inks = ltLookInks29(OUTGOING_LOOK);
    const taking = renderToStaticMarkup(createElement(LtMotionOverlay29, { id: 'x', nodes, from: inks }));
    expect(taking).toContain(`--lt29-from-ground:${inks.ground}`);
    expect(taking).toContain(`--lt29-from-accent:${inks.accent}`);
    expect(taking).toContain(`--lt29-from-text:${inks.text}`);
  });

  it('fromInk draws a colour ink between the outgoing look and this one, whichever of the pair the scene names', () => {
    expect(ltFromInkMix29('fromGround', 1)).toBe('var(--lt29-from-ground)');
    expect(ltFromInkMix29('fromGround', 0)).toBe('var(--lt29-ground)');
    expect(ltFromInkMix29('ground', 1)).toBe('var(--lt29-from-ground)');
    expect(ltFromInkMix29('ground', 0)).toBe('var(--lt29-ground)');
    expect(ltFromInkMix29('accent', 0.5)).toBe(ltFromInkMix29('fromAccent', 0.5));
    expect(ltFromInkMix29('fromAccent', 0.25)).toBe(
      'color-mix(in srgb, var(--lt29-from-accent) 25%, var(--lt29-accent))',
    );
    expect(ltFromInkMix29('fromText', 0.33333)).toBe(
      'color-mix(in srgb, var(--lt29-from-text) 33.3%, var(--lt29-text))',
    );
    expect(ltFromInkMix29('fromGround', 7)).toBe('var(--lt29-from-ground)');
    expect(ltFromInkMix29('fromGround', -1)).toBe('var(--lt29-ground)');
    const both = standIn({ 'data-lt29-fill': 'ground', 'data-lt29-stroke': 'fromAccent' });
    paintLtNode29(both, { opacity: 1, fromInk: 0.5 });
    expect(both.writes).toEqual([
      'style.opacity=1',
      'style.fill=color-mix(in srgb, var(--lt29-from-ground) 50%, var(--lt29-ground))',
      'style.stroke=color-mix(in srgb, var(--lt29-from-accent) 50%, var(--lt29-accent))',
    ]);
    // Again: nothing changed, nothing written.
    paintLtNode29(both, { opacity: 1, fromInk: 0.5 });
    expect(both.writes).toHaveLength(3);
    // A node with no colour ink takes no colour from a frame.
    const inkless = standIn();
    paintLtNode29(inkless, { fromInk: 0.5 });
    expect(inkless.writes).toEqual([]);
    // No fromInk: the colour keeps its last paint.
    const kept = standIn({ 'data-lt29-fill': 'fromGround' });
    paintLtNode29(kept, { opacity: 0.5 });
    expect(kept.writes).toEqual(['style.opacity=0.5']);
  });

  it('a frame loop paints fromInk from what it last painted (sc-pout): the inks are read once per set of targets', () => {
    const reads: string[] = [];
    const node = standIn({ 'data-lt29-fill': 'fromGround', 'data-lt29-stroke': 'accent' });
    const read = node.getAttribute.bind(node);
    const counted: LtPaintable29 = {
      style: node.style,
      setAttribute: node.setAttribute.bind(node),
      getAttribute: (name) => {
        reads.push(name);
        return read(name);
      },
    };
    const targets = (): LtMotionTargets29 => ({
      svg: { style: { opacity: '', transform: '' } } as never,
      nodes: new Map([['p0', counted]]),
    });
    const drawing = targets();
    const half = 'color-mix(in srgb, var(--lt29-from-ground) 50%, var(--lt29-ground))';
    paintLtFrame29(drawing, { nodes: [{ id: 'p0', fromInk: 0.5 }] });
    expect(reads).toEqual(['data-lt29-fill', 'data-lt29-stroke']);
    expect(node.writes).toEqual([
      `style.fill=${half}`,
      'style.stroke=color-mix(in srgb, var(--lt29-from-accent) 50%, var(--lt29-accent))',
    ]);
    // The same share again: nothing read, nothing written.
    paintLtFrame29(drawing, { nodes: [{ id: 'p0', fromInk: 0.5 }] });
    expect(reads).toHaveLength(2);
    expect(node.writes).toHaveLength(2);
    // The share goes on: written, still without a read.
    paintLtFrame29(drawing, { nodes: [{ id: 'p0', fromInk: 0 }] });
    expect(reads).toHaveLength(2);
    expect(node.writes.slice(2)).toEqual([
      'style.fill=var(--lt29-ground)',
      'style.stroke=var(--lt29-accent)',
    ]);
    // A new drawing reads the inks again (React may have drawn others).
    paintLtFrame29(targets(), { nodes: [{ id: 'p0', fromInk: 0 }] });
    expect(reads.slice(2)).toEqual(['data-lt29-fill', 'data-lt29-stroke']);
    expect(node.writes).toHaveLength(4);
  });

  it('a takeover: the incoming overlay draws in the outgoing look, the outgoing overlay in its own', () => {
    const from = layer('plate-shutter', { id: 'outgoing', shownAt: 0, look: OUTGOING_LOOK });
    const to = layer('plate-shutter', { id: 'incoming', shownAt: 5000 });
    const view = (at: number) =>
      renderToStaticMarkup(
        createElement(LowerThirdView, {
          layer: to,
          off: null,
          canvas: { width: 1920, height: 1080 },
          place: 'hall',
          frozenAt: at,
          takeover: { from, at: 5000, toId: to.id },
        }),
      );
    const html = view(5300);
    const inks = ltLookInks29(OUTGOING_LOOK);
    const incoming = html.slice(html.indexOf('data-lt-replacement-role="to"'));
    const outgoing = html.slice(0, html.indexOf('data-lt-replacement-role="to"'));
    expect(incoming).toContain(`--lt29-from-ground:${inks.ground}`);
    expect(incoming).toContain(`--lt29-from-accent:${inks.accent}`);
    expect(incoming).toContain(`--lt29-from-text:${inks.text}`);
    expect(outgoing).toContain('data-lt-motion29="plate-shutter"');
    expect(outgoing).toContain('--lt29-from-ground:var(--lt29-ground)');
    expect(outgoing).not.toContain(`--lt29-from-ground:${inks.ground}`);
    // Over: the one picture left draws in its own look again.
    const after = view(5000 + plateShutter29.takeoverMs);
    expect(after).toContain('--lt29-from-ground:var(--lt29-ground)');
    expect(after).not.toContain(`--lt29-from-ground:${inks.ground}`);
  });

  it('the share carries the outgoing look, or none', () => {
    expect(createLtTakeoverShare29(plateShutter29, OUTGOING_LOOK).fromInks).toEqual(
      ltLookInks29(OUTGOING_LOOK),
    );
    expect(createLtTakeoverShare29(plateShutter29).fromInks).toBeNull();
  });
});

describe('the lift glide in ctx.from (D3)', () => {
  it('ctx.from moves by the outgoing band glide less the incoming one, at the engine time given', () => {
    const share = createLtTakeoverShare29(plateShutter29);
    share.setCtx(ctx);
    share.setFrom(ctx.box, { x: 300, y: 820 });
    share.setTo({ x: 100, y: 820 });
    const glide = { distance: 40, start: 1000 };
    share.setGlide('from', glide);
    // No time given: no glide (as before).
    expect(ltTakeoverContext29(share)?.from).toMatchObject({ x: 200, y: 0 });
    // At its start the outgoing band is drawn all of the glide below its place.
    const start = ltTakeoverContext29(share, 1000)?.from;
    expect(start).toMatchObject({ x: 200, y: 40 });
    expect(start?.lines[0]?.rect).toEqual({ x: 248, y: 64, width: 420, height: 92 });
    expect(start?.lines[1]?.words[0]).toEqual({ x: 248, y: 168, width: 170, height: 56 });
    expect(start?.lines[0]?.graphemes[4]).toEqual({ x: 592, y: 64, width: 76, height: 92 });
    // Part way: what is left of it; done: none.
    const mid = Math.round(liftGlideOffset(glide, 1100) * 100) / 100;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(40);
    expect(ltTakeoverContext29(share, 1100)?.from?.y).toBe(mid);
    expect(ltTakeoverContext29(share, 1000 + LIFT_GLIDE_MS)?.from?.y).toBe(0);
    // The incoming band's own glide moves the frame ctx.from is in: the same glide on both cancels out.
    share.setGlide('to', glide);
    expect(ltTakeoverContext29(share, 1000)?.from).toMatchObject({ x: 200, y: 0 });
    share.setGlide('to', { distance: -30, start: 1000 });
    expect(ltTakeoverContext29(share, 1000)?.from).toMatchObject({ x: 200, y: 70 });
    share.setGlide('from', null);
    expect(ltTakeoverContext29(share, 1000)?.from).toMatchObject({ x: 200, y: 30 });
    // The outgoing words read the same context.
    expect(ltTakeoverFromWords29(share, 0, 1000)).toBe(1);
  });
});

describe('no ornament under the logo (D8.4)', () => {
  it('measures the logo square where it is laid out, in band pixels', () => {
    const band = (square: unknown) => ({
      querySelector: (selector: string) => (selector === '[data-lt-logo]' ? square : null),
    });
    expect(
      ltLogoSquare29(band({ offsetLeft: 54.333, offsetTop: 12, offsetWidth: 135, offsetHeight: 135.004 })),
    ).toEqual({ x: 54.33, y: 12, width: 135, height: 135 });
    expect(ltLogoSquare29(band(null))).toBeNull();
    expect(
      ltLogoSquare29(band({ offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 40 })),
    ).toBeNull();
  });

  it('cuts the logo square out of everything else with one even-odd path', () => {
    const far = LT_LOGO_CUT_REACH_29;
    expect(ltLogoCutPath29({ x: 40, y: 20, width: 120, height: 100 })).toBe(
      `M${String(-far)} ${String(-far)}H${String(far)}V${String(far)}H${String(-far)}ZM40 20h120v100h-120Z`,
    );
  });

  it('every ornament is cut out of the logo square; reading grounds are not; scene order holds', () => {
    const nodes = [
      node('plate', { fill: 'ground' }),
      node('rule', { kind: 'line', stroke: 'accent', strokeWidth: 2 }),
      node('light', { fill: 'text' }),
      node('from-plate', { fill: 'fromGround' }),
      node('outlined', { fill: 'ground', stroke: 'accent' }),
      node('edge', { fill: 'accent' }),
    ];
    expect(nodes.map(ltReadingGround29)).toEqual([true, false, false, true, true, false]);
    const logo = { x: 40, y: 20, width: 120, height: 100 };
    const html = renderToStaticMarkup(
      createElement(LtMotionOverlayView29, { id: 'x', nodes, logo, cutId: 'cut-test' }),
    );
    expect([...html.matchAll(/data-lt29-node="([^"]+)"/gu)].map((m) => m[1])).toEqual(nodes.map((n) => n.id));
    expect(nodes.filter((n) => inCut(html, n.id)).map((n) => n.id)).toEqual(['rule', 'light', 'edge']);
    expect(html.match(/<g data-lt29-logo-cut="" mask="url\(#cut-test\)">/gu)).toHaveLength(2);
    expect(html).toContain(
      '<mask id="cut-test" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">' +
        '<rect x="-100000" y="-100000" width="200000" height="200000" fill="white"></rect>' +
        '<rect data-lt29-logo-hole="" x="40" y="20" width="120" height="100" fill="black" ' +
        'style="transform-box:fill-box;transform-origin:50% 50%"></rect></mask>',
    );
    // No logo: the same groups (a logo measured later never remounts a node), and no cut.
    const bare = renderToStaticMarkup(
      createElement(LtMotionOverlayView29, { id: 'x', nodes, logo: null, cutId: 'cut-test' }),
    );
    expect(nodes.filter((n) => inCut(bare, n.id)).map((n) => n.id)).toEqual(['rule', 'light', 'edge']);
    expect(bare.match(/<g data-lt29-logo-cut="">/gu)).toHaveLength(2);
    expect(bare).not.toContain('mask');
    expect(bare).not.toContain('data-lt29-logo-hole');
  });

  it('the overlay draws a registered item with its ornaments in cut groups, its plate outside them', () => {
    const scene = plateShutter29.scene(ctx);
    const svg = renderToStaticMarkup(createElement(LtMotionOverlay29, { id: 'plate-shutter', nodes: scene }));
    expect([...svg.matchAll(/data-lt29-node="([^"]+)"/gu)].map((m) => m[1])).toEqual(scene.map((n) => n.id));
    expect(scene.some(ltReadingGround29)).toBe(true);
    expect(scene.some((n) => !ltReadingGround29(n))).toBe(true);
    for (const each of scene) expect(inCut(svg, each.id), each.id).toBe(!ltReadingGround29(each));
    // Measured at commit (a layout effect): a server drawing has no logo square yet.
    expect(svg).not.toContain('clip-path');
  });

  it('the view draws its overlay with no cut before the logo is measured', () => {
    const html = renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: layer('plate-shutter'),
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
        frozenAt: 300,
      }),
    );
    expect(html).toContain('data-lt-logo');
    const at = html.indexOf('<svg data-lt-motion29="plate-shutter"');
    expect(at).toBeGreaterThanOrEqual(0);
    const svg = html.slice(at, html.indexOf('</svg>', at) + 6);
    expect(svg).not.toContain('clip-path');
    expect(svg).not.toContain('<clipPath');
  });
});
