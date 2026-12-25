import { describe, expect, it } from 'vitest';
import { REWORK_LT4_ITEMS_29 } from '../../rework/lower-third-rework-lt4-data';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import { ltEase29, ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import {
  PLATE_SHUTTER_29,
  PLATE_SHUTTER_ERASE_SEGMENTS,
  PLATE_SHUTTER_LIGHT_SPAN,
  plateShutter29,
  plateShutterPlane29,
} from './plate-shutter';

const ctx = sampleLtContext29();
const box = sampleLtBox29(); // 1100 x 208, px 1
const node = (frame: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = frame.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const ease = (from: number, to: number, a: number, b: number, ms: number) =>
  from + (to - from) * ltEase29((ms - a) / (b - a));
const FLAT = '0,8.32 1100,8.32 1100,199.68 0,199.68';

describe('plate-shutter (reference LtMotion29)', () => {
  it('conforms to the contract in Bold, Calm and Reduced, and registers under its reviewed id', () => {
    expect(ltMotionProblems29(plateShutter29)).toEqual([]);
    expect(ltMotionProblems29(plateShutter29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    expect(ltMotionProblems29(plateShutter29, sampleLtContext29({ reduced: true }))).toEqual([]);
    expect(ltMotion29('plate-shutter')).toBe(plateShutter29);
    expect(plateShutter29.owns).toEqual(['in', 'out', 'still', 'takeover']);
    expect([
      plateShutter29.inMs,
      plateShutter29.outMs,
      plateShutter29.takeoverMs,
      plateShutter29.loopMs,
    ]).toEqual([700, 420, 600, 12000]);
  });

  it('carries the pinned keyframes verbatim (the same as the pinned lt4 copy of the JSON)', () => {
    const pinned = REWORK_LT4_ITEMS_29.find((i) => i.id === 'plate-shutter');
    if (!pinned) throw new Error('pinned plate-shutter missing');
    expect(plateShutter29.sha256).toBe(pinned.sha256);
    const keys = (phase: 'in' | 'out' | 'takeover' | 'loop', target: string, property: string) =>
      pinned.phases[phase].tracks
        .find((t) => t.target === target && t.property === property)
        ?.keys.map(([atMs, value]) => ({ atMs, value }));
    const A = PLATE_SHUTTER_29;
    expect(A.in.p0RotateXdeg).toEqual(keys('in', 'p0', 'rotateXdeg'));
    expect(A.in.p1Opacity).toEqual(keys('in', 'p1', 'opacity'));
    expect(A.in.p2Opacity).toEqual(keys('in', 'p2', 'opacity'));
    expect(A.in.name).toEqual(keys('in', 'name', 'opacity'));
    expect(A.in.role).toEqual(keys('in', 'role', 'opacity'));
    expect(A.out.p0ScaleY).toEqual(keys('out', 'p0', 'scaleY'));
    expect(A.out.p1SegmentErase).toEqual(keys('out', 'p1', 'segmentErase'));
    expect(A.out.name).toEqual(keys('out', 'name', 'opacity'));
    expect(A.out.role).toEqual(keys('out', 'role', 'opacity'));
    expect(A.takeover.seamBoundsMorph).toEqual(keys('takeover', 'shared.seam', 'boundsMorph'));
    expect(A.takeover.p0RotateXdeg).toEqual(keys('takeover', 'to.p0', 'rotateXdeg'));
    expect(A.takeover.fromWords).toEqual(keys('takeover', 'from.words', 'opacity'));
    expect(A.takeover.toWords).toEqual(keys('takeover', 'to.words', 'opacity'));
    expect(A.loop.p1HighlightProgress).toEqual(keys('loop', 'p1', 'highlightProgress'));
    expect(A.loop.p1Opacity).toEqual(keys('loop', 'p1', 'opacity'));
    for (const part of pinned.parts)
      expect(A.parts[part.id as 'p0' | 'p1' | 'p2']).toMatchObject({
        kind: part.kind,
        relation: part.relation,
        x: part.x,
        y: part.y,
        width: part.width,
        height: part.height,
      });
    expect(A.calm).toMatchObject(pinned.calm);
  });

  it('draws one SVG node per authored part (and the seam light as an instance of p1)', () => {
    const scene = plateShutter29.scene(ctx);
    expect(scene.map((n) => [n.id, n.part, n.kind])).toEqual([
      ['p0', 'p0', 'polygon'],
      ['p2', 'p2', 'rect'],
      ['p1', 'p1', 'line'],
      ['p1-light', 'p1', 'rect'],
    ]);
    expect(scene[0]?.fill).toBe('ground');
    expect(scene[0]?.rest.points).toBe(FLAT);
    expect(scene[2]?.stroke).toBe('accent');
    expect(scene[2]?.rest).toMatchObject({ x1: 0, x2: 1100, y1: 9.36, y2: 9.36, opacity: 1 });
  });

  it('in: start, middle and end against the JSON', () => {
    const start = plateShutter29.frame('in', 0, ctx);
    expect(node(start, 'p0').points).toBe(plateShutterPlane29(box, -65));
    const opened =
      node(start, 'p0')
        .points?.split(' ')
        .map((p) => p.split(',').map(Number)) ?? [];
    // Hinged on the top seam; the far edge is foreshortened (higher and narrower).
    expect(opened[0]).toEqual([0, 8.32]);
    expect(opened[1]).toEqual([1100, 8.32]);
    expect(opened[2]?.[1]).toBeLessThan(199.68 * 0.6);
    expect(opened[3]?.[0]).toBeGreaterThan(0);
    expect(node(start, 'p1').opacity).toBe(0);
    expect(node(start, 'p2').opacity).toBe(0.4);
    expect(start.native?.name?.op).toBe(0);
    expect(start.native?.role?.op).toBe(0);
    expect(start.native?.panel?.op).toBe(0);
    expect(start.native?.accent?.op).toBe(0);

    const mid = plateShutter29.frame('in', 350, ctx);
    expect(node(mid, 'p0').points).toBe(plateShutterPlane29(box, ease(-65, 0, 0, 400, 350)));
    expect(node(mid, 'p1').opacity).toBe(1);
    expect(node(mid, 'p2').opacity).toBeCloseTo(ease(0.4, 0.08, 0, 420, 350), 3);
    expect(mid.native?.name?.op).toBeCloseTo(ease(0, 1, 240, 500, 350), 3);
    expect(mid.native?.role?.op).toBeCloseTo(ease(0, 1, 300, 560, 350), 3);

    const end = plateShutter29.frame('in', 700, ctx);
    expect(node(end, 'p0').points).toBe(FLAT);
    expect(node(end, 'p2').opacity).toBe(0.08);
    expect(end.native?.name?.op).toBe(1);
    expect(end.native?.role?.op).toBe(1);
    // The end of 'in' is the scene's rest and the first loop frame.
    expect(plateShutter29.frame('still', 0, ctx)).toEqual(end);
  });

  it('out: the plane thins to its bottom edge while the seam breaks into short dashes', () => {
    const start = plateShutter29.frame('out', 0, ctx);
    expect(node(start, 'p0').points).toBe(FLAT);
    expect(node(start, 'p1').dashArray).toBe('none');
    expect(start.native?.name?.op).toBe(1);

    const mid = plateShutter29.frame('out', 210, ctx);
    expect(node(mid, 'p0').points).toBe(plateShutterPlane29(box, 0, ease(1, 0.03, 120, 320, 210)));
    const erase = ease(0, 1, 100, 420, 210);
    const n = PLATE_SHUTTER_ERASE_SEGMENTS;
    const [dash, gap] = (node(mid, 'p1').dashArray ?? '').split(' ').map(Number);
    expect(dash).toBeCloseTo((1 - erase) / n, 3);
    expect((dash ?? 0) + (gap ?? 0)).toBeCloseTo(1 / n, 3);
    expect(mid.native?.name?.op).toBe(0);
    expect(mid.native?.role?.op).toBe(0);

    const end = plateShutter29.frame('out', 420, ctx);
    expect(node(end, 'p0').points).toBe('0,199.68 1100,199.68 1100,199.68 0,199.68');
    expect(node(end, 'p1').dashArray).toBe(`0 ${String(1 / n)}`);
    expect(node(end, 'p1-light').opacity).toBe(0);
  });

  it('takeover: the seam morphs from the outgoing band, a new plane opens, then the words exchange', () => {
    const from = { ...box, width: 800, height: 120 };
    const taking = { ...ctx, from };
    const start = plateShutter29.frame('takeover', 0, taking);
    expect(node(start, 'p1')).toMatchObject({ x1: 0, x2: 800, y1: 5.4, y2: 5.4 });
    expect(node(start, 'p0').points).toBe(plateShutterPlane29(box, -30));
    expect(start.fromWords).toBe(1);
    expect(start.native?.name?.op).toBe(0);

    const mid = plateShutter29.frame('takeover', 300, taking);
    expect(node(mid, 'p1')).toMatchObject({ x1: 0, x2: 1100, y1: 9.36, y2: 9.36 });
    expect(mid.fromWords).toBe(1);
    expect(mid.native?.name?.op).toBe(0);

    const end = plateShutter29.frame('takeover', 600, taking);
    expect(node(end, 'p0').points).toBe(FLAT);
    expect(end.fromWords).toBe(0);
    expect(end.native?.name?.op).toBe(1);
    // An outgoing band elsewhere (ctx.from in this band's pixels): the seam starts from where it was drawn.
    const moved = plateShutter29.frame('takeover', 0, { ...ctx, from: { ...from, x: 40, y: -30 } });
    expect(node(moved, 'p1')).toMatchObject({ x1: 40, x2: 840, y1: -24.6, y2: -24.6 });
    // No outgoing band measured: the seam morphs from its own geometry.
    expect(node(plateShutter29.frame('takeover', 0, ctx), 'p1')).toMatchObject({ x1: 0, x2: 1100 });
  });

  it('still: a dim seam light drifts across the top edge and returns exactly to its first frame', () => {
    const travel = 1100 * (1 - PLATE_SHUTTER_LIGHT_SPAN);
    expect(node(plateShutter29.frame('still', 0, ctx), 'p1-light')).toEqual({
      id: 'p1-light',
      x: 0,
      opacity: 0.1,
    });
    const across = node(plateShutter29.frame('still', 6000, ctx), 'p1-light');
    expect(across.x).toBeCloseTo(travel, 2);
    expect(across.opacity).toBe(0.2);
    expect(node(plateShutter29.frame('still', 3000, ctx), 'p1-light').x).toBeCloseTo(
      ease(0, 1, 0, 6000, 3000) * travel,
      2,
    );
    expect(plateShutter29.frame('still', 12000, ctx)).toEqual(plateShutter29.frame('still', 0, ctx));
    // The landed seam keeps its full opacity on air.
    expect(node(plateShutter29.frame('still', 6000, ctx), 'p1').opacity).toBe(1);
  });

  it('Calm: whole-picture fades (the view), ornaments at most 0.1, the loop over 24 s, a word crossfade takeover', () => {
    const calm = sampleLtContext29({ movement: 'calm' });
    const landed = plateShutter29.frame('in', 0, calm);
    expect(plateShutter29.frame('in', 250, calm)).toEqual(landed);
    expect(node(landed, 'p0').points).toBe(FLAT);
    expect(node(landed, 'p0').opacity).toBe(1);
    for (const id of ['p1', 'p2', 'p1-light']) expect(node(landed, id).opacity ?? 0).toBeLessThanOrEqual(0.1);
    expect(landed.native?.name?.op).toBe(1);
    expect(node(plateShutter29.frame('still', 12000, calm), 'p1-light').x).toBeCloseTo(
      1100 * (1 - PLATE_SHUTTER_LIGHT_SPAN),
      2,
    );
    const half = plateShutter29.frame('takeover', 125, calm);
    expect(half.fromWords).toBeCloseTo(1 - ltEase29(0.5), 3);
    expect(half.native?.name?.op).toBeCloseTo(ltEase29(0.5), 3);
  });

  it('Reduced: no construction, no loop, a takeover cuts', () => {
    const reduced = sampleLtContext29({ reduced: true });
    const landed = plateShutter29.frame('in', 0, reduced);
    expect(node(landed, 'p0').points).toBe(FLAT);
    expect(landed.native?.name?.op).toBe(1);
    expect(plateShutter29.frame('still', 6000, reduced)).toEqual(landed);
    const cut = plateShutter29.frame('takeover', 0, reduced);
    expect(cut.fromWords).toBe(0);
    expect(cut.native?.name?.op).toBe(1);
  });
});
